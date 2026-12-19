import { useEffect, useState } from 'react'
import { api } from '../api'
import Win from '../components/Win'
import { useSession } from '../session'

const roles: Record<string, string> = { admin: 'Administrator', mitarbeiter: 'Mitarbeiter', lager: 'Lager', buchhaltung: 'Buchhaltung' }
const mandantKeys = ['code', 'name', 'street', 'zip', 'city', 'country', 'iban', 'vat_number', 'email', 'phone', 'active']

function Users() {
  const [rows, setRows] = useState<any[]>([])
  const [u, setU] = useState<any>(null)
  const [msg, setMsg] = useState('')
  const load = () => api('/users').then(setRows)
  useEffect(() => { load() }, [])
  async function save() {
    try {
      const body = { name: u.name, email: u.email, role: u.role, initials: u.initials || null, color: u.color || null, active: !!u.active, ...(u.password ? { password: u.password } : {}) }
      if (u.id) await api(`/users/${u.id}`, { method: 'PUT', body }); else await api('/users', { body })
      setU(null); setMsg('Gespeichert'); load()
    } catch (e: any) { setMsg(e.message) }
  }
  const set = (k: string) => (e: any) => setU({ ...u, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  return (
    <div className="cols2">
      <div>
        <table>
          <thead><tr><th>Kürzel</th><th>Name</th><th>Login / E-Mail</th><th>Rolle</th><th>Aktiv</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className={u?.id === r.id ? 'click sel' : 'click'} onClick={() => setU({ ...r, password: '' })}>
              <td><span className="ini" style={{ background: r.color || '#6b7076' }}>{r.initials}</span></td>
              <td>{r.name}</td><td>{r.email}</td><td>{roles[r.role]}</td><td>{r.active ? 'ja' : 'nein'}</td>
            </tr>))}</tbody>
        </table>
        <div className="btnrow" style={{ marginTop: 4 }}><button onClick={() => setU({ role: 'mitarbeiter', active: true, color: '#2f7dd1' })}>+ Benutzer</button><span className="muted">{msg}</span></div>
      </div>
      {u && <div className="panel">
        <div className="sect">{u.id ? 'Benutzer bearbeiten' : 'Neuer Benutzer'}</div>
        <div className="form2">
          <label>Name</label><input value={u.name ?? ''} onChange={set('name')} />
          <label>Login / E-Mail</label><input value={u.email ?? ''} onChange={set('email')} />
          <label>Kürzel</label><input value={u.initials ?? ''} onChange={set('initials')} maxLength={3} />
          <label>Farbe (Agenda)</label><input type="color" value={u.color || '#2f7dd1'} onChange={set('color')} />
          <label>Rolle</label><select value={u.role} onChange={set('role')}>{Object.entries(roles).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <label>{u.id ? 'Neues Passwort' : 'Passwort'}</label><input type="password" value={u.password ?? ''} onChange={set('password')} placeholder={u.id ? 'leer = unverändert' : 'mind. 6 Zeichen'} />
          <span /><label className="check"><input type="checkbox" checked={!!u.active} onChange={set('active')} /> aktiv</label>
        </div>
        <div className="btnrow" style={{ marginTop: 6 }}><button className="primary" onClick={save}>Sichern</button><button onClick={() => setU(null)}>Abbrechen</button></div>
      </div>}
    </div>
  )
}

