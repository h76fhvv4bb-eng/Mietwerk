import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { PoolClient } from "pg";
import { pool, nextNumber, tx } from "../db/pool.js";
import { billedDaysMilli } from "../billing.js";

const Item = z.object({
  article_id: z.number().int().nullish(),
  text: z.string().optional(),
  quantity: z.number().int().min(1).default(1),
  unit_price: z.number().int().optional(),
  discount_bp: z.number().int().min(0).max(10000).default(0),
  vat_rate_bp: z.number().int().optional(),
  is_component: z.boolean().optional(),
});

const Order = z.object({
  kind: z.enum(["rental", "sale"]).default("rental"),
  status: z.enum(["quote", "confirmed", "out", "returned", "invoiced", "cancelled"]).default("quote"),
  customer_id: z.number().int(),
  contact_id: z.number().int().nullish(),
  billing_address_id: z.number().int().nullish(),
  title: z.string().nullish(),
  venue: z.string().nullish(),
  start_at: z.string(),
  end_at: z.string(),
  dispo_start: z.string().nullish(),
  dispo_end: z.string().nullish(),
  billed_days_override_milli: z.number().int().min(0).nullish(),
  delivery_address: z.string().nullish(),
  offer_valid_until: z.string().nullish(),
  setup_at: z.string().nullish(),
  teardown_at: z.string().nullish(),
  delivery_kind: z.enum(["delivery", "pickup"]).default("delivery"),
  location_id: z.number().int().nullish(),
  discount_bp: z.number().int().min(0).max(10000).default(0),
  notes: z.string().nullish(),
  items: z.array(Item).default([]),
});

/** Verfügbare Menge eines Artikels im Zeitraum (Bestand minus Belegung durch bestätigte Aufträge). */
export async function availability(articleId: number, start: string, end: string, excludeOrderId?: number) {
  const { rows } = await pool.query(
    `WITH stock AS (
       SELECT CASE WHEN a.tracking='bulk' THEN a.bulk_quantity
              ELSE (SELECT count(*) FROM devices d WHERE d.article_id=a.id AND d.status IN ('available','out'))
              END::int AS total
       FROM articles a WHERE a.id=$1),
     booked AS (
       SELECT coalesce(sum(oi.quantity),0)::int AS used
       FROM order_items oi JOIN orders o ON o.id=oi.order_id
       WHERE oi.article_id=$1 AND o.status IN ('confirmed','out','invoiced')
         AND tstzrange(o.dispo_start,o.dispo_end) && tstzrange($2::timestamptz,$3::timestamptz)
         AND ($4::int IS NULL OR o.id <> $4))
     SELECT stock.total, booked.used, stock.total - booked.used AS free FROM stock, booked`,
    [articleId, start, end, excludeOrderId ?? null]);
  return rows[0] ?? { total: 0, used: 0, free: 0 };
}

/** Dispozeitraum fällt auf den Mietzeitraum zurück, wenn nicht angegeben. */
const extra = (d: z.infer<typeof Order>) => [
  d.dispo_start ?? d.start_at, d.dispo_end ?? d.end_at, d.billed_days_override_milli ?? null,
  d.delivery_address ?? null, d.offer_valid_until ?? null,
  d.setup_at ?? null, d.teardown_at ?? null, d.delivery_kind, d.location_id ?? null,
];

