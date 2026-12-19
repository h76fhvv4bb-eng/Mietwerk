-- Mietwerk: Grund-Datenmodell (Version 1)
-- Beträge in Rappen (integer), Währung CHF, MWST-Sätze in Basispunkten (810 = 8.1 %).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Benutzer ------------------------------------------------------------------
CREATE TABLE users (
  id            serial PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL DEFAULT 'mitarbeiter' CHECK (role IN ('admin','mitarbeiter','lager','buchhaltung')),
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Adressen ------------------------------------------------------------------
CREATE TABLE customers (
  id            serial PRIMARY KEY,
  number        text NOT NULL UNIQUE,            -- Kundennummer
  company       text,
  first_name    text,
  last_name     text,
  street        text,
  zip           text,
  city          text,
  country       char(2) NOT NULL DEFAULT 'CH',
  email         text,
  phone         text,
  vat_number    text,                            -- UID / MWST-Nr.
  payment_days  integer NOT NULL DEFAULT 30,
  discount_bp   integer NOT NULL DEFAULT 0,      -- Kundenrabatt in Basispunkten
  -- Abrechnungsart: pro Auftrag oder gesammelt pro Monat
  billing_mode  text NOT NULL DEFAULT 'per_order' CHECK (billing_mode IN ('per_order','monthly')),
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE contacts (
  id            serial PRIMARY KEY,
  customer_id   integer NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  first_name    text,
  last_name     text NOT NULL,
  role          text,
  email         text,
  phone         text
);

-- Separate Rechnungsadressen: beliebig viele pro Kunde, eine davon Standard
CREATE TABLE billing_addresses (
  id            serial PRIMARY KEY,
  customer_id   integer NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label         text NOT NULL,                   -- z. B. "Buchhaltung Hauptsitz"
  company       text,
  attention     text,                            -- z. Hd.
  street        text,
  zip           text,
  city          text,
  country       char(2) NOT NULL DEFAULT 'CH',
  email         text,                            -- Rechnungsversand per Mail
  reference     text,                            -- Kostenstelle / Bestellnummer
  is_default    boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX billing_addresses_one_default ON billing_addresses(customer_id) WHERE is_default;

-- Artikel -------------------------------------------------------------------
CREATE TABLE categories (
  id            serial PRIMARY KEY,
  parent_id     integer REFERENCES categories(id),
  name          text NOT NULL
);

CREATE TABLE articles (
  id            serial PRIMARY KEY,
  number        text NOT NULL UNIQUE,            -- Artikelnummer
  name          text NOT NULL,
  category_id   integer REFERENCES categories(id),
  kind          text NOT NULL DEFAULT 'rental' CHECK (kind IN ('rental','sale','service')),
  tracking      text NOT NULL DEFAULT 'serial' CHECK (tracking IN ('serial','bulk')), -- Einzelgeräte oder Menge
  bulk_quantity integer NOT NULL DEFAULT 0,      -- Bestand bei Mengenartikeln
  day_price     integer NOT NULL DEFAULT 0,      -- Rappen pro Tag
  sale_price    integer NOT NULL DEFAULT 0,
  vat_rate_bp   integer NOT NULL DEFAULT 810,
  replacement_value integer,
  weight_g      integer,
  description   text,
  active        boolean NOT NULL DEFAULT true,
  qr_token      uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE
);

-- Einzelgeräte mit eigener Seriennummer und eigenem QR-Code
CREATE TABLE devices (
  id            serial PRIMARY KEY,
  article_id    integer NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  serial_number text,
  inventory_no  text UNIQUE,
  status        text NOT NULL DEFAULT 'available' CHECK (status IN ('available','out','repair','lost','retired')),
  purchase_date date,
  notes         text,
  qr_token      uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE
);

-- Mietfaktor: Tage -> berechnete Tage (z. B. Wochenende = 1)
CREATE TABLE rental_factors (
  days          integer PRIMARY KEY,
  factor_milli  integer NOT NULL                 -- 1000 = 1.0
);

-- Angebote & Aufträge -------------------------------------------------------
CREATE TABLE orders (
  id                 serial PRIMARY KEY,
  number             text NOT NULL UNIQUE,
  kind               text NOT NULL DEFAULT 'rental' CHECK (kind IN ('rental','sale')),
  status             text NOT NULL DEFAULT 'quote'
                       CHECK (status IN ('quote','confirmed','out','returned','invoiced','cancelled')),
  customer_id        integer NOT NULL REFERENCES customers(id),
  contact_id         integer REFERENCES contacts(id),
  billing_address_id integer REFERENCES billing_addresses(id), -- NULL = Kundenadresse
  title              text,                        -- Projekt / Event
  venue              text,
  start_at           timestamptz NOT NULL,
  end_at             timestamptz NOT NULL,
  discount_bp        integer NOT NULL DEFAULT 0,
  notes              text,
  created_by         integer REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at > start_at)
);
CREATE INDEX orders_period ON orders USING gist (tstzrange(start_at, end_at));

CREATE TABLE order_items (
  id            serial PRIMARY KEY,
  order_id      integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  position      integer NOT NULL,
  article_id    integer REFERENCES articles(id),  -- NULL = Freitextposition
  text          text NOT NULL,
  quantity      integer NOT NULL DEFAULT 1,
  unit_price    integer NOT NULL DEFAULT 0,       -- Rappen pro Tag bzw. Stück
  billed_days_milli integer NOT NULL DEFAULT 1000,-- Faktor aus rental_factors
  discount_bp   integer NOT NULL DEFAULT 0,
  vat_rate_bp   integer NOT NULL DEFAULT 810
);

-- Lager: welches Gerät ging mit welchem Auftrag raus / kam zurück
CREATE TABLE stock_movements (
  id            serial PRIMARY KEY,
  order_id      integer NOT NULL REFERENCES orders(id),
  device_id     integer REFERENCES devices(id),
  article_id    integer NOT NULL REFERENCES articles(id),
  quantity      integer NOT NULL DEFAULT 1,
  direction     text NOT NULL CHECK (direction IN ('out','in')),
  scanned_by    integer REFERENCES users(id),
  scanned_at    timestamptz NOT NULL DEFAULT now()
);

-- Rechnungen ----------------------------------------------------------------
-- Eine Rechnung kann einen Auftrag, mehrere Aufträge (Sammelrechnung)
-- oder alle Aufträge eines Monats (Monatsabrechnung) umfassen.
CREATE TABLE invoices (
  id                 serial PRIMARY KEY,
  number             text NOT NULL UNIQUE,
  kind               text NOT NULL DEFAULT 'single'
                       CHECK (kind IN ('single','collective','monthly','credit_note')),
  status             text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','paid','cancelled')),
  customer_id        integer NOT NULL REFERENCES customers(id),
  billing_address_id integer REFERENCES billing_addresses(id),
  -- Rechnungsadresse wird beim Ausstellen eingefroren
  address_snapshot   jsonb,
  period_from        date,                         -- bei Monatsabrechnung
  period_to          date,
  invoice_date       date NOT NULL DEFAULT current_date,
  due_date           date,
  credited_invoice_id integer REFERENCES invoices(id),
  qr_reference       text,                         -- QR-Referenz für Swiss QR-Bill
  total_net          integer NOT NULL DEFAULT 0,
  total_vat          integer NOT NULL DEFAULT 0,
  total_gross        integer NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE invoice_orders (
  invoice_id    integer NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  order_id      integer NOT NULL REFERENCES orders(id),
  PRIMARY KEY (invoice_id, order_id)
);

CREATE TABLE invoice_items (
  id            serial PRIMARY KEY,
  invoice_id    integer NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  order_id      integer REFERENCES orders(id),     -- Gruppierung je Auftrag
  position      integer NOT NULL,
  text          text NOT NULL,
  quantity      integer NOT NULL,
  unit_price    integer NOT NULL,
  billed_days_milli integer NOT NULL DEFAULT 1000,
  discount_bp   integer NOT NULL DEFAULT 0,
  vat_rate_bp   integer NOT NULL,
  line_net      integer NOT NULL
);

CREATE TABLE payments (
  id            serial PRIMARY KEY,
  invoice_id    integer NOT NULL REFERENCES invoices(id),
  amount        integer NOT NULL,
  paid_on       date NOT NULL,
  note          text
);

-- Nummernkreise
CREATE TABLE number_ranges (
  key           text PRIMARY KEY,                  -- customer, article, order, invoice
  prefix        text NOT NULL,
  next_value    integer NOT NULL
);
INSERT INTO number_ranges VALUES
  ('customer','K',10001), ('article','A',1001), ('order','AU',20001), ('invoice','RE',30001);

-- Firmenstammdaten (für Rechnungskopf und QR-Rechnung)
CREATE TABLE company_settings (
  id            integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name          text NOT NULL DEFAULT '',
  street        text, zip text, city text,
  country       char(2) NOT NULL DEFAULT 'CH',
  iban          text,                              -- QR-IBAN
  vat_number    text,
  email         text, phone text
);
INSERT INTO company_settings (id) VALUES (1);

INSERT INTO rental_factors VALUES (1,1000),(2,1500),(3,2000),(4,2500),(5,3000),(6,3000),(7,3000);
