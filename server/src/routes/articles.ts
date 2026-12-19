import type { FastifyInstance } from "fastify";
import QRCode from "qrcode";
import { z } from "zod";
import { pool, nextNumber } from "../db/pool.js";

const Article = z.object({
  name: z.string().min(1),
  category_id: z.number().int().nullish(),
  kind: z.enum(["rental", "sale", "service"]).default("rental"),
  tracking: z.enum(["serial", "bulk"]).default("serial"),
  bulk_quantity: z.number().int().min(0).default(0),
  day_price: z.number().int().min(0).default(0),
  sale_price: z.number().int().min(0).default(0),
  vat_rate_bp: z.number().int().default(810),
  replacement_value: z.number().int().nullish(),
  weight_g: z.number().int().nullish(),
  description: z.string().nullish(),
  active: z.boolean().default(true),
});
const cols = Object.keys(Article.shape);

const Device = z.object({
  serial_number: z.string().nullish(),
  inventory_no: z.string().nullish(),
  status: z.enum(["available", "out", "repair", "lost", "retired"]).default("available"),
  purchase_date: z.string().nullish(),
  notes: z.string().nullish(),
});

/** Inhalt eines QR-Codes: kurze, eindeutige URL-Form, die die App beim Scannen auflöst. */
const qrPayload = (type: "a" | "d", token: string) => `MW:${type}:${token}`;

export async function articleRoutes(app: FastifyInstance) {
  app.get("/api/articles", async (req) => {
    const q = (req.query as { q?: string }).q ?? "";
    const { rows } = await pool.query(
      `SELECT a.*, c.name AS category,
              (SELECT count(*) FROM devices d WHERE d.article_id=a.id AND d.status NOT IN ('retired','lost'))::int AS device_count
       FROM articles a LEFT JOIN categories c ON c.id=a.category_id
       WHERE $1 = '' OR a.number ILIKE '%'||$1||'%' OR a.name ILIKE '%'||$1||'%'
       ORDER BY a.name LIMIT 500`, [q]);
    return rows;
  });

  app.get("/api/articles/:id", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const a = (await pool.query(`SELECT * FROM articles WHERE id=$1`, [id])).rows[0];
    if (!a) return reply.code(404).send({ error: "Artikel nicht gefunden" });
    a.devices = (await pool.query(`SELECT * FROM devices WHERE article_id=$1 ORDER BY inventory_no`, [id])).rows;
    return a;
  });

  app.post("/api/articles", async (req) => {
    const d = Article.parse(req.body);
    const number = await nextNumber(pool, "article");
    const { rows } = await pool.query(
      `INSERT INTO articles (number, ${cols.join(",")}) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(",")}) RETURNING *`,
      [number, ...cols.map((k) => (d as Record<string, unknown>)[k] ?? null)]);
    return rows[0];
  });

  app.put("/api/articles/:id", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const d = Article.parse(req.body);
    const { rows } = await pool.query(
      `UPDATE articles SET ${cols.map((k, i) => `${k}=$${i + 2}`).join(",")} WHERE id=$1 RETURNING *`,
      [id, ...cols.map((k) => (d as Record<string, unknown>)[k] ?? null)]);
    return rows[0];
  });

  app.post("/api/articles/:id/devices", async (req) => {
    const articleId = Number((req.params as { id: string }).id);
    const d = Device.parse(req.body);
    const { rows } = await pool.query(
      `INSERT INTO devices (article_id, serial_number, inventory_no, status, purchase_date, notes)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [articleId, d.serial_number ?? null, d.inventory_no ?? null, d.status, d.purchase_date ?? null, d.notes ?? null]);
    return rows[0];
  });

  // QR-Code als SVG (für Etiketten) – Artikel oder Einzelgerät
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
