import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, chf, customerName, fmtDate, invoiceKind, invoiceStatus } from '../api'
import Win from '../components/Win'

const lastMonth = () => { const d = new Date(); d.setDate(0); return d.toISOString().slice(0, 7) }

export default function Invoices() {
  const [rows, setRows] = useState<any[]>([])
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'' | 'collective' | 'monthly'>((params.get('neu') as any) ?? '')
  useEffect(() => { setMode((params.get('neu') as any) ?? '') }, [params])
  const [customers, setCustomers] = useState<any[]>([])
  const [customerId, setCustomerId] = useState<number | null>(null)
  const [open, setOpen] = useState<any[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [month, setMonth] = useState(lastMonth())
  const [preview, setPreview] = useState<any[]>([])
  const [msg, setMsg] = useState('')
  const nav = useNavigate()
  const load = () => api('/invoices').then(setRows)
  useEffect(() => { load(); api('/customers?kind=customer,prospect,billing').then(setCustomers) }, [])

  useEffect(() => {
    if (mode !== 'collective' || !customerId) return
    api(`/orders?recipient_id=${customerId}`).then((r) => {
      setOpen(r.filter((o: any) => ['confirmed', 'out', 'returned'].includes(o.status))); setPicked([])
    })
  }, [mode, customerId])
  useEffect(() => {
    if (mode !== 'monthly') return
    api(`/invoices/monthly/preview?month=${month}${customerId ? `&customer_id=${customerId}` : ''}`).then(setPreview)
  }, [mode, month, customerId])

  async function run(fn: () => Promise<any>) {
    try { await fn(); setMode(''); setMsg(''); load() } catch (e: any) { setMsg(e.message) }
  }

  return (
    <Win title={'Rechnungsausgangsbuch'} wide>
      <div className="listhead">
        
        <button onClick={() => { setMode('collective'); setCustomerId(null) }}>Sammelrechnung</button>
        <button onClick={() => { setMode('monthly'); setCustomerId(null) }}>Monatsabrechnung</button>
        <span className="spacer" />
        <span className="muted">Einzelrechnungen: im Auftrag „Auftrag abrechnen“.</span>
      </div>

      {mode && (
        <div className="panel">
          <div className="grid">
            {mode === 'monthly' && <div className="field"><label>Monat</label><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></div>}
            <div className="field"><label>{mode === 'collective' ? 'Rechnungsadresse' : 'Kunde / Rechnungsadresse'}</label>
              <select value={customerId ?? ''} onChange={(e) => setCustomerId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{mode === 'monthly' ? 'Alle mit Monatsabrechnung' : 'Bitte wählen…'}</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.number} · {customerName(c)}</option>)}
              </select></div>
          </div>

          {mode === 'collective' && customerId && (
            <>
              <p className="muted">Offene Aufträge, die an diese Rechnungsadresse gehen (auch von verschiedenen Kunden). Auswählen, was auf die Rechnung soll:</p>
              {open.length === 0 && <p>Keine offenen Aufträge.</p>}
              {open.map((o) => (
                <label key={o.id} style={{ display: 'block', margin: '4px 0' }}>
                  <input type="checkbox" checked={picked.includes(o.id)}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, o.id] : picked.filter((x) => x !== o.id))} />{' '}
                  {o.number} · {o.customer_name} · {o.title} · {fmtDate(o.start_at)}–{fmtDate(o.end_at)}
                </label>
              ))}
              <div className="toolbar" style={{ marginTop: 10 }}>
                <button className="primary" disabled={picked.length === 0}
                  onClick={() => run(() => api('/invoices/collective', { body: { order_ids: picked, recipient_id: customerId } }))}>
                  Sammelrechnung über {picked.length} Aufträge erstellen</button>
              </div>
            </>
          )}

          {mode === 'monthly' && (
            <>
              <p className="muted">Abgerechnet werden bestätigte oder zurückgegebene Aufträge mit Mietende im gewählten Monat, die noch nicht verrechnet sind. Pro Rechnungsadresse entsteht eine Rechnung, auch wenn die Aufträge von verschiedenen Kunden stammen.</p>
              <table>
                <thead><tr><th>Rechnung an</th><th>Kunde</th><th>Auftrag</th><th>Projekt</th><th>Ende</th></tr></thead>
                <tbody>{preview.map((p) => <tr key={p.id}><td>{p.recipient_name}</td><td>{p.customer_name}</td><td>{p.number}</td><td>{p.title}</td><td>{fmtDate(p.end_at)}</td></tr>)}
                  {preview.length === 0 && <tr><td colSpan={5} className="muted">Nichts abzurechnen.</td></tr>}</tbody>
              </table>
              <div className="toolbar" style={{ marginTop: 10 }}>
                <button className="primary" disabled={preview.length === 0}
                  onClick={() => run(() => api('/invoices/monthly', { body: { month, ...(customerId ? { customer_id: customerId } : {}) } }))}>
                  Monatsrechnungen erstellen</button>
              </div>
            </>
          )}
          <div className="error">{msg}</div>
        </div>
      )}

      <table>
        <thead><tr><th>Nr.</th><th>Art</th><th>Rechnung an</th><th>Aufträge</th><th>Datum</th><th className="num">Total CHF</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="click" onClick={() => nav(`/rechnungen/${r.id}`)}>
              <td>{r.number}</td><td>{invoiceKind[r.kind]}</td><td>{r.customer_name}</td><td>{r.order_numbers?.join(', ')}</td>
              <td>{fmtDate(r.invoice_date)}</td><td className="num">{chf(r.total_gross)}</td>
              <td>{invoiceStatus[r.status]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Win>
  )
}
