import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import { pool, nextNumber, tx } from "../db/pool.js";
import { lineNet, totals, monthRange } from "../billing.js";
import { logOrder } from "./orders.js";

/** Effektiver Rechnungsempfänger eines Auftrags: Auftrag > Standard des Kunden > Kunde selbst */
export const recipientSql = `coalesce(o.invoice_recipient_id, c.invoice_recipient_id, c.id)`;

const nameOf = (c: { company?: string | null; first_name?: string | null; last_name?: string | null }) =>
  c.company || [c.first_name, c.last_name].filter(Boolean).join(" ");

/**
 * Erstellt eine Rechnung über einen oder mehrere Aufträge. Alle Aufträge müssen an denselben
 * Rechnungsempfänger gehen; die Aufträge dürfen von verschiedenen Kunden stammen.
 */
async function createInvoice(
  c: pg.PoolClient,
  kind: "single" | "collective" | "monthly",
  orderIds: number[],
  opts: { recipient_id?: number | null; period?: { from: string; to: string } } = {},
) {
  if (orderIds.length === 0) throw Object.assign(new Error("Keine abrechenbaren Aufträge gefunden"), { statusCode: 400 });
  const orders = (await c.query(
    `SELECT o.*, ${recipientSql} AS recipient_id, c.company AS c_company, c.first_name AS c_first_name, c.last_name AS c_last_name
     FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.id = ANY($1) ORDER BY o.start_at FOR UPDATE OF o`, [orderIds])).rows;
  if (orders.length !== orderIds.length) throw Object.assign(new Error("Auftrag nicht gefunden"), { statusCode: 404 });
  const recipientId: number = opts.recipient_id ?? orders[0].recipient_id;
  if (!opts.recipient_id && new Set(orders.map((o) => o.recipient_id)).size > 1)
    throw Object.assign(new Error("Die Aufträge haben verschiedene Rechnungsadressen"), { statusCode: 400 });
  if (new Set(orders.map((o) => o.mandant_id)).size > 1)
    throw Object.assign(new Error("Die Aufträge gehören zu verschiedenen Mandanten"), { statusCode: 400 });
  const already = (await c.query(
    `SELECT io.order_id FROM invoice_orders io JOIN invoices i ON i.id=io.invoice_id
     WHERE io.order_id = ANY($1) AND i.status <> 'cancelled' AND i.kind <> 'credit_note'`, [orderIds])).rows;
  if (already.length) throw Object.assign(new Error("Mindestens ein Auftrag ist bereits abgerechnet"), { statusCode: 409 });

  const r = (await c.query(`SELECT * FROM customers WHERE id=$1`, [recipientId])).rows[0];
  if (!r) throw Object.assign(new Error("Rechnungsadresse nicht gefunden"), { statusCode: 404 });
  // Leistungsempfänger, falls nicht identisch mit dem Rechnungsempfänger
  const forCustomers = [...new Set(orders.filter((o) => o.customer_id !== recipientId)
    .map((o) => nameOf({ company: o.c_company, first_name: o.c_first_name, last_name: o.c_last_name })))];
  const person = [r.first_name, r.last_name].filter(Boolean).join(" ");
  const snapshot = {
    company: r.company || person, attention: r.attention ?? (r.company ? person || null : null), address_extra: r.address_extra,
    street: r.street, zip: r.zip, city: r.city, country: r.country, reference: r.invoice_reference, email: r.invoice_email ?? r.email,
    for_customers: forCustomers,
  };
  const number = await nextNumber(c, "invoice");
  const inv = (await c.query(
    `INSERT INTO invoices (number, kind, customer_id, billing_address_id, address_snapshot, period_from, period_to, due_date, mandant_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7, current_date + $8::int, $9) RETURNING *`,
    [number, kind, r.id, null, snapshot, opts.period?.from ?? null, opts.period?.to ?? null, r.payment_days,
     orders[0].mandant_id])).rows[0];

  const all: Parameters<typeof totals>[0] = [];
  let pos = 1;
  for (const o of orders) {
    await c.query(`INSERT INTO invoice_orders VALUES ($1,$2)`, [inv.id, o.id]);
    const items = (await c.query(`SELECT * FROM order_items WHERE order_id=$1 AND NOT is_component AND item_type IN ('rental','sale','service','transport') ORDER BY position`, [o.id])).rows;
    for (const it of items) {
      // Auftragsrabatt wird in den Positionsrabatt eingerechnet
      const header = it.item_type === "rental" ? o.discount_bp : it.item_type === "sale" ? o.sale_discount_bp : 0;
      const discount = 10000 - Math.round(((10000 - it.discount_bp) * (10000 - header)) / 10000);
      const line = { ...it, discount_bp: discount };
      await c.query(
        `INSERT INTO invoice_items (invoice_id, order_id, position, text, quantity, unit_price, billed_days_milli, discount_bp, vat_rate_bp, line_net, article_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [inv.id, o.id, pos++, it.text, it.quantity, it.unit_price, it.billed_days_milli, discount, it.vat_rate_bp, lineNet(line), it.article_id]);
      all.push(line);
    }
    await c.query(`UPDATE orders SET status='invoiced' WHERE id=$1`, [o.id]);
    await logOrder(c, o.id, null, "rechnung", `${{ single: "Rechnung", collective: "Sammelrechnung", monthly: "Monatsrechnung" }[kind]} ${number} erstellt`);
  }
  const t = totals(all);
  return (await c.query(
    `UPDATE invoices SET total_net=$2, total_vat=$3, total_gross=$4 WHERE id=$1 RETURNING *`,
    [inv.id, t.net, t.vat, t.gross])).rows[0];
}

export async function invoiceRoutes(app: FastifyInstance) {
  app.get("/api/invoices", async (req) =>
    (await pool.query(
      `SELECT i.*, coalesce(c.company, c.last_name) AS customer_name,
              (SELECT array_agg(o.number) FROM invoice_orders io JOIN orders o ON o.id=io.order_id WHERE io.invoice_id=i.id) AS order_numbers
       FROM invoices i JOIN customers c ON c.id=i.customer_id WHERE i.mandant_id=$1 ORDER BY i.id DESC LIMIT 500`, [req.session!.mandant_id])).rows);

  app.get("/api/invoices/:id", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const inv = (await pool.query(`SELECT * FROM invoices WHERE id=$1`, [id])).rows[0];
    if (!inv) return reply.code(404).send({ error: "Rechnung nicht gefunden" });
    inv.items = (await pool.query(`SELECT ii.*, o.number AS order_number, o.title AS order_title FROM invoice_items ii LEFT JOIN orders o ON o.id=ii.order_id WHERE ii.invoice_id=$1 ORDER BY ii.position`, [id])).rows;
    return inv;
  });

  // Rechnung ausstellen (Entwurf -> offen), Adresse ist bereits eingefroren
  app.post("/api/invoices/:id/issue", async (req) => {
    const id = Number((req.params as { id: string }).id);
    return (await pool.query(`UPDATE invoices SET status='issued' WHERE id=$1 AND status='draft' RETURNING *`, [id])).rows[0]
      ?? Promise.reject(Object.assign(new Error("Nur Entwürfe können ausgestellt werden"), { statusCode: 409 }));
  });

  // Zahlungseingang verbuchen
  app.post("/api/invoices/:id/payments", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const d = z.object({ amount: z.number().int().min(1), paid_on: z.string(), note: z.string().nullish() }).parse(req.body);
    return tx(async (c) => {
      await c.query(`INSERT INTO payments (invoice_id, amount, paid_on, note) VALUES ($1,$2,$3,$4)`, [id, d.amount, d.paid_on, d.note ?? null]);
      return (await c.query(
        `UPDATE invoices SET status = CASE WHEN (SELECT sum(amount) FROM payments WHERE invoice_id=$1) >= total_gross THEN 'paid' ELSE status END
         WHERE id=$1 RETURNING *`, [id])).rows[0];
    });
  });

  // Storno-Gutschrift: Rechnung vollständig gutschreiben, Aufträge wieder abrechenbar machen
  app.post("/api/invoices/:id/credit-note", async (req) => {
    const id = Number((req.params as { id: string }).id);
    return tx(async (c) => {
      const inv = (await c.query(`SELECT * FROM invoices WHERE id=$1 FOR UPDATE`, [id])).rows[0];
      if (!inv) throw Object.assign(new Error("Rechnung nicht gefunden"), { statusCode: 404 });
      if (inv.kind === "credit_note" || inv.status === "cancelled")
        throw Object.assign(new Error("Diese Rechnung kann nicht storniert werden"), { statusCode: 409 });
      const number = await nextNumber(c, "invoice");
      const cn = (await c.query(
        `INSERT INTO invoices (number, kind, status, customer_id, billing_address_id, address_snapshot, period_from, period_to,
                               due_date, credited_invoice_id, total_net, total_vat, total_gross, mandant_id)
         SELECT $2, 'credit_note', 'issued', customer_id, billing_address_id, address_snapshot, period_from, period_to,
                current_date, id, total_net, total_vat, total_gross, mandant_id FROM invoices WHERE id=$1 RETURNING *`, [id, number])).rows[0];
      await c.query(
        `INSERT INTO invoice_items (invoice_id, order_id, position, text, quantity, unit_price, billed_days_milli, discount_bp, vat_rate_bp, line_net, article_id)
         SELECT $2, order_id, position, text, quantity, unit_price, billed_days_milli, discount_bp, vat_rate_bp, line_net, article_id
         FROM invoice_items WHERE invoice_id=$1`, [id, cn.id]);
      await c.query(`INSERT INTO invoice_orders SELECT $2, order_id FROM invoice_orders WHERE invoice_id=$1`, [id, cn.id]);
      await c.query(`UPDATE invoices SET status='cancelled' WHERE id=$1`, [id]);
      await c.query(
        `UPDATE orders SET status='returned' WHERE status='invoiced' AND id IN (SELECT order_id FROM invoice_orders WHERE invoice_id=$1)`, [id]);
      for (const r of (await c.query(`SELECT order_id FROM invoice_orders WHERE invoice_id=$1`, [id])).rows)
        await logOrder(c, r.order_id, req.session?.user_id, "rechnung", `Rechnung ${inv.number} storniert (Gutschrift ${number})`);
      return cn;
    });
  });

  // Mahn- und OP-Liste: ausgestellte, nicht voll bezahlte Rechnungen
  app.get("/api/invoices/open-items", async (req) =>
    (await pool.query(
      `SELECT i.id, i.number, i.kind, i.invoice_date, i.due_date, i.total_gross, coalesce(c.company, c.last_name) AS customer_name,
              coalesce((SELECT sum(amount) FROM payments p WHERE p.invoice_id=i.id),0)::int AS paid,
              greatest(current_date - i.due_date, 0) AS days_overdue
       FROM invoices i JOIN customers c ON c.id=i.customer_id
       WHERE i.status='issued' AND i.kind <> 'credit_note' AND i.mandant_id=$1 ORDER BY i.due_date`, [req.session!.mandant_id])).rows);

  // Einzelrechnung aus einem Auftrag
  app.post("/api/invoices/from-order/:orderId", async (req) => {
    const orderId = Number((req.params as { orderId: string }).orderId);
    return tx((c) => createInvoice(c, "single", [orderId]));
  });

  // Sammelrechnung über frei gewählte Aufträge eines Kunden
  app.post("/api/invoices/collective", async (req) => {
    const d = z.object({ order_ids: z.array(z.number().int()).min(1), recipient_id: z.number().int().nullish() }).parse(req.body);
    return tx((c) => createInvoice(c, "collective", d.order_ids, { recipient_id: d.recipient_id }));
  });

  // Vorschau: welche Aufträge würde die Monatsabrechnung umfassen?
  app.get("/api/invoices/monthly/preview", async (req) => {
    const { month, customer_id } = z.object({ month: z.string(), customer_id: z.coerce.number().int().optional() }).parse(req.query);
    const p = monthRange(month);
    return (await pool.query(monthlySql, [p.from, p.to, customer_id ?? null, req.session!.mandant_id])).rows;
  });

  // Monatsabrechnung: je Rechnungsempfänger (mit Abrechnungsart "monatlich" oder explizit gewählt) eine Rechnung
  app.post("/api/invoices/monthly", async (req) => {
    const d = z.object({ month: z.string(), customer_id: z.number().int().optional() }).parse(req.body);
    const p = monthRange(d.month);
    const rows = (await pool.query(monthlySql, [p.from, p.to, d.customer_id ?? null, req.session!.mandant_id])).rows;
    // eine Rechnung je Rechnungsempfänger (kann mehrere Kunden umfassen)
    const byCustomer = new Map<number, number[]>();
    for (const r of rows) byCustomer.set(r.recipient_id, [...(byCustomer.get(r.recipient_id) ?? []), r.id]);
    const created = [];
    for (const ids of byCustomer.values()) created.push(await tx((c) => createInvoice(c, "monthly", ids, { period: p })));
    return created;
  });
}

// Abrechenbar: Auftragsende im Monat, bestätigt/ausgegeben/zurück, noch nicht verrechnet.
// Ohne Filter: Kunden oder Rechnungsempfänger mit Abrechnungsart "monatlich".
// Mit Filter ($3): Aufträge dieses Kunden oder an diesen Rechnungsempfänger.
const monthlySql = `
  SELECT o.id, o.number, o.customer_id, o.title, o.start_at, o.end_at, ${recipientSql} AS recipient_id,
         coalesce(c.company, c.last_name) AS customer_name, coalesce(r.company, r.last_name) AS recipient_name
  FROM orders o JOIN customers c ON c.id=o.customer_id JOIN customers r ON r.id=${recipientSql}
  WHERE o.status IN ('confirmed','out','returned') AND o.mandant_id=$4
    AND o.end_at::date BETWEEN $1::date AND $2::date
    AND (($3::int IS NULL AND (c.billing_mode='monthly' OR r.billing_mode='monthly')) OR o.customer_id=$3 OR r.id=$3)
    AND NOT EXISTS (SELECT 1 FROM invoice_orders io JOIN invoices i ON i.id=io.invoice_id
                    WHERE io.order_id=o.id AND i.status<>'cancelled' AND i.kind<>'credit_note')
  ORDER BY r.id, o.end_at`;
