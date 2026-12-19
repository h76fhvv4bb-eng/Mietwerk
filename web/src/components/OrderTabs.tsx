import { useEffect, useState } from 'react'
import { api, fromLocalInput, toLocalInput } from '../api'

/** Vorschläge für Zeitabschnitte, frei ergänzbar */
export const PHASES = ['Vorbereitung', 'Packen', 'Anliefern', 'Aufbau', 'Probe', 'Event', 'Abbau', 'Rückpacken', 'Rückliefern', 'Abholung', 'Rückgabe']
const taskStatus: Record<string, string> = { open: 'offen', partial: 'teilweise', done: 'erledigt' }
const logAction: Record<string, string> = {
  angelegt: 'Angelegt', 'geändert': 'Geändert', status: 'Status', version: 'Version', packschein: 'Packschein', rechnung: 'Rechnung', aufgabe: 'Aufgabe', notiz: 'Notiz',
}
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' }) : '')

type Users = { id: number; name: string; initials: string }[]

/** Reiter Zeitplan: frei definierbare Abschnitte mit Zeit, Beschreibung und Verantwortlichem */
export function ScheduleTab({ order, users, reload }: { order: any; users: Users; reload: () => void }) {
  const [rows, setRows] = useState<any[]>([])
  const [msg, setMsg] = useState('')
  useEffect(() => { setRows((order.schedule ?? []).map((r: any) => ({ ...r, start_at: toLocalInput(r.start_at), end_at: toLocalInput(r.end_at) }))) }, [order])
  const setRow = (i: number, patch: any) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const move = (i: number, d: number) => { const n = [...rows]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); setRows(n) }

  function suggest() {
    // Standardablauf aus Dispo- und Eventzeit ableiten
    const ds = order.dispo_start, de = order.dispo_end, es = order.start_at, ee = order.end_at
    setRows([
      { phase: 'Packen', start_at: ds, end_at: ds }, { phase: 'Anliefern', start_at: ds, end_at: es },
      { phase: 'Aufbau', start_at: ds, end_at: es }, { phase: 'Event', start_at: es, end_at: ee },
      { phase: 'Abbau', start_at: ee, end_at: de }, { phase: 'Rückliefern', start_at: ee, end_at: de },
    ].map((r) => ({ ...r, description: '', responsible_id: null, reminder: false })))
  }
  async function save() {
    try {
      await api(`/orders/${order.id}/schedule`, {
        method: 'PUT',
        body: rows.map((r) => ({ phase: r.phase, start_at: fromLocalInput(r.start_at), end_at: fromLocalInput(r.end_at), description: r.description || null,
          responsible_id: r.responsible_id ? Number(r.responsible_id) : null, reminder: !!r.reminder })),
      })
      setMsg('Zeitplan gespeichert'); reload()
    } catch (e: any) { setMsg(e.message) }
  }

  return <>
    <datalist id="phases">{PHASES.map((p) => <option key={p} value={p} />)}</datalist>
    <table className="postable">
      <thead><tr><th style={{ width: 130 }}>Abschnitt</th><th style={{ width: 175 }}>Beginn</th><th style={{ width: 175 }}>Ende</th><th>Beschreibung</th><th style={{ width: 140 }}>Verantwortlich</th><th style={{ width: 40 }} title="Erinnerung">REM</th><th style={{ width: 80 }}></th></tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td><input list="phases" value={r.phase} onChange={(e) => setRow(i, { phase: e.target.value })} /></td>
            <td><input type="datetime-local" value={r.start_at ?? ''} onChange={(e) => setRow(i, { start_at: e.target.value })} /></td>
            <td><input type="datetime-local" value={r.end_at ?? ''} onChange={(e) => setRow(i, { end_at: e.target.value })} /></td>
            <td><input value={r.description ?? ''} onChange={(e) => setRow(i, { description: e.target.value })} /></td>
            <td><select value={r.responsible_id ?? ''} onChange={(e) => setRow(i, { responsible_id: e.target.value || null })}>
              <option value="">–</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></td>
            <td style={{ textAlign: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked={!!r.reminder} onChange={(e) => setRow(i, { reminder: e.target.checked })} /></td>
            <td style={{ whiteSpace: 'nowrap' }}>
              <button disabled={i === 0} onClick={() => move(i, -1)} title="nach oben">↑</button>
              <button disabled={i === rows.length - 1} onClick={() => move(i, 1)} title="nach unten">↓</button>
              <button onClick={() => setRows(rows.filter((_, j) => j !== i))} title="entfernen">×</button>
            </td>
          </tr>
        ))}
        {rows.length === 0 && <tr><td colSpan={7} className="muted">Noch kein Zeitplan. „Standardablauf“ übernimmt Dispo- und Eventzeit als Vorschlag.</td></tr>}
      </tbody>
    </table>
    <div className="btnrow">
      <button onClick={() => setRows([...rows, { phase: '', start_at: order.start_at, end_at: order.end_at, reminder: false }])}>+ Abschnitt</button>
      {rows.length === 0 && <button onClick={suggest}>Standardablauf</button>}
      <button className="primary" onClick={save}>Zeitplan sichern</button>
      <span className="muted">{msg}</span>
    </div>
  </>
}

