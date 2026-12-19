-- Adressen: Art (Kunde, Interessent, Lieferant, Location) und weitere Stammdaten
ALTER TABLE customers ADD COLUMN kind text NOT NULL DEFAULT 'customer'
  CHECK (kind IN ('customer','prospect','supplier','location'));
ALTER TABLE customers ADD COLUMN matchcode text;
ALTER TABLE customers ADD COLUMN salutation text;
ALTER TABLE customers ADD COLUMN address_extra text;
ALTER TABLE customers ADD COLUMN mobile text;
ALTER TABLE customers ADD COLUMN website text;
ALTER TABLE customers ADD COLUMN active boolean NOT NULL DEFAULT true;
ALTER TABLE customers ADD COLUMN dunning_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE contacts ADD COLUMN salutation text;
ALTER TABLE contacts ADD COLUMN mobile text;
ALTER TABLE contacts ADD COLUMN department text;

-- Artikel: zusätzliche Stammdaten
ALTER TABLE articles ADD COLUMN short_name text;
ALTER TABLE articles ADD COLUMN weekend_price integer;            -- Mietpreis Wochenende
ALTER TABLE articles ADD COLUMN purchase_price integer;           -- EK netto
ALTER TABLE articles ADD COLUMN ean text;
ALTER TABLE articles ADD COLUMN manufacturer text;
ALTER TABLE articles ADD COLUMN storage_place text;               -- Lagerplatz
ALTER TABLE articles ADD COLUMN dimensions text;                  -- B/H/T cm
ALTER TABLE articles ADD COLUMN power_w integer;
ALTER TABLE articles ADD COLUMN setup_minutes integer;
ALTER TABLE articles ADD COLUMN not_discountable boolean NOT NULL DEFAULT false;
ALTER TABLE articles ADD COLUMN min_stock integer;
ALTER TABLE articles ADD COLUMN check_interval_months integer;    -- Prüfintervall (DGUV)

-- Materialliste: Zubehör / Sets. fixed = wird automatisch mitgebucht, optional = wird vorgeschlagen
CREATE TABLE article_components (
  article_id    integer NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  component_id  integer NOT NULL REFERENCES articles(id),
  quantity      integer NOT NULL DEFAULT 1,
  kind          text NOT NULL DEFAULT 'fixed' CHECK (kind IN ('fixed','optional','alternative')),
  PRIMARY KEY (article_id, component_id),
  CHECK (article_id <> component_id)
);

-- Geräte: Kaufdaten, Prüfungen
ALTER TABLE devices ADD COLUMN purchase_price integer;
ALTER TABLE devices ADD COLUMN last_check date;
ALTER TABLE devices ADD COLUMN next_check date;

-- Auftragspositionen: Herkunft aus Materialliste, Gruppierung
ALTER TABLE order_items ADD COLUMN parent_item_id integer REFERENCES order_items(id) ON DELETE CASCADE;
ALTER TABLE order_items ADD COLUMN is_component boolean NOT NULL DEFAULT false;  -- Zubehör ohne eigenen Preis
ALTER TABLE orders ADD COLUMN setup_at timestamptz;      -- Aufbau
ALTER TABLE orders ADD COLUMN teardown_at timestamptz;   -- Abbau
ALTER TABLE orders ADD COLUMN delivery_kind text NOT NULL DEFAULT 'delivery'
  CHECK (delivery_kind IN ('delivery','pickup'));       -- Lieferung oder Selbstabholer
ALTER TABLE orders ADD COLUMN location_id integer REFERENCES customers(id);  -- Eventlocation

-- Zahlungskonditionen-Text auf Rechnung, Mahnstufe
ALTER TABLE invoices ADD COLUMN dunning_level integer NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN last_dunning date;

INSERT INTO number_ranges VALUES ('supplier','L',50001), ('location','LOC',60001)
  ON CONFLICT DO NOTHING;

-- Für Statistik: Artikelbezug auf Rechnungspositionen
ALTER TABLE invoice_items ADD COLUMN article_id integer REFERENCES articles(id);
