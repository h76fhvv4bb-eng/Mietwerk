# Mietwerk

Vermiet- und Eventtechnik-Software als Web-App: ein Server hält die Daten, gearbeitet wird im Browser auf Mac, Windows, Tablet oder Handy.

## Aufbau

Anmeldung mit Benutzer und Passwort, danach Wahl von **Mandant** (Firma) und **Lager**. Oben die Menüleiste **Datei, Stammdaten, Auftrag, Lager, Faktura, Statistik** und eine Symbolleiste mit Benutzerzeile. Listen und Masken öffnen sich als Fenster mit Titelzeile `[Mandant] Titel`.

| Bereich | Inhalt |
|---|---|
| Stammdaten | Adressen (Kunden, Interessenten, Lieferanten, Eventlocations, Mitarbeiter) mit Reitern Adresse, Kommunikation (beliebig viele Nummern), Location (Zufahrt, Strom, Rigging, Hausordnung, Rauchverbot) mit Räumen/Flächen, Ansprechpartner, Kontakthistorie mit Wiedervorlage, Rechnung & Bank (Bonität, Kreditlimite, IBAN), Notizen mit Popup-Hinweis im Auftrag, Vorgänge; **separate Rechnungsadressen**; Ansprechpartnerliste. Artikelliste mit Warengruppenbaum und Bundle-Filter; Artikelmaske mit Reitern Artikel, Miete, Verkauf & Konten, **Bundle / Material**, Masse & Technik, Texte, Lagerbestand (Geräte mit Zustand, Garantie, Eigentümer), Lieferanten, Historie; **QR-Etiketten**; Artikelsuche |
| Auftrag | Vorgangsliste mit Filter Angebot/Auftrag/Rechnung, Bearbeiter und Volltextsuche; Angebots-/Auftragsmaske mit Kundendaten, Dispo- und Eventzeit, Rabatt Miete/Verkauf, Kapiteln, Positionstypen (Artikel, freie Position, Service, Transport, Überschrift, Zwischensumme), Spare-Menge, Verfügbarkeit und Konditionen; Disposition mit Konfliktliste; **TeamAgenda** (Zeitleiste und Monat) |
| Lager | Packscheine mit Soll/Ist, Check-Out und Check-In per QR-Code, Handscanner oder Kamera; Rückkehrerliste |
| Faktura | Einzelrechnung, **Sammelrechnung**, **Monatsabrechnung**, Ausstellen, Zahlungseingang, Storno-Gutschrift, Mahn- & OP-Liste |
| Statistik | Artikel-Umsatz, Kunden-Umsatz, Faktura-Umsatz pro Monat |
| Einstellungen | Benutzer mit Rollen und Kürzel, Mandanten und Lager, Faktorenstaffeln |

**Bundles:** Ein Artikel kann festes Material (immer dabei, mitdisponiert, ohne Preis), optionales Material, optionale Artikel (eigene Position mit Preis) und Alternativen haben; Bundles dürfen verschachtelt sein. Ein **virtuelles Bundle** (Set) hat keinen eigenen Bestand und ist so oft verfügbar, wie sein festes Material es zulässt. Beim Einfügen in einen Auftrag öffnet sich der Dialog *Bundle-Optionen*.

**Fenster** lassen sich an der Titelzeile verschieben und an Rand und Ecke in der Grösse ändern; Doppelklick maximiert. Der Browser merkt sich Position und Grösse je Fenstertyp.

Eventzeit (wird berechnet) und Dispozeit (Material ist blockiert, inkl. Auf-/Abbau) sind getrennt. Berechnungstage kommen aus der Staffel des Artikels und lassen sich pro Auftrag überschreiben.

Beim ersten Start fragt die App nach dem ersten Administrator und dem Firmennamen. Die Demodaten (`npm run demo-daten` im Ordner `server`) legen den Benutzer **Demo Admin** mit Passwort `demo1234` an.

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