/** Reiter Aufgaben: ToDos zum Vorgang */
export function TasksTab({ order, users, reload }: { order: any; users: Users; reload: () => void }) {
  const [edit, setEdit] = useState<any>(null)
  const [msg, setMsg] = useState('')
  const userName = (id: number) => users.find((u) => u.id === id)?.name ?? ''
  async function save() {
    try {
      const body = { topic: edit.topic, due_at: fromLocalInput(edit.due_at), responsible_id: edit.responsible_id ? Number(edit.responsible_id) : null,
        status: edit.status, notes: edit.notes || null }
      if (edit.id) await api(`/tasks/${edit.id}`, { method: 'PUT', body }); else await api(`/orders/${order.id}/tasks`, { body })
      setEdit(null); setMsg(''); reload()
    } catch (e: any) { setMsg(e.message) }
  }
  async function remove() {
    if (!edit?.id || !confirm('Aufgabe löschen?')) return
    await api(`/tasks/${edit.id}`, { method: 'DELETE' }); setEdit(null); reload()
  }
  const overdue = (t: any) => t.status !== 'done' && t.due_at && new Date(t.due_at) < new Date()
  return <>
    <table>
      <thead><tr><th>Status</th><th>Thema</th><th>Termin</th><th>Verantwortlich</th><th>Notiz</th></tr></thead>
      <tbody>
        {(order.tasks ?? []).map((t: any) => (
          <tr key={t.id} className={edit?.id === t.id ? 'click sel' : 'click'} onClick={() => setEdit({ ...t, due_at: toLocalInput(t.due_at) })}>
            <td><span className={`dot ${t.status === 'done' ? 'done' : t.status === 'partial' ? 'on' : ''}`} /> {taskStatus[t.status]}</td>
            <td style={{ textDecoration: t.status === 'done' ? 'line-through' : undefined }}>{t.topic}</td>
            <td className={overdue(t) ? 'warn' : ''}>{fmt(t.due_at)}</td><td>{userName(t.responsible_id)}</td><td className="muted">{t.notes}</td>
          </tr>
        ))}
        {(order.tasks ?? []).length === 0 && <tr><td colSpan={5} className="muted">Keine Aufgaben.</td></tr>}
      </tbody>
    </table>
    <div className="btnrow"><button onClick={() => setEdit({ topic: '', status: 'open', responsible_id: order.owner_id, due_at: '' })}>+ Aufgabe</button><span className="muted">{msg}</span></div>
    {edit && <div className="panel">
      <div className="form2" style={{ maxWidth: 560 }}>
        <label>Thema</label><input value={edit.topic} autoFocus onChange={(e) => setEdit({ ...edit, topic: e.target.value })} />
        <label>Termin</label><input type="datetime-local" value={edit.due_at ?? ''} onChange={(e) => setEdit({ ...edit, due_at: e.target.value })} />
        <label>Verantwortlich</label>
        <select value={edit.responsible_id ?? ''} onChange={(e) => setEdit({ ...edit, responsible_id: e.target.value || null })}>
          <option value="">–</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        <label>Status</label>
        <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>{Object.entries(taskStatus).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label>Notiz</label><textarea rows={2} value={edit.notes ?? ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
      </div>
      <div className="btnrow">
        <button className="primary" disabled={!edit.topic} onClick={save}>Übernehmen</button><button onClick={() => setEdit(null)}>Abbrechen</button>
        {edit.id && <button onClick={remove}>Löschen</button>}
      </div>
    </div>}
  </>
}

/** Reiter Vorgangslogbuch: Verlauf mit automatischen Einträgen und eigenen Notizen */
export function LogTab({ order, reload }: { order: any; reload: () => void }) {
  const [text, setText] = useState('')
  async function add() { if (!text.trim()) return; await api(`/orders/${order.id}/log`, { body: { text } }); setText(''); reload() }
  return <>
    <div className="btnrow" style={{ alignItems: 'center' }}>
      <input style={{ flex: 1 }} placeholder="Notiz zum Vorgang, z. B. Telefonat mit Kunde" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      <button onClick={add} disabled={!text.trim()}>Eintragen</button>
    </div>
    <table>
      <thead><tr><th style={{ width: 130 }}>Zeitpunkt</th><th style={{ width: 120 }}>Benutzer</th><th style={{ width: 100 }}>Art</th><th>Eintrag</th></tr></thead>
      <tbody>
        {(order.log ?? []).map((l: any) => (
          <tr key={l.id}><td>{fmt(l.at)}</td><td>{l.user_name ?? 'System'}</td><td>{logAction[l.action] ?? l.action}</td>
            <td style={{ fontWeight: l.action === 'notiz' ? 600 : 400 }}>{l.text}</td></tr>
        ))}
        {(order.log ?? []).length === 0 && <tr><td colSpan={4} className="muted">Noch keine Einträge.</td></tr>}
      </tbody>
    </table>
  </>
}
