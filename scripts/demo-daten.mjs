// Legt Demodaten über die API an: node scripts/demo-daten.mjs [http://localhost:3000]
// Bei leerer Datenbank wird ein Admin "Demo Admin" mit Passwort "demo1234" angelegt.
const base = (process.argv[2] ?? 'http://localhost:3000') + '/api'
let cookie = ''
async function api(path, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined })
  const set = r.headers.get('set-cookie')
  if (set) cookie = set.split(';')[0]
  const d = await r.json()
  if (!r.ok) throw new Error(`${path}: ${d.error}`)
  return d
}
const day = (offset, h = 8) => { const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(h, 0, 0, 0); return d.toISOString() }

if ((await api('/auth/setup-needed')).needed)
  await api('/auth/setup', { name: 'Demo Admin', email: 'admin@example.invalid', password: 'demo1234', mandant_name: 'Rampenlicht Eventsupport', mandant_code: 'RLE' })
const admin = (await api('/auth/users')).find((u) => u.name === 'Demo Admin')
await api('/auth/login', { user_id: admin.id, password: 'demo1234' })
await api('/users', { name: 'Lager Team', email: 'lager@example.invalid', role: 'lager', password: 'demo1234' })

const licht = await api('/categories', { name: 'Licht' })
const ton = await api('/categories', { name: 'Ton' })
const kabel = await api('/categories', { name: 'Kabel & Zubehör' })
await api('/categories', { name: 'Moving Heads', parent_id: licht.id })

// Eine Rechnungsadresse (eigene Adresse), die bei zwei Kunden als Rechnungsempfänger hinterlegt ist
const holding = await api('/customers', { kind: 'billing', company: 'Alpen Holding AG', matchcode: 'HOLDING', attention: 'Kreditoren', street: 'Postfach 100', zip: '6300', city: 'Zug', invoice_reference: 'KST 4711', invoice_email: 'kreditoren@alpenholding.example', billing_mode: 'monthly' })
const kunde = await api('/customers', { kind: 'customer', company: 'Alpenevent GmbH', matchcode: 'ALPEN', street: 'Bahnhofstrasse 12', zip: '8001', city: 'Zürich', phone: '044 000 00 00', email: 'info@alpenevent.example', billing_mode: 'monthly', invoice_recipient_id: holding.id })
await api('/customers', { kind: 'customer', company: 'Alpen Catering AG', matchcode: 'ALPCAT', street: 'Seeweg 4', zip: '6300', city: 'Zug', invoice_recipient_id: holding.id })
await api(`/customers/${kunde.id}/contacts`, { first_name: 'Lea', last_name: 'Muster', role: 'Projektleitung', email: 'lea@alpenevent.example' })
const kunde2 = await api('/customers', { kind: 'customer', company: 'Musikverein Seetal', street: 'Dorfplatz 3', zip: '5707', city: 'Seengen' })
await api('/customers', { kind: 'prospect', company: 'Stadtfest Aarau', city: 'Aarau' })
const loc = await api('/customers', { kind: 'location', company: 'Kongresshaus Seeblick', street: 'Seestrasse 1', zip: '6000', city: 'Luzern', region: 'LU',
  location_category: 'Kongresszentrum', capacity: 900, smoke_ban: true, venue_manager: 'Hausdienst', venue_manager_phone: '041 000 00 10',
  access_info: 'Anlieferung über Hof Nord, Einfahrtshöhe 3.8 m, Ladezone für 1 LKW', loading_info: 'Warenlift 2.0 × 3.0 m, 2 t; Rampe zum Saal',
  power_info: 'Saal: 2× CEE 32 A Bühne links, 1× CEE 63 A Regie', rigging_info: '6 Hängepunkte über Bühne, je 250 kg', house_rules: 'Aufbau ab 7 Uhr, Abbau bis 2 Uhr; Boden abdecken',
  popup_info: 'Hausdienst 1 Tag vor Aufbau informieren' })
