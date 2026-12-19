import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, chf, customerName } from '../api'
import Win from '../components/Win'

const empty = { kind: '', name: '', number: '', inventory_no: '', serial: '', category_id: '', supplier_id: '', manufacturer: '' }

/** Artikelsuche über mehrere Felder */
export default function ArticleSearch() {
  const [f, setF] = useState<Record<string, string>>(empty)
  const [cats, setCats] = useState<any[]>([])
  const [suppliers, setSuppliers] = useState<any[]>([])
  const [rows, setRows] = useState<any[] | null>(null)
  const nav = useNavigate()
  useEffect(() => { api('/categories').then(setCats); api('/customers?kind=supplier').then(setSuppliers) }, [])
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  async function search() {
    const qs = Object.entries(f).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')
    setRows(await api(`/articles?${qs}`))
  }

  return (
    <Win title="Artikelsuche">
      <form className="form2" style={{ maxWidth: 520 }} onSubmit={(e) => { e.preventDefault(); search() }}>
        <label>Artikeltyp</label>
        <select value={f.kind} onChange={set('kind')}>
          <option value="">alle</option><option value="rental">Mietartikel</option><option value="sale">Verkaufsartikel</option><option value="service">Dienstleistung</option>
        </select>
        <label>Name</label><input value={f.name} onChange={set('name')} autoFocus />
        <label>Artikel Nr.</label><input value={f.number} onChange={set('number')} />
        <label>Inventar Nr.</label><input value={f.inventory_no} onChange={set('inventory_no')} />
        <label>Serien-Nr.</label><input value={f.serial} onChange={set('serial')} />
        <label>Warengruppe</label>
        <select value={f.category_id} onChange={set('category_id')}>
          <option value="">alle</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label>Lieferant</label>
        <select value={f.supplier_id} onChange={set('supplier_id')}>
          <option value="">alle</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{customerName(s)}</option>)}
        </select>
        <label>Hersteller</label><input value={f.manufacturer} onChange={set('manufacturer')} />
        <span />
        <div className="btnrow"><button className="primary" type="submit">Suchen</button><button type="button" onClick={() => { setF(empty); setRows(null) }}>Zurücksetzen</button></div>
      </form>
      {rows && <>
        <div className="counter" style={{ marginTop: 8 }}><span>Treffer</span><span>{rows.length}</span></div>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Art-Nr</th><th>Name</th><th>Warengruppe</th><th>Hersteller</th><th className="num">Bestand</th><th className="num">Miete/Tag</th><th className="num">VK</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="click" onDoubleClick={() => nav(`/artikel/${a.id}`)} onClick={() => nav(`/artikel/${a.id}`)}>
                  <td>{a.number}</td><td>{a.name}</td><td>{a.category}</td><td>{a.manufacturer}</td>
                  <td className="num">{a.tracking === 'bulk' ? a.bulk_quantity : a.device_count}</td>
                  <td className="num">{chf(a.day_price)}</td><td className="num">{a.is_sale ? chf(a.sale_price) : ''}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="muted">Keine Artikel gefunden.</td></tr>}
            </tbody>
          </table>
        </div>
      </>}
    </Win>
  )
}
