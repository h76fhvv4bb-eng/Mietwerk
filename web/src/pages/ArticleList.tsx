import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PackagePlus, FolderOpen, FolderPlus, Search, Printer } from 'lucide-react'
import { api, chf } from '../api'
import Win from '../components/Win'

/** Kurzzeichen für Bundles wie im Dispo-Dialog: B, V, oM, oA, Alt */
export function bundleMarks(a: { bundle_type?: string; component_kinds?: string | null }) {
  const k = (a.component_kinds ?? '').split(',')
  return [a.bundle_type === 'virtual' ? 'V' : k.includes('fixed') || a.bundle_type === 'bundle' ? 'B' : '', k.includes('optional') ? 'oM' : '',
    k.includes('accessory') ? 'oA' : '', k.includes('alternative') ? 'Alt' : ''].filter(Boolean).join(' ')
}

/** Artikelliste mit Warengruppenbaum links */
export default function ArticleList() {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<number | null>(null)
  const [cats, setCats] = useState<any[]>([])
  const [rows, setRows] = useState<any[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [inactive, setInactive] = useState(false)
  const [sp] = useSearchParams()
  const [bundle, setBundle] = useState(sp.get('bundle') ?? '')
  useEffect(() => setBundle(sp.get('bundle') ?? ''), [sp])
  const nav = useNavigate()
  const loadCats = () => api('/categories').then(setCats)
  useEffect(() => { loadCats() }, [])
  useEffect(() => {
    const t = setTimeout(() => api(`/articles?q=${encodeURIComponent(q)}${cat ? `&category_id=${cat}` : ''}${bundle && bundle !== 'material' ? `&bundle=${bundle}` : ''}`).then(setRows), 150)
    return () => clearTimeout(t)
  }, [q, cat, bundle])

  async function newCat() {
    const name = prompt('Name der neuen Warengruppe')
    if (name) { await api('/categories', { body: { name, parent_id: cat } }); loadCats() }
  }
  const children = (pid: number | null): any[] => cats.filter((c) => (c.parent_id ?? null) === pid)
  const renderTree = (pid: number | null, depth = 0): any => children(pid).map((c) => (
    <div key={c.id}>
      <a className={cat === c.id ? 'active' : ''} style={{ paddingLeft: 10 + depth * 14 }} onClick={() => setCat(c.id)}>{children(c.id).length ? '▾ ' : ''}{c.name}</a>
      {renderTree(c.id, depth + 1)}
    </div>
  ))
  const shown = rows.filter((a) => (inactive || a.active) && (bundle !== 'material' || a.only_as_material || a.used_as_material))

  return (
    <Win title="Artikelliste" wide>
      <div className="listbar">
        <button className="ibtn" title="Artikel anlegen" onClick={() => nav(`/artikel/neu${cat ? `?wg=${cat}` : ''}`)}><PackagePlus size={22} /></button>
        <button className="ibtn" title="Öffnen" disabled={!sel} onClick={() => sel && nav(`/artikel/${sel}`)}><FolderOpen size={22} /></button>
        <button className="ibtn" title="Warengruppe anlegen" onClick={newCat}><FolderPlus size={22} /></button>
        <button className="ibtn" title="Artikelsuche" onClick={() => nav('/artikelsuche')}><Search size={22} /></button>
        <div className="filterchecks"><label><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} />inaktive zeigen</label></div>
        <select value={bundle} onChange={(e) => setBundle(e.target.value)} title="Bundle-Filter">
          <option value="">alle Artikel</option><option value="any">nur Bundles (mit Material)</option><option value="bundle">Bundle-Hauptartikel</option>
          <option value="virtual">virtuelle Bundles</option><option value="material">nur Material</option>
        </select>
        <div className="search"><input placeholder="Überall (Name, Nr., Inv.-Nr., Serien-Nr., EAN)" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 300 }} /></div>
        <span className="spacer" />
        <button className="ibtn" title="Drucken" onClick={() => print()}><Printer size={22} /></button>
      </div>
      <div className="counter"><span>{cat ? cats.find((c) => c.id === cat)?.name : 'Alle Warengruppen'}</span><span>Artikel: {sel ? shown.findIndex((r) => r.id === sel) + 1 : 0} / {shown.length}</span></div>
      <div className="split">
        <div className="tree">
          <a className={cat === null ? 'active' : ''} onClick={() => setCat(null)}>Alle Artikel</a>
          <hr />
          {renderTree(null)}
        </div>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Art-Nr</th><th>Inv-Nr</th><th className="num" title="Mietbestand">Bestand M</th><th className="num" title="Verkaufsbestand">Bestand V</th><th>Name</th><th title="B = Bundle mit Material, V = virtuelles Bundle, oM = optionales Material, oA = optionale Artikel, Alt = Alternativen">Bundle</th><th>Warengruppe</th><th className="num">Preis M</th><th className="num">Preis V</th></tr></thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.id} className={sel === a.id ? 'click sel' : 'click'} style={{ opacity: a.active ? 1 : 0.5 }}
                  onClick={() => setSel(a.id)} onDoubleClick={() => nav(`/artikel/${a.id}`)}>
                  <td>{a.number}</td>
                  <td>{a.first_inventory_no}</td>
                  <td className="num">{a.is_rental ? (a.tracking === 'bulk' ? a.bulk_quantity : a.device_count) : ''}</td>
                  <td className="num">{a.is_sale ? a.sale_stock : ''}</td>
                  <td>{a.name}</td>
                  <td className="muted">{bundleMarks(a)}</td>
                  <td>{a.category}</td>
                  <td className="num">{a.is_rental ? chf(a.day_price) : ''}</td>
                  <td className="num">{a.is_sale ? chf(a.sale_price) : ''}</td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={9} className="muted">Keine Artikel gefunden.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </Win>
  )
}