async function insertItems(c: PoolClient, orderId: number, d: z.infer<typeof Order>) {
  const factors = new Map<number, number>(
    (await c.query(`SELECT days, factor_milli FROM rental_factors`)).rows.map((r) => [r.days, r.factor_milli]));
  const days = d.kind !== "rental" ? 1000
    : d.billed_days_override_milli ?? billedDaysMilli(new Date(d.start_at), new Date(d.end_at), factors);
  let pos = 1;
  // Zubehörzeilen werden aus der Materialliste neu erzeugt, nicht vom Client übernommen
  for (const it of d.items.filter((i) => !i.is_component)) {
    const art = it.article_id ? (await c.query(`SELECT * FROM articles WHERE id=$1`, [it.article_id])).rows[0] : null;
    const parent = (await c.query(
      `INSERT INTO order_items (order_id, position, article_id, text, quantity, unit_price, billed_days_milli, discount_bp, vat_rate_bp)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [orderId, pos++, it.article_id ?? null, it.text ?? art?.name ?? "",
       it.quantity, it.unit_price ?? (d.kind === "rental" ? art?.day_price : art?.sale_price) ?? 0,
       art?.kind === "rental" ? days : 1000, art?.not_discountable ? 0 : it.discount_bp, it.vat_rate_bp ?? art?.vat_rate_bp ?? 810])).rows[0];
    if (!art) continue;
    // Festes Zubehör (Materialliste) automatisch mitdisponieren, ohne eigenen Preis
    const comps = (await c.query(
      `SELECT ac.quantity, a.id, a.name, a.vat_rate_bp FROM article_components ac JOIN articles a ON a.id=ac.component_id
       WHERE ac.article_id=$1 AND ac.kind='fixed' ORDER BY a.name`, [art.id])).rows;
    for (const k of comps) {
      await c.query(
        `INSERT INTO order_items (order_id, position, article_id, text, quantity, unit_price, billed_days_milli, discount_bp, vat_rate_bp, parent_item_id, is_component)
         VALUES ($1,$2,$3,$4,$5,0,1000,0,$6,$7,true)`,
        [orderId, pos++, k.id, k.name, k.quantity * it.quantity, k.vat_rate_bp, parent.id]);
    }
  }
}

export async function orderRoutes(app: FastifyInstance) {
  app.get("/api/orders", async (req) => {
    const { status, customer_id } = req.query as { status?: string; customer_id?: string };
    const { rows } = await pool.query(
      `SELECT o.*, coalesce(c.company, c.last_name) AS customer_name
       FROM orders o JOIN customers c ON c.id=o.customer_id
       WHERE ($1::text IS NULL OR o.status = ANY(string_to_array($1, ','))) AND ($2::int IS NULL OR o.customer_id=$2)
       ORDER BY o.start_at DESC LIMIT 500`, [status ?? null, customer_id ? Number(customer_id) : null]);
    return rows;
  });

  app.get("/api/orders/:id", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const o = (await pool.query(`SELECT * FROM orders WHERE id=$1`, [id])).rows[0];
    if (!o) return reply.code(404).send({ error: "Auftrag nicht gefunden" });
    o.items = (await pool.query(`SELECT * FROM order_items WHERE order_id=$1 ORDER BY position`, [id])).rows;
    o.packing_notes = (await pool.query(`SELECT * FROM packing_notes WHERE order_id=$1 ORDER BY id`, [id])).rows;
    o.invoices = (await pool.query(
      `SELECT i.id, i.number, i.kind, i.status, i.total_gross FROM invoices i JOIN invoice_orders io ON io.invoice_id=i.id
       WHERE io.order_id=$1 ORDER BY i.id`, [id])).rows;
    return o;
  });

  app.get("/api/availability/:articleId", async (req) => {
    const { start, end, exclude } = req.query as { start: string; end: string; exclude?: string };
    return availability(Number((req.params as { articleId: string }).articleId), start, end, exclude ? Number(exclude) : undefined);
  });

  app.post("/api/orders", async (req) => {
    const d = Order.parse(req.body);
    return tx(async (c) => {
      // Ohne explizite Rechnungsadresse: Standard-Rechnungsadresse des Kunden
      const billingId = d.billing_address_id ?? (await c.query(
        `SELECT id FROM billing_addresses WHERE customer_id=$1 AND is_default`, [d.customer_id])).rows[0]?.id ?? null;
      const number = await nextNumber(c, "order");
      const o = (await c.query(
        `INSERT INTO orders (number, kind, status, customer_id, contact_id, billing_address_id, title, venue, start_at, end_at, discount_bp, notes,
                             dispo_start, dispo_end, billed_days_override_milli, delivery_address, offer_valid_until,
                             setup_at, teardown_at, delivery_kind, location_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING *`,
        [number, d.kind, d.status, d.customer_id, d.contact_id ?? null, billingId, d.title ?? null, d.venue ?? null,
         d.start_at, d.end_at, d.discount_bp, d.notes ?? null, ...extra(d)])).rows[0];
      await insertItems(c, o.id, d);
      return o;
    });
  });

  // Offerte / Auftrag bearbeiten (Positionen werden ersetzt)
  app.put("/api/orders/:id", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const d = Order.parse(req.body);
    return tx(async (c) => {
      const cur = (await c.query(`SELECT status FROM orders WHERE id=$1 FOR UPDATE`, [id])).rows[0];
      if (!cur) return reply.code(404).send({ error: "Auftrag nicht gefunden" });
      if (cur.status === "invoiced") return reply.code(409).send({ error: "Verrechnete Aufträge können nicht mehr geändert werden" });
      const o = (await c.query(
        `UPDATE orders SET kind=$2, status=$3, customer_id=$4, contact_id=$5, billing_address_id=$6, title=$7, venue=$8,
                start_at=$9, end_at=$10, discount_bp=$11, notes=$12, dispo_start=$13, dispo_end=$14,
                billed_days_override_milli=$15, delivery_address=$16, offer_valid_until=$17,
                setup_at=$18, teardown_at=$19, delivery_kind=$20, location_id=$21 WHERE id=$1 RETURNING *`,
        [id, d.kind, d.status, d.customer_id, d.contact_id ?? null, d.billing_address_id ?? null, d.title ?? null,
         d.venue ?? null, d.start_at, d.end_at, d.discount_bp, d.notes ?? null, ...extra(d)])).rows[0];
      await c.query(`DELETE FROM order_items WHERE order_id=$1`, [id]);
      await insertItems(c, id, d);
      return o;
    });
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
         FROM articles a WHERE a.active AND a.kind='rental')
       SELECT s.id AS article_id, s.number, s.name, s.total, d.day,
              coalesce(sum(oi.quantity) FILTER (WHERE o.status IN ('confirmed','out','invoiced')),0)::int AS booked,
              coalesce(sum(oi.quantity) FILTER (WHERE o.status='quote'),0)::int AS quoted
       FROM stock s CROSS JOIN days d
       LEFT JOIN order_items oi ON oi.article_id=s.id
       LEFT JOIN orders o ON o.id=oi.order_id
            AND tstzrange(o.dispo_start,o.dispo_end) && tstzrange(d.day::timestamptz, (d.day+1)::timestamptz)
       GROUP BY s.id, s.number, s.name, s.total, d.day
       ORDER BY s.name, d.day`, [from, to])).rows;
  });

  // Konfliktliste: Artikel, die in einem bestätigten Auftrag überbucht sind
  app.get("/api/dispo/conflicts", async () =>
    (await pool.query(
      `SELECT o.id AS order_id, o.number, o.title, o.dispo_start AS start_at, o.dispo_end AS end_at, a.id AS article_id, a.name,
              oi.quantity,
              (CASE WHEN a.tracking='bulk' THEN a.bulk_quantity
               ELSE (SELECT count(*) FROM devices d WHERE d.article_id=a.id AND d.status IN ('available','out')) END)::int AS total,
              (SELECT coalesce(sum(oi2.quantity),0) FROM order_items oi2 JOIN orders o2 ON o2.id=oi2.order_id
               WHERE oi2.article_id=a.id AND o2.status IN ('confirmed','out','invoiced')
                 AND tstzrange(o2.dispo_start,o2.dispo_end) && tstzrange(o.dispo_start,o.dispo_end))::int AS booked
       FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN articles a ON a.id=oi.article_id
       WHERE o.status IN ('quote','confirmed','out','invoiced') AND o.dispo_end > now() - interval '1 day'
       ORDER BY o.start_at`)).rows.filter((r) => r.booked > r.total));

  app.patch("/api/orders/:id/status", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const { status } = z.object({ status: Order.shape.status }).parse(req.body);
    return (await pool.query(`UPDATE orders SET status=$2 WHERE id=$1 RETURNING *`, [id, status])).rows[0];
  });
}