await api(`/customers/${loc.id}/rooms`, [
  { name: 'Grosser Saal', area_m2: 720, length_m: 36, width_m: 20, height_m: 9, capacity_seated: 650, capacity_standing: 900, power: '2× CEE 32 A, 1× CEE 63 A', rigging: '6 Punkte à 250 kg' },
  { name: 'Foyer', area_m2: 260, capacity_standing: 300, power: '4× T13', notes: 'Glasfront, kein Nebel' },
], 'PUT')
await api(`/customers/${kunde.id}/comm`, [{ kind: 'phone', label: 'Notfall Eventtag', value: '079 000 00 00' }, { kind: 'email', label: 'Buchhaltung', value: 'buchhaltung@alpenevent.example' }], 'PUT')
await api(`/customers/${kunde.id}/activities`, { kind: 'phone', subject: 'Anfrage Firmenjubiläum', text: 'Licht und Ton für 300 Personen, Offerte bis Freitag', duration_min: 15, follow_up: day(2).slice(0, 10) })
await api('/customers', { kind: 'supplier', company: 'Licht-Grosshandel AG', city: 'Bern' })

const spot = await api('/articles', { name: 'LED-Spot RGBW 200W', short_name: 'LED-Spot', category_id: licht.id, day_price: 4500, weekend_price: 6750, replacement_value: 120000, weight_g: 6500, storage_place: 'R1-A3' })
const mh = await api('/articles', { name: 'Moving Head Wash', category_id: licht.id, day_price: 9500, storage_place: 'R1-B1' })
const box = await api('/articles', { name: 'Aktivlautsprecher 12"', category_id: ton.id, day_price: 6000, storage_place: 'R2-A1', bundle_type: 'bundle', weight_g: 16000 })
const xlr = await api('/articles', { name: 'XLR-Kabel 10 m', category_id: kabel.id, tracking: 'bulk', bulk_quantity: 80, day_price: 300 })
const strom = await api('/articles', { name: 'Schuko-Verlängerung 5 m', category_id: kabel.id, tracking: 'bulk', bulk_quantity: 60, day_price: 200 })
const stativ = await api('/articles', { name: 'Boxenstativ', category_id: ton.id, tracking: 'bulk', bulk_quantity: 12, day_price: 800 })
await api('/articles', { name: 'Techniker / Stunde', kind: 'service', day_price: 9500 })
const mischpult = await api('/articles', { name: 'Digitalmischpult 16 Kanäle', category_id: ton.id, tracking: 'bulk', bulk_quantity: 3, day_price: 12000, weight_g: 9000 })
const mic = await api('/articles', { name: 'Gesangsmikrofon dynamisch', category_id: ton.id, tracking: 'bulk', bulk_quantity: 20, day_price: 1500, weight_g: 300 })
const micStativ = await api('/articles', { name: 'Mikrofonstativ', category_id: ton.id, tracking: 'bulk', bulk_quantity: 20, day_price: 500 })
const funk = await api('/articles', { name: 'Funkmikrofon Handsender', category_id: ton.id, tracking: 'bulk', bulk_quantity: 6, day_price: 4500 })
const sub = await api('/articles', { name: 'Subwoofer 18"', category_id: ton.id, tracking: 'bulk', bulk_quantity: 4, day_price: 8000, weight_g: 42000 })
for (let i = 1; i <= 8; i++) await api(`/articles/${spot.id}/devices`, { inventory_no: `${spot.number}-${String(i).padStart(3, '0')}`, serial_number: `SPT24${100 + i}`, next_check: '2027-03-31' })
for (let i = 1; i <= 4; i++) await api(`/articles/${mh.id}/devices`, { inventory_no: `${mh.number}-${String(i).padStart(3, '0')}`, serial_number: `MH${500 + i}` })
for (let i = 1; i <= 6; i++) await api(`/articles/${box.id}/devices`, { inventory_no: `${box.number}-${String(i).padStart(3, '0')}`, serial_number: `BX${900 + i}` })
await api(`/articles/${box.id}/components`, [{ component_id: stativ.id, quantity: 1, kind: 'fixed' }, { component_id: strom.id, quantity: 1, kind: 'fixed' }, { component_id: xlr.id, quantity: 1, kind: 'optional' }], 'PUT')
await api(`/articles/${spot.id}/components`, [{ component_id: strom.id, quantity: 1, kind: 'fixed' }], 'PUT')
await api(`/articles/${mh.id}/components`, [{ component_id: strom.id, quantity: 1, kind: 'fixed' }, { component_id: spot.id, quantity: 1, kind: 'alternative', note: 'günstiger, weniger Leistung' }], 'PUT')
// Virtuelles Bundle: kein eigener Bestand, verfügbar solange das Material verfügbar ist
const pa = await api('/articles', { name: 'PA-Set klein (bis 150 Pers.)', short_name: 'PA klein', category_id: ton.id, bundle_type: 'virtual', tracking: 'bulk', day_price: 29000,
  long_text: '2 Aktivlautsprecher auf Stativ, Digitalmischpult, 2 Gesangsmikrofone, Verkabelung' })
