import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, chf, fmtDate, invoiceKind, invoiceStatus } from '../api'
import Win from '../components/Win'
import { MaskFooter, MoneyField } from '../components/ui'

export default function InvoiceMask() {
  const { id } = useParams()
  const nav = useNavigate()
  const [inv, setInv] = useState<any>(null)
  const [pay, setPay] = useState<{ amount: number | null; paid_on: string } | null>(null)
  const [msg, setMsg] = useState('')
  const load = () => api(`/invoices/${id}`).then(setInv)
  useEffect(() => { load() }, [id])
  if (!inv) return null
  const a = inv.address_snapshot ?? {}
  const groups = [...new Set(inv.items.map((i: any) => i.order_id))]
  const multi = groups.length > 1
  const credit = inv.kind === 'credit_note'

  async function act(fn: () => Promise<any>) { try { await fn(); setMsg(''); load() } catch (e: any) { setMsg(e.message) } }

  return (
    <Win title={`${invoiceKind[inv.kind]} ${inv.number}`} wide>
      <MaskFooter msg={msg}>
        {inv.status === 'draft' && <button className="primary" onClick={() => act(() => api(`/invoices/${id}/issue`, { body: {} }))}>Rechnung ausstellen</button>}
        {inv.status === 'issued' && !credit && <button onClick={() => setPay({ amount: inv.total_gross, paid_on: new Date().toISOString().slice(0, 10) })}>Zahlungseingang verbuchen</button>}
        {!credit && inv.status !== 'cancelled' && <button onClick={() => { if (confirm('Storno-Gutschrift für diese Rechnung anlegen?')) act(async () => { const cn = await api(`/invoices/${id}/credit-note`, { body: {} }); nav(`/rechnungen/${cn.id}`) }) }}>Storno-Gutschrift anlegen</button>}
        <button onClick={() => print()}>Drucken / PDF</button>
        <button onClick={() => nav(-1)}>Schliessen</button>
      </MaskFooter>
      {pay && <div className="panel noprint">
        <div className="grid">
          <MoneyField label="Betrag CHF" value={pay.amount} onChange={(v) => setPay({ ...pay, amount: v })} />
          <div className="field"><label>Zahlungsdatum</label><input type="date" value={pay.paid_on} onChange={(e) => setPay({ ...pay, paid_on: e.target.value })} /></div>
        </div>
        <MaskFooter><button className="primary" disabled={!pay.amount} onClick={() => act(async () => { await api(`/invoices/${id}/payments`, { body: pay }); setPay(null) })}>Verbuchen</button><button onClick={() => setPay(null)}>Abbrechen</button></MaskFooter>
      </div>}
      <div className="panel" style={{ maxWidth: 820 }}>
        <div className="noprint" style={{ marginBottom: 8 }}><span className="badge">{invoiceStatus[inv.status]}</span>
          {inv.credited_invoice_id && <span className="muted"> · Gutschrift zu <Link to={`/rechnungen/${inv.credited_invoice_id}`}>Rechnung</Link></span>}</div>
        <div style={{ margin: '20px 0 30px' }}>
          {a.company && <div>{a.company}</div>}{a.attention && <div>{a.attention}</div>}
          <div>{a.street}</div><div>{a.zip} {a.city}</div>
          {a.reference && <div className="muted">Ihre Referenz: {a.reference}</div>}
          {a.for_customers?.length > 0 && <div className="muted">Leistungen für: {a.for_customers.join(', ')}</div>}
        </div>
        <h1>{invoiceKind[inv.kind]} {inv.number}</h1>
        <p className="muted">
          Datum {fmtDate(inv.invoice_date)}{!credit && inv.due_date && <> · zahlbar bis {fmtDate(inv.due_date)}</>}
          {inv.period_from && <> · Leistungszeitraum {fmtDate(inv.period_from)}–{fmtDate(inv.period_to)}</>}
        </p>
        <table>
          <thead><tr><th>Pos.</th><th>Bezeichnung</th><th className="num">Anzahl</th><th className="num">Tage</th><th className="num">Preis</th><th className="num">Rabatt</th><th className="num">Betrag</th></tr></thead>
          <tbody>
            {groups.map((g) => {
              const its = inv.items.filter((i: any) => i.order_id === g)
              return [
                multi && <tr key={`h${g}`}><td colSpan={7}><b>Auftrag {its[0].order_number}{its[0].order_title ? ` · ${its[0].order_title}` : ''}</b></td></tr>,
                ...its.map((i: any) => (
                  <tr key={i.id}><td>{i.position}</td><td>{i.text}</td><td className="num">{i.quantity}</td>
                    <td className="num">{(i.billed_days_milli / 1000).toLocaleString('de-CH')}</td>
                    <td className="num">{chf(i.unit_price)}</td><td className="num">{i.discount_bp ? `${i.discount_bp / 100}%` : ''}</td>
                    <td className="num">{credit ? '-' : ''}{chf(i.line_net)}</td></tr>
                )),
              ]
            })}
          </tbody>
          <tfoot>
            <tr><td colSpan={6} className="num">Total netto</td><td className="num">{credit ? '-' : ''}{chf(inv.total_net)}</td></tr>
            <tr><td colSpan={6} className="num">MWST</td><td className="num">{credit ? '-' : ''}{chf(inv.total_vat)}</td></tr>
            <tr><td colSpan={6} className="num"><b>Total CHF</b></td><td className="num"><b>{credit ? '-' : ''}{chf(inv.total_gross)}</b></td></tr>
          </tfoot>
        </table>
      </div>
    </Win>
  )
}
