import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { FilePlus2, FolderOpen, Copy, Printer, Search } from 'lucide-react'
import { api, chf, fmtDate, orderStatus } from '../api'
import Win from '../components/Win'

const groups: Record<string, string[]> = { AN: ['quote'], AU: ['confirmed', 'out', 'returned'], RE: ['invoiced'] }

export default function OrderList() {
  const [params] = useSearchParams()
  const typ = params.get('typ')
  const [show, setShow] = useState<Record<string, boolean>>({ AN: !typ || typ === 'AN', AU: !typ || typ === 'AU', RE: !typ })
  const [owner, setOwner] = useState('')
  const [users, setUsers] = useState<any[]>([])
  const [q, setQ] = useState('')
  const [allVersions, setAllVersions] = useState(false)
  const [rows, setRows] = useState<any[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const nav = useNavigate()

  useEffect(() => { setShow({ AN: !typ || typ === 'AN', AU: !typ || typ === 'AU', RE: !typ }) }, [typ])
  useEffect(() => { api('/users').then(setUsers) }, [])
  useEffect(() => {
    const status = Object.entries(groups).filter(([k]) => show[k]).flatMap(([, v]) => v).join(',') || 'none'
    const t = setTimeout(() => api(`/orders?status=${status}${owner ? `&owner_id=${owner}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}${allVersions ? '&versions=1' : ''}`).then(setRows), 150)
    return () => clearTimeout(t)
  }, [show, owner, q, allVersions])

  const title = typ === 'AN' ? 'Angebotsliste' : typ === 'AU' ? 'Auftragsliste' : 'Vorgangsliste'
  async function duplicate() {
    if (!sel) return
    const o = await api(`/orders/${sel}/duplicate`, { body: {} })
    nav(`/auftraege/${o.id}`)
  }

  return (
    <Win title={title} wide>
      <div className="listbar">
        <button className="ibtn" title="Mietangebot anlegen" onClick={() => nav('/auftraege/neu')}><FilePlus2 size={22} /></button>
        <button className="ibtn" title="Öffnen" disabled={!sel} onClick={() => sel && nav(`/auftraege/${sel}`)}><FolderOpen size={22} /></button>
        <button className="ibtn" title="Duplizieren" disabled={!sel} onClick={duplicate}><Copy size={22} /></button>
        <div className="filterchecks">
          {Object.keys(groups).map((k) => <label key={k}><input type="checkbox" checked={show[k]} onChange={(e) => setShow({ ...show, [k]: e.target.checked })} />{k}</label>)}
          <label title="auch ältere Angebotsversionen zeigen"><input type="checkbox" checked={allVersions} onChange={(e) => setAllVersions(e.target.checked)} />alle Versionen</label>
        </div>
        <select value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">Alle Bearbeiter</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <div className="search"><input placeholder="Überall" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Search size={18} className="muted" />
        <span className="spacer" />
        <button className="ibtn" title="Drucken" onClick={() => print()}><Printer size={22} /></button>
      </div>
      <div className="counter"><span /><span>Vorgänge: {sel ? rows.findIndex((r) => r.id === sel) + 1 : 0} / {rows.length}</span></div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>SA</th><th>BA</th><th>Nr.</th><th title="Packschein">PS</th><th title="Material zurück">A</th><th title="Faktura">F</th><th>Kunde</th><th className="num">Netto CHF</th><th>Projekt / Veranstaltung</th><th>Beginn</th><th>Ende</th></tr></thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id} className={sel === o.id ? 'click sel' : 'click'} onClick={() => setSel(o.id)} onDoubleClick={() => nav(`/auftraege/${o.id}`)}>
                <td><span className={`sa ${o.status}`} title={orderStatus[o.status]} /></td>
                <td>{o.owner_initials}</td>
                <td style={{ opacity: o.is_current_version ? 1 : 0.5 }}>{o.number}</td>
                <td><span className={o.packing_notes ? 'dot on' : 'dot'} /></td>
                <td><span className={o.all_returned ? 'dot done' : 'dot'} /></td>
                <td><span className={o.invoices ? 'dot done' : o.status === 'quote' ? 'dot' : 'dot on'} /></td>
                <td>{o.customer_name}</td>
                <td className="num">{chf(o.net)}</td>
                <td>{o.title}</td>
                <td>{fmtDate(o.start_at)}</td>
                <td>{fmtDate(o.end_at)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={11} className="muted">Keine Vorgänge.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
        Legende: SA <span className="sa quote" /> Angebot <span className="sa confirmed" /> Auftrag <span className="sa out" /> ausgegeben <span className="sa invoiced" /> verrechnet · PS Packschein vorhanden · A Material zurück · F abgerechnet (rot = offen). Doppelklick öffnet.
      </div>
    </Win>
  )
}
