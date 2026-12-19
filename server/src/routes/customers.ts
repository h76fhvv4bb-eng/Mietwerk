import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool, nextNumber, tx } from "../db/pool.js";

const Customer = z.object({
  kind: z.enum(["customer", "prospect", "supplier", "location", "billing"]).default("customer"),
  matchcode: z.string().nullish(),
  salutation: z.string().nullish(),
  company: z.string().nullish(),
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  address_extra: z.string().nullish(),
  street: z.string().nullish(),
  zip: z.string().nullish(),
  city: z.string().nullish(),
  country: z.string().length(2).default("CH"),
  email: z.string().nullish(),
  phone: z.string().nullish(),
  mobile: z.string().nullish(),
  website: z.string().nullish(),
  vat_number: z.string().nullish(),
  payment_days: z.number().int().min(0).default(30),
  discount_bp: z.number().int().min(0).max(10000).default(0),
  billing_mode: z.enum(["per_order", "monthly"]).default("per_order"),
  dunning_enabled: z.boolean().default(true),
  active: z.boolean().default(true),
  notes: z.string().nullish(),
  attention: z.string().nullish(),
  invoice_reference: z.string().nullish(),
  invoice_email: z.string().nullish(),
  invoice_recipient_id: z.number().int().nullish(),
});

const Contact = z.object({
  salutation: z.string().nullish(),
  first_name: z.string().nullish(),
  last_name: z.string().min(1),
  department: z.string().nullish(),
  role: z.string().nullish(),
  email: z.string().nullish(),
  phone: z.string().nullish(),
  mobile: z.string().nullish(),
});

const BillingAddress = z.object({
  label: z.string().min(1),
  company: z.string().nullish(),
  attention: z.string().nullish(),
  street: z.string().nullish(),
  zip: z.string().nullish(),
  city: z.string().nullish(),
  country: z.string().length(2).default("CH"),
  email: z.string().nullish(),
  reference: z.string().nullish(),
  is_default: z.boolean().default(false),
});

const cols = Object.keys(Customer.shape);
const contactCols = Object.keys(Contact.shape);
const baCols = Object.keys(BillingAddress.shape);
const val = (d: object, keys: string[]) => keys.map((k) => (d as Record<string, unknown>)[k] ?? null);
const setList = (keys: string[]) => keys.map((k, i) => `${k}=$${i + 2}`).join(",");
const params = (keys: string[], offset = 2) => keys.map((_, i) => `$${i + offset}`).join(",");
const rangeFor = (kind: string) => (kind === "supplier" ? "supplier" : kind === "location" ? "location" : "customer");
const idOf = (req: { params: unknown }) => Number((req.params as { id: string }).id);

