-- Dispozeitraum (inkl. Auf-/Abbau, Transport) getrennt vom berechneten Mietzeitraum
ALTER TABLE orders ADD COLUMN dispo_start timestamptz;
ALTER TABLE orders ADD COLUMN dispo_end   timestamptz;
UPDATE orders SET dispo_start = start_at, dispo_end = end_at;
ALTER TABLE orders ALTER COLUMN dispo_start SET NOT NULL;
ALTER TABLE orders ALTER COLUMN dispo_end   SET NOT NULL;
ALTER TABLE orders ADD CONSTRAINT orders_dispo_covers CHECK (dispo_start <= start_at AND dispo_end >= end_at);
-- Manuell überschriebene Berechnungstage (NULL = aus Mietfaktor)
ALTER TABLE orders ADD COLUMN billed_days_override_milli integer;
ALTER TABLE orders ADD COLUMN delivery_address text;
ALTER TABLE orders ADD COLUMN offer_valid_until date;
CREATE INDEX orders_dispo_period ON orders USING gist (tstzrange(dispo_start, dispo_end));

-- Packschein: ein oder mehrere pro Auftrag, Material wird darüber aus- und eingebucht
CREATE TABLE packing_notes (
  id          serial PRIMARY KEY,
  number      text NOT NULL UNIQUE,
  order_id    integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','packed','out','returned','cancelled')),
  pack_date   timestamptz,
  notes       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE stock_movements ADD COLUMN packing_note_id integer REFERENCES packing_notes(id);
INSERT INTO number_ranges VALUES ('packing_note','PS',40001);

-- Lagerort pro Gerät
ALTER TABLE devices ADD COLUMN location text;
