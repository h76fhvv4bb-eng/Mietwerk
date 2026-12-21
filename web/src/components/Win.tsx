import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as RPointerEvent, ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Maximize2, Minimize2, RotateCcw, X } from 'lucide-react'
import { useSession } from '../session'

type Geo = { x: number; y: number; w: number | null; h: number | null; max: boolean }
const empty: Geo = { x: 0, y: 0, w: null, h: null, max: false }

/** Schlüssel je Fenstertyp: Zahlen im Pfad (Datensatz-IDs) zählen nicht, damit z. B. alle Artikelmasken dieselbe Grösse teilen */
const keyFor = (path: string, id?: string) => `mw-win:${id ?? path.replace(/\/\d+/g, '/:id')}`

function loadGeo(key: string): Geo {
  try { return { ...empty, ...JSON.parse(localStorage.getItem(key) ?? '{}') } } catch { return empty }
}

/**
 * Fensterrahmen wie in einer Desktop-Anwendung: Titelzeile mit Mandantkürzel, optionale Infozeile.
 * Das Fenster lässt sich an der Titelzeile verschieben und an Rand und Ecke in der Grösse ändern;
 * Doppelklick auf die Titelzeile maximiert. Position und Grösse merkt sich der Browser je Fenstertyp.
 */
export default function Win({ title, info, children, wide, id }: { title: string; info?: ReactNode; children: ReactNode; wide?: boolean; id?: string }) {
  const nav = useNavigate()
  const loc = useLocation()
  const s = useSession()
  const key = keyFor(loc.pathname, id)
  const [geo, setGeo] = useState<Geo>(() => loadGeo(key))
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ mode: string; sx: number; sy: number; g: Geo; w: number; h: number; top0: number; left0: number } | null>(null)

  useEffect(() => setGeo(loadGeo(key)), [key])
  const store = (g: Geo) => { setGeo(g); localStorage.setItem(key, JSON.stringify(g)) }

  function start(mode: string) {
    return (e: RPointerEvent) => {
      if (e.button !== 0 || geo.max) return
      if (mode === 'move' && (e.target as HTMLElement).closest('button, input, select, a')) return
      const r = ref.current!.getBoundingClientRect()
      drag.current = { mode, sx: e.clientX, sy: e.clientY, g: geo, w: r.width, h: r.height, top0: r.top - geo.y, left0: r.left - geo.x }
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      e.preventDefault()
    }
  }
  function move(e: RPointerEvent) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy
    if (d.mode === 'move') {
      // Titelzeile bleibt immer greifbar im sichtbaren Bereich
      const y = Math.max(30 - d.top0, d.g.y + dy)
      const x = Math.min(window.innerWidth - d.left0 - 80, Math.max(120 - d.left0 - d.w, d.g.x + dx))
      setGeo({ ...d.g, x, y })
    } else {
      setGeo({
        ...d.g,
        w: d.mode.includes('e') ? Math.max(320, d.w + dx) : d.g.w,
        h: d.mode.includes('s') ? Math.max(160, d.h + dy) : d.g.h,
      })
    }
  }
  function end() {
    if (!drag.current) return
    drag.current = null
    localStorage.setItem(key, JSON.stringify(geo))
  }

  const changed = geo.x !== 0 || geo.y !== 0 || geo.w != null || geo.h != null
  const style = geo.max ? undefined : {
    transform: geo.x || geo.y ? `translate(${geo.x}px, ${geo.y}px)` : undefined,
    width: geo.w ?? undefined, maxWidth: geo.w ? 'none' : undefined,
    height: geo.h ?? undefined,
  }
  const cls = ['win', wide ? 'wide' : '', geo.max ? 'max' : '', geo.h ? 'sized' : ''].filter(Boolean).join(' ')
  return (
    <div className={cls} style={style} ref={ref} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className="wintitle" onPointerDown={start('move')} onDoubleClick={() => store({ ...geo, max: !geo.max })}>
        <span>[{s?.mandant_code}] {title}</span>
        <span className="spacer" />
        {changed && !geo.max && <button className="winbtn" title="Position und Grösse zurücksetzen" onClick={() => store(empty)}><RotateCcw size={13} /></button>}
        <button className="winbtn" title={geo.max ? 'Wiederherstellen' : 'Maximieren'} onClick={() => store({ ...geo, max: !geo.max })}>
          {geo.max ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
        <button className="winclose" title="Schliessen" onClick={() => nav('/')}><X size={14} /></button>
      </div>
      {info && <div className="wininfo">{info}</div>}
      <div className="winbody">{children}</div>
      {!geo.max && <>
        <div className="grip-e" onPointerDown={start('e')} />
        <div className="grip-s" onPointerDown={start('s')} />
        <div className="grip-se" title="Grösse ändern" onPointerDown={start('se')} />
      </>}
    </div>
  )
}
