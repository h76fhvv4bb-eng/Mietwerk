import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { useSession } from '../session'

/** Fensterrahmen wie in einer Desktop-Anwendung: Titelzeile mit Mandantkürzel, optionale Infozeile */
export default function Win({ title, info, children, wide }: { title: string; info?: ReactNode; children: ReactNode; wide?: boolean }) {
  const nav = useNavigate()
  const s = useSession()
  return (
    <div className={wide ? 'win wide' : 'win'}>
      <div className="wintitle">
        <span>[{s?.mandant_code}] {title}</span>
        <span className="spacer" />
        <button className="winclose" title="Schliessen" onClick={() => nav('/')}><X size={14} /></button>
      </div>
      {info && <div className="wininfo">{info}</div>}
      <div className="winbody">{children}</div>
    </div>
  )
}
