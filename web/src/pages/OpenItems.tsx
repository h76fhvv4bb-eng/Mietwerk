import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, chf, fmtDate } from '../api'
import Win from '../components/Win'

export default function OpenItems() {
  const [rows, setRows] = useState<any[]>([])
  const nav = useNavigate()
  useEffect(() => { api('/invoices/open-items').then(setRows) }, [])
  const total = rows.reduce((s, r) => s + r.total_gross - r.paid, 0)
  const overdue = rows.filter((r) => r.days_overdue > 0).reduce((s, r) => s + r.total_gross - r.paid, 0)
  return (
    <Win title={'Mahn- & OP-Liste'} wide>
      <div className="listhead"></div>
      <div className="kpi"><div>Offene Posten<b>CHF {chf(total)}</b></div><div>Davon überfällig<b className={overdue ? 'warn' : ''}>CHF {chf(overdue)}</b></div></div>
      <table>
        <thead><tr><th>Rechnung</th><th>Kunde</th><th>Datum</th><th>Fällig</th><th className="num">Tage überfällig</th><th className="num">Betrag</th><th className="num">Bezahlt</th><th className="num">Offen</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="click" onClick={() => nav(`/rechnungen/${r.id}`)}>
              <td>{r.number}</td><td>{r.customer_name}</td><td>{fmtDate(r.invoice_date)}</td><td>{fmtDate(r.due_date)}</td>
              <td className={r.days_overdue > 0 ? 'num warn' : 'num'}>{r.days_overdue || ''}</td>
              <td className="num">{chf(r.total_gross)}</td><td className="num">{chf(r.paid)}</td><td className="num"><b>{chf(r.total_gross - r.paid)}</b></td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={8} className="muted">Keine offenen Posten.</td></tr>}
        </tbody>
      </table>
    </Win>
  )
}