export async function customerRoutes(app: FastifyInstance) {
  app.get("/api/customers", async (req) => {
    const { q = "", kind } = req.query as { q?: string; kind?: string };
    return (await pool.query(
      `SELECT * FROM customers
       WHERE ($1 = '' OR number ILIKE '%'||$1||'%' OR company ILIKE '%'||$1||'%' OR matchcode ILIKE '%'||$1||'%'
              OR last_name ILIKE '%'||$1||'%' OR city ILIKE '%'||$1||'%')
         AND ($2::text IS NULL OR kind = ANY(string_to_array($2, ',')))
       ORDER BY coalesce(company, last_name) LIMIT 500`,
      [q, kind ?? null])).rows;
  });

  app.get("/api/customers/:id", async (req, reply) => {
    const id = idOf(req);
    const c = (await pool.query(`SELECT * FROM customers WHERE id=$1`, [id])).rows[0];
    if (!c) return reply.code(404).send({ error: "Adresse nicht gefunden" });
    c.contacts = (await pool.query(`SELECT * FROM contacts WHERE customer_id=$1 ORDER BY last_name`, [id])).rows;
    c.billing_addresses = (await pool.query(
      `SELECT * FROM billing_addresses WHERE customer_id=$1 ORDER BY is_default DESC, label`, [id])).rows;
    // Kunden, die diese Adresse als Rechnungsempfänger hinterlegt haben
    c.billed_for = (await pool.query(
      `SELECT id, number, company, first_name, last_name, city FROM customers WHERE invoice_recipient_id=$1 ORDER BY coalesce(company, last_name)`, [id])).rows;
    // Vorgänge: Offerten, Aufträge (auch als Location), Rechnungen
    c.orders = (await pool.query(
      `SELECT id, number, status, title, start_at, end_at FROM orders
       WHERE customer_id=$1 OR location_id=$1 ORDER BY start_at DESC LIMIT 200`, [id])).rows;
    c.invoices = (await pool.query(
      `SELECT i.id, i.number, i.kind, i.status, i.invoice_date, i.total_gross,
              coalesce((SELECT sum(amount) FROM payments p WHERE p.invoice_id=i.id),0)::int AS paid
       FROM invoices i WHERE customer_id=$1 ORDER BY i.id DESC LIMIT 200`, [id])).rows;
    return c;
  });

  app.post("/api/customers", async (req) => {
    const d = Customer.parse(req.body);
    const number = await nextNumber(pool, rangeFor(d.kind));
    return (await pool.query(
      `INSERT INTO customers (number, ${cols.join(",")}) VALUES ($1, ${params(cols)}) RETURNING *`,
      [number, ...val(d, cols)])).rows[0];
  });

  app.put("/api/customers/:id", async (req) => {
    const d = Customer.parse(req.body);
    return (await pool.query(`UPDATE customers SET ${setList(cols)} WHERE id=$1 RETURNING *`, [idOf(req), ...val(d, cols)])).rows[0];
  });

  // Ansprechpartner
  app.post("/api/customers/:id/contacts", async (req) => {
    const d = Contact.parse(req.body);
    return (await pool.query(
      `INSERT INTO contacts (customer_id, ${contactCols.join(",")}) VALUES ($1, ${params(contactCols)}) RETURNING *`,
      [idOf(req), ...val(d, contactCols)])).rows[0];
  });
  app.put("/api/contacts/:id", async (req) => {
    const d = Contact.parse(req.body);
    return (await pool.query(`UPDATE contacts SET ${setList(contactCols)} WHERE id=$1 RETURNING *`, [idOf(req), ...val(d, contactCols)])).rows[0];
  });
  app.delete("/api/contacts/:id", async (req) => {
    await pool.query(`DELETE FROM contacts WHERE id=$1`, [idOf(req)]);
    return { ok: true };
  });

  // Separate Rechnungsadressen
  app.post("/api/customers/:id/billing-addresses", async (req) => {
    const customerId = idOf(req);
    const d = BillingAddress.parse(req.body);
    return tx(async (c) => {
      if (d.is_default) await c.query(`UPDATE billing_addresses SET is_default=false WHERE customer_id=$1`, [customerId]);
      return (await c.query(
        `INSERT INTO billing_addresses (customer_id, ${baCols.join(",")}) VALUES ($1, ${params(baCols)}) RETURNING *`,
        [customerId, ...val(d, baCols)])).rows[0];
    });
  });

  app.put("/api/billing-addresses/:id", async (req) => {
    const id = idOf(req);
    const d = BillingAddress.parse(req.body);
    return tx(async (c) => {
      if (d.is_default) {
        await c.query(
          `UPDATE billing_addresses SET is_default=false
           WHERE customer_id=(SELECT customer_id FROM billing_addresses WHERE id=$1)`, [id]);
      }
      return (await c.query(`UPDATE billing_addresses SET ${setList(baCols)} WHERE id=$1 RETURNING *`, [id, ...val(d, baCols)])).rows[0];
    });
  });

  app.delete("/api/billing-addresses/:id", async (req) => {
    await pool.query(`DELETE FROM billing_addresses WHERE id=$1`, [idOf(req)]);
    return { ok: true };
  });
}
