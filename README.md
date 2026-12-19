# Mietwerk

Vermiet- und Eventtechnik-Software als Web-App: ein Server hält die Daten, gearbeitet wird im Browser auf Mac, Windows, Tablet oder Handy.

## Funktionen (Stand Grundgerüst)

- **Adressen** mit beliebig vielen **separaten Rechnungsadressen** (eine als Standard, pro Auftrag wählbar)
- **Artikel** als Einzelgeräte (Seriennummer, Inventarnummer) oder Mengenartikel, **QR-Code pro Gerät**, Etikettendruck
- **Offerten und Aufträge** mit Mietzeitraum, Mietfaktoren und Verfügbarkeitsprüfung
- **Materialdisposition**: Belegung pro Artikel und Tag, Konfliktliste bei Überbuchung
- **Lager-Scan**: Material per Handykamera oder Handscanner aus- und einbuchen
- **Rechnungen**: Einzelrechnung, **Sammelrechnung** über mehrere Aufträge, **Monatsabrechnung** pro Kunde; CHF, MWST, 5-Rappen-Rundung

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
cd server && node --import tsx --test src/*.test.ts
```

Beträge werden in Rappen gespeichert, Prozentwerte in Basispunkten (810 = 8.1 %).