await api(`/articles/${pa.id}/components`, [
  { component_id: box.id, quantity: 2, kind: 'fixed' }, { component_id: mischpult.id, quantity: 1, kind: 'fixed' },
  { component_id: mic.id, quantity: 2, kind: 'fixed' }, { component_id: micStativ.id, quantity: 2, kind: 'fixed', no_print: false },
  { component_id: xlr.id, quantity: 6, kind: 'fixed', no_print: true },
  { component_id: funk.id, quantity: 2, kind: 'optional', note: 'statt Kabelmikrofon' },
  { component_id: sub.id, quantity: 1, kind: 'accessory', note: 'für Musik mit Bass' },
], 'PUT')

const a1 = await api('/orders', { customer_id: kunde.id, status: 'confirmed', title: 'Firmenjubiläum', location_id: loc.id, venue: 'Kongresshaus Seeblick',
  start_at: day(3), end_at: day(5), dispo_start: day(2, 14), dispo_end: day(6, 12), items: [{ item_type: 'chapter', text: 'Lichttechnik' }, { article_id: spot.id, quantity: 6 }, { item_type: 'chapter', text: 'Audiotechnik' },
    { article_id: box.id, quantity: 4, spare_quantity: 1 }, { item_type: 'chapter', text: 'Dienstleistung' },
    { item_type: 'service', text: 'Techniker Auf- und Abbau', quantity: 2, unit_price: 47500 }, { item_type: 'transport', text: 'Transport Lieferwagen', unit_price: 12000 }] })
await api('/orders', { customer_id: kunde2.id, status: 'quote', title: 'Jahreskonzert', start_at: day(10), end_at: day(11), items: [{ article_id: box.id, quantity: 4 }, { article_id: mh.id, quantity: 4 }] })
await api('/orders', { customer_id: kunde.id, status: 'confirmed', title: 'Messestand', start_at: day(4), end_at: day(6), items: [{ article_id: spot.id, quantity: 4 }] })
const alt = await api('/orders', { customer_id: kunde2.id, status: 'confirmed', title: 'Frühlingsfest', start_at: day(-20), end_at: day(-18), items: [{ article_id: box.id, quantity: 2 }, { article_id: xlr.id, quantity: 6 }] })
const ps = await api(`/orders/${a1.id}/packing-notes`, {})
await api(`/packing-notes/${ps.id}/scan`, { code: `${spot.number}-001`, direction: 'out' })
await api(`/packing-notes/${ps.id}/scan`, { code: `${spot.number}-002`, direction: 'out' })
const ps2 = await api(`/orders/${alt.id}/packing-notes`, {})
await api(`/packing-notes/${ps2.id}/scan`, { code: `${box.number}-005`, direction: 'out' })
await api(`/packing-notes/${ps2.id}/scan`, { code: xlr.number, direction: 'out', quantity: 6 })
const inv = await api(`/invoices/from-order/${alt.id}`, {})
await api(`/invoices/${inv.id}/issue`, {})
console.log('Demodaten angelegt.')
