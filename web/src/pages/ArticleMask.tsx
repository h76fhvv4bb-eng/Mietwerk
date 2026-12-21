import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, QrCode } from 'lucide-react'
import { api, chf, customerName, deviceStatus, fmtDate, orderStatus } from '../api'
import { MoneyField, pick } from '../components/ui'
import Win from '../components/Win'

const keys = ['name', 'short_name', 'category_id', 'kind', 'tracking', 'bulk_quantity', 'day_price', 'weekend_price', 'sale_price', 'purchase_price',
  'vat_rate_bp', 'not_discountable', 'replacement_value', 'weight_g', 'dimensions', 'power_w', 'setup_minutes', 'ean', 'manufacturer',
  'storage_place', 'min_stock', 'check_interval_months', 'description', 'active', 'matchcode', 'unit', 'is_rental', 'is_sale', 'is_inventory',
  'dispo_control', 'flat_price', 'deposit', 'long_text', 'tech_details', 'scope_of_delivery', 'pack_info', 'manufacturer_no', 'only_as_material',
  'checkout_serial_only', 'factor_table_id', 'sale_stock', 'bundle_type', 'bundle_fixed', 'print_components', 'group_no', 'manufacturer_country', 'rrp',
  'customs_tariff_no', 'width_cm', 'height_cm', 'depth_cm', 'gross_width_cm', 'gross_height_cm', 'gross_depth_cm', 'gross_weight_g', 'voltage_v', 'current_a',
  'power_connector', 'protection_class', 'ip_rating', 'teardown_minutes', 'crew_needed', 'not_insurable', 'webshop_export', 'is_resource', 'account_rental',
  'account_sale', 'cost_center', 'internal_note']
const bools = ['not_discountable', 'active', 'is_rental', 'is_sale', 'is_inventory', 'dispo_control', 'only_as_material', 'checkout_serial_only',
  'bundle_fixed', 'print_components', 'not_insurable', 'webshop_export', 'is_resource']
const ints = ['bulk_quantity', 'weight_g', 'power_w', 'setup_minutes', 'min_stock', 'check_interval_months', 'sale_stock', 'vat_rate_bp',
  'gross_weight_g', 'voltage_v', 'teardown_minutes', 'crew_needed']
const decimals = ['width_cm', 'height_cm', 'depth_cm', 'gross_width_cm', 'gross_height_cm', 'gross_depth_cm', 'current_a']
const deviceKeys = ['serial_number', 'inventory_no', 'status', 'location', 'purchase_date', 'purchase_price', 'last_check', 'next_check', 'notes',
  'external_barcode', 'owner', 'supplier_id', 'condition', 'warranty_until', 'usage', 'installed_in_id']
const conditionLabel: Record<string, string> = { new: 'neu', good: 'gut', used: 'gebraucht', damaged: 'beschädigt' }
const usageLabel: Record<string, string> = { rental: 'Miete', sale: 'Verkauf (neu)', used_sale: 'Gebrauchtverkauf' }
const compKinds: [string, string, string][] = [
  ['fixed', 'Festes Material', 'Gehört immer dazu, wird mitdisponiert und gepackt, ohne eigenen Preis.'],
  ['optional', 'Optionales Material', 'Wird beim Einfügen in den Auftrag zur Auswahl angeboten und dann ohne eigenen Preis mitgebucht.'],
  ['accessory', 'Optionale Artikel', 'Werden beim Einfügen vorgeschlagen und als eigene Position mit Preis hinzugefügt.'],
  ['alternative', 'Alternativen', 'Ersatzartikel, die beim Einfügen statt dieses Artikels gewählt werden können (z. B. wenn er nicht verfügbar ist).'],
]
const vatOptions: [number, string][] = [[810, '8.1 %'], [260, '2.6 %'], [380, '3.8 %'], [0, '0 %']]
const textTabs: [string, string][] = [['description', 'Kurz'], ['long_text', 'Lang'], ['tech_details', 'Tech. Details'], ['scope_of_delivery', 'Lieferumfang'], ['pack_info', 'Packinfo']]

