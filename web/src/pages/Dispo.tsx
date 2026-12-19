import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, fmtDate } from '../api'
import Win from '../components/Win'

const iso = (d: Date) => d.toISOString().slice(0, 10)

export default function Dispo() {
  const [from, setFrom] = useState(iso(new Date()))
  const [days, setDays] = useState(14)
  const [rows, setRows] = useState<any[]>([])
  const [conflicts, setConflicts] = useState<any[]>([])
  const nav = useNavigate()

  useEffect(() => {
    const to = new Date(from); to.setDate(to.getDate() + days - 1)
    api(`/dispo?from=${from}&to=${iso(to)}`).then(setRows)
    api('/dispo/conflicts').then(setConflicts)
  }, [from, days])

  const dates = [...new Set(rows.map((r) => r.day))]
  const arts = [...new Map(rows.map((r) => [r.article_id, r])).values()]
  const cell = (aid: number, day: string) => rows.find((r) => r.article_id === aid && r.day === day)

  return (
    <Win title={'Materialdisposition'} wide>
      
      <div className="toolbar">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>1 Woche</option><option value={14}>2 Wochen</option><option value={31}>1 Monat</option>
        </select>
        <span className="muted">Zahl = noch frei (Bestand minus bestätigt). Offerten in Klammern.</span>
      </div>

      {conflicts.length > 0 && (
        <div className="panel">
          <b className="warn">Konflikte ({conflicts.length})</b>
          <ul>
            {conflicts.map((c, i) => (
              <li key={i}><a href="#" onClick={(e) => { e.preventDefault(); nav(`/auftraege/${c.order_id}`) }}>{c.number}</a>{' '}
                {c.title}: {c.name}, belegt {c.booked} von {c.total} ({fmtDate(c.start_at)}–{fmtDate(c.end_at)})</li>
            ))}
          </ul>
        </div>
      )}

      <div style={{ overflowX: 'auto' }}>
        <table className="dispo">
          <thead><tr><th style={{ textAlign: 'left' }}>Artikel</th><th>Bestand</th>
            {dates.map((d) => <th key={d}>{new Date(d).toLocaleDateString('de-CH', { weekday: 'short', day: '2-digit', month: '2-digit' })}</th>)}</tr></thead>
          <tbody>
            {arts.map((a) => (
              <tr key={a.article_id}>
                <td style={{ textAlign: 'left' }}>{a.name}</td><td>{a.total}</td>
                {dates.map((d) => {
                  const c = cell(a.article_id, d)
                  const free = c.total - c.booked
                  const cls = free < 0 ? 'over' : free === 0 || free - c.quoted < 0 ? 'tight' : 'free'
                  return <td key={d} className={cls}>{free}{c.quoted > 0 && <small> ({c.quoted})</small>}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Win>
  )
}
