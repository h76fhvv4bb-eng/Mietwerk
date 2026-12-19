import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, fmtDateTime, packingStatus } from '../api'
import Win from '../components/Win'
import Scanner from '../components/Scanner'
import { MaskFooter } from '../components/ui'

type Log = { ok: boolean; text: string }

export default function PackingMask() {
  const { id } = useParams()
  const nav = useNavigate()
  const [p, setP] = useState<any>(null)
  const [direction, setDirection] = useState<'out' | 'in'>('out')
  const [qty, setQty] = useState(1)
  const [log, setLog] = useState<Log[]>([])
  const load = () => api(`/packing-notes/${id}`).then(setP)
  useEffect(() => { load() }, [id])
  if (!p) return null

  async function onCode(code: string) {
    try {
      const r = await api(`/packing-notes/${id}/scan`, { body: { code, direction, quantity: qty } })
      setLog((l) => [{ ok: !r.over, text: `${direction === 'out' ? 'Check-Out' : 'Check-In'}: ${r.label}${r.over ? ' (mehr als geplant!)' : ''}` }, ...l])
      setQty(1); load()
    } catch (e: any) {
      setLog((l) => [{ ok: false, text: e.message }, ...l])
    }
  }

  return (
    <Win title={`Packschein ${p.number}`} wide>
      <div className="maskhead">
        
        <span className="badge">{packingStatus[p.status]}</span>
        <span className="muted">Auftrag <Link to={`/auftraege/${p.order_id}`}>{p.order_number}</Link> · {p.customer_name} · {p.title}</span>
      </div>

      <div className="mask"><div className="tabbody">
        <div className="kpi">
          <div>Dispo von<b>{fmtDateTime(p.dispo_start)}</b></div>
          <div>Dispo bis<b>{fmtDateTime(p.dispo_end)}</b></div>
          {p.venue && <div>Ort<b>{p.venue}</b></div>}
        </div>
        <div className="toolbar">
          <div className="tabbar" style={{ borderRadius: 6 }}>
            <button className={direction === 'out' ? 'tab active' : 'tab'} onClick={() => setDirection('out')}>Check-Out (Ausbuchen)</button>
            <button className={direction === 'in' ? 'tab active' : 'tab'} onClick={() => setDirection('in')}>Check-In (Rücknahme)</button>
          </div>
          <label className="check">Menge für Mengenartikel <input type="number" min={1} value={qty} style={{ width: 70 }} onChange={(e) => setQty(Number(e.target.value) || 1)} /></label>
        </div>
        <Scanner onCode={onCode} />
        <ul>{log.slice(0, 8).map((l, i) => <li key={i} className={l.ok ? 'ok' : 'error'}>{l.text}</li>)}</ul>
      </div></div>

      <h2>Materialliste</h2>
      <table>
        <thead><tr><th>Art.-Nr.</th><th>Bezeichnung</th><th className="num">Soll</th><th className="num">Out</th><th className="num">In</th><th>Status</th></tr></thead>
        <tbody>
          {p.lines.map((l: any) => {
            const missing = l.soll - l.out, open = l.out - l.in
            return (
              <tr key={l.article_id}>
                <td>{l.number}</td><td>{l.name}</td><td className="num">{l.soll}</td><td className="num">{l.out}</td><td className="num">{l.in}</td>
                <td>{missing > 0 ? <span className="warn">fehlt {missing}</span> : missing < 0 ? <span className="warn">{-missing} zu viel</span> : open > 0 ? <span>{open} unterwegs</span> : l.out > 0 ? <span className="ok">✓ zurück</span> : <span className="ok">✓ gepackt</span>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      {p.devices_out.length > 0 && <>
        <h2>Ausgebuchte Geräte</h2>
        <table><thead><tr><th>Inventar-Nr.</th><th>Seriennummer</th><th>Artikel</th></tr></thead>
          <tbody>{p.devices_out.map((d: any) => <tr key={d.device_id}><td>{d.inventory_no}</td><td>{d.serial_number}</td><td>{d.name}</td></tr>)}</tbody></table>
      </>}

      <MaskFooter>
        <button onClick={() => print()}>Packschein drucken</button>
        <button onClick={() => nav(-1)}>Schliessen</button>
      </MaskFooter>
    </Win>
  )
}
