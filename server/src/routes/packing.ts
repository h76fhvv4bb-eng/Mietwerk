import type { FastifyInstance } from "fastify";
import type { PoolClient } from "pg";
import { z } from "zod";
import { pool, nextNumber, tx } from "../db/pool.js";
import { logOrder } from "./orders.js";

const httpError = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });

/** Soll/Ist je Artikel eines Packscheins (Soll aus dem Auftrag, Out/In aus Lagerbewegungen). */
async function packingSummary(c: PoolClient | typeof pool, noteId: number) {
  return (await c.query(
    `WITH note AS (SELECT * FROM packing_notes WHERE id=$1),
     soll AS (SELECT oi.article_id, sum(oi.quantity)::int AS qty FROM order_items oi, note
              WHERE oi.order_id=note.order_id AND oi.article_id IS NOT NULL GROUP BY oi.article_id),
     moves AS (SELECT article_id,
                 coalesce(sum(quantity) FILTER (WHERE direction='out'),0)::int AS qty_out,
                 coalesce(sum(quantity) FILTER (WHERE direction='in'),0)::int AS qty_in
               FROM stock_movements WHERE packing_note_id=$1 GROUP BY article_id)
     SELECT a.id AS article_id, a.number, a.name, a.tracking, coalesce(s.qty,0) AS soll,
            coalesce(m.qty_out,0) AS out, coalesce(m.qty_in,0) AS "in"
     FROM articles a JOIN (SELECT article_id FROM soll UNION SELECT article_id FROM moves) x ON x.article_id=a.id
     LEFT JOIN soll s ON s.article_id=a.id LEFT JOIN moves m ON m.article_id=a.id
     WHERE a.kind <> 'service' AND a.bundle_type <> 'virtual'
     ORDER BY a.name`, [noteId])).rows;
}

/** Geräte, die über diesen Packschein draussen sind (letzte Bewegung = out). */
async function devicesOut(c: PoolClient | typeof pool, noteId: number) {
  return (await c.query(
    `SELECT DISTINCT ON (sm.device_id) sm.device_id, sm.direction, d.inventory_no, d.serial_number, a.name
     FROM stock_movements sm JOIN devices d ON d.id=sm.device_id JOIN articles a ON a.id=d.article_id
     WHERE sm.packing_note_id=$1 ORDER BY sm.device_id, sm.id DESC`, [noteId])).rows.filter((r) => r.direction === "out");
}

/** Code aus Scan auflösen: QR (MW:d:/MW:a:), Inventarnummer oder Seriennummer. */
async function resolveCode(c: PoolClient, code: string) {
  const m = /^MW:([ad]):([0-9a-f-]{36})$/i.exec(code.trim());
  if (m?.[1] === "d") return { device: (await c.query(`SELECT * FROM devices WHERE qr_token=$1 FOR UPDATE`, [m[2]])).rows[0] };
  if (m?.[1] === "a") return { article: (await c.query(`SELECT * FROM articles WHERE qr_token=$1`, [m[2]])).rows[0] };
  const dev = (await c.query(
    `SELECT * FROM devices WHERE inventory_no=$1 OR serial_number=$1 LIMIT 1 FOR UPDATE`, [code.trim()])).rows[0];
  if (dev) return { device: dev };
  return { article: (await c.query(`SELECT * FROM articles WHERE number=$1`, [code.trim()])).rows[0] };
}

