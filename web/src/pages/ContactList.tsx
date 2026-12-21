import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { addressKind, api } from '../api'
import Win from '../components/Win'

/** Ansprechpartnerliste über alle Adressen */
export default function ContactList() {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const nav = useNavigate()
  useEffect(() => {
    const t = setTimeout(() => api(`/contacts?q=${encodeURIComponent(q)}`).then(setRows), 150)
    return () => clearTimeout(t)
  }, [q])
  return (
    <Win title="Ansprechpartnerliste" wide>
      <div className="listhead">
        <input placeholder="Suchen (Name, Firma, Funktion, E-Mail)" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 300 }} autoFocus />
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Name</th><th>Funktion</th><th>Abteilung</th><th>Adresse</th><th>Art</th><th>Telefon</th><th>Mobil</th><th>E-Mail</th></tr></thead>
          <tbody>
            {rows.map((k) => (
              <tr key={k.id} className="click" onDoubleClick={() => nav(`/adressen/${k.customer_id}`)} style={{ opacity: k.active === false ? 0.5 : 1 }}>
                <td>{k.is_primary ? '★ ' : ''}{[k.title, k.first_name, k.last_name].filter(Boolean).join(' ')}</td><td>{k.role}</td><td>{k.department}</td>
                <td>{k.customer_number} · {k.customer_name}</td><td>{addressKind[k.customer_kind]}</td><td>{k.phone}</td><td>{k.mobile}</td><td>{k.email}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="muted">Keine Ansprechpartner gefunden.</td></tr>}
          </tbody>
        </table>
      </div>
    </Win>
  )
}
