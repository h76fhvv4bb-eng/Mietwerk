import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { PoolClient } from "pg";
import { pool, nextNumber, tx } from "../db/pool.js";
import { billedDaysMilli, lineNet } from "../billing.js";

const PRICED = ["rental", "sale", "service", "transport"] as const;

const Item = z.object({
  item_type: z.enum(["rental", "sale", "service", "transport", "chapter", "heading", "subtotal", "text"]).default("rental"),
  article_id: z.number().int().nullish(),
  text: z.string().optional(),
  quantity: z.number().int().min(0).default(1),
  spare_quantity: z.number().int().min(0).default(0),
  unit_price: z.number().int().optional(),
  hours: z.number().nullish(),
  discount_bp: z.number().int().min(0).max(10000).default(0),
  vat_rate_bp: z.number().int().optional(),
  is_component: z.boolean().optional(),
  // gewähltes optionales Material (Menge je Hauptartikel)
  options: z.array(z.object({ article_id: z.number().int(), quantity: z.number().int().min(1).default(1) })).default([]),
});

const Order = z.object({
  kind: z.enum(["rental", "sale"]).default("rental"),
  status: z.enum(["quote", "confirmed", "out", "returned", "invoiced", "cancelled"]).default("quote"),
  customer_id: z.number().int(),
  contact_id: z.number().int().nullish(),
  invoice_recipient_id: z.number().int().nullish(),
  owner_id: z.number().int().nullish(),
  title: z.string().nullish(),
  venue: z.string().nullish(),
  start_at: z.string(),
  end_at: z.string(),
  dispo_start: z.string().nullish(),
  dispo_end: z.string().nullish(),
  billed_days_override_milli: z.number().int().min(0).nullish(),
  delivery_address: z.string().nullish(),
  pickup_address: z.string().nullish(),
  offer_valid_until: z.string().nullish(),
  setup_at: z.string().nullish(),
  teardown_at: z.string().nullish(),
  delivery_kind: z.enum(["delivery", "pickup"]).default("delivery"),
  self_delivery: z.boolean().default(false),
  location_id: z.number().int().nullish(),
  discount_bp: z.number().int().min(0).max(10000).default(0),
  sale_discount_bp: z.number().int().min(0).max(10000).default(0),
  weekend_rate: z.boolean().default(false),
  vip: z.boolean().default(false),
  finished: z.boolean().default(false),
  notes: z.string().nullish(),
  items: z.array(Item).default([]),
});
type OrderInput = z.infer<typeof Order>;

/** Spalten des Auftragskopfs in fester Reihenfolge (ohne number, mandant_id) */
const headCols = ["kind", "status", "customer_id", "contact_id", "invoice_recipient_id", "owner_id", "title", "venue", "start_at", "end_at",
  "dispo_start", "dispo_end", "billed_days_override_milli", "delivery_address", "pickup_address", "offer_valid_until", "setup_at",
  "teardown_at", "delivery_kind", "self_delivery", "location_id", "discount_bp", "sale_discount_bp", "weekend_rate", "vip", "finished", "notes"] as const;
const headValues = (d: OrderInput) => headCols.map((k) => {
  if (k === "dispo_start") return d.dispo_start ?? d.start_at;
  if (k === "dispo_end") return d.dispo_end ?? d.end_at;
  const v = d[k as keyof OrderInput];
  return v === undefined || v === "" ? null : v;
});

const sessionOf = (req: FastifyRequest) => req.session!;

const statusText: Record<string, string> = {
  quote: "Angebot", confirmed: "Auftrag", out: "ausgegeben", returned: "zurück", invoiced: "verrechnet", cancelled: "storniert",
};

/** Eintrag im Vorgangslogbuch */
export async function logOrder(c: PoolClient | typeof pool, orderId: number, userId: number | null | undefined, action: string, text?: string | null) {
  await c.query(`INSERT INTO order_log (order_id, user_id, action, text) VALUES ($1,$2,$3,$4)`, [orderId, userId ?? null, action, text ?? null]);
}

