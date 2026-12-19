import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, fmtDate, orderStatus } from '../api'

export default function OrderList() {
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const [rows, setRows] = useState<any[]>([])
  const [q, setQ] = useState('')
  const nav = useNavigate()
  useEffect(() => { api(`/orders${status ? `?status=${status}` : ''}`).then(setRows) }, [status])
  const title = status === 'quote' ? 'Angebotsliste' : status ? 'Auftragsliste' : 'Alle Vorgänge'
  const shown = rows.filter((o) => !q || `${o.number} ${o.customer_name} ${o.title ?? ''}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <>
      <div className="listhead">
        <h1>{title}</h1>
        <select value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})}>
          <option value="">Alle Vorgänge</option>
          <option value="quote">Angebote</option>
          <option value="confirmed,out,returned">Laufende Aufträge</option>
          {Object.entries(orderStatus).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input placeholder="Suchen" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="spacer" />
        <button className="primary" onClick={() => nav('/auftraege/neu')}>Mietangebot anlegen</button>
      </div>
      <table>
        <thead><tr><th>Nr.</th><th>Status</th><th>Kunde</th><th>Projekt / Veranstaltung</th><th>Mietbeginn</th><th>Mietende</th></tr></thead>
        <tbody>
          {shown.map((o) => (
            <tr key={o.id} className="click" onClick={() => nav(`/auftraege/${o.id}`)}>
              <td>{o.number}</td><td><span className={`badge ${o.status}`}>{orderStatus[o.status]}</span></td>
              <td>{o.customer_name}</td><td>{o.title}</td><td>{fmtDate(o.start_at)}</td><td>{fmtDate(o.end_at)}</td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={6} className="muted">Keine Vorgänge.</td></tr>}
        </tbody>
      </table>
    </>
  )
}
