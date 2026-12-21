import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Boxes, PackageOpen, PenLine, Wrench, Truck, Heading, Sigma, BookMarked, CopyPlus, Trash2, Search } from 'lucide-react'
import { api, chf, customerName, fromLocalInput, invoiceKind, invoiceStatus, itemTypeLabel, packingStatus, toLocalInput } from '../api'
import Win from '../components/Win'
import { LogTab, ScheduleTab, TasksTab } from '../components/OrderTabs'
import { useSession } from '../session'

type Item = {
  item_type: string; article_id: number | null; article_number?: string; text: string; quantity: number; spare_quantity: number
  unit_price: number; discount_bp: number; vat_rate_bp: number; hours?: number | null; is_component?: boolean; weight_g?: number | null; free?: number
  component_kind?: 'fixed' | 'optional'; depth?: number; per?: number; hide_print?: boolean; bundle_type?: string; has_options?: boolean
}
type BundleDlg = { i: number; art: any; opt: Record<number, number>; acc: Record<number, number>; alt: number | null }

/** Ende des Bundle-Blocks: Index nach dem letzten Material, das zur Position i gehört */
const blockEnd = (list: Item[], i: number) => { let e = i + 1; while (e < list.length && list[e].is_component) e++; return e }

/** Menge je Einheit des übergeordneten Artikels für geladene Materialzeilen berechnen */
function withPer(list: Item[]): Item[] {
  const stack: number[] = []
  return list.map((it) => {
    if (!it.is_component) { stack.length = 0; stack[0] = it.quantity || 1; return it }
    const d = it.depth || 1
    const parent = stack[d - 1] || 1
    stack[d] = it.quantity
    return { ...it, per: it.per ?? Math.max(1, Math.round(it.quantity / parent)) }
  })
}

/** Materialmengen eines Blocks an eine neue Menge des Hauptartikels anpassen */
function scaleBlock(list: Item[], i: number, qty: number): Item[] {
  const e = blockEnd(list, i)
  const stack: number[] = [qty]
  return list.map((it, j) => {
    if (j === i) return { ...it, quantity: qty }
    if (j <= i || j >= e) return it
    const d = it.depth || 1
    const q = (it.per ?? 1) * (stack[d - 1] ?? qty)
    stack[d] = q
    return { ...it, quantity: q }
  })
}
const PRICED = ['rental', 'sale', 'service', 'transport']
const STRUCT = ['chapter', 'heading', 'subtotal', 'text']

const dateOf = (v: string) => v?.slice(0, 10) ?? ''
const timeOf = (v: string) => v?.slice(11, 16) ?? ''
const join = (d: string, t: string) => (d ? `${d}T${t || '00:00'}` : '')
const at = (daysFromNow: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + daysFromNow); d.setHours(h, 0, 0, 0); return toLocalInput(d.toISOString()) }
const dayCount = (a: string, b: string) => Math.max(1, Math.ceil((new Date(b).getTime() - new Date(a).getTime()) / 86400000))
const timeKeys = ['start_at', 'end_at', 'dispo_start', 'dispo_end', 'setup_at', 'teardown_at']

/** Positionsnummern wie 1, 1.1, 1.2 (Kapitel zählen die erste Stelle) */
function numbering(items: Item[]) {
  let chapter = 0, sub = 0, plain = 0
  const hasChapters = items.some((i) => i.item_type === 'chapter')
  return items.map((i) => {
    if (i.is_component || i.item_type === 'heading' || i.item_type === 'subtotal' || i.item_type === 'text') return ''
    if (i.item_type === 'chapter') { chapter++; sub = 0; return String(chapter) }
    if (hasChapters) { sub++; return `${Math.max(chapter, 1)}.${sub}` }
    return String(++plain)
  })
}

