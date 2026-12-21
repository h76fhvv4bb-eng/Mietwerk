import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool, nextNumber, tx } from "../db/pool.js";

const Customer = z.object({
  kind: z.enum(["customer", "prospect", "supplier", "location", "billing", "employee"]).default("customer"),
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
  is_person: z.boolean().default(false),
  title: z.string().nullish(),
  nickname: z.string().nullish(),
  address_extra2: z.string().nullish(),
  department: z.string().nullish(),
  region: z.string().nullish(),
  address_group: z.string().nullish(),
  language: z.enum(["de", "fr", "it", "en"]).default("de"),
  vip: z.boolean().default(false),
  birthday: z.string().nullish(),
  fax: z.string().nullish(),
  newsletter: z.boolean().default(false),
  credit_rating: z.enum(["ok", "check", "prepay", "blocked"]).default("ok"),
  credit_limit: z.number().int().min(0).nullish(),
  iban: z.string().nullish(),
  bank_name: z.string().nullish(),
  bic: z.string().nullish(),
  account_holder: z.string().nullish(),
  our_customer_no: z.string().nullish(),
  popup_info: z.string().nullish(),
  source: z.string().nullish(),
  location_category: z.string().nullish(),
  capacity: z.number().int().min(0).nullish(),
  access_info: z.string().nullish(),
  loading_info: z.string().nullish(),
  power_info: z.string().nullish(),
  rigging_info: z.string().nullish(),
  parking_info: z.string().nullish(),
  house_rules: z.string().nullish(),
  smoke_ban: z.boolean().default(false),
  venue_manager: z.string().nullish(),
  venue_manager_phone: z.string().nullish(),
});

const Comm = z.object({
  kind: z.enum(["phone", "mobile", "fax", "email", "web", "social", "other"]).default("phone"),
  label: z.string().nullish(),
  value: z.string().min(1),
});

const Activity = z.object({
  contact_id: z.number().int().nullish(),
  at: z.string().nullish(),
  kind: z.enum(["phone", "email", "visit", "remote", "letter", "note"]).default("phone"),
  duration_min: z.number().int().min(0).nullish(),
  subject: z.string().min(1),
  text: z.string().nullish(),
  follow_up: z.string().nullish(),
});

