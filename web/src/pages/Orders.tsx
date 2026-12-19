import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, fmtDate, orderStatus } from '../api'

export default function Orders() {
  const [status, setStatus] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const nav = useNavigate()
  useEffect(() => { api(`/orders${status ? `?status=${status}` : ''}`).then(setRows) }, [status])

  return (
    <>
      <h1>Aufträge & Offerten</h1>
      <div className="toolbar">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Alle</option>
          {Object.entries(orderStatus).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <span className="spacer" />
        <button className="primary" onClick={() => nav('/auftraege/neu')}>Neue Offerte</button>
      </div>
      <table>
        <thead><tr><th>Nr.</th><th>Status</th><th>Kunde</th><th>Projekt</th><th>Von</th><th>Bis</th></tr></thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} className="click" onClick={() => nav(`/auftraege/${o.id}`)}>
              <td>{o.number}</td><td><span className={`badge ${o.status}`}>{orderStatus[o.status]}</span></td>
              <td>{o.customer_name}</td><td>{o.title}</td><td>{fmtDate(o.start_at)}</td><td>{fmtDate(o.end_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
