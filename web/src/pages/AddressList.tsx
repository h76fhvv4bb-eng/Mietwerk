import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { addressKind, api, customerName } from '../api'
import Win from '../components/Win'

export default function AddressList() {
  const [params, setParams] = useSearchParams()
  const art = params.get('art') ?? 'customer'
  const kindFilter = art === 'customer' ? 'customer,prospect' : art
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const nav = useNavigate()
  useEffect(() => { api(`/customers?kind=${kindFilter}&q=${encodeURIComponent(q)}`).then(setRows) }, [q, kindFilter])
  const title = { customer: 'Kunden & Interessenten', supplier: 'Lieferanten', location: 'Eventlocations', billing: 'Rechnungsadressen', employee: 'Mitarbeiter' }[art] ?? 'Adressen'
  const isLoc = art === 'location'

  return (
    <Win title={title} wide>
      <div className="listhead">
        
        <select value={art} onChange={(e) => setParams({ art: e.target.value })}>
          <option value="customer">Kunden & Interessenten</option><option value="supplier">Lieferanten</option><option value="location">Eventlocations</option><option value="billing">Rechnungsadressen</option><option value="employee">Mitarbeiter</option>
        </select>
        <button onClick={() => nav('/ansprechpartner')}>Ansprechpartnerliste</button>
        <input placeholder="Suchen (Name, Nr., Matchcode, Ort, Gruppe, Telefon, E-Mail)" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 260 }} />
        <span className="spacer" />
        <button className="primary" onClick={() => nav(`/adressen/neu?art=${art}`)}>Neue Adresse</button>
      </div>
      <table>
        <thead><tr><th>Nr.</th><th>Art</th><th>Name</th><th>Matchcode</th><th>PLZ / Ort</th>{isLoc ? <><th>Kategorie</th><th className="num">Kapazität</th></> : <th>Gruppe</th>}<th>Telefon</th><th>E-Mail</th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} className="click" onClick={() => nav(`/adressen/${c.id}`)} style={{ opacity: c.active ? 1 : 0.5 }}>
              <td>{c.number}</td><td>{addressKind[c.kind]}</td><td>{c.vip ? '★ ' : ''}{customerName(c)}</td><td>{c.matchcode}</td>
              <td>{[c.zip, c.city].filter(Boolean).join(' ')}</td>
              {isLoc ? <><td>{c.location_category}</td><td className="num">{c.capacity}</td></> : <td>{c.address_group}</td>}<td>{c.phone}</td><td>{c.email}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={9} className="muted">Keine Adressen gefunden.</td></tr>}
        </tbody>
      </table>
    </Win>
  )
}
