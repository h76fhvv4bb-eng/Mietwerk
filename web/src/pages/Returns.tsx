import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, fmtDateTime } from '../api'
import Win from '../components/Win'

export default function Returns() {
  const [rows, setRows] = useState<any[]>([])
  const nav = useNavigate()
  useEffect(() => { api('/returns/overdue').then(setRows) }, [])
  return (
    <Win title={'Rückkehrerliste'} wide>
      <div className="listhead"><span className="muted">Material, das nach Ende des Dispozeitraums noch nicht eingebucht ist.</span></div>
      <table>
        <thead><tr><th>Dispo bis</th><th>Auftrag</th><th>Kunde</th><th>Veranstaltung</th><th>Packschein</th><th>Artikel</th><th>Inventar-Nr.</th><th className="num">Offen</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="click" onClick={() => nav(r.packing_note_id ? `/packscheine/${r.packing_note_id}` : `/auftraege/${r.order_id}`)}>
              <td className="warn">{fmtDateTime(r.dispo_end)}</td><td>{r.order_number}</td><td>{r.customer_name}</td><td>{r.title}</td>
              <td>{r.packing_note_number}</td><td>{r.name}</td><td>{r.inventory_no}</td><td className="num">{r.open}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={8} className="muted">Alles Material ist zurück.</td></tr>}
        </tbody>
      </table>
    </Win>
  )
}