export async function packingRoutes(app: FastifyInstance) {
  app.get("/api/packing-notes", async (req) => {
    const { order_id } = req.query as { order_id?: string };
    return (await pool.query(
      `SELECT p.*, o.number AS order_number, o.title, o.start_at, o.end_at, coalesce(c.company, c.last_name) AS customer_name
       FROM packing_notes p JOIN orders o ON o.id=p.order_id JOIN customers c ON c.id=o.customer_id
       WHERE ($1::int IS NULL OR p.order_id=$1) ORDER BY o.dispo_start DESC LIMIT 500`,
      [order_id ? Number(order_id) : null])).rows;
  });

  app.post("/api/orders/:id/packing-notes", async (req) => {
    const orderId = Number((req.params as { id: string }).id);
    return tx(async (c) => {
      const o = (await c.query(`SELECT * FROM orders WHERE id=$1`, [orderId])).rows[0];
      if (!o) throw httpError(404, "Auftrag nicht gefunden");
      if (o.status === "quote") throw httpError(409, "Bitte zuerst die Offerte bestätigen");
      const number = await nextNumber(c, "packing_note");
      const p = (await c.query(
        `INSERT INTO packing_notes (number, order_id, pack_date) VALUES ($1,$2,$3) RETURNING *`,
        [number, orderId, o.dispo_start])).rows[0];
      await logOrder(c, orderId, req.session?.user_id, "packschein", `Packschein ${number} erstellt`);
      return p;
    });
  });

  app.get("/api/packing-notes/:id", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const p = (await pool.query(
      `SELECT p.*, o.number AS order_number, o.title, o.venue, o.delivery_address, o.start_at, o.end_at, o.dispo_start, o.dispo_end,
              coalesce(c.company, c.last_name) AS customer_name
       FROM packing_notes p JOIN orders o ON o.id=p.order_id JOIN customers c ON c.id=o.customer_id WHERE p.id=$1`, [id])).rows[0];
    if (!p) return reply.code(404).send({ error: "Packschein nicht gefunden" });
    p.lines = await packingSummary(pool, id);
    p.devices_out = await devicesOut(pool, id);
    return p;
  });

  // Check-Out / Check-In per Scan oder Eingabe
  app.post("/api/packing-notes/:id/scan", async (req) => {
    const noteId = Number((req.params as { id: string }).id);
    const d = z.object({ code: z.string().min(1), direction: z.enum(["out", "in"]), quantity: z.number().int().min(1).default(1) }).parse(req.body);
    return tx(async (c) => {
      const note = (await c.query(`SELECT * FROM packing_notes WHERE id=$1 FOR UPDATE`, [noteId])).rows[0];
      if (!note) throw httpError(404, "Packschein nicht gefunden");
      const { device, article } = await resolveCode(c, d.code);
      let articleId: number, qty = d.quantity, label: string;

      if (device) {
        qty = 1;
        articleId = device.article_id;
        const art = (await c.query(`SELECT name FROM articles WHERE id=$1`, [articleId])).rows[0];
        label = `${art.name} (${device.inventory_no ?? device.serial_number ?? device.id})`;
        if (d.direction === "out" && device.status !== "available")
          throw httpError(409, `${label} ist nicht im Lager (Status: ${device.status})`);
        if (d.direction === "in") {
          const last = (await c.query(
            `SELECT packing_note_id, direction FROM stock_movements WHERE device_id=$1 ORDER BY id DESC LIMIT 1`, [device.id])).rows[0];
          if (!last || last.direction !== "out") throw httpError(409, `${label} ist nicht ausgebucht`);
          if (last.packing_note_id !== noteId) throw httpError(409, `${label} gehört zu einem anderen Packschein`);
        }
        await c.query(`UPDATE devices SET status=$2 WHERE id=$1`, [device.id, d.direction === "out" ? "out" : "available"]);
      } else if (article) {
        if (article.tracking === "serial") throw httpError(400, `${article.name} wird mit Einzelgeräten geführt: bitte Geräte-Etikett scannen`);
        articleId = article.id;
        label = `${qty} × ${article.name}`;
      } else {
        throw httpError(404, `Code „${d.code}“ nicht gefunden`);
      }

      await c.query(
        `INSERT INTO stock_movements (order_id, packing_note_id, device_id, article_id, quantity, direction) VALUES ($1,$2,$3,$4,$5,$6)`,
        [note.order_id, noteId, device?.id ?? null, articleId, qty, d.direction]);

      // Status von Packschein und Auftrag nachführen
      const lines = await packingSummary(c, noteId);
      const anyOut = lines.some((l) => l.out > 0);
      const allBack = anyOut && lines.every((l) => l.in >= l.out);
      const status = allBack ? "returned" : anyOut ? "out" : "open";
      await c.query(`UPDATE packing_notes SET status=$2 WHERE id=$1`, [noteId, status]);
      if (status === "out") await c.query(`UPDATE orders SET status='out' WHERE id=$1 AND status='confirmed'`, [note.order_id]);
      if (status === "returned") await c.query(`UPDATE orders SET status='returned' WHERE id=$1 AND status='out'`, [note.order_id]);
      const line = lines.find((l) => l.article_id === articleId);
      return { ok: true, label, direction: d.direction, line, over: d.direction === "out" && line && line.out > line.soll };
    });
  });

  // Rückkehrerliste: Material, das nach Ende des Dispozeitraums noch draussen ist
  app.get("/api/returns/overdue", async () =>
    (await pool.query(
      `WITH last AS (
         SELECT DISTINCT ON (device_id) * FROM stock_movements WHERE device_id IS NOT NULL ORDER BY device_id, id DESC),
       bulk AS (
         SELECT packing_note_id, article_id, sum(CASE WHEN direction='out' THEN quantity ELSE -quantity END)::int AS open
         FROM stock_movements WHERE device_id IS NULL GROUP BY packing_note_id, article_id)
       SELECT o.id AS order_id, o.number AS order_number, o.title, o.dispo_end, coalesce(c.company, c.last_name) AS customer_name,
              p.id AS packing_note_id, p.number AS packing_note_number, a.name, d.inventory_no, 1 AS open
       FROM last l JOIN devices d ON d.id=l.device_id JOIN articles a ON a.id=d.article_id
       JOIN orders o ON o.id=l.order_id JOIN customers c ON c.id=o.customer_id LEFT JOIN packing_notes p ON p.id=l.packing_note_id
       WHERE l.direction='out' AND o.dispo_end < now()
       UNION ALL
       SELECT o.id, o.number, o.title, o.dispo_end, coalesce(c.company, c.last_name), p.id, p.number, a.name, NULL, b.open
       FROM bulk b JOIN packing_notes p ON p.id=b.packing_note_id JOIN orders o ON o.id=p.order_id
       JOIN customers c ON c.id=o.customer_id JOIN articles a ON a.id=b.article_id
       WHERE b.open > 0 AND o.dispo_end < now()
       ORDER BY dispo_end`)).rows);
}
