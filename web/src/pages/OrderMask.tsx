import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, chf, customerName, fromLocalInput, invoiceKind, invoiceStatus, orderStatus, packingStatus, toLocalInput } from '../api'
import { Field, MaskFooter, MoneyField, Tabs } from '../components/ui'

type Item = { article_id: number | null; text: string; quantity: number; unit_price: number; discount_bp: number; is_component?: boolean; billed_days_milli?: number; free?: number }

const at = (daysFromNow: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + daysFromNow); d.setHours(h, 0, 0, 0); return toLocalInput(d.toISOString()) }
/** Position samt direkt folgender Zubehörzeilen entfernen */
const removeWithComponents = (items: Item[], i: number) => {
  let end = i + 1
  while (end < items.length && items[end].is_component) end++
  return [...items.slice(0, i), ...items.slice(end)]
}
const timeKeys = ['start_at', 'end_at', 'dispo_start', 'dispo_end', 'setup_at', 'teardown_at']

export default function OrderMask() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const isNew = id === 'neu'
  const nav = useNavigate()
  const [o, setO] = useState<any>(null)
  const [items, setItems] = useState<Item[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [locations, setLocations] = useState<any[]>([])
  const [customer, setCustomer] = useState<any>(null)
  const [articles, setArticles] = useState<any[]>([])
  const [msg, setMsg] = useState('')

  const load = () => api(`/orders/${id}`).then((r) => {
    setO({ ...r, ...Object.fromEntries(timeKeys.map((k) => [k, toLocalInput(r[k])])) })
    setItems(r.items)
  })
  useEffect(() => {
    api('/customers?kind=customer,prospect').then(setCustomers)
    api('/customers?kind=location').then(setLocations)
    api('/articles').then(setArticles)
    if (isNew) {
      setO({ kind: 'rental', status: 'quote', customer_id: params.get('kunde') ? Number(params.get('kunde')) : null, billing_address_id: null,
        title: '', venue: '', start_at: at(7, 8), end_at: at(8, 18), dispo_start: at(7, 8), dispo_end: at(8, 18), setup_at: '', teardown_at: '',
        delivery_kind: 'delivery', delivery_address: '', location_id: null, discount_bp: 0, notes: '', billed_days_override_milli: null, offer_valid_until: '' })
      setItems([])
    } else load()
  }, [id])
  useEffect(() => { if (o?.customer_id) api(`/customers/${o.customer_id}`).then(setCustomer) }, [o?.customer_id])

  // Verfügbarkeit im Dispozeitraum je Artikelposition
  const articleKey = items.map((i) => `${i.article_id}:${i.quantity}`).join()
  useEffect(() => {
    if (!o?.dispo_start || !o?.dispo_end) return
    const s = fromLocalInput(o.dispo_start), e = fromLocalInput(o.dispo_end)
    Promise.all(items.map((it) => it.article_id
      ? api(`/availability/${it.article_id}?start=${s}&end=${e}${isNew ? '' : `&exclude=${id}`}`).then((a) => a.free).catch(() => undefined)
      : Promise.resolve(undefined)))
      .then((free) => setItems((cur) => cur.map((it, i) => ({ ...it, free: free[i] }))))
  }, [o?.dispo_start, o?.dispo_end, articleKey])

  const totals = useMemo(() => {
    const days = (o?.billed_days_override_milli ?? null)
    let net = 0
    for (const it of items) if (!it.is_component) {
      const d = days ?? it.billed_days_milli ?? 1000
      net += (it.quantity * it.unit_price * (it.article_id && articles.find((a) => a.id === it.article_id)?.kind === 'rental' ? d : 1000) / 1000) * (1 - it.discount_bp / 10000)
    }
    net = net * (1 - (o?.discount_bp ?? 0) / 10000)
    return { net: Math.round(net), vat: Math.round(net * 0.081) }
  }, [items, o?.discount_bp, o?.billed_days_override_milli, articles])

  if (!o) return null
  const locked = o.status === 'invoiced' || o.status === 'cancelled'
  const set = (k: string) => (v: any) => setO((cur: any) => {
    const next = { ...cur, [k]: v }
    // Dispozeitraum muss den Mietzeitraum umfassen
    if (k === 'start_at' && (!cur.dispo_start || cur.dispo_start > v)) next.dispo_start = v
    if (k === 'end_at' && (!cur.dispo_end || cur.dispo_end < v)) next.dispo_end = v
    return next
  })
  const setItem = (i: number, patch: Partial<Item>) => setItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it)))

  async function save(status = o.status) {
    try {
      const body: any = {
        kind: o.kind, status, customer_id: o.customer_id, contact_id: o.contact_id ?? null, billing_address_id: o.billing_address_id ?? null,
        title: o.title, venue: o.venue, discount_bp: o.discount_bp ?? 0, notes: o.notes,
        billed_days_override_milli: o.billed_days_override_milli ?? null, delivery_address: o.delivery_address,
        delivery_kind: o.delivery_kind, location_id: o.location_id ?? null, offer_valid_until: o.offer_valid_until || null,
        ...Object.fromEntries(timeKeys.map((k) => [k, fromLocalInput(o[k])])),
        items: items.filter((i) => !i.is_component).map(({ article_id, text, quantity, unit_price, discount_bp }) => ({ article_id, text, quantity, unit_price, discount_bp })),
      }
      const r = isNew ? await api('/orders', { body }) : await api(`/orders/${id}`, { method: 'PUT', body })
      setMsg('Gespeichert')
      if (isNew) nav(`/auftraege/${r.id}`, { replace: true }); else load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function invoice() {
    try { const inv = await api(`/invoices/from-order/${id}`, { body: { billing_address_id: o.billing_address_id ?? null } }); nav(`/rechnungen/${inv.id}`) }
    catch (e: any) { setMsg(e.message) }
  }
  async function packingNote() {
    try { const p = await api(`/orders/${id}/packing-notes`, { body: {} }); nav(`/packscheine/${p.id}`) }
    catch (e: any) { setMsg(e.message) }
  }

  const title = isNew ? 'Neues Mietangebot' : `${o.status === 'quote' ? 'Angebot' : 'Auftrag'} ${o.number}`
  return (
    <>
      <div className="maskhead">
        <h1>{title}</h1>
        {!isNew && <span className={`badge ${o.status}`}>{orderStatus[o.status]}</span>}
        <span className="muted">{customer ? customerName(customer) : ''}{o.title ? ` · ${o.title}` : ''}</span>
      </div>
      <Tabs tabs={isNew ? ['Kopfdaten', 'Positionen', 'Zeiten & Dispo', 'Lieferung'] : ['Kopfdaten', 'Positionen', 'Zeiten & Dispo', 'Lieferung', 'Packscheine', 'Rechnungen']}>
        {(tab) => <>
          {tab === 'Kopfdaten' && <div className="grid">
            <Field label="Kunde" value={o.customer_id ?? ''} disabled={locked} onChange={(v) => setO({ ...o, customer_id: v ? Number(v) : null, billing_address_id: null, contact_id: null })}
              options={[['', 'Bitte wählen…'], ...customers.map((c) => [c.id, `${c.number} · ${customerName(c)}`] as [number, string])]} />
            <Field label="Ansprechpartner" value={o.contact_id ?? ''} disabled={locked} onChange={(v) => set('contact_id')(v ? Number(v) : null)}
              options={[['', '–'], ...(customer?.contacts ?? []).map((p: any) => [p.id, [p.first_name, p.last_name].filter(Boolean).join(' ')] as [number, string])]} />
            <Field label="Rechnungsadresse" value={o.billing_address_id ?? ''} disabled={locked} onChange={(v) => set('billing_address_id')(v ? Number(v) : null)}
              options={[['', 'Standard / Hauptadresse'], ...(customer?.billing_addresses ?? []).map((b: any) => [b.id, b.label] as [number, string])]} />
            <Field label="Veranstaltung / Projekt" value={o.title} onChange={set('title')} />
            <Field label="Auftragsart" value={o.kind} disabled={locked} onChange={set('kind')} options={[['rental', 'Miete'], ['sale', 'Verkauf']]} />
            <Field label="Angebot gültig bis" type="date" value={o.offer_valid_until} onChange={set('offer_valid_until')} />
            <Field label="Auftragsrabatt %" type="number" disabled={locked} value={(o.discount_bp ?? 0) / 100} onChange={(v) => set('discount_bp')(Math.round((v ?? 0) * 100))} />
            <Field label="Notizen (intern)" type="textarea" wide value={o.notes} onChange={set('notes')} />
          </div>}

          {tab === 'Positionen' && <>
            <table>
              <thead><tr><th>Pos.</th><th>Artikel / Text</th><th className="num">Anzahl</th><th className="num">Preis CHF</th><th className="num">Rabatt %</th><th>Dispo</th><th></th></tr></thead>
              <tbody>
                {items.map((it, i) => it.is_component ? (
                  <tr key={i} className="sub"><td></td><td>↳ {it.text}</td><td className="num">{it.quantity}</td><td className="num">inkl.</td><td></td>
                    <td>{it.free === undefined ? '' : it.free >= it.quantity ? <span className="ok">✓ {it.free}</span> : <span className="warn">nur {it.free} frei</span>}</td><td></td></tr>
                ) : (
                  <tr key={i}>
                    <td>{items.slice(0, i + 1).filter((x) => !x.is_component).length}</td>
                    <td>
                      <select value={it.article_id ?? ''} disabled={locked} onChange={(e) => {
                        const a = articles.find((x) => x.id === Number(e.target.value))
                        setItem(i, { article_id: a?.id ?? null, text: a?.name ?? it.text, unit_price: a ? (o.kind === 'rental' ? a.day_price : a.sale_price) : it.unit_price })
                      }}>
                        <option value="">Freie Position</option>
                        {articles.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.number} · {a.name}</option>)}
                      </select>{' '}
                      <input value={it.text} disabled={locked} onChange={(e) => setItem(i, { text: e.target.value })} style={{ width: 220 }} />
                    </td>
                    <td className="num"><input type="number" min={1} value={it.quantity} disabled={locked} style={{ width: 70 }} onChange={(e) => setItem(i, { quantity: Number(e.target.value) })} /></td>
                    <td className="num" style={{ width: 120 }}><MoneyField key={`${i}-${it.article_id}`} label="" value={it.unit_price} disabled={locked} onChange={(v) => setItem(i, { unit_price: v ?? 0 })} /></td>
                    <td className="num"><input type="number" value={it.discount_bp / 100} disabled={locked} style={{ width: 60 }} onChange={(e) => setItem(i, { discount_bp: Math.round(Number(e.target.value) * 100) })} /></td>
                    <td>{it.free === undefined ? '' : it.free >= it.quantity ? <span className="ok">✓ {it.free} frei</span> : <span className="warn">Konflikt: nur {it.free} frei</span>}</td>
                    <td>{!locked && <button onClick={() => setItems(removeWithComponents(items, i))}>Entfernen</button>}</td>
                  </tr>
                ))}
                {items.length === 0 && <tr><td colSpan={7} className="muted">Noch keine Positionen.</td></tr>}
              </tbody>
            </table>
            {!locked && <MaskFooter><button onClick={() => setItems([...items, { article_id: null, text: '', quantity: 1, unit_price: 0, discount_bp: 0 }])}>Artikel einsetzen</button>
              <span className="muted">Festes Zubehör aus der Materialliste wird beim Speichern automatisch ergänzt.</span></MaskFooter>}
            <div className="sum"><span>Netto ca. CHF {chf(totals.net)}</span><span>MWST ca. CHF {chf(totals.vat)}</span><b>Total ca. CHF {chf(totals.net + totals.vat)}</b></div>
          </>}

          {tab === 'Zeiten & Dispo' && <div className="grid">
            <Field label="Mietbeginn" type="datetime-local" disabled={locked} value={o.start_at} onChange={set('start_at')} />
            <Field label="Mietende" type="datetime-local" disabled={locked} value={o.end_at} onChange={set('end_at')} />
            <Field label="Dispo von (Material verlässt Lager)" type="datetime-local" disabled={locked} value={o.dispo_start} onChange={set('dispo_start')} />
            <Field label="Dispo bis (Material zurück)" type="datetime-local" disabled={locked} value={o.dispo_end} onChange={set('dispo_end')} />
            <Field label="Aufbau" type="datetime-local" value={o.setup_at} onChange={set('setup_at')} />
            <Field label="Abbau" type="datetime-local" value={o.teardown_at} onChange={set('teardown_at')} />
            <Field label="Berechnungstage (leer = automatisch)" type="number" disabled={locked} value={o.billed_days_override_milli == null ? '' : o.billed_days_override_milli / 1000}
              onChange={(v) => set('billed_days_override_milli')(v == null ? null : Math.round(v * 1000))} />
          </div>}

          {tab === 'Lieferung' && <div className="grid">
            <Field label="Versandart" value={o.delivery_kind} onChange={set('delivery_kind')} options={[['delivery', 'Lieferung durch uns'], ['pickup', 'Selbstabholer']]} />
            <Field label="Eventlocation" value={o.location_id ?? ''} onChange={(v) => {
              const l = locations.find((x) => x.id === Number(v))
              setO({ ...o, location_id: v ? Number(v) : null, venue: l ? customerName(l) : o.venue, delivery_address: l ? [customerName(l), l.street, `${l.zip ?? ''} ${l.city ?? ''}`].filter(Boolean).join('\n') : o.delivery_address })
            }} options={[['', '–'], ...locations.map((l) => [l.id, customerName(l)] as [number, string])]} />
            <Field label="Veranstaltungsort" value={o.venue} onChange={set('venue')} />
            <Field label="Lieferanschrift" type="textarea" wide value={o.delivery_address} onChange={set('delivery_address')} />
          </div>}

          {tab === 'Packscheine' && <>
            <table><thead><tr><th>Packschein</th><th>Status</th><th>Packdatum</th></tr></thead>
              <tbody>{o.packing_notes.map((p: any) => (
                <tr key={p.id} className="click" onClick={() => nav(`/packscheine/${p.id}`)}><td>{p.number}</td><td>{packingStatus[p.status]}</td><td>{p.pack_date && new Date(p.pack_date).toLocaleString('de-CH')}</td></tr>))}
                {o.packing_notes.length === 0 && <tr><td colSpan={3} className="muted">Noch kein Packschein.</td></tr>}</tbody></table>
            <MaskFooter><button disabled={o.status === 'quote' || locked} onClick={packingNote}>Packschein anlegen</button>
              {o.status === 'quote' && <span className="muted">Erst nach Beauftragung möglich.</span>}</MaskFooter>
          </>}

          {tab === 'Rechnungen' && <table><thead><tr><th>Nr.</th><th>Art</th><th>Status</th><th className="num">Betrag CHF</th></tr></thead>
            <tbody>{o.invoices.map((i: any) => (
              <tr key={i.id} className="click" onClick={() => nav(`/rechnungen/${i.id}`)}><td>{i.number}</td><td>{invoiceKind[i.kind]}</td><td>{invoiceStatus[i.status]}</td><td className="num">{chf(i.total_gross)}</td></tr>))}
              {o.invoices.length === 0 && <tr><td colSpan={4} className="muted">Noch nicht abgerechnet.</td></tr>}</tbody></table>}
        </>}
      </Tabs>

      <MaskFooter msg={msg}>
        {!locked && <button className="primary" disabled={!o.customer_id} onClick={() => save()}>Speichern</button>}
        {!isNew && o.status === 'quote' && <button onClick={() => save('confirmed')}>Beauftragen</button>}
        {!isNew && ['confirmed', 'out', 'returned'].includes(o.status) && <button onClick={invoice}>Auftrag abrechnen</button>}
        {!isNew && !locked && <button onClick={() => { if (confirm('Vorgang stornieren?')) save('cancelled') }}>Stornieren</button>}
        <button onClick={() => nav(-1)}>Schliessen</button>
      </MaskFooter>
    </>
  )
}
