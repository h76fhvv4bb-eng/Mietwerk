import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, customerName } from '../api'

export default function Customers() {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const nav = useNavigate()
  useEffect(() => { api(`/customers?q=${encodeURIComponent(q)}`).then(setRows) }, [q])

  async function create() {
    const company = prompt('Firma oder Name des neuen Kunden')
    if (!company) return
    const c = await api('/customers', { body: { company } })
    nav(`/kunden/${c.id}`)
  }

  return (
    <>
      <h1>Adressen</h1>
      <div className="toolbar">
        <input placeholder="Suchen…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="spacer" />
        <button className="primary" onClick={create}>Neuer Kunde</button>
      </div>
      <table>
        <thead><tr><th>Nr.</th><th>Name</th><th>Ort</th><th>Abrechnung</th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} className="click" onClick={() => nav(`/kunden/${c.id}`)}>
              <td>{c.number}</td><td>{customerName(c)}</td><td>{[c.zip, c.city].filter(Boolean).join(' ')}</td>
              <td>{c.billing_mode === 'monthly' ? 'Monatlich' : 'Pro Auftrag'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
