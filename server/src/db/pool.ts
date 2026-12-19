import pg from "pg";

// DATE-Spalten als "YYYY-MM-DD" liefern, nicht als Zeitstempel mit Zeitzone
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? "postgres://mietwerk:mietwerk@localhost:5432/mietwerk",
});

/** Nächste Nummer aus einem Nummernkreis ziehen (z. B. "RE30001"). */
export async function nextNumber(client: pg.PoolClient | pg.Pool, key: string): Promise<string> {
  const { rows } = await client.query(
    `UPDATE number_ranges SET next_value = next_value + 1 WHERE key = $1
     RETURNING prefix, next_value - 1 AS value`,
    [key],
  );
  if (!rows[0]) throw new Error(`Unbekannter Nummernkreis: ${key}`);
  return `${rows[0].prefix}${rows[0].value}`;
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
