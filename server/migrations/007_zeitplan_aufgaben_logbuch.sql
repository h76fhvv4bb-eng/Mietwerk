-- Angebote mit eigenem Nummernkreis (AN), Auftragsnummer (AU) erst bei Beauftragung
INSERT INTO number_ranges VALUES ('quote','AN',10001) ON CONFLICT DO NOTHING;
ALTER TABLE orders ADD COLUMN quote_number text;
UPDATE orders SET quote_number = number WHERE status = 'quote';

-- Angebotsversionen: alle Versionen zeigen auf die erste (root), nur eine ist aktuell
ALTER TABLE orders ADD COLUMN version integer NOT NULL DEFAULT 1;
ALTER TABLE orders ADD COLUMN version_root_id integer REFERENCES orders(id);
ALTER TABLE orders ADD COLUMN is_current_version boolean NOT NULL DEFAULT true;

-- Zeitplan: frei definierbare Abschnitte (Packen, Anliefern, Aufbau, Event, Abbau ...)
CREATE TABLE order_schedule (
  id             serial PRIMARY KEY,
  order_id       integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  position       integer NOT NULL,
  phase          text NOT NULL,
  start_at       timestamptz,
  end_at         timestamptz,
  description    text,
  responsible_id integer REFERENCES users(id),
  reminder       boolean NOT NULL DEFAULT false,
  CHECK (end_at IS NULL OR start_at IS NULL OR end_at >= start_at)
);
CREATE INDEX ON order_schedule(order_id);

-- Aufgaben / ToDos zum Vorgang
CREATE TABLE order_tasks (
  id             serial PRIMARY KEY,
  order_id       integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  topic          text NOT NULL,
  due_at         timestamptz,
  responsible_id integer REFERENCES users(id),
  status         text NOT NULL DEFAULT 'open' CHECK (status IN ('open','partial','done')),
  notes          text
);
CREATE INDEX ON order_tasks(order_id);

-- Vorgangslogbuch: automatische Einträge und Notizen
CREATE TABLE order_log (
  id         serial PRIMARY KEY,
  order_id   integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  at         timestamptz NOT NULL DEFAULT now(),
  user_id    integer REFERENCES users(id),
  action     text NOT NULL,          -- angelegt, geändert, status, version, packschein, rechnung, notiz ...
  text       text
);
CREATE INDEX ON order_log(order_id, at);
