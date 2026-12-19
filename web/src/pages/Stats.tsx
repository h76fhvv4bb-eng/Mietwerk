import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, chf } from '../api'
import Win from '../components/Win'

const views: Record<string, string> = { articles: 'Artikel-Umsatz', customers: 'Kunden-Umsatz', monthly: 'Faktura-Umsatz' }

export default function Stats() {
  const [params, setParams] = useSearchParams()
  const t = params.get('t') ?? 'articles'
  const year = new Date().getFullYear()
  const [from, setFrom] = useState(`${year}-01-01`)
  const [to, setTo] = useState(`${year}-12-31`)
  const [rows, setRows] = useState<any[]>([])
  useEffect(() => { api(`/stats/${t}?from=${from}&to=${to}`).then(setRows) }, [t, from, to])
  const total = rows.reduce((s, r) => s + r.revenue, 0)
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.revenue)))

  return (
    <Win title={views[t]} wide>
      <div className="listhead">
        
        <select value={t} onChange={(e) => setParams({ t: e.target.value })}>{Object.entries(views).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /> bis <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <span className="spacer" /><b>Total netto CHF {chf(total)}</b>
      </div>
      <table>
        <thead><tr>
          {t === 'monthly' ? <th>Monat</th> : <><th>Nr.</th><th>{t === 'articles' ? 'Artikel' : 'Kunde'}</th></>}
          <th className="num">{t === 'articles' ? 'Menge' : 'Rechnungen'}</th><th className="num">Umsatz netto CHF</th><th style={{ width: '30%' }}></th>
        </tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {t === 'monthly' ? <td>{r.month}</td> : <><td>{r.number}</td><td>{r.name}</td></>}
              <td className="num">{t === 'articles' ? r.quantity : r.invoices}</td>
              <td className="num">{chf(r.revenue)}</td>
              <td><div style={{ height: 10, width: `${(Math.abs(r.revenue) / max) * 100}%`, background: 'var(--accent)', borderRadius: 3 }} /></td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={5} className="muted">Keine Umsätze im Zeitraum (nur ausgestellte Rechnungen zählen).</td></tr>}
        </tbody>
      </table>
    </Win>
  )
}