const bundleTypes: [string, string, string][] = [
  ['none', 'Kein Bundle', 'Normaler Artikel. Festes Material (z. B. Kabel) kann trotzdem hinterlegt werden.'],
  ['bundle', 'Bundle mit Hauptartikel', 'Der Artikel hat eigenen Bestand (z. B. Lautsprecher) und bringt sein Material mit (Stativ, Kabel).'],
  ['virtual', 'Virtuelles Bundle (Set)', 'Kein eigener Bestand: Das Set besteht nur aus seinem festen Material und ist so oft verfügbar, wie das Material es zulässt. Gut für Pakete wie «PA-Set klein».'],
]

export default function ArticleMask() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const isNew = id === 'neu'
  const nav = useNavigate()
  const [a, setA] = useState<any>(isNew ? {
    kind: 'rental', tracking: 'serial', bulk_quantity: 0, day_price: 0, sale_price: 0, vat_rate_bp: 810, active: true, is_rental: true, is_sale: false,
    is_inventory: true, dispo_control: true, unit: 'Stk.', sale_stock: 0, category_id: params.get('wg') ? Number(params.get('wg')) : null,
    bundle_type: params.get('bundle') ?? 'none', print_components: true,
    devices: [], components: [], suppliers: [], history: [], used_in: [],
  } : null)
  const [tab, setTab] = useState(params.get('bundle') ? 'Bundle / Material' : 'Artikel')
  const [textTab, setTextTab] = useState('description')
  const [cats, setCats] = useState<any[]>([])
  const [articles, setArticles] = useState<any[]>([])
  const [suppliers, setSuppliers] = useState<any[]>([])
  const [tables, setTables] = useState<any[]>([])
  const [dev, setDev] = useState<any>(null)
  const [avail, setAvail] = useState<any>(null)
  const [labels, setLabels] = useState(false)
  const [msg, setMsg] = useState('')
  const load = () => api(`/articles/${id}`).then(setA)
  useEffect(() => {
    api('/categories').then(setCats); api('/articles').then(setArticles); api('/factor-tables').then(setTables)
    api('/customers?kind=supplier').then(setSuppliers)
    if (!isNew) {
      load()
      const s = new Date(), e = new Date(Date.now() + 86400000)
      api(`/availability/${id}?start=${s.toISOString()}&end=${e.toISOString()}`).then(setAvail).catch(() => setAvail(null))
    }
  }, [id])
  if (!a) return null
  const set = (k: string) => (v: any) => setA({ ...a, [k]: v })
  const inp = (k: string, extra: any = {}) => <input value={a[k] ?? ''} onChange={(e) => set(k)(e.target.value)} {...extra} />
  const num = (k: string, extra: any = {}) => <input type="number" value={a[k] ?? ''} onChange={(e) => set(k)(e.target.value === '' ? null : Number(e.target.value))} {...extra} />
  const chk = (k: string, label: string, title?: string) => <label className="check" title={title}><input type="checkbox" checked={!!a[k]} onChange={(e) => set(k)(e.target.checked)} /> {label}</label>

  async function save(close = false) {
    try {
      const body: Record<string, any> = pick(a, keys)
      for (const k of bools) body[k] = !!body[k]
      for (const k of ints) if (body[k] != null && body[k] !== '') body[k] = Number(body[k]); else if (k !== 'vat_rate_bp') body[k] = k === 'bulk_quantity' || k === 'sale_stock' ? 0 : null
      for (const k of decimals) body[k] = body[k] == null || body[k] === '' ? null : Number(body[k])
      for (const k of ['rrp']) body[k] = body[k] ?? null
      body.category_id = a.category_id ? Number(a.category_id) : null
      body.factor_table_id = a.factor_table_id ? Number(a.factor_table_id) : null
      body.day_price = a.day_price ?? 0; body.sale_price = a.sale_price ?? 0
      body.kind = a.kind === 'service' ? 'service' : a.is_rental ? 'rental' : a.is_sale ? 'sale' : a.kind
      // Virtuelle Bundles haben keinen eigenen Bestand
      if (body.bundle_type === 'virtual') { body.tracking = 'bulk'; body.bulk_quantity = 0 }
      const r = isNew ? await api('/articles', { body }) : await api(`/articles/${id}`, { method: 'PUT', body })
      const aid = isNew ? r.id : id
      await api(`/articles/${aid}/components`, { method: 'PUT', body: a.components.map((k: any) => ({
        component_id: Number(k.component_id), quantity: Number(k.quantity) || 1, kind: k.kind, preselected: !!k.preselected, no_print: !!k.no_print,
        in_case: !!k.in_case, note: k.note || null })) })
      await api(`/articles/${aid}/suppliers`, { method: 'PUT', body: a.suppliers.map((s: any) => ({ supplier_id: Number(s.supplier_id), supplier_number: s.supplier_number || null, purchase_price: s.purchase_price ?? null, preferred: !!s.preferred })) })
      if (isNew) { nav(`/artikel/${aid}`, { replace: true }); return }
      if (close) { nav(-1); return }
      setMsg('Gespeichert'); load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function saveDevice() {
    try {
      const body: Record<string, any> = { ...pick(dev, deviceKeys), status: dev.status || 'available', condition: dev.condition || 'good', usage: dev.usage || 'rental' }
      for (const k of ['purchase_date', 'last_check', 'next_check', 'warranty_until']) if (!body[k]) body[k] = null
      for (const k of ['supplier_id', 'installed_in_id']) body[k] = body[k] ? Number(body[k]) : null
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

  const virtual = a.bundle_type === 'virtual'
  const table = tables.find((t) => t.id === Number(a.factor_table_id)) ?? tables.find((t) => t.name === 'standard')
  const artById = (cid: number) => articles.find((x) => x.id === Number(cid))
  const setComp = (i: number, patch: any) => setA({ ...a, components: a.components.map((x: any, j: number) => j === i ? { ...x, ...patch } : x) })
  const moveComp = (i: number, dir: number) => {
    const list = [...a.components]
    // innerhalb derselben Art verschieben
    let j = i + dir
    while (j >= 0 && j < list.length && list[j].kind !== list[i].kind) j += dir
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    setA({ ...a, components: list })
  }
  const setSup = (i: number, patch: any) => setA({ ...a, suppliers: a.suppliers.map((x: any, j: number) => j === i ? { ...x, ...patch } : x) })
  const used = new Set(a.components.map((k: any) => Number(k.component_id)))
  const others = articles.filter((x) => x.id !== a.id)
  const fixedSum = a.components.filter((k: any) => k.kind === 'fixed')
    .reduce((s: number, k: any) => s + (artById(k.component_id)?.day_price ?? 0) * (Number(k.quantity) || 0), 0)
  const fixedWeight = a.components.filter((k: any) => k.kind === 'fixed')
    .reduce((s: number, k: any) => s + (artById(k.component_id)?.weight_g ?? 0) * (Number(k.quantity) || 0), 0)
  const volume = a.width_cm && a.height_cm && a.depth_cm ? (a.width_cm * a.height_cm * a.depth_cm) / 1000 : null
  const grossVolume = a.gross_width_cm && a.gross_height_cm && a.gross_depth_cm ? (a.gross_width_cm * a.gross_height_cm * a.gross_depth_cm) / 1000 : null
  const markup = a.purchase_price && a.sale_price ? ((a.sale_price / a.purchase_price - 1) * 100).toFixed(1) : null

  const compSection = ([kind, title, hint]: [string, string, string]) => {
    const rows = a.components.map((k: any, i: number) => [k, i]).filter(([k]: any) => k.kind === kind)
    const choose = kind === 'optional' || kind === 'accessory'
    return (
      <div key={kind}>
        <div className="sect">{title}</div>
        <p className="muted hint">{hint}</p>
        <table className="postable">
          <thead><tr><th style={{ width: 60 }}>Anzahl</th><th>Artikel</th><th className="num" style={{ width: 90 }}>Preis/Tag</th>
            {choose && <th style={{ width: 70 }} title="Im Auftrag vorausgewählt">vorgewählt</th>}
            {kind !== 'alternative' && kind !== 'accessory' && <><th style={{ width: 60 }} title="Steckt im Case des Hauptartikels">im Case</th><th style={{ width: 70 }} title="Nicht auf Angebot/Auftrag drucken">nicht drucken</th></>}
            <th>Notiz</th><th style={{ width: 84 }}></th></tr></thead>
          <tbody>
            {rows.map(([k, i]: any) => {
              const art = artById(k.component_id)
              return (
                <tr key={i}>
                  <td><input type="number" min={1} value={k.quantity} onChange={(e) => setComp(i, { quantity: Number(e.target.value) })} /></td>
                  <td><select value={k.component_id} onChange={(e) => setComp(i, { component_id: Number(e.target.value) })}>
                    {others.filter((x) => x.id === Number(k.component_id) || !used.has(x.id)).map((x) =>
                      <option key={x.id} value={x.id}>{x.number} · {x.name}{x.bundle_type === 'virtual' ? ' (Set)' : ''}</option>)}</select></td>
                  <td className="num">{art ? chf(art.day_price) : ''}</td>
                  {choose && <td><input type="checkbox" checked={!!k.preselected} onChange={(e) => setComp(i, { preselected: e.target.checked })} /></td>}
                  {kind !== 'alternative' && kind !== 'accessory' && <>
                    <td><input type="checkbox" checked={!!k.in_case} onChange={(e) => setComp(i, { in_case: e.target.checked })} /></td>
                    <td><input type="checkbox" checked={!!k.no_print} onChange={(e) => setComp(i, { no_print: e.target.checked })} /></td></>}
                  <td><input value={k.note ?? ''} onChange={(e) => setComp(i, { note: e.target.value })} /></td>
                  <td style={{ display: 'flex', gap: 2 }}>
                    <button title="nach oben" onClick={() => moveComp(i, -1)}><ArrowUp size={12} /></button>
                    <button title="nach unten" onClick={() => moveComp(i, 1)}><ArrowDown size={12} /></button>
                    <button title="Entfernen" onClick={() => setA({ ...a, components: a.components.filter((_: any, j: number) => j !== i) })}>×</button>
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && <tr><td colSpan={8} className="muted">–</td></tr>}
          </tbody>
        </table>
        <div className="btnrow" style={{ marginTop: 3 }}>
          <button disabled={others.every((x) => used.has(x.id))} onClick={() => {
            const first = others.find((x) => !used.has(x.id))
            if (first) setA({ ...a, components: [...a.components, { component_id: first.id, quantity: 1, kind, preselected: false }] })
          }}>+ {kind === 'fixed' ? 'Material' : kind === 'alternative' ? 'Alternative' : kind === 'accessory' ? 'Artikel' : 'optionales Material'}</button>
        </div>
      </div>
    )
  }

  const tabs = ['Artikel', 'Miete', 'Verkauf & Konten', 'Bundle / Material', 'Masse & Technik', 'Texte', 'Lagerbestand', 'Lieferanten', 'Historie']
  const needsSave = ['Lagerbestand', 'Historie']
  const info = <>
    {chk('active', 'Aktiv')}
    {a.bundle_type !== 'none' && <span className="badge" style={{ background: '#f6dcea' }}>{virtual ? 'Virtuelles Bundle' : 'Bundle'}</span>}
    <span className="spacer" />
    {avail && <span className="muted" title="Verfügbarkeit heute bis morgen">verfügbar heute: <b>{avail.free}</b> / {avail.total}</span>}
    <span className="muted">Artikel-Nr. <b>{a.number ?? 'neu'}</b></span>
    {!isNew && <button onClick={() => setLabels(true)} title="QR-Etiketten drucken"><QrCode size={14} /> QR-Etiketten</button>}
  </>
  return (
    <Win title={isNew ? 'Neuer Artikel' : `Artikel ${a.number} ${a.name}`} info={info} wide>
      <div className="tabbar">
        {tabs.map((t) => <button key={t} disabled={isNew && needsSave.includes(t)} className={t === tab ? 'tab active' : 'tab'} onClick={() => setTab(t)}>{t}</button>)}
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
              <label>Gruppen-Nr.</label>{inp('group_no')}
              <label>Einheit</label>{inp('unit')}
              <label>Lagerplatz</label>{inp('storage_place')}
            </div>
            <div className="sect">Kategorie</div>
            <div className="btnrow">{chk('is_inventory', 'Inventar')}{chk('is_rental', 'Miete')}{chk('is_sale', 'Verkauf')}
              <label className="check"><input type="checkbox" checked={a.kind === 'service'} onChange={(e) => setA({ ...a, kind: e.target.checked ? 'service' : 'rental', is_rental: !e.target.checked && a.is_rental })} /> Dienstleistung</label></div>
            <div className="sect">Bestandserfassung</div>
            {virtual ? <p className="muted hint">Virtuelles Bundle: kein eigener Bestand, die Verfügbarkeit ergibt sich aus dem festen Material (Reiter Bundle / Material).</p> : <>
              <div className="form2">
                <label>Erfassung</label>
                <select value={a.tracking} onChange={(e) => set('tracking')(e.target.value)}>
                  <option value="serial">Einzelartikel (Inventar-/Seriennummern)</option><option value="bulk">Mengenartikel</option>
                </select>
              </div>
            </>}
            <div className="btnrow" style={{ flexWrap: 'wrap', marginTop: 4 }}>
              {chk('dispo_control', 'Dispositionskontrolle')}{chk('only_as_material', 'nur als Material')}{chk('checkout_serial_only', 'Check-Out nur per Seriennummer')}
            </div>
          </div>
          <div>
            <div className="sect">Herstellerangaben</div>
            <div className="form2">
              <label>Hersteller</label>{inp('manufacturer')}
              <label>Hersteller-Art.-Nr.</label>{inp('manufacturer_no')}
              <label>EAN / Barcode</label>{inp('ean')}
              <label>Herstellerland</label>{inp('manufacturer_country')}
              <label>UVP</label><MoneyField label="" value={a.rrp} onChange={set('rrp')} />
              <label>Zolltarif-Nr.</label>{inp('customs_tariff_no')}
            </div>
            <div className="sect">Eigenschaften</div>
            <div className="btnrow" style={{ flexWrap: 'wrap' }}>
              {chk('not_discountable', 'nicht rabattierbar')}{chk('not_insurable', 'nicht versicherbar')}
              {chk('webshop_export', 'Webshop-Export')}{chk('is_resource', 'Ressource (TeamAgenda)', 'z. B. Fahrzeug oder Raum, der in der TeamAgenda verplant wird')}
            </div>
            <div className="sect">Interne Notiz</div>
            <textarea rows={4} style={{ width: '100%' }} value={a.internal_note ?? ''} onChange={(e) => set('internal_note')(e.target.value)} placeholder="nur intern sichtbar" />
          </div>
        </div>}

        {tab === 'Miete' && <div className="cols2">
          <div>
            <div className="sect">Mietpreise</div>
            <div className="form2">
              <label>Pauschalpreis</label><MoneyField label="" value={a.flat_price} onChange={set('flat_price')} />
              <label>Mietpreis / Tag</label><MoneyField label="" key={`dp${a.day_price}`} value={a.day_price} onChange={set('day_price')} />
              <label>Wochenendpreis</label><MoneyField label="" value={a.weekend_price} onChange={set('weekend_price')} />
              <label>MwSt</label>
              <select value={a.vat_rate_bp} onChange={(e) => set('vat_rate_bp')(Number(e.target.value))}>{vatOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <label>Kaution</label><MoneyField label="" value={a.deposit} onChange={set('deposit')} />
              <label>Wiederbeschaffung</label><MoneyField label="" value={a.replacement_value} onChange={set('replacement_value')} />
            </div>
            {a.components.some((k: any) => k.kind === 'fixed') && <p className="muted hint">Summe Einzelpreise des festen Materials: CHF {chf(fixedSum)} / Tag (Reiter Bundle / Material).</p>}
          </div>
          <div>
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
        </div>}

        {tab === 'Verkauf & Konten' && <div className="cols2">
          <div>
            <div className="sect">Verkauf</div>
            <div className="form2">
              <label>VK-Preis netto</label><MoneyField label="" value={a.sale_price} onChange={set('sale_price')} />
              <label>EK-Preis netto</label><MoneyField label="" value={a.purchase_price} onChange={set('purchase_price')} />
              <label>Aufschlag EK→VK</label><input className="ro" readOnly value={markup ? `${markup} %` : ''} />
              <label>MwSt</label>
              <select value={a.vat_rate_bp} onChange={(e) => set('vat_rate_bp')(Number(e.target.value))}>{vatOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <label>Verkaufsbestand</label>{num('sale_stock')}
              <label>Mindestbestand</label>{num('min_stock')}
            </div>
          </div>
          <div>
            <div className="sect">Buchhaltung</div>
            <div className="form2">
              <label>Erlöskonto Miete</label>{inp('account_rental', { placeholder: 'z. B. 3400' })}
              <label>Erlöskonto Verkauf</label>{inp('account_sale', { placeholder: 'z. B. 3200' })}
              <label>Kostenstelle</label>{inp('cost_center')}
            </div>
          </div>
        </div>}

        {tab === 'Bundle / Material' && <>
          <div className="cols2">
            <div>
              <div className="sect">Bundle-Art</div>
              {bundleTypes.map(([v, l, h]) => (
                <label key={v} className="radio"><input type="radio" name="bt" checked={a.bundle_type === v} onChange={() => set('bundle_type')(v)} />
                  <span><b>{l}</b><br /><span className="muted">{h}</span></span></label>
              ))}
            </div>
            <div>
              <div className="sect">Optionen</div>
              <div className="btnrow" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                {chk('bundle_fixed', 'nicht zerlegbar (wird als Einheit gepackt, z. B. im Case)')}
                {chk('print_components', 'Material auf Angebot und Auftrag aufführen')}
              </div>
              <div className="sect">Preis</div>
              <div className="form2">
                <label>Summe Material</label><input className="ro" readOnly value={`CHF ${chf(fixedSum)} / Tag`} />
                <label>Bundle-Preis</label><input className="ro" readOnly value={`CHF ${chf(a.day_price ?? 0)} / Tag`} />
                <label>Differenz</label><input className="ro" readOnly value={fixedSum ? `${(((a.day_price ?? 0) / fixedSum - 1) * 100).toFixed(1)} %` : ''} />
                <label>Gewicht total</label><input className="ro" readOnly value={`${((fixedWeight + (virtual ? 0 : a.weight_g ?? 0)) / 1000).toFixed(1)} kg`} />
              </div>
              <div className="btnrow"><button disabled={!fixedSum} onClick={() => set('day_price')(fixedSum)}>Mietpreis = Summe Material</button></div>
            </div>
          </div>
          {compKinds.map(compSection)}
          {a.used_in?.length > 0 && <>
            <div className="sect">Wo bin ich drin? (Verwendung in anderen Bundles)</div>
            <table><thead><tr><th>Art-Nr</th><th>Bundle</th><th>Art</th><th className="num">Anzahl</th></tr></thead>
              <tbody>{a.used_in.map((u: any) => (
                <tr key={u.id + u.kind} className="click" onDoubleClick={() => nav(`/artikel/${u.id}`)}>
                  <td>{u.number}</td><td>{u.name}</td><td>{compKinds.find(([k]) => k === u.kind)?.[1]}</td><td className="num">{u.quantity}</td>
                </tr>))}</tbody></table>
          </>}
        </>}

        {tab === 'Masse & Technik' && <div className="cols2">
          <div>
            <div className="sect">Abmessungen</div>
            <table className="mtable">
              <thead><tr><th></th><th>Breite cm</th><th>Höhe cm</th><th>Tiefe cm</th><th>Gewicht g</th><th>Volumen l</th></tr></thead>
              <tbody>
                <tr><td>netto (Gerät)</td><td>{num('width_cm')}</td><td>{num('height_cm')}</td><td>{num('depth_cm')}</td><td>{num('weight_g')}</td><td className="num">{volume?.toFixed(1)}</td></tr>
                <tr><td>brutto (Case)</td><td>{num('gross_width_cm')}</td><td>{num('gross_height_cm')}</td><td>{num('gross_depth_cm')}</td><td>{num('gross_weight_g')}</td><td className="num">{grossVolume?.toFixed(1)}</td></tr>
              </tbody>
            </table>
            <div className="form2" style={{ marginTop: 6 }}>
              <label>Masse (Freitext)</label>{inp('dimensions', { placeholder: 'z. B. 19" 2 HE' })}
            </div>
            <div className="sect">Auf- und Abbau</div>
            <div className="form2">
              <label>Aufbauzeit (min)</label>{num('setup_minutes')}
              <label>Abbauzeit (min)</label>{num('teardown_minutes')}
              <label>Personen nötig</label>{num('crew_needed')}
            </div>
          </div>
          <div>
            <div className="sect">Elektrik</div>
            <div className="form2">
              <label>Spannung (V)</label>{num('voltage_v')}
              <label>Stromaufnahme (A)</label>{num('current_a', { step: 0.1 })}
              <label>Leistung (W)</label>{num('power_w')}
              <label>Anschluss</label>
              <select value={a.power_connector ?? ''} onChange={(e) => set('power_connector')(e.target.value)}>
                {['', 'Schuko / T13', 'PowerCON', 'PowerCON True1', 'CEE 16 A', 'CEE 32 A', 'CEE 63 A', 'CEE 125 A', 'Akku', 'anderer'].map((v) => <option key={v} value={v}>{v || '–'}</option>)}
              </select>
              <label>Schutzklasse</label>
              <select value={a.protection_class ?? ''} onChange={(e) => set('protection_class')(e.target.value)}>
                {['', 'I', 'II', 'III'].map((v) => <option key={v} value={v}>{v || '–'}</option>)}
              </select>
              <label>IP-Schutzart</label>{inp('ip_rating', { placeholder: 'z. B. IP65' })}
            </div>
            <div className="sect">Prüfung</div>
            <div className="form2">
              <label>Prüfintervall (Mt.)</label>{num('check_interval_months')}
            </div>
          </div>
        </div>}

        {tab === 'Texte' && <>
          <div className="chapters" style={{ background: 'transparent', padding: 0 }}>
            {textTabs.map(([k, l]) => <button key={k} className={textTab === k ? 'active' : ''} onClick={() => setTextTab(k)}>{l}</button>)}
          </div>
          <textarea rows={14} style={{ width: '100%' }} value={a[textTab] ?? ''} onChange={(e) => set(textTab)(e.target.value)}
            placeholder={textTab === 'description' ? 'Kurztext, erscheint auf Angebot und Rechnung' : textTab === 'pack_info' ? 'Hinweise für das Lager beim Packen' : ''} />
        </>}

        {tab === 'Lagerbestand' && (virtual
          ? <p className="muted">Virtuelles Bundle ohne eigenen Bestand. Verfügbar heute: {avail?.free ?? '–'} Sets.</p>
          : a.tracking === 'bulk'
          ? <div className="form2" style={{ maxWidth: 420 }}><label>Mietbestand (Menge)</label>{num('bulk_quantity')}<label>Lagerplatz</label>{inp('storage_place')}</div>
          : <>
            <table>
              <thead><tr><th>QR</th><th>Inventar-Nr.</th><th>Serien-Nr.</th><th>Status</th><th>Zustand</th><th>Einsatz</th><th>Standort</th><th>Kaufdatum</th><th>Garantie</th><th>Nächste Prüfung</th></tr></thead>
              <tbody>{a.devices.map((d: any) => (
                <tr key={d.id} className="click" onClick={() => setDev(d)}>
                  <td><img src={`/api/qr/device/${d.id}.svg`} width={34} height={34} alt="" /></td>
                  <td>{d.inventory_no}</td><td>{d.serial_number}</td><td>{deviceStatus[d.status]}</td><td>{conditionLabel[d.condition]}</td><td>{usageLabel[d.usage]}</td><td>{d.location}</td>
                  <td>{d.purchase_date && fmtDate(d.purchase_date)}</td><td>{d.warranty_until && fmtDate(d.warranty_until)}</td>
                  <td className={d.next_check && new Date(d.next_check) < new Date() ? 'warn' : ''}>{d.next_check && fmtDate(d.next_check)}</td>
                </tr>))}
                {a.devices.length === 0 && <tr><td colSpan={10} className="muted">Noch keine Geräte erfasst.</td></tr>}</tbody>
            </table>
            <div className="btnrow" style={{ marginTop: 4 }}>
              <button onClick={() => setDev({ status: 'available', condition: 'new', usage: 'rental', inventory_no: `${a.number}-${String(a.devices.length + 1).padStart(3, '0')}` })}>+ Gerät</button>
            </div>
            {dev && <div className="panel" style={{ marginTop: 6 }}>
              <div className="cols2">
                <div className="form2">
                  <label>Inventar-Nr.</label><input value={dev.inventory_no ?? ''} onChange={setDevF('inventory_no')} />
                  <label>Serien-Nr.</label><input value={dev.serial_number ?? ''} onChange={setDevF('serial_number')} />
                  <label>Ext. Barcode</label><input value={dev.external_barcode ?? ''} onChange={setDevF('external_barcode')} />
                  <label>Status</label><select value={dev.status} onChange={setDevF('status')}>{Object.entries(deviceStatus).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  <label>Zustand</label><select value={dev.condition ?? 'good'} onChange={setDevF('condition')}>{Object.entries(conditionLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  <label>Einsatzbereich</label><select value={dev.usage ?? 'rental'} onChange={setDevF('usage')}>{Object.entries(usageLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  <label>Standort / Lagerplatz</label><input value={dev.location ?? ''} onChange={setDevF('location')} />
                  <label>Fest verbaut in</label>
                  <input value={dev.installed_in_id ?? ''} placeholder="Geräte-ID des Case (optional)" onChange={setDevF('installed_in_id')} />
                </div>
                <div className="form2">
                  <label>Kaufdatum</label><input type="date" value={dev.purchase_date ?? ''} onChange={setDevF('purchase_date')} />
                  <label>Kaufpreis</label><MoneyField label="" value={dev.purchase_price} onChange={(v) => setDev({ ...dev, purchase_price: v })} />
                  <label>Lieferant</label>
                  <select value={dev.supplier_id ?? ''} onChange={setDevF('supplier_id')}><option value="">–</option>{suppliers.map((x) => <option key={x.id} value={x.id}>{customerName(x)}</option>)}</select>
                  <label>Eigentümer</label><input value={dev.owner ?? ''} placeholder="leer = eigenes Gerät" onChange={setDevF('owner')} />
                  <label>Garantie bis</label><input type="date" value={dev.warranty_until ?? ''} onChange={setDevF('warranty_until')} />
                  <label>Letzte Prüfung</label><input type="date" value={dev.last_check ?? ''} onChange={setDevF('last_check')} />
                  <label>Nächste Prüfung</label><input type="date" value={dev.next_check ?? ''} onChange={setDevF('next_check')} />
                  <label>Notizen</label><textarea rows={2} value={dev.notes ?? ''} onChange={setDevF('notes')} />
                </div>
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
