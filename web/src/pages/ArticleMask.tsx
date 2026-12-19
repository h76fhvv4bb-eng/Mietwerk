import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { QrCode } from 'lucide-react'
import { api, customerName, deviceStatus, fmtDate, orderStatus } from '../api'
import { MoneyField, pick } from '../components/ui'
import Win from '../components/Win'

const keys = ['name', 'short_name', 'category_id', 'kind', 'tracking', 'bulk_quantity', 'day_price', 'weekend_price', 'sale_price', 'purchase_price',
  'vat_rate_bp', 'not_discountable', 'replacement_value', 'weight_g', 'dimensions', 'power_w', 'setup_minutes', 'ean', 'manufacturer',
  'storage_place', 'min_stock', 'check_interval_months', 'description', 'active', 'matchcode', 'unit', 'is_rental', 'is_sale', 'is_inventory',
  'dispo_control', 'flat_price', 'deposit', 'long_text', 'tech_details', 'scope_of_delivery', 'pack_info', 'manufacturer_no', 'only_as_material',
  'checkout_serial_only', 'factor_table_id', 'sale_stock']
const bools = ['not_discountable', 'active', 'is_rental', 'is_sale', 'is_inventory', 'dispo_control', 'only_as_material', 'checkout_serial_only']
const ints = ['bulk_quantity', 'weight_g', 'power_w', 'setup_minutes', 'min_stock', 'check_interval_months', 'sale_stock', 'vat_rate_bp']
const deviceKeys = ['serial_number', 'inventory_no', 'status', 'location', 'purchase_date', 'purchase_price', 'last_check', 'next_check', 'notes']
const vatOptions: [number, string][] = [[810, '8.1 %'], [260, '2.6 %'], [380, '3.8 %'], [0, '0 %']]
const textTabs: [string, string][] = [['description', 'Kurz'], ['long_text', 'Lang'], ['tech_details', 'Tech. Details'], ['scope_of_delivery', 'Lieferumfang'], ['pack_info', 'Packinfo']]

