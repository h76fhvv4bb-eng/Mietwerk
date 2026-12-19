import { useState } from 'react'
import type { ReactNode } from 'react'

/** Registerkarten einer Erfassungsmaske */
export function Tabs({ tabs, children }: { tabs: string[]; children: (active: string) => ReactNode }) {
  const [active, setActive] = useState(tabs[0])
  return (
    <div className="mask">
      <div className="tabbar">
        {tabs.map((t) => <button key={t} className={t === active ? 'tab active' : 'tab'} onClick={() => setActive(t)}>{t}</button>)}
      </div>
      <div className="tabbody">{children(active)}</div>
    </div>
  )
}

type FieldProps = {
  label: string; value: any; onChange?: (v: any) => void; type?: string; disabled?: boolean; wide?: boolean
  options?: [string | number, string][]; placeholder?: string
}

/** Einheitliches Eingabefeld mit Beschriftung */
export function Field({ label, value, onChange, type = 'text', disabled, wide, options, placeholder }: FieldProps) {
  const cls = wide ? 'field wide' : 'field'
  if (options) return (
    <div className={cls}><label>{label}</label>
      <select value={value ?? ''} disabled={disabled} onChange={(e) => onChange?.(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select></div>
  )
  if (type === 'textarea') return (
    <div className={cls}><label>{label}</label>
      <textarea rows={3} value={value ?? ''} disabled={disabled} onChange={(e) => onChange?.(e.target.value)} /></div>
  )
  if (type === 'checkbox') return (
    <label className="check"><input type="checkbox" checked={!!value} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} /> {label}</label>
  )
  return (
    <div className={cls}><label>{label}</label>
      <input type={type} value={value ?? ''} disabled={disabled} placeholder={placeholder}
        onChange={(e) => onChange?.(type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)} /></div>
  )
}

/** Geldfeld in CHF, intern Rappen */
export function MoneyField({ label, value, onChange, disabled }: { label: string; value: number | null; onChange: (v: number | null) => void; disabled?: boolean }) {
  const [text, setText] = useState(value == null ? '' : (value / 100).toFixed(2))
  return (
    <div className="field"><label>{label}</label>
      <input value={text} disabled={disabled} inputMode="decimal" onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const n = parseFloat(text.replace(/'/g, '').replace(',', '.'))
          onChange(isNaN(n) ? null : Math.round(n * 100))
          if (!isNaN(n)) setText(n.toFixed(2))
        }} /></div>
  )
}

/** Fusszeile einer Maske mit Aktionen und Statusmeldung */
export function MaskFooter({ children, msg }: { children: ReactNode; msg?: string }) {
  return <div className="maskfooter">{children}<span className="spacer" /><span className="muted">{msg}</span></div>
}

/** Pick only keys accepted by the API */
export const pick = (o: any, keys: string[]) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]))
