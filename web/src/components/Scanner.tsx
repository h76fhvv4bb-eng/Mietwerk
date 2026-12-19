import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'

/** Kamera-Scanner plus Eingabefeld für Handscanner (Tastatur-Emulation) */
export default function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const [camera, setCamera] = useState(false)
  const [manual, setManual] = useState('')
  const scanner = useRef<Html5Qrcode | null>(null)
  const last = useRef({ code: '', at: 0 })
  const cb = useRef(onCode)
  cb.current = onCode
  useEffect(() => () => { scanner.current?.stop().catch(() => {}) }, [])

  const handle = (code: string) => {
    const now = Date.now()
    if (code === last.current.code && now - last.current.at < 3000) return // gleiches Etikett nicht doppelt buchen
    last.current = { code, at: now }
    cb.current(code)
  }
  async function toggle() {
    if (camera) { await scanner.current?.stop(); setCamera(false); return }
    scanner.current = new Html5Qrcode('mw-reader')
    await scanner.current.start({ facingMode: 'environment' }, { fps: 8, qrbox: 240 }, handle, () => {})
    setCamera(true)
  }
  return (
    <div>
      <div className="toolbar">
        <form onSubmit={(e) => { e.preventDefault(); if (manual.trim()) cb.current(manual.trim()); setManual('') }}>
          <input placeholder="Barcode scannen / Inventar-Nr. eingeben" value={manual} onChange={(e) => setManual(e.target.value)} style={{ width: 300 }} autoFocus />
        </form>
        <button onClick={toggle}>{camera ? 'Kamera stoppen' : 'Kamera'}</button>
      </div>
      <div id="mw-reader" style={{ maxWidth: 400 }} />
    </div>
  )
}