/**
 * Statuswechsel mit Nummernvergabe: Ein Angebot trägt die AN-Nummer; wird es beauftragt,
 * bekommt es eine AU-Nummer, die AN-Nummer bleibt als Angebotsnummer erhalten.
 */
async function applyStatus(c: PoolClient, id: number, from: string, to: string, userId: number) {
  if (from === to) return;
  if (from === "quote" && to !== "cancelled") {
    const cur = (await c.query(`SELECT number, quote_number FROM orders WHERE id=$1`, [id])).rows[0];
    if (cur.number === cur.quote_number) {
      const number = await nextNumber(c, "order");
      await c.query(`UPDATE orders SET number=$2 WHERE id=$1`, [id, number]);
      // andere Versionen dieses Angebots sind damit erledigt
      await c.query(
        `UPDATE orders SET is_current_version=false WHERE id<>$1 AND version_root_id = (SELECT coalesce(version_root_id, id) FROM orders WHERE id=$1)
            OR id = (SELECT version_root_id FROM orders WHERE id=$1)`, [id]);
      await c.query(`UPDATE orders SET is_current_version=true WHERE id=$1`, [id]);
      await logOrder(c, id, userId, "status", `Beauftragt: Angebot ${cur.quote_number} wird Auftrag ${number}`);
      return;
    }
  }
  await logOrder(c, id, userId, "status", `Status ${statusText[from] ?? from} → ${statusText[to] ?? to}`);
}

/** Verfügbare Menge eines Artikels im Zeitraum (Bestand minus Belegung durch bestätigte Aufträge). */
export async function availability(articleId: number, start: string, end: string, excludeOrderId?: number, depth = 0): Promise<{ total: number; used: number; free: number; virtual?: boolean }> {
  const art = (await pool.query(`SELECT bundle_type FROM articles WHERE id=$1`, [articleId])).rows[0];
  if (art?.bundle_type === "virtual" && depth < 5) {
    // Virtuelles Bundle: so oft verfügbar, wie das feste Material es zulässt
    const comps = (await pool.query(`SELECT component_id, quantity FROM article_components WHERE article_id=$1 AND kind='fixed'`, [articleId])).rows;
    if (!comps.length) return { total: 0, used: 0, free: 0, virtual: true };
    let total = Infinity, free = Infinity;
    for (const k of comps) {
      const a = await availability(k.component_id, start, end, excludeOrderId, depth + 1);
      total = Math.min(total, Math.floor(a.total / k.quantity));
      free = Math.min(free, Math.floor(a.free / k.quantity));
    }
    return { total, used: total - free, free, virtual: true };
  }
  const { rows } = await pool.query(
    `WITH stock AS (
       SELECT CASE WHEN a.tracking='bulk' THEN a.bulk_quantity
              ELSE (SELECT count(*) FROM devices d WHERE d.article_id=a.id AND d.status IN ('available','out'))
              END::int AS total
       FROM articles a WHERE a.id=$1),
     booked AS (
       SELECT coalesce(sum(oi.quantity + oi.spare_quantity),0)::int AS used
       FROM order_items oi JOIN orders o ON o.id=oi.order_id
       WHERE oi.article_id=$1 AND o.status IN ('confirmed','out','invoiced')
         AND tstzrange(o.dispo_start,o.dispo_end) && tstzrange($2::timestamptz,$3::timestamptz)
         AND ($4::int IS NULL OR o.id <> $4))
     SELECT stock.total, booked.used, stock.total - booked.used AS free FROM stock, booked`,
    [articleId, start, end, excludeOrderId ?? null]);
  return rows[0] ?? { total: 0, used: 0, free: 0 };
}

async function factorsFor(c: PoolClient, tableId: number | null) {
  const rows = (await c.query(
    `SELECT r.days, r.factor_milli FROM factor_table_rows r
     WHERE r.table_id = coalesce($1, (SELECT id FROM factor_tables WHERE name='standard'))`, [tableId])).rows;
  return new Map<number, number>(rows.map((r) => [r.days, r.factor_milli]));
}

