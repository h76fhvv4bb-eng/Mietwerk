import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { api, fmtDateTime, orderStatus } from '../api'
import Win from '../components/Win'

const DAY = 86400000
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const wd = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const monthName = (d: Date) => d.toLocaleDateString('de-CH', { month: 'long', year: 'numeric' })
const statusGroups: [string, string, string[]][] = [
  ['AN', 'Angebote', ['quote']], ['AU', 'Aufträge', ['confirmed', 'out', 'returned']], ['RE', 'Verrechnet', ['invoiced']],
]

/** Kleiner Monatskalender zur Navigation */
function MiniCal({ value, onPick }: { value: Date; onPick: (d: Date) => void }) {
  const [m, setM] = useState(new Date(value.getFullYear(), value.getMonth(), 1))
  const first = addDays(m, -((m.getDay() + 6) % 7))
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i))
  const today = startOfDay(new Date()).getTime()
  return (
    <div className="minical">
      <div className="mchead">
        <button onClick={() => setM(new Date(m.getFullYear(), m.getMonth() - 1, 1))}><ChevronLeft size={12} /></button>
        <span>{monthName(m)}</span>
        <button onClick={() => setM(new Date(m.getFullYear(), m.getMonth() + 1, 1))}><ChevronRight size={12} /></button>
      </div>
      <div className="mcgrid">
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => <b key={d}>{d}</b>)}
        {days.map((d) => (
          <span key={d.getTime()} onClick={() => onPick(d)}
            className={[d.getMonth() !== m.getMonth() ? 'other' : '', d.getTime() === today ? 'today' : '', d.getTime() === startOfDay(value).getTime() ? 'sel' : ''].join(' ')}>
            {d.getDate()}
          </span>
        ))}
      </div>
    </div>
  )
}

