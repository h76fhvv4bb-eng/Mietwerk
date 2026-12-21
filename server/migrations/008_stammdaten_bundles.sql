-- Stammdaten ausbauen (Adressen, Ansprechpartner, Locations, Artikel, Geräte) und Bundles

-- Adressen --------------------------------------------------------------------
ALTER TABLE customers DROP CONSTRAINT customers_kind_check;
ALTER TABLE customers ADD CONSTRAINT customers_kind_check
  CHECK (kind IN ('customer','prospect','supplier','location','billing','employee'));
ALTER TABLE customers ADD COLUMN is_person boolean NOT NULL DEFAULT false;      -- Einzelperson statt Firma
ALTER TABLE customers ADD COLUMN title text;                                    -- Titel (Dr., Prof.)
ALTER TABLE customers ADD COLUMN nickname text;
ALTER TABLE customers ADD COLUMN address_extra2 text;
ALTER TABLE customers ADD COLUMN department text;
ALTER TABLE customers ADD COLUMN region text;                                   -- Kanton / Bundesland
ALTER TABLE customers ADD COLUMN address_group text;                           -- Adressgruppe (frei)
ALTER TABLE customers ADD COLUMN language char(2) NOT NULL DEFAULT 'de';       -- Korrespondenzsprache
ALTER TABLE customers ADD COLUMN vip boolean NOT NULL DEFAULT false;
ALTER TABLE customers ADD COLUMN birthday date;
ALTER TABLE customers ADD COLUMN fax text;
ALTER TABLE customers ADD COLUMN newsletter boolean NOT NULL DEFAULT false;
ALTER TABLE customers ADD COLUMN credit_rating text NOT NULL DEFAULT 'ok'
  CHECK (credit_rating IN ('ok','check','prepay','blocked'));                  -- Bonität
ALTER TABLE customers ADD COLUMN credit_limit integer;                          -- Kreditlimite in Rappen
ALTER TABLE customers ADD COLUMN iban text;
ALTER TABLE customers ADD COLUMN bank_name text;
ALTER TABLE customers ADD COLUMN bic text;
ALTER TABLE customers ADD COLUMN account_holder text;
ALTER TABLE customers ADD COLUMN our_customer_no text;                         -- unsere Kunden-Nr. beim Lieferanten
ALTER TABLE customers ADD COLUMN popup_info text;                              -- Hinweis beim Verwenden im Auftrag
ALTER TABLE customers ADD COLUMN source text;                                  -- Wie auf uns aufmerksam geworden
-- Location-Angaben
ALTER TABLE customers ADD COLUMN location_category text;                       -- Halle, Hotel, Open Air ...
ALTER TABLE customers ADD COLUMN capacity integer;                             -- Personen gesamt
ALTER TABLE customers ADD COLUMN access_info text;                             -- Zufahrt, Anlieferung, Ladezone
ALTER TABLE customers ADD COLUMN loading_info text;                            -- Lift, Rampe, Treppen, Tragwege
ALTER TABLE customers ADD COLUMN power_info text;                              -- Stromanschlüsse (CEE 16/32/63/125 A)
ALTER TABLE customers ADD COLUMN rigging_info text;                            -- Hängepunkte, Traglasten
ALTER TABLE customers ADD COLUMN parking_info text;
ALTER TABLE customers ADD COLUMN house_rules text;                             -- Hausordnung, Auf-/Abbauzeiten, Lärm
ALTER TABLE customers ADD COLUMN smoke_ban boolean NOT NULL DEFAULT false;     -- Rauch-/Nebelverbot
ALTER TABLE customers ADD COLUMN venue_manager text;                           -- Hausdienst / Verwalter
ALTER TABLE customers ADD COLUMN venue_manager_phone text;

-- Weitere Kommunikationswege (beliebig viele)
CREATE TABLE address_comm (
  id          serial PRIMARY KEY,
  customer_id integer NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  kind        text NOT NULL DEFAULT 'phone' CHECK (kind IN ('phone','mobile','fax','email','web','social','other')),
  label       text,
  value       text NOT NULL
);

-- Kontakthistorie / Vertriebstätigkeiten
CREATE TABLE address_activities (
  id          serial PRIMARY KEY,
  customer_id integer NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  contact_id  integer REFERENCES contacts(id) ON DELETE SET NULL,
  user_id     integer REFERENCES users(id),
  at          timestamptz NOT NULL DEFAULT now(),
  kind        text NOT NULL DEFAULT 'phone' CHECK (kind IN ('phone','email','visit','remote','letter','note')),
  duration_min integer,
  subject     text NOT NULL,
  text        text,
  follow_up   date                                                               -- Wiedervorlage
);
CREATE INDEX address_activities_customer ON address_activities(customer_id, at DESC);

-- Räume / Flächen einer Location
CREATE TABLE location_rooms (
  id          serial PRIMARY KEY,
  location_id integer NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  position    integer NOT NULL DEFAULT 0,
  name        text NOT NULL,
  area_m2     numeric(8,2),
  length_m    numeric(6,2),
  width_m     numeric(6,2),
  height_m    numeric(6,2),
  capacity_seated   integer,
  capacity_standing integer,
  power       text,
  rigging     text,
  notes       text
);

-- Ansprechpartner
ALTER TABLE contacts ADD COLUMN title text;
ALTER TABLE contacts ADD COLUMN birthday date;
ALTER TABLE contacts ADD COLUMN notes text;
ALTER TABLE contacts ADD COLUMN is_primary boolean NOT NULL DEFAULT false;
ALTER TABLE contacts ADD COLUMN newsletter boolean NOT NULL DEFAULT false;
ALTER TABLE contacts ADD COLUMN active boolean NOT NULL DEFAULT true;

