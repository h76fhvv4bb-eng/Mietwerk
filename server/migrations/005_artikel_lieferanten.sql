-- Lieferanten je Artikel (Registerkarte "Lieferanten" der Artikelmaske)
CREATE TABLE article_suppliers (
  article_id      integer NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  supplier_id     integer NOT NULL REFERENCES customers(id),
  supplier_number text,                 -- Bestellnummer beim Lieferanten
  purchase_price  integer,              -- EK netto in Rappen
  preferred       boolean NOT NULL DEFAULT false,
  PRIMARY KEY (article_id, supplier_id)
);

-- Verkaufsbestand getrennt vom Mietbestand (Spalte "Bestand V")
ALTER TABLE articles ADD COLUMN sale_stock integer NOT NULL DEFAULT 0;