/** TeamAgenda: Zeitleiste der Vorgänge (graue Dispozeit, farbige Eventzeit) und Monatsansicht */
export default function Agenda() {
  const [view, setView] = useState<'events' | 'monat'>('events')
  const [from, setFrom] = useState(() => addDays(startOfDay(new Date()), -2))
  const [span, setSpan] = useState(15)
  const [show, setShow] = useState<Record<string, boolean>>({ AN: true, AU: true, RE: true })
  const [showDispo, setShowDispo] = useState(true)
  const [rows, setRows] = useState<any[]>([])
  const nav = useNavigate()

  const range = useMemo(() => {
    if (view === 'events') return [from, addDays(from, span)]
    const first = new Date(from.getFullYear(), from.getMonth(), 1)
    const start = addDays(first, -((first.getDay() + 6) % 7))
    return [start, addDays(start, 42)]
  }, [view, from, span])

  useEffect(() => {
    api(`/agenda?from=${range[0].toISOString()}&to=${range[1].toISOString()}`).then(setRows)
  }, [range])

  const allowed = statusGroups.filter(([k]) => show[k]).flatMap(([, , s]) => s)
  const list = rows.filter((r) => allowed.includes(r.status))
  const step = view === 'events' ? span : 0
  const move = (dir: number) => setFrom(view === 'events' ? addDays(from, dir * Math.max(1, Math.floor(step / 3))) : new Date(from.getFullYear(), from.getMonth() + dir, 1))

  const days = Array.from({ length: span }, (_, i) => addDays(from, i))
  const colW = span > 20 ? 34 : 60
  const lblW = 190
  const pos = (iso: string) => Math.max(0, Math.min(span * colW, ((new Date(iso).getTime() - from.getTime()) / DAY) * colW))
  const today = startOfDay(new Date()).getTime()

  return (
    <Win title="Team Agenda" wide>
      <div className="agenda">
        <div className="side">
          <MiniCal value={from} onPick={(d) => setFrom(view === 'events' ? d : new Date(d.getFullYear(), d.getMonth(), 1))} />
          <div className="sect">Anzeigen</div>
          {statusGroups.map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={show[k]} onChange={(e) => setShow({ ...show, [k]: e.target.checked })} /> {l}</label>)}
          <label className="check"><input type="checkbox" checked={showDispo} onChange={(e) => setShowDispo(e.target.checked)} /> Dispozeit</label>
          <div className="sect">Zeitraum</div>
          <select value={span} onChange={(e) => setSpan(Number(e.target.value))} disabled={view !== 'events'}>
            {[7, 15, 31, 62].map((n) => <option key={n} value={n}>{n} Tage</option>)}
          </select>
          <div className="sect">Legende</div>
          <div><span className="sa quote" /> Angebot</div>
          <div><span className="sa confirmed" /> Auftrag</div>
          <div><span className="sa returned" /> zurück / verrechnet</div>
          <div><span className="sa" style={{ background: '#e7e9ec', border: '1px solid #cfd3d7' }} /> Dispozeit</div>
        </div>
        <div>
          <div className="agendabar">
            <button className={view === 'events' ? 'active' : ''} onClick={() => setView('events')}>Events</button>
            <button className={view === 'monat' ? 'active' : ''} onClick={() => { setView('monat'); setFrom(new Date(from.getFullYear(), from.getMonth(), 1)) }}>Monat</button>
            <span style={{ width: 12 }} />
            <button onClick={() => move(-1)} title="Zurück"><ChevronLeft size={14} /></button>
            <button onClick={() => setFrom(view === 'events' ? addDays(startOfDay(new Date()), -2) : new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Heute</button>
            <button onClick={() => move(1)} title="Weiter"><ChevronRight size={14} /></button>
            <span style={{ padding: '2px 10px', fontWeight: 600 }}>
              {view === 'events' ? `${from.toLocaleDateString('de-CH')} – ${addDays(from, span - 1).toLocaleDateString('de-CH')}` : monthName(from)}
            </span>
            <span className="muted" style={{ padding: '2px 10px', marginLeft: 'auto' }}>{list.length} Vorgänge</span>
          </div>

          {view === 'events' && <div className="timeline">
            <div style={{ width: lblW + span * colW }}>
              <div className="tl-head" style={{ gridTemplateColumns: `${lblW}px repeat(${span}, ${colW}px)` }}>
                <div style={{ textAlign: 'left', paddingLeft: 4 }}>Vorgang</div>
                {days.map((d) => (
                  <div key={d.getTime()} className={[d.getDay() % 6 === 0 ? 'tl-day we' : 'tl-day', d.getTime() === today ? 'today' : ''].join(' ')}>
                    {wd[d.getDay()]}<br />{d.getDate()}.{d.getMonth() + 1}.
                  </div>
                ))}
              </div>
              {list.map((o) => (
                <div key={o.id} className="tl-row" style={{ gridTemplateColumns: `${lblW}px repeat(${span}, ${colW}px)` }}>
                  <div className="lbl" title={`${o.number} ${o.customer_name}`}>
                    <span className={`sa ${o.status}`} style={{ width: 10 }} /> {o.number} {o.customer_name}
                  </div>
                  {days.map((d) => <div key={d.getTime()} className={d.getDay() % 6 === 0 ? 'tl-day we' : 'tl-day'} />)}
                  {showDispo && <div className="bar dispo" style={{ left: lblW + pos(o.dispo_start), width: Math.max(4, pos(o.dispo_end) - pos(o.dispo_start)) }}
                    title={`Dispo ${fmtDateTime(o.dispo_start)} – ${fmtDateTime(o.dispo_end)}`} onClick={() => nav(`/auftraege/${o.id}`)} />}
                  <div className={`bar event ${o.status}`} style={{ left: lblW + pos(o.start_at), width: Math.max(4, pos(o.end_at) - pos(o.start_at)), top: 6, height: 14 }}
                    title={`${o.number} · ${orderStatus[o.status]}\n${o.title ?? ''}\nEvent ${fmtDateTime(o.start_at)} – ${fmtDateTime(o.end_at)}${o.owner_initials ? `\nBearbeiter ${o.owner_initials}` : ''}`}
                    onClick={() => nav(`/auftraege/${o.id}`)}>
                    {o.title || o.customer_name}
                  </div>
                </div>
              ))}
              {list.length === 0 && <div className="muted" style={{ padding: 10 }}>Keine Vorgänge in diesem Zeitraum.</div>}
            </div>
          </div>}

          {view === 'monat' && <div className="month">
            {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => <div key={d} className="dh">{d}</div>)}
            {Array.from({ length: 42 }, (_, i) => addDays(range[0], i)).map((d) => {
              const t0 = d.getTime(), t1 = t0 + DAY
              const evs = list.filter((o) => new Date(o.start_at).getTime() < t1 && new Date(o.end_at).getTime() > t0)
              return (
                <div key={t0} className={['d', d.getDay() % 6 === 0 ? 'we' : '', d.getMonth() !== from.getMonth() ? 'other' : '', t0 === today ? 'today' : ''].join(' ')}>
                  <div className="n">{d.getDate()}</div>
                  {evs.slice(0, 6).map((o) => (
                    <div key={o.id} className={`ev ${o.status}`} title={`${o.number} ${o.customer_name} · ${o.title ?? ''}`} onClick={() => nav(`/auftraege/${o.id}`)}>
                      {o.number} {o.title || o.customer_name}
                    </div>
                  ))}
                  {evs.length > 6 && <div className="muted">+{evs.length - 6} weitere</div>}
                </div>
              )
            })}
          </div>}
        </div>
      </div>
    </Win>
  )
}