const Room = z.object({
  name: z.string().min(1),
  area_m2: z.number().nullish(),
  length_m: z.number().nullish(),
  width_m: z.number().nullish(),
  height_m: z.number().nullish(),
  capacity_seated: z.number().int().min(0).nullish(),
  capacity_standing: z.number().int().min(0).nullish(),
  power: z.string().nullish(),
  rigging: z.string().nullish(),
  notes: z.string().nullish(),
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
  title: z.string().nullish(),
  birthday: z.string().nullish(),
  notes: z.string().nullish(),
  is_primary: z.boolean().default(false),
  newsletter: z.boolean().default(false),
  active: z.boolean().default(true),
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
const actCols = Object.keys(Activity.shape);
const roomCols = Object.keys(Room.shape);
const rangeFor = (kind: string) =>
  kind === "supplier" ? "supplier" : kind === "location" ? "location" : kind === "employee" ? "employee" : "customer";
const idOf = (req: { params: unknown }) => Number((req.params as { id: string }).id);

export async function customerRoutes(app: FastifyInstance) {
  app.get("/api/customers", async (req) => {
    const { q = "", kind } = req.query as { q?: string; kind?: string };
    return (await pool.query(
      `SELECT * FROM customers
       WHERE ($1 = '' OR number ILIKE '%'||$1||'%' OR company ILIKE '%'||$1||'%' OR matchcode ILIKE '%'||$1||'%'
              OR last_name ILIKE '%'||$1||'%' OR first_name ILIKE '%'||$1||'%' OR city ILIKE '%'||$1||'%'
              OR address_group ILIKE '%'||$1||'%' OR email ILIKE '%'||$1||'%' OR phone ILIKE '%'||$1||'%')
         AND ($2::text IS NULL OR kind = ANY(string_to_array($2, ',')))
       ORDER BY coalesce(company, last_name) LIMIT 500`,
      [q, kind ?? null])).rows;
  });

  app.get("/api/customers/:id", async (req, reply) => {
    const id = idOf(req);
    const c = (await pool.query(`SELECT * FROM customers WHERE id=$1`, [id])).rows[0];
    if (!c) return reply.code(404).send({ error: "Adresse nicht gefunden" });
    c.contacts = (await pool.query(`SELECT * FROM contacts WHERE customer_id=$1 ORDER BY is_primary DESC, last_name`, [id])).rows;
    c.comm = (await pool.query(`SELECT * FROM address_comm WHERE customer_id=$1 ORDER BY id`, [id])).rows;
    c.activities = (await pool.query(
      `SELECT a.*, u.name AS user_name, trim(coalesce(k.first_name,'')||' '||k.last_name) AS contact_name
       FROM address_activities a LEFT JOIN users u ON u.id=a.user_id LEFT JOIN contacts k ON k.id=a.contact_id
       WHERE a.customer_id=$1 ORDER BY a.at DESC, a.id DESC LIMIT 300`, [id])).rows;
    c.rooms = (await pool.query(`SELECT * FROM location_rooms WHERE location_id=$1 ORDER BY position, id`, [id])).rows;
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

  // Weitere Kommunikationswege: Liste komplett ersetzen
  app.put("/api/customers/:id/comm", async (req) => {
    const customerId = idOf(req);
    const list = z.array(Comm).parse(req.body);
    return tx(async (c) => {
      await c.query(`DELETE FROM address_comm WHERE customer_id=$1`, [customerId]);
      for (const k of list)
        await c.query(`INSERT INTO address_comm (customer_id, kind, label, value) VALUES ($1,$2,$3,$4)`, [customerId, k.kind, k.label ?? null, k.value]);
      return { ok: true };
    });
  });

  // Kontakthistorie
  app.post("/api/customers/:id/activities", async (req) => {
    const d = Activity.parse(req.body);
    const at = d.at ?? new Date().toISOString();
    return (await pool.query(
      `INSERT INTO address_activities (customer_id, user_id, ${actCols.join(",")}) VALUES ($1, $2, ${params(actCols, 3)}) RETURNING *`,
      [idOf(req), req.session?.user_id ?? null, ...val({ ...d, at }, actCols)])).rows[0];
  });
  app.put("/api/activities/:id", async (req) => {
    const d = Activity.parse(req.body);
    return (await pool.query(`UPDATE address_activities SET ${setList(actCols)} WHERE id=$1 RETURNING *`,
      [idOf(req), ...val({ ...d, at: d.at ?? new Date().toISOString() }, actCols)])).rows[0];
  });
  app.delete("/api/activities/:id", async (req) => {
    await pool.query(`DELETE FROM address_activities WHERE id=$1`, [idOf(req)]);
    return { ok: true };
  });

  // Räume / Flächen einer Location: Liste komplett ersetzen
  app.put("/api/customers/:id/rooms", async (req) => {
    const locationId = idOf(req);
    const list = z.array(Room).parse(req.body);
    return tx(async (c) => {
      await c.query(`DELETE FROM location_rooms WHERE location_id=$1`, [locationId]);
      let pos = 1;
      for (const r of list)
        await c.query(`INSERT INTO location_rooms (location_id, position, ${roomCols.join(",")}) VALUES ($1, $2, ${params(roomCols, 3)})`,
          [locationId, pos++, ...val(r, roomCols)]);
      return { ok: true };
    });
  });

  // Ansprechpartnerliste über alle Adressen
  app.get("/api/contacts", async (req) => {
    const { q = "" } = req.query as { q?: string };
    return (await pool.query(
      `SELECT k.*, c.number AS customer_number, coalesce(c.company, trim(coalesce(c.first_name,'')||' '||coalesce(c.last_name,''))) AS customer_name, c.kind AS customer_kind
       FROM contacts k JOIN customers c ON c.id=k.customer_id
       WHERE ($1 = '' OR k.last_name ILIKE '%'||$1||'%' OR k.first_name ILIKE '%'||$1||'%' OR c.company ILIKE '%'||$1||'%'
              OR k.email ILIKE '%'||$1||'%' OR k.role ILIKE '%'||$1||'%')
       ORDER BY k.last_name, k.first_name LIMIT 1000`, [q])).rows;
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
