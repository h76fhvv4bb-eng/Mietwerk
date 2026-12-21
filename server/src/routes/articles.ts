import type { FastifyInstance } from "fastify";
import QRCode from "qrcode";
import { z } from "zod";
import { pool, nextNumber, tx } from "../db/pool.js";

const Article = z.object({
  name: z.string().min(1),
  short_name: z.string().nullish(),
  category_id: z.number().int().nullish(),
  kind: z.enum(["rental", "sale", "service"]).default("rental"),
  tracking: z.enum(["serial", "bulk"]).default("serial"),
  bulk_quantity: z.number().int().min(0).default(0),
  day_price: z.number().int().min(0).default(0),
  weekend_price: z.number().int().nullish(),
  sale_price: z.number().int().min(0).default(0),
  purchase_price: z.number().int().nullish(),
  vat_rate_bp: z.number().int().default(810),
  not_discountable: z.boolean().default(false),
  replacement_value: z.number().int().nullish(),
  weight_g: z.number().int().nullish(),
  dimensions: z.string().nullish(),
  power_w: z.number().int().nullish(),
  setup_minutes: z.number().int().nullish(),
  ean: z.string().nullish(),
  manufacturer: z.string().nullish(),
  storage_place: z.string().nullish(),
  min_stock: z.number().int().nullish(),
  check_interval_months: z.number().int().nullish(),
  description: z.string().nullish(),
  active: z.boolean().default(true),
  matchcode: z.string().nullish(),
  unit: z.string().nullish(),
  is_rental: z.boolean().default(true),
  is_sale: z.boolean().default(false),
  is_inventory: z.boolean().default(false),
  dispo_control: z.boolean().default(true),
  flat_price: z.number().int().nullish(),
  deposit: z.number().int().nullish(),
  long_text: z.string().nullish(),
  tech_details: z.string().nullish(),
  scope_of_delivery: z.string().nullish(),
  pack_info: z.string().nullish(),
  manufacturer_no: z.string().nullish(),
  only_as_material: z.boolean().default(false),
  checkout_serial_only: z.boolean().default(false),
  factor_table_id: z.number().int().nullish(),
  sale_stock: z.number().int().min(0).default(0),
  bundle_type: z.enum(["none", "bundle", "virtual"]).default("none"),
  bundle_fixed: z.boolean().default(false),
  print_components: z.boolean().default(true),
  group_no: z.string().nullish(),
  manufacturer_country: z.string().nullish(),
  rrp: z.number().int().nullish(),
  customs_tariff_no: z.string().nullish(),
  width_cm: z.number().nullish(),
  height_cm: z.number().nullish(),
  depth_cm: z.number().nullish(),
  gross_width_cm: z.number().nullish(),
  gross_height_cm: z.number().nullish(),
  gross_depth_cm: z.number().nullish(),
  gross_weight_g: z.number().int().nullish(),
  voltage_v: z.number().int().nullish(),
  current_a: z.number().nullish(),
  power_connector: z.string().nullish(),
  protection_class: z.string().nullish(),
  ip_rating: z.string().nullish(),
  teardown_minutes: z.number().int().nullish(),
  crew_needed: z.number().int().nullish(),
  not_insurable: z.boolean().default(false),
  webshop_export: z.boolean().default(false),
  is_resource: z.boolean().default(false),
  account_rental: z.string().nullish(),
  account_sale: z.string().nullish(),
  cost_center: z.string().nullish(),
  internal_note: z.string().nullish(),
});
const cols = Object.keys(Article.shape);

const Device = z.object({
  serial_number: z.string().nullish(),
  inventory_no: z.string().nullish(),
  status: z.enum(["available", "out", "repair", "lost", "retired"]).default("available"),
  location: z.string().nullish(),
  purchase_date: z.string().nullish(),
  purchase_price: z.number().int().nullish(),
  last_check: z.string().nullish(),
  next_check: z.string().nullish(),
  notes: z.string().nullish(),
  external_barcode: z.string().nullish(),
  owner: z.string().nullish(),
  supplier_id: z.number().int().nullish(),
  condition: z.enum(["new", "good", "used", "damaged"]).default("good"),
  warranty_until: z.string().nullish(),
  usage: z.enum(["rental", "sale", "used_sale"]).default("rental"),
  installed_in_id: z.number().int().nullish(),
});
const deviceCols = Object.keys(Device.shape);

