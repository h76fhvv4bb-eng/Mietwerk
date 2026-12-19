import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { api, fmtDate } from '../api'

type Log = { ok: boolean; text: string }

export default function Scan() {
  const [orders, setOrders] = useState<any[]>([])
  const [orderId, setOrderId] = useState<number | null>(null)
  const [direction, setDirection] = useState<'out' | 'in'>('out')
  const [log, setLog] = useState<Log[]>([])
  const [camera, setCamera] = useState(false)
  const [manual, setManual] = useState('')
  const scanner = useRef<Html5Qrcode | null>(null)
  const last = useRef({ code: '', at: 0 })
  const state = useRef({ orderId, direction })
  state.current = { orderId, direction }

  useEffect(() => {
    Promise.all([api('/orders?status=confirmed'), api('/orders?status=out')]).then(([a, b]) => setOrders([...a, ...b]))
    return () => { scanner.current?.stop().catch(() => {}) }
  }, [])

  async function handle(code: string) {
    const now = Date.now()
    if (code === last.current.code && now - last.current.at < 3000) return // gleiches Etikett nicht doppelt buchen
    last.current = { code, at: now }
    const { orderId, direction } = state.current
    try {
      const info = await api(`/scan/${encodeURIComponent(code.trim())}`)
      if (info.type !== 'device') throw new Error(`${info.name}: Artikel-Etikett, bitte Geräte-Etikett scannen`)
      if (!orderId) throw new Error('Bitte zuerst einen Auftrag wählen')
      await api(`/orders/${orderId}/scan`, { body: { qr_token: info.qr_token, direction } })
      setLog((l) => [{ ok: true, text: `${direction === 'out' ? 'Ausgebucht' : 'Eingebucht'}: ${info.article_name} (${info.inventory_no ?? info.serial_number ?? ''})` }, ...l])
    } catch (e: any) {
      setLog((l) => [{ ok: false, text: e.message }, ...l])
    }
  }

  async function toggleCamera() {
    if (camera) { await scanner.current?.stop(); setCamera(false); return }
    scanner.current = new Html5Qrcode('reader')
    await scanner.current.start({ facingMode: 'environment' }, { fps: 8, qrbox: 240 }, handle, () => {})
    setCamera(true)
  }

  return (
    <>
      <h1>Lager-Scan</h1>
      <div className="panel">
        <div className="grid">
          <div className="field"><label>Auftrag</label>
            <select value={orderId ?? ''} onChange={(e) => setOrderId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Bitte wählen…</option>
              {orders.map((o) => <option key={o.id} value={o.id}>{o.number} · {o.customer_name} · {o.title ?? ''} ({fmtDate(o.start_at)})</option>)}
            </select></div>
          <div className="field"><label>Richtung</label>
            <select value={direction} onChange={(e) => setDirection(e.target.value as 'out' | 'in')}>
              <option value="out">Ausbuchen (Material geht raus)</option><option value="in">Einbuchen (Rückgabe)</option>
            </select></div>
        </div>
        <div className="toolbar" style={{ marginTop: 12 }}>
          <button className="primary" onClick={toggleCamera}>{camera ? 'Kamera stoppen' : 'Mit Kamera scannen'}</button>
          <form onSubmit={(e) => { e.preventDefault(); handle(manual); setManual('') }}>
            <input placeholder="oder Handscanner / Code eingeben" value={manual} onChange={(e) => setManual(e.target.value)} style={{ width: 280 }} autoFocus />
          </form>
        </div>
        <div id="reader" style={{ maxWidth: 420 }} />
      </div>
      <ul>
        {log.map((l, i) => <li key={i} className={l.ok ? 'ok' : 'error'}>{l.text}</li>)}
      </ul>
    </>
  )
}
