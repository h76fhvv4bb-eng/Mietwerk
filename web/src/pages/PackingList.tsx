import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, fmtDate, packingStatus } from '../api'
import Win from '../components/Win'

export default function PackingList() {
  const [rows, setRows] = useState<any[]>([])
  const [filter, setFilter] = useState('active')
  const nav = useNavigate()
  useEffect(() => { api('/packing-notes').then(setRows) }, [])
  const shown = rows.filter((p) => filter === 'all' || (filter === 'active' ? ['open', 'packed', 'out'].includes(p.status) : p.status === filter))

  return (
    <Win title={'Packscheinliste'} wide>
      <div className="listhead">
        
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="active">Offen & ausgebucht</option><option value="all">Alle</option>
          {Object.entries(packingStatus).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <span className="spacer" />
        <span className="muted">Packscheine legst du im Auftrag unter „Packscheine“ an.</span>
      </div>
      <table>
        <thead><tr><th>PS-Nr.</th><th>Status</th><th>Auftrag</th><th>Kunde</th><th>Veranstaltung</th><th>Mietbeginn</th><th>Mietende</th></tr></thead>
        <tbody>
          {shown.map((p) => (
            <tr key={p.id} className="click" onClick={() => nav(`/packscheine/${p.id}`)}>
              <td>{p.number}</td><td>{packingStatus[p.status]}</td><td>{p.order_number}</td><td>{p.customer_name}</td>
              <td>{p.title}</td><td>{fmtDate(p.start_at)}</td><td>{fmtDate(p.end_at)}</td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={7} className="muted">Keine Packscheine.</td></tr>}
        </tbody>
      </table>
    </Win>
  )
}
