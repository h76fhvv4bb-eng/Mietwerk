# Mietwerk

Vermiet- und Eventtechnik-Software als Web-App: ein Server hält die Daten, gearbeitet wird im Browser auf Mac, Windows, Tablet oder Handy.

## Aufbau

Menüleiste mit den Bereichen **Stammdaten, Auftrag, Lager, Faktura, Statistik**, links der **Navigator** für den Schnellzugriff. Datensätze öffnen sich als Masken mit Registerkarten.

| Bereich | Inhalt |
|---|---|
| Stammdaten | Adressen (Kunden, Interessenten, Lieferanten, Eventlocations) mit Ansprechpartnern, Kondition und **separaten Rechnungsadressen**; Artikel mit Warengruppen-Baum, Preisen, Einzelgeräten oder Mengenbestand, **Materialliste (Zubehör/Sets)**, Artikelhistorie, **QR-Etiketten** |
| Auftrag | Angebots- und Auftragsliste, Auftragsmaske (Kopfdaten, Positionen mit Verfügbarkeit, Zeiten & Dispo, Lieferung, Packscheine, Rechnungen), Disposition mit Konfliktliste |
| Lager | Packscheine mit Soll/Ist, Check-Out und Check-In per QR-Code, Handscanner oder Kamera; Rückkehrerliste |
| Faktura | Einzelrechnung, **Sammelrechnung**, **Monatsabrechnung**, Ausstellen, Zahlungseingang, Storno-Gutschrift, Mahn- & OP-Liste |
| Statistik | Artikel-Umsatz, Kunden-Umsatz, Faktura-Umsatz pro Monat |

Mietzeitraum (wird berechnet) und Dispozeitraum (Material ist blockiert, inkl. Auf-/Abbau) sind getrennt. Berechnungstage kommen aus der Faktorenstaffel und lassen sich pro Auftrag überschreiben.

## Betrieb mit Docker (empfohlen)

Voraussetzung: [Docker Desktop](https://www.docker.com/products/docker-desktop/) auf dem Rechner, der als Server dient (Mac oder Windows).

```sh
docker compose up -d --build
```

Danach im Browser `http://<server-ip>:3000` öffnen. Für den Kamera-Scan auf dem Handy braucht es HTTPS (z. B. über einen Reverse-Proxy); der Handscanner funktioniert auch ohne.

## Entwicklung

```sh
# Datenbank (PostgreSQL 16) bereitstellen, dann:
cd server && npm install && npm run dev      # API auf :3000, führt Migrationen aus
cd web && npm install && npm run dev         # Oberfläche auf :5173
cd server && npm test
cd server && npm run demo-daten               # Beispieldaten anlegen (Server muss laufen)
```

Beträge werden in Rappen gespeichert, Prozentwerte in Basispunkten (810 = 8.1 %).
