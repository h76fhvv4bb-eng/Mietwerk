import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { pool, tx } from "./db/pool.js";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const COOKIE = "mw_session";

export interface SessionInfo {
  token: string;
  user_id: number;
  user_name: string;
  role: string;
  mandant_id: number;
  mandant_name: string;
  mandant_code: string;
  warehouse_id: number | null;
  warehouse_name: string | null;
}

declare module "fastify" {
  interface FastifyRequest {
    session?: SessionInfo;
  }
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, 32);
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [algo, saltHex, hashHex] = stored.split(":");
  if (algo !== "scrypt" || !saltHex || !hashHex) return false;
  const hash = await scrypt(pw, Buffer.from(saltHex, "hex"), 32);
  return timingSafeEqual(hash, Buffer.from(hashHex, "hex"));
}

function readCookie(req: FastifyRequest): string | undefined {
  const header = req.headers.cookie ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

const cookie = (token: string, maxAge: number) =>
  `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

async function loadSession(token: string): Promise<SessionInfo | undefined> {
  return (await pool.query(
    `SELECT s.token, s.user_id, u.name AS user_name, u.role, s.mandant_id, m.name AS mandant_name, m.code AS mandant_code,
            s.warehouse_id, w.name AS warehouse_name
     FROM sessions s JOIN users u ON u.id=s.user_id AND u.active JOIN mandants m ON m.id=s.mandant_id
     LEFT JOIN warehouses w ON w.id=s.warehouse_id
     WHERE s.token=$1 AND s.expires_at > now()`, [token])).rows[0];
}

/** Routen, die ohne Anmeldung erreichbar sind */
const isPublic = (url: string) =>
  !url.startsWith("/api/") || url.startsWith("/api/auth/") || url === "/api/health";

export async function authRoutes(app: FastifyInstance) {
  app.addHook("onRequest", async (req, reply) => {
    const token = readCookie(req);
    if (token) req.session = await loadSession(token);
    if (!isPublic(req.url) && !req.session) return reply.code(401).send({ error: "Bitte anmelden" });
  });

  // Benutzerliste für den Anmeldedialog (nur Namen)
  app.get("/api/auth/users", async () =>
    (await pool.query(`SELECT id, name FROM users WHERE active ORDER BY name`)).rows);

  // Firmenname für den Anmeldedialog (erster aktiver Mandant)
  app.get("/api/auth/brand", async () =>
    (await pool.query(`SELECT name, code FROM mandants WHERE active ORDER BY id LIMIT 1`)).rows[0] ?? { name: "", code: "" });

  app.get("/api/auth/setup-needed", async () =>
    ({ needed: Number((await pool.query(`SELECT count(*) FROM users`)).rows[0].count) === 0 }));

  // Ersteinrichtung: erster Benutzer (Admin) und Name des ersten Mandanten
  app.post("/api/auth/setup", async (req, reply) => {
    const d = z.object({ name: z.string().min(1), email: z.string().min(1), password: z.string().min(6), mandant_name: z.string().min(1),
      mandant_code: z.string().min(1).max(8).optional() }).parse(req.body);
    return tx(async (c) => {
      if (Number((await c.query(`SELECT count(*) FROM users`)).rows[0].count) > 0)
        return reply.code(409).send({ error: "Es gibt bereits Benutzer" });
      await c.query(`INSERT INTO users (email, name, password_hash, role, initials) VALUES ($1,$2,$3,'admin',$4)`,
        [d.email, d.name, await hashPassword(d.password), initials(d.name)]);
      await c.query(`UPDATE mandants SET name=$1, code=$2 WHERE id=(SELECT min(id) FROM mandants)`,
        [d.mandant_name, (d.mandant_code ?? initials(d.mandant_name)).toUpperCase()]);
      return { ok: true };
    });
  });

  app.post("/api/auth/login", async (req, reply) => {
    const d = z.object({ user_id: z.number().int(), password: z.string() }).parse(req.body);
    const u = (await pool.query(`SELECT * FROM users WHERE id=$1 AND active`, [d.user_id])).rows[0];
    if (!u || !(await verifyPassword(d.password, u.password_hash)))
      return reply.code(401).send({ error: "Passwort falsch" });
    const mandant = (await pool.query(`SELECT id FROM mandants WHERE active ORDER BY id LIMIT 1`)).rows[0];
    const wh = (await pool.query(`SELECT id FROM warehouses ORDER BY id LIMIT 1`)).rows[0];
    const token = randomBytes(32).toString("hex");
    await pool.query(`INSERT INTO sessions (token, user_id, mandant_id, warehouse_id) VALUES ($1,$2,$3,$4)`,
      [token, u.id, mandant.id, wh?.id ?? null]);
    reply.header("set-cookie", cookie(token, 14 * 86400));
    return {
      mandants: (await pool.query(`SELECT id, code, name FROM mandants WHERE active ORDER BY name`)).rows,
      warehouses: (await pool.query(`SELECT id, name, mandant_id FROM warehouses ORDER BY name`)).rows,
    };
  });

  // Mandant- und Lagerauswahl nach dem Login
  app.post("/api/auth/select", async (req, reply) => {
    if (!req.session) return reply.code(401).send({ error: "Bitte anmelden" });
    const d = z.object({ mandant_id: z.number().int(), warehouse_id: z.number().int().nullish() }).parse(req.body);
    await pool.query(`UPDATE sessions SET mandant_id=$2, warehouse_id=$3 WHERE token=$1`, [req.session.token, d.mandant_id, d.warehouse_id ?? null]);
    return loadSession(req.session.token);
  });

  app.get("/api/auth/me", async (req, reply) => {
    if (!req.session) return reply.code(401).send({ error: "Bitte anmelden" });
    const { token, ...info } = req.session;
    return info;
  });

  app.post("/api/auth/logout", async (req, reply) => {
    if (req.session) await pool.query(`DELETE FROM sessions WHERE token=$1`, [req.session.token]);
    reply.header("set-cookie", cookie("", 0));
    return { ok: true };
  });

  // Benutzerverwaltung (nur Admin)
  const adminOnly = (req: FastifyRequest) => {
    if (req.session?.role !== "admin") throw Object.assign(new Error("Nur für Administratoren"), { statusCode: 403 });
  };
  const User = z.object({
    name: z.string().min(1), email: z.string().min(1), role: z.enum(["admin", "mitarbeiter", "lager", "buchhaltung"]).default("mitarbeiter"),
    initials: z.string().nullish(), color: z.string().nullish(), active: z.boolean().default(true), password: z.string().min(6).optional(),
  });
  app.get("/api/users", async () =>
    (await pool.query(`SELECT id, name, email, role, initials, color, active FROM users ORDER BY name`)).rows);
  app.post("/api/users", async (req) => {
    adminOnly(req);
    const d = User.parse(req.body);
    if (!d.password) throw Object.assign(new Error("Passwort fehlt"), { statusCode: 400 });
    return (await pool.query(
      `INSERT INTO users (name, email, role, initials, color, active, password_hash) VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id, name, email, role, initials, color, active`,
      [d.name, d.email, d.role, d.initials ?? initials(d.name), d.color ?? null, d.active, await hashPassword(d.password)])).rows[0];
  });
  app.put("/api/users/:id", async (req) => {
    adminOnly(req);
    const id = Number((req.params as { id: string }).id);
    const d = User.parse(req.body);
    await pool.query(`UPDATE users SET name=$2, email=$3, role=$4, initials=$5, color=$6, active=$7 WHERE id=$1`,
      [id, d.name, d.email, d.role, d.initials ?? initials(d.name), d.color ?? null, d.active]);
    if (d.password) await pool.query(`UPDATE users SET password_hash=$2 WHERE id=$1`, [id, await hashPassword(d.password)]);
    return { ok: true };
  });

  // Mandanten und Lager
  const Mandant = z.object({
    code: z.string().min(1), name: z.string().min(1), street: z.string().nullish(), zip: z.string().nullish(), city: z.string().nullish(),
    country: z.string().length(2).default("CH"), iban: z.string().nullish(), vat_number: z.string().nullish(),
    email: z.string().nullish(), phone: z.string().nullish(), active: z.boolean().default(true),
  });
  const mCols = Object.keys(Mandant.shape);
  app.get("/api/mandants", async () => (await pool.query(`SELECT * FROM mandants ORDER BY name`)).rows);
  app.post("/api/mandants", async (req) => {
    adminOnly(req);
    const d = Mandant.parse(req.body) as Record<string, unknown>;
    return (await pool.query(`INSERT INTO mandants (${mCols.join(",")}) VALUES (${mCols.map((_, i) => `$${i + 1}`).join(",")}) RETURNING *`,
      mCols.map((k) => d[k] ?? null))).rows[0];
  });
  app.put("/api/mandants/:id", async (req) => {
    adminOnly(req);
    const d = Mandant.parse(req.body) as Record<string, unknown>;
    return (await pool.query(`UPDATE mandants SET ${mCols.map((k, i) => `${k}=$${i + 2}`).join(",")} WHERE id=$1 RETURNING *`,
      [Number((req.params as { id: string }).id), ...mCols.map((k) => d[k] ?? null)])).rows[0];
  });
  app.get("/api/warehouses", async () => (await pool.query(`SELECT * FROM warehouses ORDER BY name`)).rows);
  app.post("/api/warehouses", async (req) => {
    adminOnly(req);
    const d = z.object({ name: z.string().min(1), mandant_id: z.number().int().nullish() }).parse(req.body);
    return (await pool.query(`INSERT INTO warehouses (name, mandant_id) VALUES ($1,$2) RETURNING *`, [d.name, d.mandant_id ?? null])).rows[0];
  });
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((p) => p[0]!.toUpperCase()).join("").slice(0, 3);
