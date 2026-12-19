-- Mandanten (Firmen) und Lager. Stammdaten (Adressen, Artikel) sind mandantenübergreifend,
-- Vorgänge und Rechnungen gehören zu einem Mandanten.
CREATE TABLE mandants (
  id          serial PRIMARY KEY,
  code        text NOT NULL UNIQUE,              -- Kürzel, z. B. "HPL"
  name        text NOT NULL,
  street      text, zip text, city text,
  country     char(2) NOT NULL DEFAULT 'CH',
  iban        text,
  vat_number  text,
  email       text, phone text,
  active      boolean NOT NULL DEFAULT true
);
INSERT INTO mandants (code, name) SELECT 'HAUPT', coalesce(nullif(name,''), 'Hauptmandant') FROM company_settings;

CREATE TABLE warehouses (
  id          serial PRIMARY KEY,
  mandant_id  integer REFERENCES mandants(id),   -- NULL = für alle Mandanten
  name        text NOT NULL
);
INSERT INTO warehouses (name) VALUES ('Hauptlager');

-- Benutzer: Kürzel und Farbe für Listen/Agenda
ALTER TABLE users ADD COLUMN initials text;
ALTER TABLE users ADD COLUMN color text;
CREATE TABLE sessions (
  token       text PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mandant_id  integer NOT NULL REFERENCES mandants(id),
  warehouse_id integer REFERENCES warehouses(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL DEFAULT now() + interval '14 days'
);

-- Vorgänge gehören zu Mandant, haben Bearbeiter und Flags
ALTER TABLE orders ADD COLUMN mandant_id integer REFERENCES mandants(id);
UPDATE orders SET mandant_id = (SELECT min(id) FROM mandants);
ALTER TABLE orders ALTER COLUMN mandant_id SET NOT NULL;
ALTER TABLE orders ADD COLUMN owner_id integer REFERENCES users(id);       -- Bearbeiter
ALTER TABLE orders ADD COLUMN vip boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN finished boolean NOT NULL DEFAULT false;     -- Beendet
ALTER TABLE orders ADD COLUMN sale_discount_bp integer NOT NULL DEFAULT 0;  -- Rabatt Verkauf (discount_bp = Rabatt Miete)
ALTER TABLE orders ADD COLUMN weekend_rate boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN self_delivery boolean NOT NULL DEFAULT false; -- Selbstrücklieferer
ALTER TABLE orders ADD COLUMN pickup_address text;                         -- Abholadresse
ALTER TABLE invoices ADD COLUMN mandant_id integer REFERENCES mandants(id);
UPDATE invoices SET mandant_id = (SELECT min(id) FROM mandants);

-- Positionen: Art (Miete, Verkauf, Service, Transport) und Struktur (Kapitel, Überschrift, Zwischensumme)
ALTER TABLE order_items ADD COLUMN item_type text NOT NULL DEFAULT 'rental'
  CHECK (item_type IN ('rental','sale','service','transport','chapter','heading','subtotal','text'));
UPDATE order_items oi SET item_type = CASE
  WHEN oi.article_id IS NULL THEN 'service'
  WHEN (SELECT kind FROM articles a WHERE a.id=oi.article_id) = 'sale' THEN 'sale'
  WHEN (SELECT kind FROM articles a WHERE a.id=oi.article_id) = 'service' THEN 'service'
  ELSE 'rental' END;
ALTER TABLE order_items ADD COLUMN spare_quantity integer NOT NULL DEFAULT 0;   -- Anzahl Spare (Reserve, nicht berechnet)
ALTER TABLE order_items ADD COLUMN hours numeric(8,2);                         -- Stunden bei Service

-- Artikel: Flags wie in der Kategorie-Box, Staffeln, Texte
ALTER TABLE articles ADD COLUMN matchcode text;
ALTER TABLE articles ADD COLUMN unit text;
ALTER TABLE articles ADD COLUMN is_rental boolean NOT NULL DEFAULT true;
ALTER TABLE articles ADD COLUMN is_sale boolean NOT NULL DEFAULT false;
ALTER TABLE articles ADD COLUMN is_inventory boolean NOT NULL DEFAULT false;
ALTER TABLE articles ADD COLUMN dispo_control boolean NOT NULL DEFAULT true;  -- Dispositionskontrolle
ALTER TABLE articles ADD COLUMN flat_price integer;                          -- Pauschalpreis
ALTER TABLE articles ADD COLUMN deposit integer;                             -- Kaution
ALTER TABLE articles ADD COLUMN long_text text;
ALTER TABLE articles ADD COLUMN tech_details text;
ALTER TABLE articles ADD COLUMN scope_of_delivery text;                      -- Lieferumfang
ALTER TABLE articles ADD COLUMN pack_info text;
ALTER TABLE articles ADD COLUMN manufacturer_no text;
ALTER TABLE articles ADD COLUMN only_as_material boolean NOT NULL DEFAULT false;
ALTER TABLE articles ADD COLUMN checkout_serial_only boolean NOT NULL DEFAULT false;
UPDATE articles SET is_rental = (kind = 'rental'), is_sale = (kind = 'sale');

-- Faktorenstaffeln (benannt); "standard" ist die bisherige Tabelle rental_factors
CREATE TABLE factor_tables (
  id    serial PRIMARY KEY,
  name  text NOT NULL UNIQUE
);
INSERT INTO factor_tables (name) VALUES ('standard');
CREATE TABLE factor_table_rows (
  table_id      integer NOT NULL REFERENCES factor_tables(id) ON DELETE CASCADE,
  days          integer NOT NULL,
  factor_milli  integer NOT NULL,
  PRIMARY KEY (table_id, days)
);
INSERT INTO factor_table_rows SELECT (SELECT id FROM factor_tables WHERE name='standard'), days, factor_milli FROM rental_factors;
ALTER TABLE articles ADD COLUMN factor_table_id integer REFERENCES factor_tables(id);