export default function ArticleMask() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const isNew = id === 'neu'
  const nav = useNavigate()
  const [a, setA] = useState<any>(isNew ? {
    kind: 'rental', tracking: 'serial', bulk_quantity: 0, day_price: 0, sale_price: 0, vat_rate_bp: 810, active: true, is_rental: true, is_sale: false,
    is_inventory: true, dispo_control: true, unit: 'Stk.', sale_stock: 0, category_id: params.get('wg') ? Number(params.get('wg')) : null,
    devices: [], components: [], suppliers: [], history: [],
  } : null)
  const [tab, setTab] = useState('Artikel')
  const [textTab, setTextTab] = useState('description')
  const [cats, setCats] = useState<any[]>([])
  const [articles, setArticles] = useState<any[]>([])
  const [suppliers, setSuppliers] = useState<any[]>([])
  const [tables, setTables] = useState<any[]>([])
  const [dev, setDev] = useState<any>(null)
  const [labels, setLabels] = useState(false)
  const [msg, setMsg] = useState('')
  const load = () => api(`/articles/${id}`).then(setA)
  useEffect(() => {
    api('/categories').then(setCats); api('/articles').then(setArticles); api('/factor-tables').then(setTables)
    api('/customers?kind=supplier').then(setSuppliers)
    if (!isNew) load()
  }, [id])
  if (!a) return null
  const set = (k: string) => (v: any) => setA({ ...a, [k]: v })
  const inp = (k: string, extra: any = {}) => <input value={a[k] ?? ''} onChange={(e) => set(k)(e.target.value)} {...extra} />
  const num = (k: string) => <input type="number" value={a[k] ?? ''} onChange={(e) => set(k)(e.target.value === '' ? null : Number(e.target.value))} />
  const chk = (k: string, label: string) => <label className="check"><input type="checkbox" checked={!!a[k]} onChange={(e) => set(k)(e.target.checked)} /> {label}</label>

  async function save(close = false) {
    try {
      const body: Record<string, any> = pick(a, keys)
      for (const k of bools) body[k] = !!body[k]
      for (const k of ints) if (body[k] != null && body[k] !== '') body[k] = Number(body[k]); else if (k !== 'vat_rate_bp') body[k] = k === 'bulk_quantity' || k === 'sale_stock' ? 0 : null
      body.category_id = a.category_id ? Number(a.category_id) : null
      body.factor_table_id = a.factor_table_id ? Number(a.factor_table_id) : null
      body.day_price = a.day_price ?? 0; body.sale_price = a.sale_price ?? 0
      body.kind = a.is_rental ? 'rental' : a.is_sale ? 'sale' : a.kind
      if (isNew) { const r = await api('/articles', { body }); nav(`/artikel/${r.id}`, { replace: true }); return }
      await api(`/articles/${id}`, { method: 'PUT', body })
      await api(`/articles/${id}/components`, { method: 'PUT', body: a.components.map((k: any) => ({ component_id: Number(k.component_id), quantity: Number(k.quantity), kind: k.kind })) })
      await api(`/articles/${id}/suppliers`, { method: 'PUT', body: a.suppliers.map((s: any) => ({ supplier_id: Number(s.supplier_id), supplier_number: s.supplier_number || null, purchase_price: s.purchase_price ?? null, preferred: !!s.preferred })) })
      if (close) { nav(-1); return }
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
  const setDevF = (k: string) => (e: { target: { value: string } }) => setDev({ ...dev, [k]: e.target.value })

  if (labels) return (
    <Win title={`QR-Etiketten ${a.number}`}>
      <div className="btnrow noprint" style={{ marginBottom: 8 }}><button className="primary" onClick={() => print()}>Etiketten drucken</button><button onClick={() => setLabels(false)}>Zurück</button></div>
      <div className="labels">
        {(a.tracking === 'serial' ? a.devices : [null]).map((d: any) => (
          <div className="label" key={d?.id ?? 'a'}>
            <img src={d ? `/api/qr/device/${d.id}.svg` : `/api/qr/article/${a.id}.svg`} alt="QR" />
            <div><b>{a.short_name || a.name}</b><small>{d ? d.inventory_no : a.number}</small>{d?.serial_number && <small>SN {d.serial_number}</small>}</div>
          </div>
        ))}
      </div>
    </Win>
  )

  const table = tables.find((t) => t.id === Number(a.factor_table_id)) ?? tables.find((t) => t.name === 'standard')
  const compRows = (kind: string) => a.components.map((k: any, i: number) => [k, i]).filter(([k]: any) => k.kind === kind || (kind === 'optional' && k.kind === 'alternative'))
  const setComp = (i: number, patch: any) => setA({ ...a, components: a.components.map((x: any, j: number) => j === i ? { ...x, ...patch } : x) })
  const setSup = (i: number, patch: any) => setA({ ...a, suppliers: a.suppliers.map((x: any, j: number) => j === i ? { ...x, ...patch } : x) })
  const others = articles.filter((x) => x.id !== a.id)
  const compTable = (kind: 'fixed' | 'optional', title: string) => (
    <>
      <div className="sect">{title}</div>
      <table className="postable">
        <thead><tr><th style={{ width: 70 }}>Anzahl</th><th>Artikel</th>{kind === 'optional' && <th style={{ width: 110 }}>Art</th>}<th style={{ width: 30 }}></th></tr></thead>
        <tbody>
          {compRows(kind).map(([k, i]: any) => (
            <tr key={i}>
              <td><input type="number" min={1} value={k.quantity} onChange={(e) => setComp(i, { quantity: Number(e.target.value) })} /></td>
              <td><select value={k.component_id} onChange={(e) => setComp(i, { component_id: Number(e.target.value) })}>
                {others.map((x) => <option key={x.id} value={x.id}>{x.number} · {x.name}</option>)}</select></td>
              {kind === 'optional' && <td><select value={k.kind} onChange={(e) => setComp(i, { kind: e.target.value })}><option value="optional">optional</option><option value="alternative">Alternative</option></select></td>}
              <td><button title="Entfernen" onClick={() => setA({ ...a, components: a.components.filter((_: any, j: number) => j !== i) })}>×</button></td>
            </tr>
          ))}
          {compRows(kind).length === 0 && <tr><td colSpan={4} className="muted">–</td></tr>}
        </tbody>
      </table>
      <div className="btnrow" style={{ marginTop: 3 }}>
        <button disabled={isNew || others.length === 0} onClick={() => setA({ ...a, components: [...a.components, { component_id: others[0]?.id, quantity: 1, kind }] })}>+ Material</button>
      </div>
    </>
  )

  const tabs = ['Artikel', 'Miete', 'Verkauf', 'Lagerbestand', 'Lieferanten', 'Historie']
  const info = <>
    {chk('active', 'Aktiv')}
    <span className="spacer" />
    <span className="muted">Artikel-Nr. <b>{a.number ?? 'neu'}</b></span>
    {!isNew && <button onClick={() => setLabels(true)} title="QR-Etiketten drucken"><QrCode size={14} /> QR-Etiketten</button>}
  </>
  return (
    <Win title={isNew ? 'Neuer Artikel' : `Artikel ${a.number} ${a.name}`} info={info} wide>
      <div className="tabbar">
        {tabs.map((t) => <button key={t} disabled={isNew && t !== 'Artikel' && t !== 'Miete' && t !== 'Verkauf'} className={t === tab ? 'tab active' : 'tab'} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div className="tabbody">
        {tab === 'Artikel' && <div className="cols2">
          <div>
            <div className="sect">Allgemein</div>
            <div className="form2">
              <label>Name</label>{inp('name', { autoFocus: isNew })}
              <label>Kurzname (Etikett)</label>{inp('short_name')}
              <label>Matchcode</label>{inp('matchcode')}
              <label>Warengruppe</label>
              <select value={a.category_id ?? ''} onChange={(e) => set('category_id')(e.target.value)}>
                <option value="">–</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <label>Einheit</label>{inp('unit')}
              <label>Lagerplatz</label>{inp('storage_place')}
            </div>
            <div className="sect">Kategorie</div>
            <div className="btnrow">{chk('is_inventory', 'Inventar')}{chk('is_rental', 'Miete')}{chk('is_sale', 'Verkauf')}
              <label className="check"><input type="checkbox" checked={a.kind === 'service'} onChange={(e) => setA({ ...a, kind: e.target.checked ? 'service' : 'rental', is_rental: !e.target.checked && a.is_rental })} /> Dienstleistung</label></div>
            <div className="sect">Bestandserfassung</div>
            <div className="form2">
              <label>Erfassung</label>
              <select value={a.tracking} onChange={(e) => set('tracking')(e.target.value)}>
                <option value="serial">Einzelartikel (Inventar-/Seriennummern)</option><option value="bulk">Mengenartikel</option>
              </select>
            </div>
            <div className="btnrow" style={{ flexWrap: 'wrap', marginTop: 4 }}>
              {chk('dispo_control', 'Dispositionskontrolle')}{chk('only_as_material', 'nur als Material')}{chk('checkout_serial_only', 'Check-Out nur per Seriennummer')}
            </div>
            <div className="sect">Herstellerangaben</div>
            <div className="form2">
              <label>Hersteller</label>{inp('manufacturer')}
              <label>Hersteller-Art.-Nr.</label>{inp('manufacturer_no')}
              <label>EAN / Barcode</label>{inp('ean')}
            </div>
          </div>
          <div>
            <div className="sect">Texte</div>
            <div className="chapters" style={{ background: 'transparent', padding: 0 }}>
              {textTabs.map(([k, l]) => <button key={k} className={textTab === k ? 'active' : ''} onClick={() => setTextTab(k)}>{l}</button>)}
            </div>
            <textarea rows={8} style={{ width: '100%' }} value={a[textTab] ?? ''} onChange={(e) => set(textTab)(e.target.value)}
              placeholder={textTab === 'description' ? 'Kurztext, erscheint auf Angebot und Rechnung' : ''} />
            <div className="sect">Masse & Werte</div>
            <div className="form2">
              <label>Gewicht (g)</label>{num('weight_g')}
              <label>B / H / T (cm)</label>{inp('dimensions')}
              <label>Leistung (W)</label>{num('power_w')}
              <label>Aufbauzeit (min)</label>{num('setup_minutes')}
              <label>Prüfintervall (Mt.)</label>{num('check_interval_months')}
            </div>
          </div>
        </div>}

        {tab === 'Miete' && <div className="cols2">
          <div>
            <div className="sect">Mietpreise</div>
            <div className="form2">
              <label>Pauschalpreis</label><MoneyField label="" value={a.flat_price} onChange={set('flat_price')} />
              <label>Mietpreis / Tag</label><MoneyField label="" value={a.day_price} onChange={set('day_price')} />
              <label>Wochenendpreis</label><MoneyField label="" value={a.weekend_price} onChange={set('weekend_price')} />
              <label>MwSt</label>
              <select value={a.vat_rate_bp} onChange={(e) => set('vat_rate_bp')(Number(e.target.value))}>{vatOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <label>Kaution</label><MoneyField label="" value={a.deposit} onChange={set('deposit')} />
              <label>Wiederbeschaffung</label><MoneyField label="" value={a.replacement_value} onChange={set('replacement_value')} />
              <span />{chk('not_discountable', 'nicht rabattierbar')}
            </div>
            <div className="sect">Staffel</div>
            <select value={a.factor_table_id ?? ''} onChange={(e) => set('factor_table_id')(e.target.value)} style={{ marginBottom: 4 }}>
              <option value="">Standard</option>{tables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <table style={{ maxWidth: 320 }}>
              <thead><tr><th className="num">Tage</th><th className="num">Faktor</th><th className="num">Preis CHF</th></tr></thead>
              <tbody>{(table?.rows ?? []).slice(0, 14).map((r: any) => (
                <tr key={r.days}><td className="num">{r.days}</td><td className="num">{(r.factor_milli / 1000).toFixed(2)}</td>
                  <td className="num">{((a.day_price ?? 0) * r.factor_milli / 100000).toFixed(2)}</td></tr>))}</tbody>
            </table>
          </div>
          <div>
            {compTable('fixed', 'Festes Material (wird automatisch mitgebucht)')}
            {compTable('optional', 'Optionales Material / Alternativen')}
            {isNew && <p className="muted">Material kann nach dem ersten Sichern erfasst werden.</p>}
          </div>
        </div>}

        {tab === 'Verkauf' && <div className="form2" style={{ maxWidth: 420 }}>
          <label>VK-Preis netto</label><MoneyField label="" value={a.sale_price} onChange={set('sale_price')} />
          <label>EK-Preis netto</label><MoneyField label="" value={a.purchase_price} onChange={set('purchase_price')} />
          <label>MwSt</label>
          <select value={a.vat_rate_bp} onChange={(e) => set('vat_rate_bp')(Number(e.target.value))}>{vatOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <label>Verkaufsbestand</label>{num('sale_stock')}
          <label>Mindestbestand</label>{num('min_stock')}
        </div>}

        {tab === 'Lagerbestand' && (a.tracking === 'bulk'
          ? <div className="form2" style={{ maxWidth: 420 }}><label>Mietbestand (Menge)</label>{num('bulk_quantity')}<label>Lagerplatz</label>{inp('storage_place')}</div>
          : <>
            <table>
              <thead><tr><th>QR</th><th>Inventar-Nr.</th><th>Serien-Nr.</th><th>Status</th><th>Standort</th><th>Kaufdatum</th><th>Nächste Prüfung</th></tr></thead>
              <tbody>{a.devices.map((d: any) => (
                <tr key={d.id} className="click" onClick={() => setDev(d)}>
                  <td><img src={`/api/qr/device/${d.id}.svg`} width={34} height={34} alt="" /></td>
                  <td>{d.inventory_no}</td><td>{d.serial_number}</td><td>{deviceStatus[d.status]}</td><td>{d.location}</td>
                  <td>{d.purchase_date && fmtDate(d.purchase_date)}</td>
                  <td className={d.next_check && new Date(d.next_check) < new Date() ? 'warn' : ''}>{d.next_check && fmtDate(d.next_check)}</td>
                </tr>))}
                {a.devices.length === 0 && <tr><td colSpan={7} className="muted">Noch keine Geräte erfasst.</td></tr>}</tbody>
            </table>
            <div className="btnrow" style={{ marginTop: 4 }}>
              <button onClick={() => setDev({ status: 'available', inventory_no: `${a.number}-${String(a.devices.length + 1).padStart(3, '0')}` })}>+ Gerät</button>
            </div>
            {dev && <div className="panel" style={{ marginTop: 6 }}>
              <div className="form2" style={{ maxWidth: 520 }}>
                <label>Inventar-Nr.</label><input value={dev.inventory_no ?? ''} onChange={setDevF('inventory_no')} />
                <label>Serien-Nr.</label><input value={dev.serial_number ?? ''} onChange={setDevF('serial_number')} />
                <label>Status</label><select value={dev.status} onChange={setDevF('status')}>{Object.entries(deviceStatus).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                <label>Standort</label><input value={dev.location ?? ''} onChange={setDevF('location')} />
                <label>Kaufdatum</label><input type="date" value={dev.purchase_date ?? ''} onChange={setDevF('purchase_date')} />
                <label>Kaufpreis</label><MoneyField label="" value={dev.purchase_price} onChange={(v) => setDev({ ...dev, purchase_price: v })} />
                <label>Letzte Prüfung</label><input type="date" value={dev.last_check ?? ''} onChange={setDevF('last_check')} />
                <label>Nächste Prüfung</label><input type="date" value={dev.next_check ?? ''} onChange={setDevF('next_check')} />
                <label>Notizen</label><textarea rows={2} value={dev.notes ?? ''} onChange={setDevF('notes')} />
              </div>
              <div className="btnrow" style={{ marginTop: 6 }}><button className="primary" onClick={saveDevice}>Übernehmen</button><button onClick={() => setDev(null)}>Abbrechen</button></div>
            </div>}
          </>)}

        {tab === 'Lieferanten' && <>
          <table className="postable">
            <thead><tr><th>Lieferant</th><th style={{ width: 160 }}>Bestell-Nr.</th><th style={{ width: 120 }}>EK netto</th><th style={{ width: 70 }}>Haupt</th><th style={{ width: 30 }}></th></tr></thead>
            <tbody>
              {a.suppliers.map((s: any, i: number) => (
                <tr key={i}>
                  <td><select value={s.supplier_id} onChange={(e) => setSup(i, { supplier_id: Number(e.target.value) })}>
                    {suppliers.map((x) => <option key={x.id} value={x.id}>{x.number} · {customerName(x)}</option>)}</select></td>
                  <td><input value={s.supplier_number ?? ''} onChange={(e) => setSup(i, { supplier_number: e.target.value })} /></td>
                  <td><MoneyField label="" value={s.purchase_price} onChange={(v) => setSup(i, { purchase_price: v })} /></td>
                  <td><input type="checkbox" checked={!!s.preferred} onChange={(e) => setSup(i, { preferred: e.target.checked })} /></td>
                  <td><button onClick={() => setA({ ...a, suppliers: a.suppliers.filter((_: any, j: number) => j !== i) })}>×</button></td>
                </tr>
              ))}
              {a.suppliers.length === 0 && <tr><td colSpan={5} className="muted">Keine Lieferanten zugeordnet.</td></tr>}
            </tbody>
          </table>
          <div className="btnrow" style={{ marginTop: 4 }}>
            <button disabled={suppliers.length === 0} onClick={() => setA({ ...a, suppliers: [...a.suppliers, { supplier_id: suppliers[0]?.id, preferred: a.suppliers.length === 0 }] })}>+ Lieferant</button>
            {suppliers.length === 0 && <span className="muted">Zuerst eine Adresse mit Adressart Lieferant anlegen.</span>}
          </div>
        </>}

        {tab === 'Historie' && <table>
          <thead><tr><th>Vorgang</th><th>Status</th><th>Kunde</th><th>Projekt</th><th>Von</th><th>Bis</th><th className="num">Menge</th></tr></thead>
          <tbody>{a.history.map((h: any) => (
            <tr key={h.id} className="click" onDoubleClick={() => nav(`/auftraege/${h.id}`)}>
              <td>{h.number}</td><td><span className={`sa ${h.status}`} title={orderStatus[h.status]} /> {orderStatus[h.status]}</td><td>{h.customer_name}</td><td>{h.title}</td>
              <td>{fmtDate(h.start_at)}</td><td>{fmtDate(h.end_at)}</td><td className="num">{h.quantity}</td>
            </tr>))}
            {a.history.length === 0 && <tr><td colSpan={7} className="muted">Noch in keinem Vorgang verwendet.</td></tr>}</tbody>
        </table>}
      </div>
      <div className="maskfooter">
        <span className="muted">{msg}</span>
        <span className="spacer" />
        <button onClick={() => nav(-1)}>Abbrechen</button>
        {!isNew && <button onClick={() => save(false)}>Zwischenspeichern</button>}
        <button className="primary" onClick={() => save(!isNew)}>Sichern</button>
      </div>
    </Win>
  )
}