function Mandants() {
  const [rows, setRows] = useState<any[]>([])
  const [whs, setWhs] = useState<any[]>([])
  const [m, setM] = useState<any>(null)
  const [msg, setMsg] = useState('')
  const load = () => { api('/mandants').then(setRows); api('/warehouses').then(setWhs) }
  useEffect(() => { load() }, [])
  async function save() {
    try {
      const body = Object.fromEntries(mandantKeys.map((k) => [k, m[k] === '' ? null : m[k] ?? null]))
      body.active = !!m.active; body.country = m.country || 'CH'
      if (m.id) await api(`/mandants/${m.id}`, { method: 'PUT', body }); else await api('/mandants', { body })
      setM(null); setMsg('Gespeichert'); load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function newWarehouse() {
    const name = prompt('Name des neuen Lagers')
    if (name) { try { await api('/warehouses', { body: { name } }); load() } catch (e: any) { setMsg(e.message) } }
  }
  const set = (k: string) => (e: any) => setM({ ...m, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  return (
    <div className="cols2">
      <div>
        <div className="sect">Mandanten (Firmen)</div>
        <table>
          <thead><tr><th>Kürzel</th><th>Name</th><th>Ort</th><th>MWST-Nr.</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className={m?.id === r.id ? 'click sel' : 'click'} onClick={() => setM(r)}>
              <td>{r.code}</td><td>{r.name}</td><td>{[r.zip, r.city].filter(Boolean).join(' ')}</td><td>{r.vat_number}</td>
            </tr>))}</tbody>
        </table>
        <div className="btnrow" style={{ marginTop: 4 }}><button onClick={() => setM({ country: 'CH', active: true })}>+ Mandant</button><span className="muted">{msg}</span></div>
        <div className="sect">Lager</div>
        <table><tbody>{whs.map((w) => <tr key={w.id}><td>{w.name}</td></tr>)}</tbody></table>
        <div className="btnrow" style={{ marginTop: 4 }}><button onClick={newWarehouse}>+ Lager</button></div>
      </div>
      {m && <div className="panel">
        <div className="sect">{m.id ? 'Mandant bearbeiten' : 'Neuer Mandant'}</div>
        <div className="form2">
          <label>Kürzel</label><input value={m.code ?? ''} onChange={set('code')} maxLength={8} />
          <label>Firmenname</label><input value={m.name ?? ''} onChange={set('name')} />
          <label>Strasse</label><input value={m.street ?? ''} onChange={set('street')} />
          <label>PLZ / Ort</label><div className="cols"><input style={{ width: 70 }} value={m.zip ?? ''} onChange={set('zip')} /><input value={m.city ?? ''} onChange={set('city')} /></div>
          <label>Land</label><input value={m.country ?? 'CH'} onChange={set('country')} maxLength={2} />
          <label>IBAN / QR-IBAN</label><input value={m.iban ?? ''} onChange={set('iban')} />
          <label>MWST-Nr.</label><input value={m.vat_number ?? ''} onChange={set('vat_number')} placeholder="CHE-123.456.789 MWST" />
          <label>E-Mail</label><input value={m.email ?? ''} onChange={set('email')} />
          <label>Telefon</label><input value={m.phone ?? ''} onChange={set('phone')} />
          <span /><label className="check"><input type="checkbox" checked={!!m.active} onChange={set('active')} /> aktiv</label>
        </div>
        <div className="btnrow" style={{ marginTop: 6 }}><button className="primary" onClick={save}>Sichern</button><button onClick={() => setM(null)}>Abbrechen</button></div>
      </div>}
    </div>
  )
}

function FactorTables() {
  const [tables, setTables] = useState<any[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [rows, setRows] = useState<{ days: number; factor: string }[]>([])
  const [msg, setMsg] = useState('')
  const load = () => api('/factor-tables').then((t) => { setTables(t); return t })
  useEffect(() => { load().then((t) => t[0] && pickTable(t[0])) }, [])
  function pickTable(t: any) { setSel(t.id); setRows(t.rows.map((r: any) => ({ days: r.days, factor: (r.factor_milli / 1000).toFixed(2) }))) }
  async function save() {
    try {
      const body = rows.filter((r) => r.days > 0).map((r) => ({ days: Number(r.days), factor_milli: Math.round(parseFloat(String(r.factor).replace(',', '.')) * 1000) }))
      await api(`/factor-tables/${sel}`, { method: 'PUT', body })
      setMsg('Gespeichert'); load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function newTable() {
    const name = prompt('Name der neuen Staffel')
    if (!name) return
    const t = await api('/factor-tables', { body: { name } })
    await load(); setSel(t.id); setRows([{ days: 1, factor: '1.00' }])
  }
  const setRow = (i: number, patch: any) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <div className="cols2">
      <div>
        <p className="muted" style={{ marginTop: 0 }}>Eine Staffel legt fest, wie viele Tagespreise bei einer Mietdauer berechnet werden (Faktor). Über die letzte Zeile hinaus wird mit dem Durchschnitt pro Tag der letzten Zeile weitergerechnet.</p>
        <table>
          <thead><tr><th>Staffel</th><th className="num">Zeilen</th></tr></thead>
          <tbody>{tables.map((t) => (
            <tr key={t.id} className={sel === t.id ? 'click sel' : 'click'} onClick={() => pickTable(t)}><td>{t.name}</td><td className="num">{t.rows.length}</td></tr>
          ))}</tbody>
        </table>
        <div className="btnrow" style={{ marginTop: 4 }}><button onClick={newTable}>+ Staffel</button><span className="muted">{msg}</span></div>
      </div>
      {sel && <div className="panel">
        <div className="sect">Faktoren</div>
        <table className="postable" style={{ maxWidth: 300 }}>
          <thead><tr><th>Miettage</th><th>Faktor</th><th></th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i}>
              <td><input type="number" min={1} value={r.days} onChange={(e) => setRow(i, { days: Number(e.target.value) })} /></td>
              <td><input value={r.factor} onChange={(e) => setRow(i, { factor: e.target.value })} /></td>
              <td><button onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button></td>
            </tr>))}</tbody>
        </table>
        <div className="btnrow" style={{ marginTop: 6 }}>
          <button onClick={() => setRows([...rows, { days: (rows.at(-1)?.days ?? 0) + 1, factor: rows.at(-1)?.factor ?? '1.00' }])}>+ Zeile</button>
          <button className="primary" onClick={save}>Sichern</button>
        </div>
      </div>}
    </div>
  )
}

/** Einstellungen: Benutzer, Mandanten & Lager, Staffeln */
export default function Settings() {
  const s = useSession()
  const [tab, setTab] = useState('Benutzer')
  const admin = s?.role === 'admin'
  return (
    <Win title="Einstellungen" wide>
      {!admin && <p className="warn">Nur Administratoren können Einstellungen ändern.</p>}
      <div className="tabbar">
        {['Benutzer', 'Mandanten & Lager', 'Staffeln'].map((t) => <button key={t} className={t === tab ? 'tab active' : 'tab'} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div className="tabbody">
        {tab === 'Benutzer' && <Users />}
        {tab === 'Mandanten & Lager' && <Mandants />}
        {tab === 'Staffeln' && <FactorTables />}
      </div>
    </Win>
  )
}
