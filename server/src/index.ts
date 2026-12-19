import Fastify from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { migrate } from "./db/migrate.js";
import { authRoutes } from "./auth.js";
import { customerRoutes } from "./routes/customers.js";
import { articleRoutes } from "./routes/articles.js";
import { orderRoutes } from "./routes/orders.js";
import { invoiceRoutes } from "./routes/invoices.js";
import { packingRoutes } from "./routes/packing.js";
import { statsRoutes } from "./routes/stats.js";

const app = Fastify({ logger: true });
await app.register(cors);

app.setErrorHandler((err: Error, _req, reply) => {
  if (err instanceof ZodError) return reply.code(400).send({ error: "Ungültige Eingabe", details: err.issues });
  const code = (err as { statusCode?: number }).statusCode ?? 500;
  if (code >= 500) app.log.error(err);
  return reply.code(code).send({ error: err.message });
});

app.get("/api/health", async () => ({ ok: true }));
// Anmeldung direkt (nicht gekapselt), damit der Prüf-Hook für alle Routen gilt
await authRoutes(app);
await app.register(customerRoutes);
await app.register(articleRoutes);
await app.register(orderRoutes);
await app.register(invoiceRoutes);
await app.register(packingRoutes);
await app.register(statsRoutes);

// Gebaute Web-Oberfläche ausliefern
const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/dist");
if (existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist });
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith("/api/") ? reply.code(404).send({ error: "Nicht gefunden" }) : reply.sendFile("index.html"));
}

await migrate();
await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 3000) });
