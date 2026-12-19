import { useEffect, useState } from 'react'
import { api } from '../api'
import type { Session } from '../api'

/** Anmeldung wie gewohnt: Benutzer links wählen, Passwort rechts, danach Mandant und Lager */
export default function Login({ onDone }: { onDone: (s: Session) => void }) {
  const [step, setStep] = useState<'loading' | 'setup' | 'login' | 'mandant'>('loading')
  const [users, setUsers] = useState<any[]>([])
  const [userId, setUserId] = useState<number | null>(null)
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [mandants, setMandants] = useState<any[]>([])
  const [warehouses, setWarehouses] = useState<any[]>([])
  const [mandantId, setMandantId] = useState<number | null>(null)
  const [warehouseId, setWarehouseId] = useState<number | null>(null)
  const [setup, setSetup] = useState({ name: '', email: '', password: '', mandant_name: 'Rampenlicht Eventsupport', mandant_code: 'RLE' })
  const [brand, setBrand] = useState('')
  useEffect(() => { api('/auth/brand').then((b) => setBrand(b.name)).catch(() => {}) }, [step])
  const [err, setErr] = useState('')

  async function loadUsers() {
    const { needed } = await api('/auth/setup-needed')
    if (needed) { setStep('setup'); return }
    const u = await api('/auth/users')
    setUsers(u); setUserId(Number(localStorage.getItem('mw-last-user')) || u[0]?.id || null); setStep('login')
  }
  useEffect(() => { loadUsers() }, [])

  async function login() {
    setErr('')
    try {
      const r = await api('/auth/login', { body: { user_id: userId, password: pw } })
      localStorage.setItem('mw-last-user', String(userId))
      setMandants(r.mandants); setWarehouses(r.warehouses)
      const lastM = Number(localStorage.getItem('mw-last-mandant'))
      setMandantId(r.mandants.find((m: any) => m.id === lastM)?.id ?? r.mandants[0]?.id)
      setWarehouseId(r.warehouses[0]?.id ?? null)
      setStep('mandant')
    } catch (e: any) { setErr(e.message) }
  }
  async function select() {
    const s = await api('/auth/select', { body: { mandant_id: mandantId, warehouse_id: warehouseId } })
    localStorage.setItem('mw-last-mandant', String(mandantId))
    onDone(s)
  }
  async function doSetup() {
    setErr('')
    try { await api('/auth/setup', { body: setup }); await loadUsers() } catch (e: any) { setErr(e.message) }
  }

  const user = users.find((u) => u.id === userId)
  const whs = warehouses.filter((w) => !w.mandant_id || w.mandant_id === mandantId)

  return (
    <div className="desk">
      {step === 'setup' && (
        <div className="win dialog" style={{ width: 460 }}>
          <div className="wintitle">Mietwerk · Ersteinrichtung</div>
          <div className="winbody">
            <p>Lege den ersten Benutzer (Administrator) und deine Firma an.</p>
            <div className="form2">
              <label>Firma (Mandant)</label><input value={setup.mandant_name} onChange={(e) => setSetup({ ...setup, mandant_name: e.target.value })} />
              <label>Kürzel</label><input value={setup.mandant_code} maxLength={8} onChange={(e) => setSetup({ ...setup, mandant_code: e.target.value })} />
              <label>Dein Name</label><input value={setup.name} onChange={(e) => setSetup({ ...setup, name: e.target.value })} />
              <label>E-Mail</label><input value={setup.email} onChange={(e) => setSetup({ ...setup, email: e.target.value })} />
              <label>Passwort</label><input type="password" value={setup.password} onChange={(e) => setSetup({ ...setup, password: e.target.value })} />
            </div>
            <div className="error">{err}</div>
            <div className="btnrow"><button className="primary" onClick={doSetup}>Einrichten</button></div>
          </div>
        </div>
      )}
      {step === 'login' && (
        <div className="win dialog" style={{ width: 620 }}>
          <div className="wintitle">Mietwerk Anmeldung</div>
          <div className="loginhead"><div className="logo">{(brand || 'M').charAt(0)}</div><div><b>{brand || 'Mietwerk'}</b><div className="muted">Mietwerk · Vermietung & Eventtechnik</div></div></div>
          <div className="loginbody">
            <div className="userlist">
              {users.map((u) => <div key={u.id} className={u.id === userId ? 'sel' : ''} onClick={() => { setUserId(u.id); setErr('') }}>{u.name}</div>)}
            </div>
            <form className="loginform" onSubmit={(e) => { e.preventDefault(); login() }}>
              <b>{user?.name}</b>
              <input type={showPw ? 'text' : 'password'} value={pw} autoFocus onChange={(e) => setPw(e.target.value)} />
              <label className="check"><input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> Passwort zeigen</label>
              <div className="error">{err}</div>
              <button className="primary" type="submit" disabled={!userId}>Einloggen</button>
            </form>
          </div>
        </div>
      )}
      {step === 'mandant' && (
        <div className="win dialog" style={{ width: 560 }}>
          <div className="pickhead"><span>Mandant</span><span>Lager</span></div>
          <div className="pick">
            <div>{mandants.map((m) => <div key={m.id} className={m.id === mandantId ? 'sel' : ''} onClick={() => setMandantId(m.id)} onDoubleClick={select}>{m.name}</div>)}</div>
            <div>{whs.map((w) => <div key={w.id} className={w.id === warehouseId ? 'sel' : ''} onClick={() => setWarehouseId(w.id)}>{w.name}</div>)}</div>
          </div>
          <div className="btnrow"><button onClick={() => { setPw(''); setStep('login') }}>Abbrechen</button><button className="primary" onClick={select}>Anmelden</button></div>
        </div>
      )}
    </div>
  )
}