export default function OrderMask() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const isNew = id === 'neu'
  const nav = useNavigate()
  const session = useSession()
  const [o, setO] = useState<any>(null)
  const [items, setItems] = useState<Item[]>([])
  const [cur, setCur] = useState<number | null>(null)
  const [insert, setInsert] = useState(false)
  const [chapterTab, setChapterTab] = useState<number | null>(null)
  const [tab, setTab] = useState('Übersicht')
  const [customers, setCustomers] = useState<any[]>([])
  const [recipients, setRecipients] = useState<any[]>([])
  const [locations, setLocations] = useState<any[]>([])
  const [users, setUsers] = useState<any[]>([])
  const [customer, setCustomer] = useState<any>(null)
  const [articles, setArticles] = useState<any[]>([])
  const [factors, setFactors] = useState<any[]>([])
  const [msg, setMsg] = useState('')
  const [bundleDlg, setBundleDlg] = useState<BundleDlg | null>(null)

  const load = () => api(`/orders/${id}`).then((r) => {
    setO({ ...r, ...Object.fromEntries(timeKeys.map((k) => [k, toLocalInput(r[k])])) })
    setItems(withPer(r.items))
  })
  useEffect(() => {
    api('/customers?kind=customer,prospect').then(setCustomers)
    api('/customers?kind=customer,prospect,billing').then(setRecipients)
    api('/customers?kind=location').then(setLocations)
    api('/users').then(setUsers)
    api('/articles').then(setArticles)
    api('/factor-tables').then(setFactors)
    if (isNew) {
      setO({ kind: 'rental', status: 'quote', customer_id: params.get('kunde') ? Number(params.get('kunde')) : null, invoice_recipient_id: null,
        owner_id: session?.user_id, title: '', venue: '', start_at: at(7, 8), end_at: at(7, 18), dispo_start: at(7, 8), dispo_end: at(7, 18),
        setup_at: '', teardown_at: '', delivery_kind: 'delivery', self_delivery: false, delivery_address: '', pickup_address: '', location_id: null,
        discount_bp: 0, sale_discount_bp: 0, weekend_rate: false, vip: false, finished: false, notes: '', billed_days_override_milli: null,
        offer_valid_until: '', packing_notes: [], invoices: [] })
      setItems([])
    } else load()
  }, [id])
  useEffect(() => {
    if (!o?.customer_id) { setCustomer(null); return }
    api(`/customers/${o.customer_id}`).then((c) => {
      setCustomer(c)
      // Kundenrabatt als Vorgabe für neue Vorgänge
      if (isNew && c.discount_bp && !o.discount_bp) setO((x: any) => ({ ...x, discount_bp: c.discount_bp }))
    })
  }, [o?.customer_id])

  // Verfügbarkeit im Dispozeitraum
  const articleKey = items.map((i) => `${i.article_id}:${i.quantity}:${i.spare_quantity}`).join()
  useEffect(() => {
    if (!o?.dispo_start || !o?.dispo_end) return
    const s = fromLocalInput(o.dispo_start), e = fromLocalInput(o.dispo_end)
    Promise.all(items.map((it) => it.article_id && it.item_type === 'rental'
      ? api(`/availability/${it.article_id}?start=${s}&end=${e}${isNew ? '' : `&exclude=${id}`}`).then((a) => a.free).catch(() => undefined)
      : Promise.resolve(undefined)))
      .then((free) => setItems((list) => list.map((it, i) => ({ ...it, free: free[i] }))))
  }, [o?.dispo_start, o?.dispo_end, articleKey])

  const eventDays = o ? dayCount(o.start_at, o.end_at) : 1
  const factorFor = (articleId: number | null) => {
    if (o?.billed_days_override_milli != null) return o.billed_days_override_milli / 1000
    const art = articles.find((a) => a.id === articleId)
    const table = factors.find((f) => f.id === art?.factor_table_id) ?? factors.find((f) => f.name === 'standard')
    if (!table?.rows?.length) return eventDays
    const row = table.rows.find((r: any) => r.days === eventDays)
    if (row) return row.factor_milli / 1000
    const last = table.rows[table.rows.length - 1]
    return (last.factor_milli / 1000) + (eventDays - last.days) * (last.factor_milli / 1000 / last.days)
  }
  const lineTotal = (it: Item) => {
    if (!PRICED.includes(it.item_type) || it.is_component) return 0
    const f = it.item_type === 'rental' ? factorFor(it.article_id) : 1
    const head = it.item_type === 'rental' ? o.discount_bp : it.item_type === 'sale' ? o.sale_discount_bp : 0
    return Math.round(it.quantity * it.unit_price * f * (1 - it.discount_bp / 10000) * (1 - head / 10000))
  }
  const sums = useMemo(() => {
    const s: any = { rental: 0, sale: 0, service: 0, transport: 0, net: 0, vat: 0, weight: 0 }
    if (!o) return s
    for (const it of items) {
      s.weight += ((it.weight_g ?? articles.find((a) => a.id === it.article_id)?.weight_g ?? 0) * (it.quantity + (it.spare_quantity || 0))) / 1000
      const t = lineTotal(it)
      if (!t) continue
      s[it.item_type] += t; s.net += t; s.vat += Math.round(t * it.vat_rate_bp / 10000)
    }
    return s
  }, [items, o, articles, factors])

  if (!o) return null
  const defaultRecipient = customer?.invoice_recipient_id ? recipients.find((r) => r.id === customer.invoice_recipient_id) : customer
  const locked = o.status === 'invoiced' || o.status === 'cancelled'
  const set = (k: string) => (v: any) => setO((x: any) => {
    const next = { ...x, [k]: v }
    // Dispozeitraum umfasst immer den Eventzeitraum
    if (k === 'start_at' && (!x.dispo_start || x.dispo_start > v)) next.dispo_start = v
    if (k === 'end_at' && (!x.dispo_end || x.dispo_end < v)) next.dispo_end = v
    return next
  })
  const setItem = (i: number, patch: Partial<Item>) => setItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it)))
  const nums = numbering(items)

  // Kapitel-Reiter: Gesamtliste oder ein Kapitel (Index der Kapitelzeile)
  const chapters = items.map((it, i) => [it, i] as const).filter(([it]) => it.item_type === 'chapter')
  const inChapter = (i: number) => {
    if (chapterTab == null) return true
    let c: number | null = null
    for (let j = 0; j <= i; j++) if (items[j].item_type === 'chapter') c = j
    return c === chapterTab
  }

  function addItem(type: string) {
    const base: Item = { item_type: type, article_id: null, text: '', quantity: 1, spare_quantity: 0, unit_price: 0, discount_bp: 0, vat_rate_bp: 810 }
    if (type === 'chapter') base.text = 'Neues Kapitel'
    if (type === 'heading') base.text = 'Überschrift'
    if (type === 'subtotal') base.text = 'Zwischensumme'
    if (type === 'transport') base.text = 'Transport'
    if (type === 'service') base.text = 'Service'
    // Einfügen nach der markierten Zeile, sonst am Ende des aktiven Kapitels bzw. der Liste
    let at = items.length
    if (insert && cur != null) { at = cur + 1; while (at < items.length && items[at].is_component) at++ }
    else if (chapterTab != null && type !== 'chapter') { at = chapterTab + 1; while (at < items.length && items[at].item_type !== 'chapter') at++ }
    setItems([...items.slice(0, at), base, ...items.slice(at)])
    setCur(at)
  }
  function removeCur() {
    if (cur == null) return
    let end = cur + 1
    while (end < items.length && items[end].is_component) end++
    setItems([...items.slice(0, cur), ...items.slice(end)]); setCur(null)
  }
  function duplicateCur() {
    if (cur == null || items[cur].is_component) return
    const copy = { ...items[cur] }
    setItems([...items.slice(0, cur + 1), copy, ...items.slice(cur + 1)])
  }
  function pickArticle(i: number, value: string) {
    const v = value.trim()
    const a = articles.find((x) => x.number === v) ?? articles.find((x) => `${x.number} · ${x.name}` === v) ?? articles.find((x) => x.name.toLowerCase() === v.toLowerCase())
    if (!a) { setItem(i, { text: value }); return }
    applyArticle(i, a, items)
  }

  /** Materialzeilen (festes und gewähltes optionales Material) für einen Bundle-Artikel */
  function componentRows(detail: any, parent: Item, optional: { article_id: number; quantity: number }[]): Item[] {
    const row = (k: any, per: number, kind: 'fixed' | 'optional'): Item => ({
      item_type: parent.item_type, article_id: k.component_id ?? k.id, article_number: k.number, text: k.name, quantity: per * (parent.quantity || 1), per,
      spare_quantity: 0, unit_price: 0, discount_bp: 0, vat_rate_bp: k.vat_rate_bp ?? 810, is_component: true, component_kind: kind, depth: 1,
      weight_g: k.weight_g, hide_print: !!k.no_print || !detail.print_components,
    })
    const fixed = detail.components.filter((k: any) => k.kind === 'fixed').map((k: any) => row(k, k.quantity, 'fixed'))
    const opts = optional.map((o) => {
      const k = detail.components.find((x: any) => x.component_id === o.article_id) ?? { ...articles.find((x) => x.id === o.article_id), component_id: o.article_id }
      return row(k, o.quantity, 'optional')
    })
    return [...fixed, ...opts]
  }

  /** Artikel in Zeile i setzen; Bundles bringen ihr Material mit, Optionen öffnen den Bundle-Dialog */
  async function applyArticle(i: number, a: any, list: Item[]) {
    const type = a.kind === 'service' ? 'service' : a.is_rental ? 'rental' : 'sale'
    const main: Item = { ...list[i], article_id: a.id, article_number: a.number, text: a.name, item_type: type, unit_price: type === 'sale' ? a.sale_price : a.day_price,
      vat_rate_bp: a.vat_rate_bp, weight_g: a.weight_g, bundle_type: a.bundle_type }
    const detail = await api(`/articles/${a.id}`)
    main.has_options = detail.components.some((k: any) => k.kind !== 'fixed')
    const pre = detail.components.filter((k: any) => k.kind === 'optional' && k.preselected).map((k: any) => ({ article_id: k.component_id, quantity: k.quantity }))
    const next = [...list.slice(0, i), main, ...componentRows(detail, main, pre), ...list.slice(blockEnd(list, i))]
    setItems(next)
    if (main.has_options) openBundle(i, detail, next)
  }

  function openBundle(i: number, detail: any, list: Item[]) {
    const block = list.slice(i + 1, blockEnd(list, i))
    const opt: Record<number, number> = {}, acc: Record<number, number> = {}
    for (const k of detail.components) {
      if (k.kind === 'optional') opt[k.component_id] = block.find((b) => b.component_kind === 'optional' && b.article_id === k.component_id)?.per ?? 0
      if (k.kind === 'accessory') acc[k.component_id] = k.preselected ? k.quantity * (list[i].quantity || 1) : 0
    }
    setBundleDlg({ i, art: detail, opt, acc, alt: null })
  }

  async function bundleOptionsForCur() {
    if (cur == null || items[cur].is_component || !items[cur].article_id) return
    const detail = await api(`/articles/${items[cur].article_id}`)
    if (!detail.components.length) { setMsg('Dieser Artikel hat keine Materialliste.'); return }
    openBundle(cur, detail, items)
  }

  function confirmBundle() {
    if (!bundleDlg) return
    const { i, art, opt, acc, alt } = bundleDlg
    setBundleDlg(null)
    if (alt) { const a = articles.find((x) => x.id === alt); if (a) applyArticle(i, a, items); return }
    const main = items[i]
    const chosen = Object.entries(opt).filter(([, q]) => q > 0).map(([id, q]) => ({ article_id: Number(id), quantity: q }))
    const extra: Item[] = Object.entries(acc).filter(([, q]) => q > 0).map(([id, q]) => {
      const a = articles.find((x) => x.id === Number(id))
      const type = a?.kind === 'service' ? 'service' : a?.is_rental ? 'rental' : 'sale'
      return { item_type: type, article_id: Number(id), article_number: a?.number, text: a?.name ?? '', quantity: q, spare_quantity: 0,
        unit_price: type === 'sale' ? a?.sale_price ?? 0 : a?.day_price ?? 0, discount_bp: 0, vat_rate_bp: a?.vat_rate_bp ?? 810, weight_g: a?.weight_g }
    })
    const e = blockEnd(items, i)
    setItems([...items.slice(0, i + 1), ...componentRows(art, main, chosen), ...extra, ...items.slice(e)])
  }

  async function save(opts: { status?: string; close?: boolean; print?: boolean } = {}) {
    try {
      const body: any = {
        kind: o.kind, status: opts.status ?? o.status, customer_id: o.customer_id, contact_id: o.contact_id ?? null, invoice_recipient_id: o.invoice_recipient_id ?? null,
        owner_id: o.owner_id ?? null, title: o.title, venue: o.venue, discount_bp: o.discount_bp ?? 0, sale_discount_bp: o.sale_discount_bp ?? 0,
        notes: o.notes, billed_days_override_milli: o.billed_days_override_milli ?? null, delivery_address: o.delivery_address, pickup_address: o.pickup_address,
        delivery_kind: o.delivery_kind, self_delivery: !!o.self_delivery, location_id: o.location_id ?? null, offer_valid_until: o.offer_valid_until || null,
        weekend_rate: !!o.weekend_rate, vip: !!o.vip, finished: !!o.finished,
        ...Object.fromEntries(timeKeys.map((k) => [k, fromLocalInput(o[k])])),
        items: items.map((it, idx) => [it, idx] as const).filter(([it]) => !it.is_component).map(([{ item_type, article_id, text, quantity, spare_quantity, unit_price, discount_bp, vat_rate_bp, hours }, idx]) =>
          ({ item_type, article_id, text, quantity: Number(quantity) || 0, spare_quantity: Number(spare_quantity) || 0, unit_price, discount_bp, vat_rate_bp, hours: hours ?? null,
            options: items.slice(idx + 1, blockEnd(items, idx)).filter((c) => c.component_kind === 'optional' && (c.depth ?? 1) === 1 && c.article_id)
              .map((c) => ({ article_id: c.article_id as number, quantity: c.per ?? 1 })) })),
      }
      const r = isNew ? await api('/orders', { body }) : await api(`/orders/${id}`, { method: 'PUT', body })
      setMsg('Gespeichert')
      if (opts.print) { nav(`/auftraege/${r.id}?druck=1`, { replace: isNew }); setTimeout(() => print(), 600) }
      else if (opts.close) nav(-1)
      else if (isNew) nav(`/auftraege/${r.id}`, { replace: true })
      else load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function invoice() {
    try { const inv = await api(`/invoices/from-order/${id}`, { body: {} }); nav(`/rechnungen/${inv.id}`) }
    catch (e: any) { setMsg(e.message) }
  }
  async function packingNote() {
    try { const p = await api(`/orders/${id}/packing-notes`, { body: {} }); nav(`/packscheine/${p.id}`) } catch (e: any) { setMsg(e.message) }
  }
  async function newVersion() {
    try { const n = await api(`/orders/${id}/new-version`, { body: {} }); nav(`/auftraege/${n.id}`) } catch (e: any) { setMsg(e.message) }
  }
  async function duplicateOrder() {
    const n = await api(`/orders/${id}/duplicate`, { body: {} }); nav(`/auftraege/${n.id}`)
  }

  const docTitle = o.status === 'quote' ? 'Angebot' : 'Auftrag'
  const owner = users.find((u) => u.id === o.owner_id)
  const dateRow = (label: string, a: string, b: string) => (
    <tr>
      <td>{label} •</td>
      <td><input type="date" value={dateOf(o[a])} disabled={locked} onChange={(e) => set(a)(join(e.target.value, timeOf(o[a])))} /></td>
      <td><input type="time" value={timeOf(o[a])} disabled={locked} onChange={(e) => set(a)(join(dateOf(o[a]), e.target.value))} /></td>
      <td><input type="date" value={dateOf(o[b])} disabled={locked} onChange={(e) => set(b)(join(e.target.value, timeOf(o[b])))} /></td>
      <td><input type="time" value={timeOf(o[b])} disabled={locked} onChange={(e) => set(b)(join(dateOf(o[b]), e.target.value))} /></td>
      <td className="num">{dayCount(o[a], o[b]).toFixed(1)}</td>
    </tr>
  )

  // Druckansicht (Angebot / Auftragsbestätigung)
  if (params.get('druck')) return (
    <div className="win wide" style={{ maxWidth: 900, margin: '0 auto' }}>
      <div className="btnrow noprint"><button onClick={() => print()}>Drucken</button><button onClick={() => nav(`/auftraege/${id}`)}>Zurück</button></div>
      <div className="winbody" style={{ background: '#fff', padding: 30 }}>
        <div style={{ marginBottom: 30 }}>{customer && <>{customerName(customer)}<br />{customer.street}<br />{customer.zip} {customer.city}</>}</div>
        <h1>{o.status === 'quote' ? 'Angebot' : 'Auftragsbestätigung'} {o.number}</h1>
        <p>{o.title}{o.venue ? ` · ${o.venue}` : ''}<br />Zeitraum: {new Date(o.start_at).toLocaleString('de-CH')} bis {new Date(o.end_at).toLocaleString('de-CH')}</p>
        <table>
          <thead><tr><th>Pos</th><th>Bezeichnung</th><th className="num">Anz.</th><th className="num">Faktor</th><th className="num">Preis</th><th className="num">Gesamt CHF</th></tr></thead>
          <tbody>{items.map((it, i) => it.is_component ? (it.hide_print ? null : (
            <tr key={i} style={{ color: '#555', fontSize: 12 }}><td></td><td className="wrap" style={{ paddingLeft: 6 + 12 * (it.depth ?? 1) }}>{it.quantity} × {it.text}</td><td colSpan={4}></td></tr>
          )) : (
            <tr key={i} style={{ fontWeight: it.item_type === 'chapter' ? 700 : 400 }}>
              <td>{nums[i]}</td><td className="wrap">{it.text}</td>
              <td className="num">{PRICED.includes(it.item_type) ? it.quantity : ''}</td>
              <td className="num">{it.item_type === 'rental' ? factorFor(it.article_id).toFixed(2) : ''}</td>
              <td className="num">{PRICED.includes(it.item_type) ? chf(it.unit_price) : ''}</td>
              <td className="num">{PRICED.includes(it.item_type) ? chf(lineTotal(it)) : ''}</td>
            </tr>))}</tbody>
        </table>
        <div className="sum"><span>Netto CHF {chf(sums.net)}</span><span>MWST CHF {chf(sums.vat)}</span><b>Total CHF {chf(sums.net + sums.vat)}</b></div>
      </div>
    </div>
  )

  return (
    <Win title={isNew ? 'Neues Mietangebot' : `${docTitle} Nr. ${o.number}`} wide info={<>
      <span>{docTitle}</span>
      {!isNew && <span>{o.created_by_name ?? ''} {o.created_at && new Date(o.created_at).toLocaleString('de-CH')}</span>}
      {!isNew && o.quote_number && o.quote_number !== o.number && <span className="muted">aus Angebot {o.quote_number}</span>}
      {!isNew && (o.versions?.length > 1 || o.status === 'quote') && <>
        <span className="muted">Version</span>
        <select value={o.id} onChange={(e) => nav(`/auftraege/${e.target.value}`)}>
          {(o.versions ?? []).map((v: any) => <option key={v.id} value={v.id}>{v.version}{v.is_current_version ? ' (aktuell)' : ''}</option>)}
        </select>
        {o.status === 'quote' && <button onClick={newVersion} title="Kopie als neue Angebotsversion">Neue Version</button>}
      </>}
      <span className="spacer" />
      <label className="check"><input type="checkbox" checked={!!o.vip} onChange={(e) => set('vip')(e.target.checked)} /> V.I.P.</label>
      <label className="check"><input type="checkbox" checked={!!o.finished} onChange={(e) => set('finished')(e.target.checked)} /> Beendet</label>
      <label className="check"><input type="checkbox" checked={o.status === 'cancelled'} disabled={isNew || o.status === 'invoiced'} onChange={(e) => { if (e.target.checked && confirm('Vorgang stornieren?')) save({ status: 'cancelled' }) }} /> Storniert</label>
    </>}>
      <div className="ordergrid">
        <div className="kunde">
          <div className="sect">Kundendaten</div>
          <select value={o.customer_id ?? ''} disabled={locked} onChange={(e) => setO({ ...o, customer_id: e.target.value ? Number(e.target.value) : null, invoice_recipient_id: null, contact_id: null })}>
            <option value="">Kunde wählen…</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{customerName(c)} ({c.number})</option>)}
          </select>
          <select value={o.contact_id ?? ''} disabled={locked} onChange={(e) => set('contact_id')(e.target.value ? Number(e.target.value) : null)}>
            <option value="">– Ansprechpartner –</option>
            {(customer?.contacts ?? []).map((p: any) => <option key={p.id} value={p.id}>{[p.salutation, p.first_name, p.last_name].filter(Boolean).join(' ')}</option>)}
          </select>
          {customer && <div className="info">
            {[customer.street, [customer.zip, customer.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}<br />
            {customer.phone} {customer.email}<br />
            Kategorie: {customer.kind === 'prospect' ? 'Interessent' : 'Kunde'} · Rabatt: {(customer.discount_bp ?? 0) / 100}% · Zahlungsziel {customer.payment_days} T.
            {customer.billing_mode === 'monthly' && <><br /><b>Monatsabrechnung</b></>}
          </div>}
          {customer && customer.credit_rating && customer.credit_rating !== 'ok' && <div className="popupinfo">Bonität: {{ check: 'bitte prüfen', prepay: 'nur gegen Vorauskasse', blocked: 'gesperrt' }[customer.credit_rating as string]}</div>}
          {customer?.popup_info && <div className="popupinfo">{customer.popup_info}</div>}
          <div className="sect">Veranstaltung</div>
          <textarea rows={2} style={{ width: '100%' }} value={o.title ?? ''} onChange={(e) => set('title')(e.target.value)} />
          <div className="form2" style={{ marginTop: 4 }}>
            <label>Ort</label><input value={o.venue ?? ''} onChange={(e) => set('venue')(e.target.value)} />
            <label>Rechnungsadr.</label>
            <select value={o.invoice_recipient_id ?? ''} disabled={locked} onChange={(e) => set('invoice_recipient_id')(e.target.value ? Number(e.target.value) : null)}
              title="Leer = Standard aus der Kundenadresse">
              <option value="">{defaultRecipient ? `Standard: ${customerName(defaultRecipient)}` : 'Standard (Kunde)'}</option>
              {recipients.map((r) => <option key={r.id} value={r.id}>{customerName(r)}{r.city ? `, ${r.city}` : ''}{r.kind === 'billing' ? ' (RA)' : ''}</option>)}
            </select>
          </div>
        </div>

        <div>
          <div className="tabbar">
            {['Übersicht', 'Daten', ...(isNew ? [] : ['Zeitplan']), 'Logistik', ...(isNew ? [] : ['Aufgaben']), 'Notizen', ...(isNew ? [] : ['Packscheine', 'Finanzen', 'Logbuch'])].map((t) =>
              <button key={t} className={t === tab ? 'tab active' : 'tab'} onClick={() => setTab(t)}>{t}</button>)}
          </div>
          <div className="tabbody" style={{ minHeight: 190 }}>
            {tab === 'Übersicht' && <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 260px', gap: 12, overflowX: 'auto' }}>
              <div>
                <table style={{ background: 'transparent' }}>
                  <thead><tr><th>Zeitraum</th><th>Datum Beginn</th><th>Zeit</th><th>Datum Ende</th><th>Zeit</th><th className="num">Tage</th></tr></thead>
                  <tbody>{dateRow('Dispo', 'dispo_start', 'dispo_end')}{dateRow('Event', 'start_at', 'end_at')}</tbody>
                </table>
                <div className="form2" style={{ gridTemplateColumns: '120px 90px 1fr', marginTop: 6 }}>
                  <label>Berechnungstage</label>
                  <input className="num" disabled={locked} placeholder={factorFor(null).toFixed(1)} value={o.billed_days_override_milli == null ? '' : o.billed_days_override_milli / 1000}
                    onChange={(e) => set('billed_days_override_milli')(e.target.value === '' ? null : Math.round(Number(e.target.value) * 1000))} />
                  <label className="check"><input type="checkbox" checked={!!o.weekend_rate} onChange={(e) => set('weekend_rate')(e.target.checked)} /> Wochenendtarif</label>
                  <label>Rabatt Miete %</label>
                  <input className="num" disabled={locked} value={(o.discount_bp ?? 0) / 100} onChange={(e) => set('discount_bp')(Math.round(Number(e.target.value) * 100) || 0)} />
                  <label className="check"><input type="checkbox" checked={o.status !== 'quote'} disabled={isNew || o.status !== 'quote'} onChange={() => save({ status: 'confirmed' })} /> Beauftragt</label>
                  <label>Rabatt Verkauf %</label>
                  <input className="num" disabled={locked} value={(o.sale_discount_bp ?? 0) / 100} onChange={(e) => set('sale_discount_bp')(Math.round(Number(e.target.value) * 100) || 0)} />
                  <span />
                </div>
              </div>
              <div className="form2" style={{ gridTemplateColumns: '110px 1fr' }}>
                <label className="check" style={{ gridColumn: '1 / -1' }}><input type="checkbox" checked={o.delivery_kind === 'pickup'} onChange={(e) => set('delivery_kind')(e.target.checked ? 'pickup' : 'delivery')} /> Selbstabholer</label>
                <label className="check" style={{ gridColumn: '1 / -1' }}><input type="checkbox" checked={!!o.self_delivery} onChange={(e) => set('self_delivery')(e.target.checked)} /> Selbstrücklieferer</label>
                <label>Bearbeiter</label>
                <select value={o.owner_id ?? ''} onChange={(e) => set('owner_id')(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">–</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                <label>Gültig bis</label><input type="date" value={o.offer_valid_until ?? ''} onChange={(e) => set('offer_valid_until')(e.target.value)} />
                <label>Währung</label><input className="ro" readOnly value="Schweizer Franken (CHF)" />
              </div>
            </div>}
            {tab === 'Daten' && <div className="form2" style={{ maxWidth: 560 }}>
              <label>Auftragsart</label>
              <select value={o.kind} disabled={locked} onChange={(e) => set('kind')(e.target.value)}><option value="rental">Miete</option><option value="sale">Verkauf</option></select>
              <label>Aufbau</label><input type="datetime-local" value={o.setup_at ?? ''} onChange={(e) => set('setup_at')(e.target.value)} />
              <label>Abbau</label><input type="datetime-local" value={o.teardown_at ?? ''} onChange={(e) => set('teardown_at')(e.target.value)} />
              <label>Bearbeiter</label><span>{owner?.name ?? '–'}</span>
            </div>}
            {tab === 'Logistik' && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <div className="sect">Lieferadresse</div>
                <select style={{ width: '100%', marginBottom: 4 }} value={o.location_id ?? ''} onChange={(e) => {
                  const l = locations.find((x) => x.id === Number(e.target.value))
                  setO({ ...o, location_id: l?.id ?? null, venue: l ? customerName(l) : o.venue, delivery_address: l ? [customerName(l), l.street, `${l.zip ?? ''} ${l.city ?? ''}`].filter(Boolean).join('\n') : o.delivery_address })
                }}><option value="">– Eventlocation wählen –</option>{locations.map((l) => <option key={l.id} value={l.id}>{customerName(l)}</option>)}</select>
                <textarea rows={4} style={{ width: '100%' }} value={o.delivery_address ?? ''} onChange={(e) => set('delivery_address')(e.target.value)} />
                {(() => {
                  const l = locations.find((x) => x.id === o.location_id)
                  if (!l) return null
                  return <div className="kunde"><div className="info">
                    {l.smoke_ban && <div className="popupinfo">Rauch-/Nebelverbot in dieser Location</div>}
                    {l.popup_info && <div className="popupinfo">{l.popup_info}</div>}
                    {l.access_info && <div><b>Zufahrt:</b> {l.access_info}</div>}
                    {l.loading_info && <div><b>Tragwege:</b> {l.loading_info}</div>}
                    {l.power_info && <div><b>Strom:</b> {l.power_info}</div>}
                    {l.house_rules && <div><b>Hausordnung:</b> {l.house_rules}</div>}
                    {l.venue_manager && <div><b>Hausdienst:</b> {l.venue_manager} {l.venue_manager_phone}</div>}
                    {' '}<a href={`/adressen/${l.id}`} onClick={(e) => { e.preventDefault(); nav(`/adressen/${l.id}`) }}>Location öffnen</a>
                  </div></div>
                })()}
              </div>
              <div>
                <div className="sect">Abholadresse</div>
                <textarea rows={5} style={{ width: '100%' }} value={o.pickup_address ?? ''} onChange={(e) => set('pickup_address')(e.target.value)} placeholder="leer = wie Lieferadresse" />
              </div>
            </div>}
            {tab === 'Zeitplan' && <ScheduleTab order={o} users={users} reload={load} />}
            {tab === 'Aufgaben' && <TasksTab order={o} users={users} reload={load} />}
            {tab === 'Logbuch' && <LogTab order={o} reload={load} />}
            {tab === 'Notizen' && <textarea rows={8} style={{ width: '100%' }} value={o.notes ?? ''} onChange={(e) => set('notes')(e.target.value)} />}
            {tab === 'Packscheine' && <>
              <table><thead><tr><th>Packschein</th><th>Status</th><th>Packdatum</th></tr></thead>
                <tbody>{o.packing_notes.map((p: any) => (
                  <tr key={p.id} className="click" onDoubleClick={() => nav(`/packscheine/${p.id}`)} onClick={() => nav(`/packscheine/${p.id}`)}><td>{p.number}</td><td>{packingStatus[p.status]}</td><td>{p.pack_date && new Date(p.pack_date).toLocaleString('de-CH')}</td></tr>))}
                  {o.packing_notes.length === 0 && <tr><td colSpan={3} className="muted">Noch kein Packschein.</td></tr>}</tbody></table>
              <div className="maskfooter"><button disabled={o.status === 'quote' || locked} onClick={packingNote}>Packschein anlegen</button>{o.status === 'quote' && <span className="muted">Erst nach Beauftragung.</span>}</div>
            </>}
            {tab === 'Finanzen' && <table><thead><tr><th>Rechnung</th><th>Art</th><th>Status</th><th className="num">Betrag CHF</th></tr></thead>
              <tbody>{o.invoices.map((i: any) => (
                <tr key={i.id} className="click" onClick={() => nav(`/rechnungen/${i.id}`)}><td>{i.number}</td><td>{invoiceKind[i.kind]}</td><td>{invoiceStatus[i.status]}</td><td className="num">{chf(i.total_gross)}</td></tr>))}
                {o.invoices.length === 0 && <tr><td colSpan={4} className="muted">Noch nicht abgerechnet.</td></tr>}</tbody></table>}
          </div>
        </div>
      </div>

      {/* Positionen */}
      <div style={{ marginTop: 8 }}>
        {!locked && <div className="posbar">
          <button onClick={() => addItem('rental')}><Boxes size={14} /> Artikel</button>
          <button onClick={() => addItem('text')}><PenLine size={14} /> freie Position</button>
          <button onClick={() => addItem('service')}><Wrench size={14} /> Service</button>
          <button onClick={() => addItem('transport')}><Truck size={14} /> Transport</button>
          <button onClick={duplicateCur} disabled={cur == null}><CopyPlus size={14} /> duplizieren</button>
          <button onClick={() => addItem('heading')}><Heading size={14} /> Überschrift</button>
          <button onClick={() => addItem('subtotal')}><Sigma size={14} /> Zwischensumme</button>
          <button onClick={() => addItem('chapter')}><BookMarked size={14} /> Kapitel</button>
          <button onClick={bundleOptionsForCur} disabled={cur == null || !items[cur]?.article_id || !!items[cur]?.is_component} title="Optionales Material, optionale Artikel und Alternativen wählen"><PackageOpen size={14} /> Bundle-Optionen</button>
          <button onClick={removeCur} disabled={cur == null}><Trash2 size={14} /> löschen</button>
          <label className="check" style={{ color: '#fff', marginLeft: 8 }}><input type="checkbox" checked={insert} onChange={(e) => setInsert(e.target.checked)} /> Einfügen</label>
          <span style={{ flex: 1 }} />
          <Search size={16} color="#fff" />
        </div>}
        <div className="chapters">
          <button className={chapterTab == null ? 'active' : ''} onClick={() => setChapterTab(null)}>Gesamtliste</button>
          {chapters.map(([c, i]) => <button key={i} className={chapterTab === i ? 'active' : ''} onClick={() => setChapterTab(i)}>{c.text || 'Kapitel'}</button>)}
        </div>
        <datalist id="artlist">{articles.filter((a) => a.active && !a.only_as_material).map((a) => <option key={a.id} value={`${a.number} · ${a.name}`} />)}</datalist>
        <div className="tablewrap" style={{ maxHeight: 420 }}>
          <table className="postable">
            <thead><tr>
              <th>Pos</th><th>Kategorie</th><th>Artikel Nr.</th><th className="num">Anzahl</th><th className="num">Spare</th><th style={{ width: '32%' }}>Bezeichnung</th>
              <th className="num">Faktor</th><th className="num">Tage</th><th className="num">Einzelpreis</th><th className="num">Rabatt %</th><th className="num">Gesamt</th><th>Dispo</th>
            </tr></thead>
            <tbody>
              {items.map((it, i) => {
                if (!inChapter(i)) return null
                const priced = PRICED.includes(it.item_type)
                const cls = [it.is_component ? 'comp' : it.item_type, cur === i ? 'cur' : ''].join(' ')
                if (it.item_type === 'subtotal') {
                  let s = 0
                  for (let j = i - 1; j >= 0 && items[j].item_type !== 'subtotal' && items[j].item_type !== 'chapter'; j--) s += lineTotal(items[j])
                  return <tr key={i} className={cls} onClick={() => setCur(i)}><td></td><td>Zwischensumme</td><td colSpan={8}><input value={it.text} disabled={locked} onChange={(e) => setItem(i, { text: e.target.value })} /></td><td className="num">{chf(s)}</td><td></td></tr>
                }
                return (
                  <tr key={i} className={cls} onClick={() => setCur(i)}>
                    <td>{nums[i]}</td>
                    <td>{it.is_component ? (it.component_kind === 'optional' ? '↳ opt. Material' : '↳ Material') : <>{itemTypeLabel[it.item_type]}{it.bundle_type === 'virtual' ? ' · Set' : ''}{it.has_options ? <span className="muted" title="hat Optionen/Alternativen"> ⊕</span> : ''}</>}</td>
                    <td>{STRUCT.includes(it.item_type) || it.is_component ? (it.article_number ?? '') :
                      <input list="artlist" disabled={locked} defaultValue={it.article_number ?? ''} key={`${i}-${it.article_id}`} style={{ width: 80 }}
                        onBlur={(e) => e.target.value && e.target.value !== it.article_number && pickArticle(i, e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />}</td>
                    <td className="num">{priced ? (it.is_component ? it.quantity : <input className="num" style={{ width: 50 }} disabled={locked} value={it.quantity} onChange={(e) => setItems(scaleBlock(items, i, Number(e.target.value) || 0))} />) : ''}</td>
                    <td className="num">{it.item_type === 'rental' && !it.is_component ? <input className="num" style={{ width: 40 }} disabled={locked} value={it.spare_quantity || ''} onChange={(e) => setItem(i, { spare_quantity: Number(e.target.value) || 0 })} /> : ''}</td>
                    <td>{it.is_component ? <span style={{ paddingLeft: 12 * ((it.depth ?? 1) - 1) }}>{it.text}{it.hide_print ? <span className="muted" title="wird nicht gedruckt"> (intern)</span> : ''}</span> : <input list={priced && !it.article_id ? 'artlist' : undefined} disabled={locked} value={it.text}
                      onChange={(e) => setItem(i, { text: e.target.value })} onBlur={(e) => priced && !it.article_id && pickArticle(i, e.target.value)} />}</td>
                    <td className="num">{it.item_type === 'rental' && !it.is_component ? factorFor(it.article_id).toFixed(2) : priced && !it.is_component ? '1.00' : ''}</td>
                    <td className="num">{it.item_type === 'rental' && !it.is_component ? eventDays : ''}</td>
                    <td className="num">{priced && !it.is_component ? <input className="num" style={{ width: 80 }} disabled={locked} key={`p${i}-${it.article_id}-${it.unit_price}`} defaultValue={(it.unit_price / 100).toFixed(2)}
                      onBlur={(e) => setItem(i, { unit_price: Math.round(parseFloat(e.target.value.replace(',', '.')) * 100) || 0 })} /> : it.is_component ? 'inkl.' : ''}</td>
                    <td className="num">{priced && !it.is_component ? <input className="num" style={{ width: 45 }} disabled={locked} value={it.discount_bp / 100 || ''} onChange={(e) => setItem(i, { discount_bp: Math.round(Number(e.target.value) * 100) || 0 })} /> : ''}</td>
                    <td className="num">{priced && !it.is_component ? chf(lineTotal(it)) : ''}</td>
                    <td>{it.free === undefined ? '' : it.free >= it.quantity + (it.spare_quantity || 0) ? <span className="ok">✓ {it.free}</span> : <span className="warn">nur {it.free}</span>}</td>
                  </tr>
                )
              })}
              {items.length === 0 && <tr><td colSpan={12} className="muted">Noch keine Positionen. Mit „Artikel“ oder „Kapitel“ beginnen; Artikel-Nr. oder Name eintippen.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="counter" style={{ fontWeight: 400 }}><span>{items.filter((i) => PRICED.includes(i.item_type) && !i.is_component).length} Positionen</span><span>Gewicht {Math.round(sums.weight)} kg</span></div>
      </div>

      {/* Konditionen und Summen */}
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 10, marginTop: 6 }}>
        <div>
          <div className="sect">Konditionen</div>
          <div style={{ fontSize: 12 }}>Zahlungsart Rechnung · Zahlungsziel {customer?.payment_days ?? 30} Tage</div>
        </div>
        <div className="sums">
          <span>Vermietung</span><input readOnly className="ro" value={`${chf(sums.rental)} CHF`} />
          <span>Verkauf</span><input readOnly className="ro" value={`${chf(sums.sale)} CHF`} />
          <span>MWST</span><input readOnly className="ro" value={`${chf(sums.vat)} CHF`} />
          <span className="netto">Nettosumme</span><input readOnly className="ro netto" value={`${chf(sums.net)} CHF`} />
          <span>Service</span><input readOnly className="ro" value={`${chf(sums.service)} CHF`} />
          <span>Transport</span><input readOnly className="ro" value={`${chf(sums.transport)} CHF`} />
          <span>Rabatt</span><input readOnly className="ro" value={`${(o.discount_bp ?? 0) / 100}% / ${(o.sale_discount_bp ?? 0) / 100}%`} />
          <span className="brutto">Bruttosumme</span><input readOnly className="ro brutto" value={`${chf(sums.net + sums.vat)} CHF`} />
        </div>
      </div>

      <div className="btnrow" style={{ paddingLeft: 0, paddingRight: 0 }}>
        <button disabled={!o.customer_id} onClick={() => save({ print: true })}>Sichern & Drucken</button>
        {!isNew && <button onClick={duplicateOrder}>Duplizieren</button>}
        {!isNew && ['confirmed', 'out', 'returned'].includes(o.status) && <button onClick={invoice}>Auftrag abrechnen</button>}
        <span className="muted">{msg}</span>
        <span className="spacer" />
        <button onClick={() => nav(-1)}>Abbrechen</button>
        {!locked && <button disabled={!o.customer_id} onClick={() => save()}>Zwischenspeichern</button>}
        {!locked && <button className="primary" disabled={!o.customer_id} onClick={() => save({ close: true })}>Sichern</button>}
      </div>
      {bundleDlg && <div className="modalback" onClick={() => setBundleDlg(null)}>
        <div className="win dialog" style={{ width: 640, margin: '60px auto' }} onClick={(e) => e.stopPropagation()}>
          <div className="wintitle">Bundle-Optionen: {bundleDlg.art.number} {bundleDlg.art.name}</div>
          <div className="winbody">
            {bundleDlg.art.components.some((k: any) => k.kind === 'fixed') && <>
              <div className="sect">Enthält (festes Material)</div>
              <div className="muted" style={{ fontSize: 12 }}>{bundleDlg.art.components.filter((k: any) => k.kind === 'fixed').map((k: any) => `${k.quantity} × ${k.name}`).join(' · ')}</div>
            </>}
            {([['optional', 'Optionales Material (ohne Preis, wird mitgebucht)', 'opt'], ['accessory', 'Optionale Artikel (eigene Position mit Preis)', 'acc']] as const).map(([kind, title, key]) =>
              bundleDlg.art.components.some((k: any) => k.kind === kind) && <div key={kind}>
                <div className="sect">{title}</div>
                <table><thead><tr><th style={{ width: 30 }}></th><th>Artikel</th><th className="num">{key === 'opt' ? 'Anzahl je Stück' : 'Anzahl'}</th><th className="num">Preis/Tag</th></tr></thead>
                  <tbody>{bundleDlg.art.components.filter((k: any) => k.kind === kind).map((k: any) => {
                    const q = bundleDlg[key][k.component_id] ?? 0
                    const setQ = (v: number) => setBundleDlg({ ...bundleDlg, [key]: { ...bundleDlg[key], [k.component_id]: v } })
                    return (
                      <tr key={k.component_id}>
                        <td><input type="checkbox" checked={q > 0} onChange={(e) => setQ(e.target.checked ? (key === 'opt' ? k.quantity : k.quantity * (items[bundleDlg.i]?.quantity || 1)) : 0)} /></td>
                        <td>{k.number} · {k.name}{k.note ? <span className="muted"> – {k.note}</span> : ''}</td>
                        <td className="num"><input className="num" style={{ width: 60 }} value={q || ''} onChange={(e) => setQ(Number(e.target.value) || 0)} /></td>
                        <td className="num">{key === 'opt' ? 'inkl.' : chf(k.day_price)}</td>
                      </tr>)
                  })}</tbody></table>
              </div>)}
            {bundleDlg.art.components.some((k: any) => k.kind === 'alternative') && <>
              <div className="sect">Alternative statt {bundleDlg.art.name}</div>
              <label className="radio"><input type="radio" checked={bundleDlg.alt == null} onChange={() => setBundleDlg({ ...bundleDlg, alt: null })} /> <span>{bundleDlg.art.name} behalten</span></label>
              {bundleDlg.art.components.filter((k: any) => k.kind === 'alternative').map((k: any) => (
                <label key={k.component_id} className="radio"><input type="radio" checked={bundleDlg.alt === k.component_id} onChange={() => setBundleDlg({ ...bundleDlg, alt: k.component_id })} />
                  <span>{k.number} · {k.name} <span className="muted">CHF {chf(k.day_price)} / Tag{k.note ? ` – ${k.note}` : ''}</span></span></label>
              ))}
            </>}
            <div className="btnrow">
              <button onClick={() => setBundleDlg(null)}>Abbrechen</button>
              <button className="primary" onClick={confirmBundle}>Übernehmen</button>
            </div>
          </div>
        </div>
      </div>}
    </Win>
  )
}