-- Artikel ---------------------------------------------------------------------
-- none = Einzelartikel; bundle = Hauptartikel mit eigenem Bestand plus Material;
-- virtual = virtuelles Bundle ohne eigenen Bestand, verfügbar ist es, solange das Material verfügbar ist
ALTER TABLE articles ADD COLUMN bundle_type text NOT NULL DEFAULT 'none' CHECK (bundle_type IN ('none','bundle','virtual'));
ALTER TABLE articles ADD COLUMN bundle_fixed boolean NOT NULL DEFAULT false;     -- nicht zerlegbar (wird als Einheit gepackt)
ALTER TABLE articles ADD COLUMN print_components boolean NOT NULL DEFAULT true;  -- Material auf Angebot/Auftrag drucken
ALTER TABLE articles ADD COLUMN group_no text;                                  -- Gruppen-Nr.
ALTER TABLE articles ADD COLUMN manufacturer_country text;
ALTER TABLE articles ADD COLUMN rrp integer;                                     -- UVP
ALTER TABLE articles ADD COLUMN customs_tariff_no text;
ALTER TABLE articles ADD COLUMN width_cm numeric(7,1);
ALTER TABLE articles ADD COLUMN height_cm numeric(7,1);
ALTER TABLE articles ADD COLUMN depth_cm numeric(7,1);
ALTER TABLE articles ADD COLUMN gross_width_cm numeric(7,1);                     -- mit Case / Verpackung
ALTER TABLE articles ADD COLUMN gross_height_cm numeric(7,1);
ALTER TABLE articles ADD COLUMN gross_depth_cm numeric(7,1);
ALTER TABLE articles ADD COLUMN gross_weight_g integer;
ALTER TABLE articles ADD COLUMN voltage_v integer;
ALTER TABLE articles ADD COLUMN current_a numeric(6,2);
ALTER TABLE articles ADD COLUMN power_connector text;                            -- Schuko, CEE 16 A ...
ALTER TABLE articles ADD COLUMN protection_class text;                           -- I, II, III
ALTER TABLE articles ADD COLUMN ip_rating text;
ALTER TABLE articles ADD COLUMN teardown_minutes integer;
ALTER TABLE articles ADD COLUMN crew_needed integer;                            -- Personen für Auf-/Abbau
ALTER TABLE articles ADD COLUMN not_insurable boolean NOT NULL DEFAULT false;
ALTER TABLE articles ADD COLUMN webshop_export boolean NOT NULL DEFAULT false;
ALTER TABLE articles ADD COLUMN is_resource boolean NOT NULL DEFAULT false;      -- in der TeamAgenda als Ressource
ALTER TABLE articles ADD COLUMN account_rental text;                             -- Erlöskonto Miete
ALTER TABLE articles ADD COLUMN account_sale text;                               -- Erlöskonto Verkauf
ALTER TABLE articles ADD COLUMN cost_center text;
ALTER TABLE articles ADD COLUMN internal_note text;

-- Materialliste: festes Material, optionales Material, optionaler Artikel (mit Preis), Alternative
ALTER TABLE article_components DROP CONSTRAINT article_components_kind_check;
ALTER TABLE article_components ADD CONSTRAINT article_components_kind_check
  CHECK (kind IN ('fixed','optional','accessory','alternative'));
ALTER TABLE article_components ADD COLUMN sort integer NOT NULL DEFAULT 0;
ALTER TABLE article_components ADD COLUMN preselected boolean NOT NULL DEFAULT false; -- im Bundle-Dialog vorausgewählt
ALTER TABLE article_components ADD COLUMN no_print boolean NOT NULL DEFAULT false;    -- nicht auf Dokumenten
ALTER TABLE article_components ADD COLUMN in_case boolean NOT NULL DEFAULT false;     -- steckt im Case des Hauptartikels
ALTER TABLE article_components ADD COLUMN note text;

-- Geräte
ALTER TABLE devices ADD COLUMN external_barcode text;
ALTER TABLE devices ADD COLUMN owner text;                                       -- Eigentümer (bei Fremdgeräten)
ALTER TABLE devices ADD COLUMN supplier_id integer REFERENCES customers(id);
ALTER TABLE devices ADD COLUMN condition text NOT NULL DEFAULT 'good' CHECK (condition IN ('new','good','used','damaged'));
ALTER TABLE devices ADD COLUMN warranty_until date;
ALTER TABLE devices ADD COLUMN usage text NOT NULL DEFAULT 'rental' CHECK (usage IN ('rental','sale','used_sale'));
ALTER TABLE devices ADD COLUMN installed_in_id integer REFERENCES devices(id);    -- fest verbaut in (z. B. Case)

-- Auftragspositionen aus Bundles
ALTER TABLE order_items ADD COLUMN component_kind text CHECK (component_kind IN ('fixed','optional'));
ALTER TABLE order_items ADD COLUMN depth smallint NOT NULL DEFAULT 0;           -- Verschachtelung im Bundle
ALTER TABLE order_items ADD COLUMN hide_print boolean NOT NULL DEFAULT true;    -- Material auf Dokumenten ausblenden
UPDATE order_items SET component_kind='fixed', depth=1 WHERE is_component;

INSERT INTO number_ranges VALUES ('employee','MA',70001) ON CONFLICT DO NOTHING;
