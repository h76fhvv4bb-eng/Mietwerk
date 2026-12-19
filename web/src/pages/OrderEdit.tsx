import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, chf, customerName, orderStatus, toRappen } from '../api'

type Item = { article_id: number | null; text: string; quantity: number; unit_price?: number; discount_bp: number; free?: number }

const toLocal = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16) }
const tomorrow = (h: number, plusDays = 0) => { const d = new Date(); d.setDate(d.getDate() + 1 + plusDays); d.setHours(h, 0, 0, 0); return toLocal(d.toISOString()) }

export default function OrderEdit() {
  const { id } = useParams()
  const isNew = id === 'neu'
  const nav = useNavigate()
  const [o, setO] = useState<any>(isNew ? { kind: 'rental', status: 'quote', customer_id: null, billing_address_id: null, title: '', venue: '', start_at: tomorrow(8), end_at: tomorrow(18, 1), discount_bp: 0, notes: '' } : null)
  const [items, setItems] = useState<Item[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [customer, setCustomer] = useState<any>(null)
  const [articles, setArticles] = useState<any[]>([])
  const [msg, setMsg] = useState('')

  useEffect(() => {
    api('/customers').then(setCustomers)
    api('/articles').then(setArticles)
    if (!isNew) api(`/orders/${id}`).then((r) => {
      setO({ ...r, start_at: toLocal(r.start_at), end_at: toLocal(r.end_at) })
      setItems(r.items.map((i: any) => ({ article_id: i.article_id, text: i.text, quantity: i.quantity, unit_price: i.unit_price, discount_bp: i.discount_bp })))
    })
  }, [id])
  useEffect(() => { if (o?.customer_id) api(`/customers/${o.customer_id}`).then(setCustomer) }, [o?.customer_id])

  // Verfügbarkeit je Artikelposition prüfen
  useEffect(() => {
    if (!o) return
    const s = new Date(o.start_at).toISOString(), e = new Date(o.end_at).toISOString()
    Promise.all(items.map((it) => it.article_id
      ? api(`/availability/${it.article_id}?start=${s}&end=${e}${isNew ? '' : `&exclude=${id}`}`).then((a) => a.free)
      : Promise.resolve(undefined)))
      .then((free) => setItems((cur) => cur.map((it, i) => ({ ...it, free: free[i] }))))
  }, [o?.start_at, o?.end_at, items.length, items.map((i) => i.article_id).join()])

  if (!o) return null
  const locked = o.status === 'invoiced'

  async function save(status = o.status) {
    try {
      const body = {
        ...o, status, start_at: new Date(o.start_at).toISOString(), end_at: new Date(o.end_at).toISOString(),
        items: items.map(({ free, ...i }) => i),
      }
      delete body.items_; delete body.id; delete body.number; delete body.created_at; delete body.created_by
      const r = isNew ? await api('/orders', { body }) : await api(`/orders/${id}`, { method: 'PUT', body })
      setMsg('Gespeichert')
      if (isNew) nav(`/auftraege/${r.id}`, { replace: true }); else setO({ ...o, status })
    } catch (e: any) { setMsg(e.message) }
  }
  async function invoice() {
    try {
      const inv = await api(`/invoices/from-order/${id}`, { body: { billing_address_id: o.billing_address_id } })
      nav(`/rechnungen/${inv.id}`)
    } catch (e: any) { setMsg(e.message) }
  }
  const setItem = (i: number, patch: Partial<Item>) => setItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it)))

  return (
    <>
      <h1>{isNew ? 'Neue Offerte' : `${o.number} · ${orderStatus[o.status]}`}</h1>
      <div className="panel">
        <div className="grid">
          <div className="field"><label>Kunde</label>
            <select value={o.customer_id ?? ''} disabled={locked} onChange={(e) => setO({ ...o, customer_id: Number(e.target.value), billing_address_id: null })}>
              <option value="">Bitte wählen…</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.number} · {customerName(c)}</option>)}
            </select></div>
          <div className="field"><label>Rechnungsadresse</label>
            <select value={o.billing_address_id ?? ''} disabled={locked} onChange={(e) => setO({ ...o, billing_address_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Standard / Kundenadresse</option>
              {customer?.billing_addresses?.map((b: any) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select></div>
          <div className="field"><label>Projekt / Event</label><input value={o.title ?? ''} onChange={(e) => setO({ ...o, title: e.target.value })} /></div>
          <div className="field"><label>Veranstaltungsort</label><input value={o.venue ?? ''} onChange={(e) => setO({ ...o, venue: e.target.value })} /></div>
          <div className="field"><label>Mietbeginn</label><input type="datetime-local" value={o.start_at} disabled={locked} onChange={(e) => setO({ ...o, start_at: e.target.value })} /></div>
          <div className="field"><label>Mietende</label><input type="datetime-local" value={o.end_at} disabled={locked} onChange={(e) => setO({ ...o, end_at: e.target.value })} /></div>
          <div className="field"><label>Auftragsrabatt %</label>
            <input type="number" value={o.discount_bp / 100} disabled={locked} onChange={(e) => setO({ ...o, discount_bp: Math.round(Number(e.target.value) * 100) })} /></div>
        </div>
      </div>

      <h2>Positionen</h2>
      <table>
        <thead><tr><th>Artikel / Text</th><th className="num">Menge</th><th className="num">Preis CHF</th><th className="num">Rabatt %</th><th>Verfügbar</th><th></th></tr></thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={i}>
              <td>
                <select value={it.article_id ?? ''} disabled={locked} onChange={(e) => {
                  const a = articles.find((x) => x.id === Number(e.target.value))
                  setItem(i, { article_id: a?.id ?? null, text: a?.name ?? it.text, unit_price: a ? (o.kind === 'rental' ? a.day_price : a.sale_price) : it.unit_price })
                }}>
                  <option value="">Freitext</option>
                  {articles.map((a) => <option key={a.id} value={a.id}>{a.number} · {a.name}</option>)}
                </select>{' '}
                <input value={it.text} disabled={locked} onChange={(e) => setItem(i, { text: e.target.value })} style={{ width: 220 }} />
              </td>
              <td className="num"><input type="number" min={1} value={it.quantity} disabled={locked} style={{ width: 70 }} onChange={(e) => setItem(i, { quantity: Number(e.target.value) })} /></td>
              <td className="num"><input key={`${i}-${it.article_id}`} defaultValue={chf(it.unit_price ?? 0)} disabled={locked} style={{ width: 90 }} onBlur={(e) => setItem(i, { unit_price: toRappen(e.target.value) })} /></td>
              <td className="num"><input type="number" value={it.discount_bp / 100} disabled={locked} style={{ width: 60 }} onChange={(e) => setItem(i, { discount_bp: Math.round(Number(e.target.value) * 100) })} /></td>
              <td>{it.free === undefined ? '' : it.free >= it.quantity ? <span className="ok">✓ {it.free} frei</span> : <span className="warn">Konflikt: nur {it.free} frei</span>}</td>
              <td>{!locked && <button onClick={() => setItems(items.filter((_, j) => j !== i))}>Entfernen</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!locked && <div className="toolbar" style={{ marginTop: 8 }}>
        <button onClick={() => setItems([...items, { article_id: null, text: '', quantity: 1, unit_price: 0, discount_bp: 0 }])}>Position hinzufügen</button>
      </div>}
      <p className="muted">Mietpreise werden beim Speichern mit dem Mietfaktor für die Dauer berechnet. „Verfügbar“ berücksichtigt bestätigte und ausgegebene Aufträge im gleichen Zeitraum.</p>

      <div className="toolbar">
        {!locked && <button className="primary" disabled={!o.customer_id} onClick={() => save()}>Speichern</button>}
        {!isNew && o.status === 'quote' && <button onClick={() => save('confirmed')}>Offerte bestätigen → Auftrag</button>}
        {!isNew && ['confirmed', 'out', 'returned'].includes(o.status) && <button onClick={invoice}>Rechnung erstellen</button>}
        {!isNew && !locked && o.status !== 'cancelled' && <button onClick={() => save('cancelled')}>Stornieren</button>}
        <span className="muted">{msg}</span>
      </div>
    </>
  )
}
