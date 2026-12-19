import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, deviceStatus, fmtDate, orderStatus } from '../api'
import { Field, MaskFooter, MoneyField, Tabs, pick } from '../components/ui'

const keys = ['name', 'short_name', 'category_id', 'kind', 'tracking', 'bulk_quantity', 'day_price', 'weekend_price', 'sale_price', 'purchase_price',
  'vat_rate_bp', 'not_discountable', 'replacement_value', 'weight_g', 'dimensions', 'power_w', 'setup_minutes', 'ean', 'manufacturer',
  'storage_place', 'min_stock', 'check_interval_months', 'description', 'active']
const deviceKeys = ['serial_number', 'inventory_no', 'status', 'location', 'purchase_date', 'purchase_price', 'last_check', 'next_check', 'notes']
const compKind: Record<string, string> = { fixed: 'Festes Zubehör', optional: 'Optional', alternative: 'Alternative' }

export default function ArticleMask() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const isNew = id === 'neu'
  const nav = useNavigate()
  const [a, setA] = useState<any>(isNew ? { kind: 'rental', tracking: 'serial', bulk_quantity: 0, day_price: 0, sale_price: 0, vat_rate_bp: 810, active: true, not_discountable: false, category_id: params.get('wg') ? Number(params.get('wg')) : null, devices: [], components: [], history: [] } : null)
  const [cats, setCats] = useState<any[]>([])
  const [articles, setArticles] = useState<any[]>([])
  const [dev, setDev] = useState<any>(null)
  const [labels, setLabels] = useState(false)
  const [msg, setMsg] = useState('')
  const load = () => api(`/articles/${id}`).then(setA)
  useEffect(() => { api('/categories').then(setCats); api('/articles').then(setArticles); if (!isNew) load() }, [id])
  if (!a) return null
  const set = (k: string) => (v: any) => setA({ ...a, [k]: v })

  async function save() {
    try {
      const body = { ...pick(a, keys), category_id: a.category_id ? Number(a.category_id) : null, bulk_quantity: Number(a.bulk_quantity ?? 0),
        day_price: a.day_price ?? 0, sale_price: a.sale_price ?? 0, vat_rate_bp: Number(a.vat_rate_bp), active: !!a.active, not_discountable: !!a.not_discountable }
      if (isNew) { const r = await api('/articles', { body }); nav(`/artikel/${r.id}`, { replace: true }); return }
      await api(`/articles/${id}`, { method: 'PUT', body })
      await api(`/articles/${id}/components`, { method: 'PUT', body: a.components.map((k: any) => ({ component_id: Number(k.component_id), quantity: Number(k.quantity), kind: k.kind })) })
      setMsg('Gespeichert'); load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function saveDevice() {
    try {
      const body: Record<string, any> = { ...pick(dev, deviceKeys), status: dev.status || 'available' }
      for (const k of ['purchase_date', 'last_check', 'next_check']) if (!body[k]) body[k] = null
      if (dev.id) await api(`/devices/${dev.id}`, { method: 'PUT', body }); else await api(`/articles/${id}/devices`, { body })
      setDev(null); load()
    } catch (e: any) { setMsg(e.message) }
  }
  const setDevF = (k: string) => (v: any) => setDev({ ...dev, [k]: v })

  if (labels) return (
    <>
      <MaskFooter><button className="primary" onClick={() => print()}>Etiketten drucken</button><button onClick={() => setLabels(false)}>Zurück</button></MaskFooter>
      <div className="labels">
        {(a.tracking === 'serial' ? a.devices : [null]).map((d: any) => (
          <div className="label" key={d?.id ?? 'a'}>
            <img src={d ? `/api/qr/device/${d.id}.svg` : `/api/qr/article/${a.id}.svg`} alt="QR" />
            <div><b>{a.short_name || a.name}</b><small>{d ? d.inventory_no : a.number}</small>{d?.serial_number && <small>SN {d.serial_number}</small>}</div>
          </div>
        ))}
      </div>
    </>
  )

  const tabs = isNew ? ['Allgemein', 'Preise', 'Maße & Werte'] : ['Allgemein', 'Preise', a.tracking === 'serial' ? 'Geräte' : 'Bestand', 'Materialliste', 'Maße & Werte', 'Artikelhistorie']
  return (
    <>
      <div className="maskhead">
        <h1>{isNew ? 'Neuer Artikel' : `${a.number} · ${a.name}`}</h1>
        <span className="spacer" />
        {!isNew && <button onClick={() => setLabels(true)}>QR-Etiketten</button>}
      </div>
      <Tabs tabs={tabs}>
        {(tab) => <>
          {tab === 'Allgemein' && <div className="grid">
            <Field label="Bezeichnung" value={a.name} onChange={set('name')} />
            <Field label="Kurzname (Etikett)" value={a.short_name} onChange={set('short_name')} />
            <Field label="Warengruppe" value={a.category_id ?? ''} onChange={set('category_id')} options={[['', '–'], ...cats.map((c) => [c.id, c.name] as [number, string])]} />
            <Field label="Artikeltyp" value={a.kind} onChange={set('kind')} options={[['rental', 'Mietartikel'], ['sale', 'Verkaufsartikel'], ['service', 'Dienstleistung']]} />
            <Field label="Bestandsführung" value={a.tracking} onChange={set('tracking')} options={[['serial', 'Einzelartikel (mit Geräten)'], ['bulk', 'Mengenartikel']]} />
            <Field label="Lagerplatz" value={a.storage_place} onChange={set('storage_place')} />
            <Field label="Hersteller" value={a.manufacturer} onChange={set('manufacturer')} />
            <Field label="EAN / Barcode" value={a.ean} onChange={set('ean')} />
            <Field label="Aktiv" type="checkbox" value={a.active} onChange={set('active')} />
            <Field label="Beschreibung (erscheint auf Angebot)" type="textarea" wide value={a.description} onChange={set('description')} />
          </div>}
          {tab === 'Preise' && <div className="grid">
            <MoneyField label="Mietpreis / Tag CHF" value={a.day_price} onChange={set('day_price')} />
            <MoneyField label="Mietpreis / Wochenende CHF" value={a.weekend_price} onChange={set('weekend_price')} />
            <MoneyField label="VK-Preis netto CHF" value={a.sale_price} onChange={set('sale_price')} />
            <MoneyField label="EK-Preis netto CHF" value={a.purchase_price} onChange={set('purchase_price')} />
            <MoneyField label="Versicherungs-/Wiederbeschaffungswert CHF" value={a.replacement_value} onChange={set('replacement_value')} />
            <Field label="MWST-Satz" value={a.vat_rate_bp} onChange={(v) => set('vat_rate_bp')(Number(v))} options={[[810, '8.1 % Normalsatz'], [260, '2.6 % reduziert'], [380, '3.8 % Beherbergung'], [0, '0 % befreit']]} />
            <Field label="Nicht rabattierbar" type="checkbox" value={a.not_discountable} onChange={set('not_discountable')} />
          </div>}
          {tab === 'Maße & Werte' && <div className="grid">
            <Field label="Gewicht (g)" type="number" value={a.weight_g} onChange={set('weight_g')} />
            <Field label="B / H / T (cm)" value={a.dimensions} onChange={set('dimensions')} />
            <Field label="Leistung (W)" type="number" value={a.power_w} onChange={set('power_w')} />
            <Field label="Aufbauzeit (min)" type="number" value={a.setup_minutes} onChange={set('setup_minutes')} />
            <Field label="Mindestbestand" type="number" value={a.min_stock} onChange={set('min_stock')} />
            <Field label="Prüfintervall DGUV (Monate)" type="number" value={a.check_interval_months} onChange={set('check_interval_months')} />
          </div>}
          {tab === 'Bestand' && <div className="grid">
            <Field label="Bestandsmenge" type="number" value={a.bulk_quantity} onChange={set('bulk_quantity')} />
          </div>}
          {tab === 'Geräte' && <>
            <table>
              <thead><tr><th>QR</th><th>Inventar-Nr.</th><th>Seriennummer</th><th>Status</th><th>Standort</th><th>Kaufdatum</th><th>Nächste Prüfung</th></tr></thead>
              <tbody>{a.devices.map((d: any) => (
                <tr key={d.id} className="click" onClick={() => setDev(d)}>
                  <td><img src={`/api/qr/device/${d.id}.svg`} width={40} height={40} alt="" /></td>
                  <td>{d.inventory_no}</td><td>{d.serial_number}</td><td>{deviceStatus[d.status]}</td><td>{d.location}</td>
                  <td>{d.purchase_date && fmtDate(d.purchase_date)}</td>
                  <td className={d.next_check && new Date(d.next_check) < new Date() ? 'warn' : ''}>{d.next_check && fmtDate(d.next_check)}</td>
                </tr>))}
                {a.devices.length === 0 && <tr><td colSpan={7} className="muted">Noch keine Geräte erfasst.</td></tr>}</tbody>
            </table>
            <MaskFooter><button onClick={() => setDev({ status: 'available', inventory_no: `${a.number}-${String(a.devices.length + 1).padStart(3, '0')}` })}>Gerät hinzufügen</button></MaskFooter>
            {dev && <div className="panel">
              <div className="grid">
                <Field label="Inventar-Nr." value={dev.inventory_no} onChange={setDevF('inventory_no')} />
                <Field label="Seriennummer" value={dev.serial_number} onChange={setDevF('serial_number')} />
                <Field label="Status" value={dev.status} onChange={setDevF('status')} options={Object.entries(deviceStatus)} />
                <Field label="Standort" value={dev.location} onChange={setDevF('location')} />
                <Field label="Kaufdatum" type="date" value={dev.purchase_date} onChange={setDevF('purchase_date')} />
                <MoneyField label="Kaufpreis CHF" value={dev.purchase_price} onChange={setDevF('purchase_price')} />
                <Field label="Letzte Prüfung" type="date" value={dev.last_check} onChange={setDevF('last_check')} />
                <Field label="Nächste Prüfung" type="date" value={dev.next_check} onChange={setDevF('next_check')} />
                <Field label="Notizen" type="textarea" wide value={dev.notes} onChange={setDevF('notes')} />
              </div>
              <MaskFooter><button className="primary" onClick={saveDevice}>Übernehmen</button><button onClick={() => setDev(null)}>Abbrechen</button></MaskFooter>
            </div>}
          </>}
          {tab === 'Materialliste' && <>
            <p className="muted">Festes Zubehör wird beim Einsetzen des Artikels automatisch mitdisponiert und auf den Packschein gesetzt. Optionale Artikel und Alternativen werden im Auftrag vorgeschlagen.</p>
            <table>
              <thead><tr><th>Artikel</th><th className="num">Menge</th><th>Art</th><th></th></tr></thead>
              <tbody>{a.components.map((k: any, i: number) => (
                <tr key={i}>
                  <td><select value={k.component_id} onChange={(e) => setA({ ...a, components: a.components.map((x: any, j: number) => j === i ? { ...x, component_id: Number(e.target.value) } : x) })}>
                    {articles.filter((x) => x.id !== a.id).map((x) => <option key={x.id} value={x.id}>{x.number} · {x.name}</option>)}</select></td>
                  <td className="num"><input type="number" min={1} value={k.quantity} style={{ width: 70 }} onChange={(e) => setA({ ...a, components: a.components.map((x: any, j: number) => j === i ? { ...x, quantity: Number(e.target.value) } : x) })} /></td>
                  <td><select value={k.kind} onChange={(e) => setA({ ...a, components: a.components.map((x: any, j: number) => j === i ? { ...x, kind: e.target.value } : x) })}>
                    {Object.entries(compKind).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
                  <td><button onClick={() => setA({ ...a, components: a.components.filter((_: any, j: number) => j !== i) })}>Entfernen</button></td>
                </tr>))}</tbody>
            </table>
            <MaskFooter><button disabled={articles.length < 2} onClick={() => setA({ ...a, components: [...a.components, { component_id: articles.find((x) => x.id !== a.id)?.id, quantity: 1, kind: 'fixed' }] })}>Material hinzufügen</button></MaskFooter>
          </>}
          {tab === 'Artikelhistorie' && <table>
            <thead><tr><th>Vorgang</th><th>Status</th><th>Kunde</th><th>Projekt</th><th>Von</th><th>Bis</th><th className="num">Menge</th></tr></thead>
            <tbody>{a.history.map((h: any) => (
              <tr key={h.id} className="click" onClick={() => nav(`/auftraege/${h.id}`)}>
                <td>{h.number}</td><td><span className={`badge ${h.status}`}>{orderStatus[h.status]}</span></td><td>{h.customer_name}</td><td>{h.title}</td>
                <td>{fmtDate(h.start_at)}</td><td>{fmtDate(h.end_at)}</td><td className="num">{h.quantity}</td>
              </tr>))}</tbody>
          </table>}
        </>}
      </Tabs>
      <MaskFooter msg={msg}>
        <button className="primary" onClick={save}>Speichern</button>
        <button onClick={() => nav(-1)}>Schliessen</button>
      </MaskFooter>
    </>
  )
}
