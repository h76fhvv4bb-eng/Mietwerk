import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, chf, fmtDate, invoiceKind } from '../api'

export default function InvoiceDetail() {
  const { id } = useParams()
  const [inv, setInv] = useState<any>(null)
  useEffect(() => { api(`/invoices/${id}`).then(setInv) }, [id])
  if (!inv) return null
  const a = inv.address_snapshot ?? {}
  const groups = [...new Set(inv.items.map((i: any) => i.order_id))]
  const multi = groups.length > 1

  return (
    <>
      <div className="toolbar"><button className="primary" onClick={() => print()}>Drucken / PDF</button></div>
      <div className="panel" style={{ maxWidth: 820 }}>
        <div style={{ margin: '20px 0 30px' }}>
          {a.company && <div>{a.company}</div>}{a.attention && <div>{a.attention}</div>}
          <div>{a.street}</div><div>{a.zip} {a.city}</div>
          {a.reference && <div className="muted">Ihre Referenz: {a.reference}</div>}
        </div>
        <h1>{invoiceKind[inv.kind]} {inv.number}</h1>
        <p className="muted">
          Datum {fmtDate(inv.invoice_date)} · zahlbar bis {inv.due_date && fmtDate(inv.due_date)}
          {inv.period_from && <> · Leistungszeitraum {fmtDate(inv.period_from)}–{fmtDate(inv.period_to)}</>}
        </p>
        <table>
          <thead><tr><th>Pos.</th><th>Bezeichnung</th><th className="num">Menge</th><th className="num">Tage</th><th className="num">Preis</th><th className="num">Rabatt</th><th className="num">Betrag</th></tr></thead>
          <tbody>
            {groups.map((g) => {
              const its = inv.items.filter((i: any) => i.order_id === g)
              return [
                multi && <tr key={`h${g}`}><td colSpan={7}><b>Auftrag {its[0].order_number}{its[0].order_title ? ` · ${its[0].order_title}` : ""}</b></td></tr>,
                ...its.map((i: any) => (
                  <tr key={i.id}><td>{i.position}</td><td>{i.text}</td><td className="num">{i.quantity}</td>
                    <td className="num">{(i.billed_days_milli / 1000).toLocaleString('de-CH')}</td>
                    <td className="num">{chf(i.unit_price)}</td><td className="num">{i.discount_bp ? `${i.discount_bp / 100}%` : ''}</td>
                    <td className="num">{chf(i.line_net)}</td></tr>
                )),
              ]
            })}
          </tbody>
          <tfoot>
            <tr><td colSpan={6} className="num">Total netto</td><td className="num">{chf(inv.total_net)}</td></tr>
            <tr><td colSpan={6} className="num">MWST</td><td className="num">{chf(inv.total_vat)}</td></tr>
            <tr><td colSpan={6} className="num"><b>Total CHF</b></td><td className="num"><b>{chf(inv.total_gross)}</b></td></tr>
          </tfoot>
        </table>
      </div>
    </>
  )
}
