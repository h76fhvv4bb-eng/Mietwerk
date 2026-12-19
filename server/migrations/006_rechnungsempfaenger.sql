-- Rechnungsadressen als eigene Adressen: eine Adresse kann bei mehreren Kunden
-- als Rechnungsempfänger hinterlegt und pro Auftrag gewählt werden.
ALTER TABLE customers DROP CONSTRAINT customers_kind_check;
ALTER TABLE customers ADD CONSTRAINT customers_kind_check
  CHECK (kind IN ('customer','prospect','supplier','location','billing'));
ALTER TABLE customers ADD COLUMN attention text;                 -- z. Hd. auf der Rechnung
ALTER TABLE customers ADD COLUMN invoice_reference text;         -- Kostenstelle / Bestellnummer
ALTER TABLE customers ADD COLUMN invoice_email text;             -- Rechnungsversand per Mail
ALTER TABLE customers ADD COLUMN invoice_recipient_id integer REFERENCES customers(id);  -- Standard-Rechnungsempfänger
ALTER TABLE customers ADD CONSTRAINT customers_recipient_not_self CHECK (invoice_recipient_id <> id);
ALTER TABLE orders ADD COLUMN invoice_recipient_id integer REFERENCES customers(id);     -- abweichend pro Auftrag

-- Bisherige eingebettete Rechnungsadressen in eigene Adressen umwandeln
DO $$
DECLARE b record; n integer; new_id integer;
BEGIN
  FOR b IN SELECT ba.*, c.company AS customer_company FROM billing_addresses ba JOIN customers c ON c.id=ba.customer_id ORDER BY ba.id LOOP
    UPDATE number_ranges SET next_value = next_value + 1 WHERE key='customer' RETURNING next_value - 1 INTO n;
    INSERT INTO customers (number, kind, company, matchcode, street, zip, city, country, attention, invoice_reference, invoice_email)
    VALUES ((SELECT prefix FROM number_ranges WHERE key='customer') || n, 'billing', coalesce(b.company, b.customer_company, b.label),
            b.label, b.street, b.zip, b.city, b.country, b.attention, b.reference, b.email)
    RETURNING id INTO new_id;
    IF b.is_default THEN UPDATE customers SET invoice_recipient_id=new_id WHERE id=b.customer_id; END IF;
    UPDATE orders SET invoice_recipient_id=new_id WHERE billing_address_id=b.id;
  END LOOP;
END $$;
