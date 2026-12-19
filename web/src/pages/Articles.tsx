import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, chf } from '../api'

export default function Articles() {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const nav = useNavigate()
  useEffect(() => { api(`/articles?q=${encodeURIComponent(q)}`).then(setRows) }, [q])

  async function create() {
    const name = prompt('Bezeichnung des neuen Artikels')
    if (!name) return
    const a = await api('/articles', { body: { name } })
    nav(`/artikel/${a.id}`)
  }

  return (
    <>
      <h1>Artikel</h1>
      <div className="toolbar">
        <input placeholder="Suchen…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="spacer" />
        <button className="primary" onClick={create}>Neuer Artikel</button>
      </div>
      <table>
        <thead><tr><th>Nr.</th><th>Bezeichnung</th><th>Kategorie</th><th className="num">Bestand</th><th className="num">Tagespreis CHF</th></tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id} className="click" onClick={() => nav(`/artikel/${a.id}`)}>
              <td>{a.number}</td><td>{a.name}</td><td>{a.category}</td>
              <td className="num">{a.tracking === 'bulk' ? a.bulk_quantity : a.device_count}</td>
              <td className="num">{chf(a.day_price)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
