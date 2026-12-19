import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool, nextNumber, tx } from "../db/pool.js";

const Customer = z.object({
  company: z.string().nullish(),
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  street: z.string().nullish(),
  zip: z.string().nullish(),
  city: z.string().nullish(),
  country: z.string().length(2).default("CH"),
  email: z.string().nullish(),
  phone: z.string().nullish(),
  vat_number: z.string().nullish(),
  payment_days: z.number().int().min(0).default(30),
  discount_bp: z.number().int().min(0).max(10000).default(0),
  billing_mode: z.enum(["per_order", "monthly"]).default("per_order"),
  notes: z.string().nullish(),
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
const baCols = Object.keys(BillingAddress.shape);

export async function customerRoutes(app: FastifyInstance) {
  app.get("/api/customers", async (req) => {
    const q = (req.query as { q?: string }).q ?? "";
    const { rows } = await pool.query(
      `SELECT * FROM customers
       WHERE $1 = '' OR number ILIKE '%'||$1||'%' OR company ILIKE '%'||$1||'%'
          OR last_name ILIKE '%'||$1||'%' OR city ILIKE '%'||$1||'%'
       ORDER BY coalesce(company, last_name) LIMIT 200`,
      [q],
    );
    return rows;
  });

  app.get("/api/customers/:id", async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const c = (await pool.query(`SELECT * FROM customers WHERE id=$1`, [id])).rows[0];
    if (!c) return reply.code(404).send({ error: "Kunde nicht gefunden" });
    c.contacts = (await pool.query(`SELECT * FROM contacts WHERE customer_id=$1 ORDER BY last_name`, [id])).rows;
    c.billing_addresses = (await pool.query(
      `SELECT * FROM billing_addresses WHERE customer_id=$1 ORDER BY is_default DESC, label`, [id])).rows;
    return c;
  });

  app.post("/api/customers", async (req) => {
    const d = Customer.parse(req.body);
    const number = await nextNumber(pool, "customer");
    const { rows } = await pool.query(
      `INSERT INTO customers (number, ${cols.join(",")}) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(",")}) RETURNING *`,
      [number, ...cols.map((k) => (d as Record<string, unknown>)[k] ?? null)],
    );
    return rows[0];
  });

  app.put("/api/customers/:id", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const d = Customer.parse(req.body);
    const { rows } = await pool.query(
      `UPDATE customers SET ${cols.map((k, i) => `${k}=$${i + 2}`).join(",")} WHERE id=$1 RETURNING *`,
      [id, ...cols.map((k) => (d as Record<string, unknown>)[k] ?? null)],
    );
    return rows[0];
  });

  // Separate Rechnungsadressen
  app.post("/api/customers/:id/billing-addresses", async (req) => {
    const customerId = Number((req.params as { id: string }).id);
    const d = BillingAddress.parse(req.body);
    return tx(async (c) => {
      if (d.is_default) await c.query(`UPDATE billing_addresses SET is_default=false WHERE customer_id=$1`, [customerId]);
      const { rows } = await c.query(
        `INSERT INTO billing_addresses (customer_id, ${baCols.join(",")})
         VALUES ($1, ${baCols.map((_, i) => `$${i + 2}`).join(",")}) RETURNING *`,
        [customerId, ...baCols.map((k) => (d as Record<string, unknown>)[k] ?? null)],
      );
      return rows[0];
    });
  });

  app.put("/api/billing-addresses/:id", async (req) => {
    const id = Number((req.params as { id: string }).id);
    const d = BillingAddress.parse(req.body);
    return tx(async (c) => {
      if (d.is_default) {
        await c.query(
          `UPDATE billing_addresses SET is_default=false
           WHERE customer_id=(SELECT customer_id FROM billing_addresses WHERE id=$1)`, [id]);
      }
      const { rows } = await c.query(
        `UPDATE billing_addresses SET ${baCols.map((k, i) => `${k}=$${i + 2}`).join(",")} WHERE id=$1 RETURNING *`,
        [id, ...baCols.map((k) => (d as Record<string, unknown>)[k] ?? null)],
      );
      return rows[0];
    });
  });

  app.delete("/api/billing-addresses/:id", async (req) => {
    await pool.query(`DELETE FROM billing_addresses WHERE id=$1`, [Number((req.params as { id: string }).id)]);
    return { ok: true };
  });
}