const Component = z.object({
  component_id: z.number().int(),
  quantity: z.number().int().min(1).default(1),
  kind: z.enum(["fixed", "optional", "accessory", "alternative"]).default("fixed"),
  preselected: z.boolean().default(false),
  no_print: z.boolean().default(false),
  in_case: z.boolean().default(false),
  note: z.string().nullish(),
});

const httpError = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });
const val = (d: object, keys: string[]) => keys.map((k) => (d as Record<string, unknown>)[k] ?? null);
const setList = (keys: string[]) => keys.map((k, i) => `${k}=$${i + 2}`).join(",");
const params = (keys: string[], offset = 2) => keys.map((_, i) => `$${i + offset}`).join(",");
const idOf = (req: { params: unknown }) => Number((req.params as { id: string }).id);

/** Inhalt eines QR-Codes: kurze, eindeutige Form, die die App beim Scannen auflöst. */
const qrPayload = (type: "a" | "d", token: string) => `MW:${type}:${token}`;

export async function articleRoutes(app: FastifyInstance) {
  // Artikelliste und Artikelsuche: q = Schnellsuche, übrige Parameter = Felder der Artikelsuche
  app.get("/api/articles", async (req) => {
    const f = z.object({
      q: z.string().default(""), category_id: z.coerce.number().int().optional(), kind: z.string().optional(),
      name: z.string().optional(), number: z.string().optional(), inventory_no: z.string().optional(), serial: z.string().optional(),
      supplier_id: z.coerce.number().int().optional(), manufacturer: z.string().optional(), bundle: z.string().optional(),
    }).parse(req.query);
    const like = (v?: string) => (v ? `%${v}%` : null);
    return (await pool.query(
      `SELECT a.*, c.name AS category,
              (SELECT count(*) FROM devices d WHERE d.article_id=a.id AND d.status NOT IN ('retired','lost'))::int AS device_count,
              (SELECT min(d.inventory_no) FROM devices d WHERE d.article_id=a.id) AS first_inventory_no,
              (SELECT string_agg(DISTINCT ac.kind, ',') FROM article_components ac WHERE ac.article_id=a.id) AS component_kinds,
              EXISTS (SELECT 1 FROM article_components ac WHERE ac.component_id=a.id) AS used_as_material
       FROM articles a LEFT JOIN categories c ON c.id=a.category_id
       WHERE ($1 = '' OR a.number ILIKE '%'||$1||'%' OR a.name ILIKE '%'||$1||'%' OR a.ean = $1 OR a.matchcode ILIKE '%'||$1||'%'
              OR EXISTS (SELECT 1 FROM devices d WHERE d.article_id=a.id AND (d.inventory_no ILIKE $1 OR d.serial_number ILIKE $1)))
         AND ($2::int IS NULL OR a.category_id = $2 OR a.category_id IN (SELECT id FROM categories WHERE parent_id=$2))
         AND ($3::text IS NULL OR a.kind = $3)
         AND ($4::text IS NULL OR a.name ILIKE $4 OR a.short_name ILIKE $4)
         AND ($5::text IS NULL OR a.number ILIKE $5)
         AND ($6::text IS NULL OR EXISTS (SELECT 1 FROM devices d WHERE d.article_id=a.id AND d.inventory_no ILIKE $6))
         AND ($7::text IS NULL OR EXISTS (SELECT 1 FROM devices d WHERE d.article_id=a.id AND d.serial_number ILIKE $7))
         AND ($8::int IS NULL OR EXISTS (SELECT 1 FROM article_suppliers s WHERE s.article_id=a.id AND s.supplier_id=$8))
         AND ($9::text IS NULL OR a.manufacturer ILIKE $9)
         AND ($10::text IS NULL OR ($10 = 'any' AND (a.bundle_type <> 'none' OR EXISTS (SELECT 1 FROM article_components ac WHERE ac.article_id=a.id)))
              OR a.bundle_type = $10)
       ORDER BY a.name LIMIT 1000`,
      [f.q, f.category_id ?? null, f.kind || null, like(f.name), like(f.number), like(f.inventory_no), like(f.serial),
       f.supplier_id ?? null, like(f.manufacturer), f.bundle || null])).rows;
  });

  app.get("/api/articles/:id", async (req, reply) => {
    const id = idOf(req);
    const a = (await pool.query(`SELECT * FROM articles WHERE id=$1`, [id])).rows[0];
    if (!a) return reply.code(404).send({ error: "Artikel nicht gefunden" });
    a.devices = (await pool.query(`SELECT * FROM devices WHERE article_id=$1 ORDER BY inventory_no`, [id])).rows;
    a.components = (await pool.query(
      `SELECT ac.*, a.number, a.name, a.day_price, a.sale_price, a.vat_rate_bp, a.kind AS article_kind, a.is_rental, a.weight_g,
              a.bundle_type AS component_bundle_type
       FROM article_components ac JOIN articles a ON a.id=ac.component_id
       WHERE ac.article_id=$1 ORDER BY ac.sort, a.name`, [id])).rows;
    // "Wo bin ich drin?": Bundles, die diesen Artikel als Material enthalten
    a.used_in = (await pool.query(
      `SELECT ac.kind, ac.quantity, a.id, a.number, a.name, a.bundle_type FROM article_components ac JOIN articles a ON a.id=ac.article_id
       WHERE ac.component_id=$1 ORDER BY a.name`, [id])).rows;
    a.suppliers = (await pool.query(
      `SELECT s.*, c.number AS supplier_no, coalesce(c.company, c.last_name) AS supplier_name
       FROM article_suppliers s JOIN customers c ON c.id=s.supplier_id WHERE s.article_id=$1 ORDER BY s.preferred DESC, c.company`, [id])).rows;
    // Artikelhistorie: Aufträge mit diesem Artikel
    a.history = (await pool.query(
      `SELECT o.id, o.number, o.status, o.title, o.start_at, o.end_at, sum(oi.quantity)::int AS quantity,
              coalesce(c.company, c.last_name) AS customer_name
       FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN customers c ON c.id=o.customer_id
       WHERE oi.article_id=$1 GROUP BY o.id, c.company, c.last_name ORDER BY o.start_at DESC LIMIT 100`, [id])).rows;
    return a;
  });

  app.post("/api/articles", async (req) => {
    const d = Article.parse(req.body);
    const number = await nextNumber(pool, "article");
    return (await pool.query(
      `INSERT INTO articles (number, ${cols.join(",")}) VALUES ($1, ${params(cols)}) RETURNING *`,
      [number, ...val(d, cols)])).rows[0];
  });

  app.put("/api/articles/:id", async (req) => {
    const d = Article.parse(req.body);
    return (await pool.query(`UPDATE articles SET ${setList(cols)} WHERE id=$1 RETURNING *`, [idOf(req), ...val(d, cols)])).rows[0];
  });

  // Einzelgeräte
  app.post("/api/articles/:id/devices", async (req) => {
    const d = Device.parse(req.body);
    return (await pool.query(
      `INSERT INTO devices (article_id, ${deviceCols.join(",")}) VALUES ($1, ${params(deviceCols)}) RETURNING *`,
      [idOf(req), ...val(d, deviceCols)])).rows[0];
  });
  app.put("/api/devices/:id", async (req) => {
    const d = Device.parse(req.body);
    return (await pool.query(`UPDATE devices SET ${setList(deviceCols)} WHERE id=$1 RETURNING *`, [idOf(req), ...val(d, deviceCols)])).rows[0];
  });

  // Materialliste (festes Zubehör, optionale Artikel, Alternativen) komplett ersetzen
  app.put("/api/articles/:id/components", async (req) => {
    const articleId = idOf(req);
    const list = z.array(Component).parse(req.body);
    if (list.some((k) => k.component_id === articleId)) throw httpError(400, "Ein Artikel kann nicht sein eigenes Material sein");
    if (new Set(list.map((k) => k.component_id)).size !== list.length) throw httpError(400, "Jeder Artikel darf nur einmal in der Materialliste stehen");
    return tx(async (c) => {
      // Zirkelbezug verhindern: kein Material darf (auch verschachtelt) diesen Artikel enthalten
      const loop = (await c.query(
        `WITH RECURSIVE sub(id) AS (
           SELECT unnest($2::int[])
           UNION SELECT ac.component_id FROM article_components ac JOIN sub ON ac.article_id=sub.id)
         SELECT 1 FROM sub WHERE id=$1 LIMIT 1`, [articleId, list.map((k) => k.component_id)])).rowCount;
      if (loop) throw httpError(400, "Zirkelbezug: ein Material enthält diesen Artikel bereits als Bundle-Bestandteil");
      await c.query(`DELETE FROM article_components WHERE article_id=$1`, [articleId]);
      let sort = 1;
      for (const k of list)
        await c.query(
          `INSERT INTO article_components (article_id, component_id, quantity, kind, sort, preselected, no_print, in_case, note)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [articleId, k.component_id, k.quantity, k.kind, sort++, k.preselected, k.no_print, k.in_case, k.note ?? null]);
      return { ok: true };
    });
  });

  // Lieferanten eines Artikels komplett ersetzen
  app.put("/api/articles/:id/suppliers", async (req) => {
    const articleId = idOf(req);
    const list = z.array(z.object({
      supplier_id: z.number().int(), supplier_number: z.string().nullish(), purchase_price: z.number().int().nullish(), preferred: z.boolean().default(false),
    })).parse(req.body);
    return tx(async (c) => {
      await c.query(`DELETE FROM article_suppliers WHERE article_id=$1`, [articleId]);
      for (const s of list)
        await c.query(`INSERT INTO article_suppliers VALUES ($1,$2,$3,$4,$5)`, [articleId, s.supplier_id, s.supplier_number ?? null, s.purchase_price ?? null, s.preferred]);
      return { ok: true };
    });
  });

  // Faktorenstaffeln (Berechnungsfaktor je Miettage)
  app.get("/api/factor-tables", async () =>
    (await pool.query(
      `SELECT t.id, t.name, coalesce(json_agg(json_build_object('days', r.days, 'factor_milli', r.factor_milli) ORDER BY r.days)
              FILTER (WHERE r.days IS NOT NULL), '[]') AS rows
       FROM factor_tables t LEFT JOIN factor_table_rows r ON r.table_id=t.id GROUP BY t.id ORDER BY t.name`)).rows);
  app.put("/api/factor-tables/:id", async (req) => {
    const id = idOf(req);
    const rows = z.array(z.object({ days: z.number().int().min(1), factor_milli: z.number().int().min(0) })).parse(req.body);
    return tx(async (c) => {
      await c.query(`DELETE FROM factor_table_rows WHERE table_id=$1`, [id]);
      for (const r of rows) await c.query(`INSERT INTO factor_table_rows VALUES ($1,$2,$3)`, [id, r.days, r.factor_milli]);
      return { ok: true };
    });
  });
  app.post("/api/factor-tables", async (req) => {
    const d = z.object({ name: z.string().min(1) }).parse(req.body);
    return (await pool.query(`INSERT INTO factor_tables (name) VALUES ($1) RETURNING *`, [d.name])).rows[0];
  });

  // Warengruppen
  app.get("/api/categories", async () => (await pool.query(`SELECT * FROM categories ORDER BY name`)).rows);
  app.post("/api/categories", async (req) => {
    const d = z.object({ name: z.string().min(1), parent_id: z.number().int().nullish() }).parse(req.body);
    return (await pool.query(`INSERT INTO categories (name, parent_id) VALUES ($1,$2) RETURNING *`, [d.name, d.parent_id ?? null])).rows[0];
  });

  // QR-Code als SVG (für Etiketten): Artikel oder Einzelgerät
  app.get("/api/qr/:type/:id.svg", async (req, reply) => {
    const { type, id } = req.params as { type: string; id: string };
    const table = type === "device" ? "devices" : type === "article" ? "articles" : null;
    if (!table) return reply.code(400).send({ error: "Typ muss article oder device sein" });
    const row = (await pool.query(`SELECT qr_token FROM ${table} WHERE id=$1`, [Number(id)])).rows[0];
    if (!row) return reply.code(404).send({ error: "Nicht gefunden" });
    const svg = await QRCode.toString(qrPayload(type === "device" ? "d" : "a", row.qr_token), { type: "svg", margin: 1 });
    return reply.type("image/svg+xml").send(svg);
  });

  // Gescannten QR-Inhalt auflösen
  app.get("/api/scan/:payload", async (req, reply) => {
    const m = /^MW:([ad]):([0-9a-f-]{36})$/i.exec((req.params as { payload: string }).payload);
    if (!m) return reply.code(400).send({ error: "Unbekannter QR-Code" });
    if (m[1] === "d") {
      const r = (await pool.query(
        `SELECT d.*, a.name AS article_name, a.number AS article_number
         FROM devices d JOIN articles a ON a.id=d.article_id WHERE d.qr_token=$1`, [m[2]])).rows[0];
      return r ? { type: "device", ...r } : reply.code(404).send({ error: "Gerät nicht gefunden" });
    }
    const r = (await pool.query(`SELECT * FROM articles WHERE qr_token=$1`, [m[2]])).rows[0];
    return r ? { type: "article", ...r } : reply.code(404).send({ error: "Artikel nicht gefunden" });
  });
}