async function insertItems(c: PoolClient, orderId: number, d: OrderInput) {
  const start = new Date(d.start_at), end = new Date(d.end_at);
  let pos = 1;
  // Zubehörzeilen werden aus der Materialliste neu erzeugt, nicht vom Client übernommen
  for (const it of d.items.filter((i) => !i.is_component)) {
    const art = it.article_id ? (await c.query(`SELECT * FROM articles WHERE id=$1`, [it.article_id])).rows[0] : null;
    const structural = !PRICED.includes(it.item_type as (typeof PRICED)[number]);
    let days = 1000;
    if (it.item_type === "rental" && !structural)
      days = d.billed_days_override_milli ?? billedDaysMilli(start, end, await factorsFor(c, art?.factor_table_id ?? null));
    const price = structural ? 0
      : it.unit_price ?? (it.item_type === "sale" ? art?.sale_price : art?.day_price) ?? 0;
    const parent = (await c.query(
      `INSERT INTO order_items (order_id, position, item_type, article_id, text, quantity, spare_quantity, unit_price, hours,
                                billed_days_milli, discount_bp, vat_rate_bp)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [orderId, pos++, it.item_type, it.article_id ?? null, it.text ?? art?.name ?? "", structural ? 0 : it.quantity, it.spare_quantity,
       price, it.hours ?? null, days, art?.not_discountable ? 0 : it.discount_bp, it.vat_rate_bp ?? art?.vat_rate_bp ?? 810])).rows[0];
    if (!art) continue;
    pos = await expandBundle(c, orderId, pos, parent.id, art, it.quantity, it.item_type, 1, it.options, new Set([art.id]));
  }
}

/**
 * Material eines Bundles als Unterpositionen einfügen (ohne eigenen Preis, aber mitdisponiert):
 * festes Material immer, optionales Material nur, wenn im Auftrag gewählt. Verschachtelte Bundles werden aufgelöst.
 */
async function expandBundle(c: PoolClient, orderId: number, pos: number, parentId: number, art: any, qty: number, itemType: string,
  depth: number, options: { article_id: number; quantity: number }[], seen: Set<number>): Promise<number> {
  if (depth > 5) return pos;
  const comps = (await c.query(
    `SELECT ac.quantity, ac.no_print, a.* FROM article_components ac JOIN articles a ON a.id=ac.component_id
     WHERE ac.article_id=$1 AND ac.kind='fixed' ORDER BY ac.sort, a.name`, [art.id])).rows;
  const rows: { a: any; per: number; kind: "fixed" | "optional"; noPrint: boolean }[] =
    comps.map((k) => ({ a: k, per: k.quantity, kind: "fixed", noPrint: k.no_print }));
  for (const o of options) {
    const a = (await c.query(`SELECT * FROM articles WHERE id=$1`, [o.article_id])).rows[0];
    if (a) rows.push({ a, per: o.quantity, kind: "optional", noPrint: false });
  }
  for (const r of rows) {
    if (seen.has(r.a.id)) continue;
    const row = (await c.query(
      `INSERT INTO order_items (order_id, position, item_type, article_id, text, quantity, unit_price, billed_days_milli, discount_bp,
                                vat_rate_bp, parent_item_id, is_component, component_kind, depth, hide_print)
       VALUES ($1,$2,$3,$4,$5,$6,0,1000,0,$7,$8,true,$9,$10,$11) RETURNING id`,
      [orderId, pos++, itemType, r.a.id, r.a.name, r.per * qty, r.a.vat_rate_bp, parentId, r.kind, depth,
       r.noPrint || !art.print_components])).rows[0];
    pos = await expandBundle(c, orderId, pos, row.id, r.a, r.per * qty, itemType, depth + 1, [], new Set([...seen, r.a.id]));
  }
  return pos;
}

/** Summen eines Vorgangs nach Positionsart (Rappen) */
export function orderSums(order: { discount_bp: number; sale_discount_bp: number }, items: any[]) {
  const sums = { rental: 0, sale: 0, service: 0, transport: 0, net: 0, vat: 0 };
  for (const it of items) {
    if (it.is_component || !PRICED.includes(it.item_type)) continue;
    const header = it.item_type === "rental" ? order.discount_bp : it.item_type === "sale" ? order.sale_discount_bp : 0;
    const net = Math.round(lineNet(it) * (1 - header / 10000));
    sums[it.item_type as (typeof PRICED)[number]] += net;
    sums.net += net;
    sums.vat += Math.round((net * it.vat_rate_bp) / 10000);
  }
  return sums;
}

export async function orderRoutes(app: FastifyInstance) {
  // Auftragsliste mit Netto, Bearbeiter und Status-Kennzeichen (Packschein, Faktura)
  app.get("/api/orders", async (req) => {
    const { status, customer_id, owner_id, q, recipient_id, versions } =
      req.query as { status?: string; customer_id?: string; owner_id?: string; q?: string; recipient_id?: string; versions?: string };
    const { rows } = await pool.query(
      `SELECT o.*, coalesce(c.company, trim(coalesce(c.first_name,'')||' '||coalesce(c.last_name,''))) AS customer_name,
              u.initials AS owner_initials, u.name AS owner_name,
              coalesce(o.invoice_recipient_id, c.invoice_recipient_id, c.id) AS recipient_id,
              (SELECT count(*) FROM packing_notes p WHERE p.order_id=o.id)::int AS packing_notes,
              (SELECT bool_and(p.status='returned') FROM packing_notes p WHERE p.order_id=o.id) AS all_returned,
              (SELECT count(*) FROM invoice_orders io JOIN invoices i ON i.id=io.invoice_id
                 WHERE io.order_id=o.id AND i.status<>'cancelled' AND i.kind<>'credit_note')::int AS invoices,
              coalesce((SELECT sum(round(oi.quantity * oi.unit_price * oi.billed_days_milli / 1000.0 * (1 - oi.discount_bp / 10000.0)
                         * (1 - CASE oi.item_type WHEN 'rental' THEN o.discount_bp WHEN 'sale' THEN o.sale_discount_bp ELSE 0 END / 10000.0)))
                        FROM order_items oi WHERE oi.order_id=o.id AND NOT oi.is_component
                          AND oi.item_type IN ('rental','sale','service','transport')),0)::int AS net
       FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN users u ON u.id=o.owner_id
       WHERE o.mandant_id=$5
         AND ($1::text IS NULL OR o.status = ANY(string_to_array($1, ',')))
         AND ($2::int IS NULL OR o.customer_id=$2)
         AND ($3::int IS NULL OR o.owner_id=$3)
         AND ($4::text IS NULL OR o.number ILIKE '%'||$4||'%' OR o.quote_number ILIKE '%'||$4||'%' OR o.title ILIKE '%'||$4||'%' OR c.company ILIKE '%'||$4||'%'
              OR c.last_name ILIKE '%'||$4||'%' OR o.venue ILIKE '%'||$4||'%')
         AND ($6::int IS NULL OR coalesce(o.invoice_recipient_id, c.invoice_recipient_id, c.id)=$6)
         AND ($7 OR o.is_current_version)
       ORDER BY o.number DESC LIMIT 1000`,
      [status || null, customer_id ? Number(customer_id) : null, owner_id ? Number(owner_id) : null, q || null, sessionOf(req).mandant_id,
       recipient_id ? Number(recipient_id) : null, versions === "1"]);
    return rows;
  });

  app.get("/api/orders/:id", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const o = (await pool.query(`SELECT * FROM orders WHERE id=$1`, [id])).rows[0];
    if (!o) return reply.code(404).send({ error: "Vorgang nicht gefunden" });
    o.items = (await pool.query(
      `SELECT oi.*, a.number AS article_number, a.weight_g, a.bundle_type, a.bundle_fixed,
              EXISTS (SELECT 1 FROM article_components ac WHERE ac.article_id=a.id AND ac.kind IN ('optional','accessory','alternative')) AS has_options
       FROM order_items oi LEFT JOIN articles a ON a.id=oi.article_id
       WHERE oi.order_id=$1 ORDER BY oi.position`, [id])).rows;
    o.sums = orderSums(o, o.items);
    o.packing_notes = (await pool.query(`SELECT * FROM packing_notes WHERE order_id=$1 ORDER BY id`, [id])).rows;
    o.invoices = (await pool.query(
      `SELECT i.id, i.number, i.kind, i.status, i.total_gross FROM invoices i JOIN invoice_orders io ON io.invoice_id=i.id
       WHERE io.order_id=$1 ORDER BY i.id`, [id])).rows;
    o.schedule = (await pool.query(`SELECT * FROM order_schedule WHERE order_id=$1 ORDER BY position`, [id])).rows;
    o.tasks = (await pool.query(`SELECT * FROM order_tasks WHERE order_id=$1 ORDER BY due_at NULLS LAST, id`, [id])).rows;
    o.log = (await pool.query(
      `SELECT l.*, u.name AS user_name FROM order_log l LEFT JOIN users u ON u.id=l.user_id WHERE l.order_id=$1 ORDER BY l.at DESC, l.id DESC`, [id])).rows;
    o.versions = (await pool.query(
      `SELECT id, number, version, is_current_version, status, created_at FROM orders
       WHERE coalesce(version_root_id, id) = $1 ORDER BY version`, [o.version_root_id ?? o.id])).rows;
    o.created_by_name = o.created_by ? (await pool.query(`SELECT name FROM users WHERE id=$1`, [o.created_by])).rows[0]?.name : null;
    return o;
  });

  app.get("/api/availability/:articleId", async (req) => {
    const { start, end, exclude } = req.query as { start: string; end: string; exclude?: string };
    return availability(Number((req.params as { articleId: string }).articleId), start, end, exclude ? Number(exclude) : undefined);
  });

  app.post("/api/orders", async (req) => {
    const d = Order.parse(req.body);
    const s = sessionOf(req);
    return tx(async (c) => {
      d.owner_id ??= s.user_id;
      const isQuote = d.status === "quote";
      const number = await nextNumber(c, isQuote ? "quote" : "order");
      const o = (await c.query(
        `INSERT INTO orders (number, quote_number, mandant_id, created_by, ${headCols.join(",")})
         VALUES ($1,$2,$3,$4,${headCols.map((_, i) => `$${i + 5}`).join(",")}) RETURNING *`,
        [number, isQuote ? number : null, s.mandant_id, s.user_id, ...headValues(d)])).rows[0];
      await insertItems(c, o.id, d);
      await logOrder(c, o.id, s.user_id, "angelegt", `${isQuote ? "Angebot" : "Auftrag"} ${number} angelegt`);
      return o;
    });
  });

  // Angebot / Auftrag bearbeiten (Positionen werden ersetzt)
  app.put("/api/orders/:id", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const d = Order.parse(req.body);
    return tx(async (c) => {
      const cur = (await c.query(`SELECT status FROM orders WHERE id=$1 FOR UPDATE`, [id])).rows[0];
      if (!cur) return reply.code(404).send({ error: "Vorgang nicht gefunden" });
      if (cur.status === "invoiced") return reply.code(409).send({ error: "Verrechnete Aufträge können nicht mehr geändert werden" });
      await c.query(
        `UPDATE orders SET ${headCols.map((k, i) => `${k}=$${i + 2}`).join(",")} WHERE id=$1`, [id, ...headValues(d)]);
      await c.query(`DELETE FROM order_items WHERE order_id=$1`, [id]);
      await insertItems(c, id, d);
      const uid = sessionOf(req).user_id;
      if (cur.status !== d.status) await applyStatus(c, id, cur.status, d.status, uid);
      else await logOrder(c, id, uid, "geändert", `Gespeichert (${d.items.filter((i) => !i.is_component).length} Positionen)`);
      return (await c.query(`SELECT * FROM orders WHERE id=$1`, [id])).rows[0];
    });
  });

  // Vorgang duplizieren (als neues Angebot)
  app.post("/api/orders/:id/duplicate", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const s = sessionOf(req);
    return tx(async (c) => {
      const number = await nextNumber(c, "quote");
      const o = (await c.query(
        `INSERT INTO orders (number, quote_number, mandant_id, created_by, ${headCols.join(",")})
         SELECT $2, $2, $3, $4, ${headCols.map((k) => (k === "status" ? `'quote'` : k === "finished" ? "false" : k === "owner_id" ? "$4" : k)).join(",")}
         FROM orders WHERE id=$1 RETURNING *`, [id, number, s.mandant_id, s.user_id])).rows[0];
      const src = (await c.query(`SELECT number FROM orders WHERE id=$1`, [id])).rows[0];
      await logOrder(c, o.id, s.user_id, "angelegt", `Angebot ${number} als Kopie von ${src.number} angelegt`);
      await c.query(
        `INSERT INTO order_items (order_id, position, item_type, article_id, text, quantity, spare_quantity, unit_price, hours,
                                  billed_days_milli, discount_bp, vat_rate_bp, is_component, component_kind, depth, hide_print)
         SELECT $2, position, item_type, article_id, text, quantity, spare_quantity, unit_price, hours, billed_days_milli, discount_bp,
                vat_rate_bp, is_component, component_kind, depth, hide_print FROM order_items WHERE order_id=$1 ORDER BY position`, [id, o.id]);
      return o;
    });
  });

  // Neue Angebotsversion: Kopie mit gleicher Angebotsnummer und nächster Versionsnummer, wird die aktuelle
  app.post("/api/orders/:id/new-version", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const s = sessionOf(req);
    return tx(async (c) => {
      const src = (await c.query(`SELECT * FROM orders WHERE id=$1 FOR UPDATE`, [id])).rows[0];
      if (!src) return reply.code(404).send({ error: "Vorgang nicht gefunden" });
      if (src.status !== "quote") return reply.code(409).send({ error: "Neue Versionen gibt es nur für Angebote" });
      const root = src.version_root_id ?? src.id;
      const base = (await c.query(`SELECT quote_number FROM orders WHERE id=$1`, [root])).rows[0].quote_number ?? src.number;
      const version = (await c.query(`SELECT max(version)+1 AS v FROM orders WHERE coalesce(version_root_id, id)=$1`, [root])).rows[0].v;
      const number = `${base}-${version}`;
      await c.query(`UPDATE orders SET is_current_version=false WHERE coalesce(version_root_id, id)=$1`, [root]);
      const o = (await c.query(
        `INSERT INTO orders (number, quote_number, version, version_root_id, is_current_version, mandant_id, created_by, ${headCols.join(",")})
         SELECT $2, $2, $3, $4, true, mandant_id, $5, ${headCols.join(",")} FROM orders WHERE id=$1 RETURNING *`,
        [id, number, version, root, s.user_id])).rows[0];
      await c.query(
        `INSERT INTO order_items (order_id, position, item_type, article_id, text, quantity, spare_quantity, unit_price, hours,
                                  billed_days_milli, discount_bp, vat_rate_bp, is_component, component_kind, depth, hide_print)
         SELECT $2, position, item_type, article_id, text, quantity, spare_quantity, unit_price, hours, billed_days_milli, discount_bp,
                vat_rate_bp, is_component, component_kind, depth, hide_print FROM order_items WHERE order_id=$1 ORDER BY position`, [id, o.id]);
      await c.query(
        `INSERT INTO order_schedule (order_id, position, phase, start_at, end_at, description, responsible_id, reminder)
         SELECT $2, position, phase, start_at, end_at, description, responsible_id, reminder FROM order_schedule WHERE order_id=$1`, [id, o.id]);
      await logOrder(c, o.id, s.user_id, "version", `Version ${version} aus ${src.number} erstellt`);
      await logOrder(c, id, s.user_id, "version", `Neue Version ${number} erstellt`);
      return o;
    });
  });

  // Zeitplan komplett ersetzen
  const Phase = z.object({
    phase: z.string().min(1), start_at: z.string().nullish(), end_at: z.string().nullish(), description: z.string().nullish(),
    responsible_id: z.number().int().nullish(), reminder: z.boolean().default(false),
  });
  app.put("/api/orders/:id/schedule", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const list = z.array(Phase).parse(req.body);
    return tx(async (c) => {
      await c.query(`DELETE FROM order_schedule WHERE order_id=$1`, [id]);
      let pos = 1;
      for (const p of list)
        await c.query(
          `INSERT INTO order_schedule (order_id, position, phase, start_at, end_at, description, responsible_id, reminder)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [id, pos++, p.phase, p.start_at || null, p.end_at || null, p.description ?? null, p.responsible_id ?? null, p.reminder]);
      return (await c.query(`SELECT * FROM order_schedule WHERE order_id=$1 ORDER BY position`, [id])).rows;
    });
  });

  // Aufgaben
  const Task = z.object({
    topic: z.string().min(1), due_at: z.string().nullish(), responsible_id: z.number().int().nullish(),
    status: z.enum(["open", "partial", "done"]).default("open"), notes: z.string().nullish(),
  });
  app.post("/api/orders/:id/tasks", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const t = Task.parse(req.body);
    const row = (await pool.query(
      `INSERT INTO order_tasks (order_id, topic, due_at, responsible_id, status, notes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [id, t.topic, t.due_at || null, t.responsible_id ?? null, t.status, t.notes ?? null])).rows[0];
    await logOrder(pool, id, sessionOf(req).user_id, "aufgabe", `Aufgabe angelegt: ${t.topic}`);
    return row;
  });
  app.put("/api/tasks/:id", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const t = Task.parse(req.body);
    const row = (await pool.query(
      `UPDATE order_tasks SET topic=$2, due_at=$3, responsible_id=$4, status=$5, notes=$6 WHERE id=$1 RETURNING *`,
      [id, t.topic, t.due_at || null, t.responsible_id ?? null, t.status, t.notes ?? null])).rows[0];
    if (row && t.status === "done") await logOrder(pool, row.order_id, sessionOf(req).user_id, "aufgabe", `Aufgabe erledigt: ${t.topic}`);
    return row;
  });
  app.delete("/api/tasks/:id", async (req) => {
    await pool.query(`DELETE FROM order_tasks WHERE id=$1`, [Number((req.params as { id: string }).id)]);
    return { ok: true };
  });
  // Offene Aufgaben aller Vorgänge (für die Startseite / Agenda)
  app.get("/api/tasks", async (req) =>
    (await pool.query(
      `SELECT t.*, o.number, o.title, u.initials AS responsible_initials FROM order_tasks t JOIN orders o ON o.id=t.order_id
       LEFT JOIN users u ON u.id=t.responsible_id
       WHERE o.mandant_id=$1 AND t.status<>'done' ORDER BY t.due_at NULLS LAST`, [sessionOf(req).mandant_id])).rows);

  // Notiz ins Vorgangslogbuch
  app.post("/api/orders/:id/log", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const { text } = z.object({ text: z.string().min(1) }).parse(req.body);
    await logOrder(pool, id, sessionOf(req).user_id, "notiz", text);
    return { ok: true };
  });

  // Materialdisposition: Belegung je Artikel und Tag in einem Zeitraum
  app.get("/api/dispo", async (req) => {
    const { from, to } = z.object({ from: z.string(), to: z.string() }).parse(req.query);
    return (await pool.query(
      `WITH days AS (SELECT generate_series($1::date, $2::date, '1 day')::date AS day),
       stock AS (
         SELECT a.id, a.number, a.name,
                CASE WHEN a.tracking='bulk' THEN a.bulk_quantity
                ELSE (SELECT count(*) FROM devices d WHERE d.article_id=a.id AND d.status IN ('available','out')) END::int AS total
         FROM articles a WHERE a.active AND a.is_rental AND a.dispo_control AND a.bundle_type <> 'virtual')
       SELECT s.id AS article_id, s.number, s.name, s.total, d.day,
              coalesce(sum(oi.quantity + oi.spare_quantity) FILTER (WHERE o.status IN ('confirmed','out','invoiced')),0)::int AS booked,
              coalesce(sum(oi.quantity) FILTER (WHERE o.status='quote'),0)::int AS quoted
       FROM stock s CROSS JOIN days d
       LEFT JOIN order_items oi ON oi.article_id=s.id
       LEFT JOIN orders o ON o.id=oi.order_id
            AND tstzrange(o.dispo_start,o.dispo_end) && tstzrange(d.day::timestamptz, (d.day+1)::timestamptz)
       GROUP BY s.id, s.number, s.name, s.total, d.day
       ORDER BY s.name, d.day`, [from, to])).rows;
  });

  // Konfliktliste: Artikel, die in einem Vorgang überbucht sind
  app.get("/api/dispo/conflicts", async () =>
    (await pool.query(
      `SELECT o.id AS order_id, o.number, o.title, o.dispo_start AS start_at, o.dispo_end AS end_at, a.id AS article_id, a.name,
              oi.quantity,
              (CASE WHEN a.tracking='bulk' THEN a.bulk_quantity
               ELSE (SELECT count(*) FROM devices d WHERE d.article_id=a.id AND d.status IN ('available','out')) END)::int AS total,
              (SELECT coalesce(sum(oi2.quantity + oi2.spare_quantity),0) FROM order_items oi2 JOIN orders o2 ON o2.id=oi2.order_id
               WHERE oi2.article_id=a.id AND o2.status IN ('confirmed','out','invoiced')
                 AND tstzrange(o2.dispo_start,o2.dispo_end) && tstzrange(o.dispo_start,o.dispo_end))::int AS booked
       FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN articles a ON a.id=oi.article_id
       WHERE o.status IN ('quote','confirmed','out','invoiced') AND o.dispo_end > now() - interval '1 day' AND a.dispo_control
         AND a.bundle_type <> 'virtual'
       ORDER BY o.dispo_start`)).rows.filter((r) => r.booked > r.total));

  // TeamAgenda: Vorgänge im Zeitraum mit Dispo- und Eventzeit
  app.get("/api/agenda", async (req) => {
    const { from, to } = z.object({ from: z.string(), to: z.string() }).parse(req.query);
    return (await pool.query(
      `SELECT o.id, o.number, o.status, o.title, o.start_at, o.end_at, o.dispo_start, o.dispo_end, o.setup_at, o.teardown_at,
              coalesce(c.company, trim(coalesce(c.first_name,'')||' '||coalesce(c.last_name,''))) AS customer_name,
              u.initials AS owner_initials, u.color AS owner_color
       FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN users u ON u.id=o.owner_id
       WHERE o.mandant_id=$3 AND o.status <> 'cancelled'
         AND tstzrange(o.dispo_start, o.dispo_end) && tstzrange($1::timestamptz, $2::timestamptz)
       ORDER BY o.dispo_start`, [from, to, sessionOf(req).mandant_id])).rows;
  });

  app.patch("/api/orders/:id/status", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const { status } = z.object({ status: Order.shape.status }).parse(req.body);
    return tx(async (c) => {
      const cur = (await c.query(`SELECT status FROM orders WHERE id=$1 FOR UPDATE`, [id])).rows[0];
      await c.query(`UPDATE orders SET status=$2 WHERE id=$1`, [id, status]);
      if (cur) await applyStatus(c, id, cur.status, status, sessionOf(req).user_id);
      return (await c.query(`SELECT * FROM orders WHERE id=$1`, [id])).rows[0];
    });
  });
}
