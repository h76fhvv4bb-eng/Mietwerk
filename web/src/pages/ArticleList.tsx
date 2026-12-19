import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, chf } from '../api'

export default function ArticleList() {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<number | null>(null)
  const [cats, setCats] = useState<any[]>([])
  const [rows, setRows] = useState<any[]>([])
  const nav = useNavigate()
  const loadCats = () => api('/categories').then(setCats)
  useEffect(() => { loadCats() }, [])
  useEffect(() => { api(`/articles?q=${encodeURIComponent(q)}${cat ? `&category_id=${cat}` : ''}`).then(setRows) }, [q, cat])

  async function newCat() {
    const name = prompt('Name der neuen Warengruppe')
    if (name) { await api('/categories', { body: { name, parent_id: cat } }); loadCats() }
  }
  const children = (pid: number | null): any[] => cats.filter((c) => (c.parent_id ?? null) === pid)
  const renderTree = (pid: number | null, depth = 0): any => children(pid).map((c) => (
    <div key={c.id}>
      <a className={cat === c.id ? 'active' : ''} style={{ paddingLeft: 6 + depth * 14 }} onClick={() => setCat(c.id)}>{c.name}</a>
      {renderTree(c.id, depth + 1)}
    </div>
  ))

  return (
    <>
      <div className="listhead">
        <h1>Artikelliste</h1>
        <input placeholder="Suchen (Name, Nr., EAN)" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />
        <span className="spacer" />
        <button className="primary" onClick={() => nav(`/artikel/neu${cat ? `?wg=${cat}` : ''}`)}>Neuer Artikel</button>
      </div>
      <div className="split">
        <div className="tree">
          <div className="navtitle">Warengruppen</div>
          <a className={cat === null ? 'active' : ''} onClick={() => setCat(null)}>Alle Artikel</a>
          {renderTree(null)}
          <button style={{ marginTop: 8, width: '100%' }} onClick={newCat}>+ Warengruppe</button>
        </div>
        <table>
          <thead><tr><th>Nr.</th><th>Bezeichnung</th><th>Warengruppe</th><th>Typ</th><th className="num">Bestand</th><th className="num">Miete/Tag</th><th>Lagerplatz</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="click" onClick={() => nav(`/artikel/${a.id}`)} style={{ opacity: a.active ? 1 : 0.5 }}>
                <td>{a.number}</td><td>{a.name}</td><td>{a.category}</td>
                <td>{{ rental: 'Miete', sale: 'Verkauf', service: 'Dienstleistung' }[a.kind as string]}{a.tracking === 'bulk' ? ' · Menge' : ''}</td>
                <td className="num">{a.tracking === 'bulk' ? a.bulk_quantity : a.device_count}</td>
                <td className="num">{chf(a.day_price)}</td><td>{a.storage_place}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="muted">Keine Artikel gefunden.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}
