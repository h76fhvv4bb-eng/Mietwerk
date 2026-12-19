import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool } from "../db/pool.js";

const Range = z.object({ from: z.string(), to: z.string() });

export async function statsRoutes(app: FastifyInstance) {
  // Artikel-Umsatz (netto, aus ausgestellten Rechnungen)
  app.get("/api/stats/articles", async (req) => {
    const { from, to } = Range.parse(req.query);
    return (await pool.query(
      `SELECT a.id, a.number, a.name, count(DISTINCT ii.order_id)::int AS orders, sum(CASE WHEN i.kind='credit_note' THEN -ii.quantity ELSE ii.quantity END)::int AS quantity,
              sum(CASE WHEN i.kind='credit_note' THEN -ii.line_net ELSE ii.line_net END)::int AS revenue
       FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id JOIN articles a ON a.id=ii.article_id
       WHERE i.status IN ('issued','paid','cancelled') AND i.invoice_date BETWEEN $1 AND $2
       GROUP BY a.id ORDER BY revenue DESC`, [from, to])).rows;
  });

  // Kunden-Umsatz
  app.get("/api/stats/customers", async (req) => {
    const { from, to } = Range.parse(req.query);
    return (await pool.query(
      `SELECT c.id, c.number, coalesce(c.company, c.last_name) AS name, count(*)::int AS invoices,
              sum(CASE WHEN i.kind='credit_note' THEN -i.total_net ELSE i.total_net END)::int AS revenue
       FROM invoices i JOIN customers c ON c.id=i.customer_id
       WHERE i.status IN ('issued','paid','cancelled') AND i.invoice_date BETWEEN $1 AND $2
       GROUP BY c.id ORDER BY revenue DESC`, [from, to])).rows;
  });

  // Faktura-Umsatz pro Monat
  app.get("/api/stats/monthly", async (req) => {
    const { from, to } = Range.parse(req.query);
    return (await pool.query(
      `SELECT to_char(i.invoice_date, 'YYYY-MM') AS month,
              sum(CASE WHEN i.kind='credit_note' THEN -i.total_net ELSE i.total_net END)::int AS revenue,
              count(*)::int AS invoices
       FROM invoices i WHERE i.status IN ('issued','paid','cancelled') AND i.invoice_date BETWEEN $1 AND $2
       GROUP BY 1 ORDER BY 1`, [from, to])).rows;
  });
}
