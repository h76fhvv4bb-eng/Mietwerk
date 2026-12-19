import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api'

const fields: [string, string][] = [
  ['company', 'Firma'], ['first_name', 'Vorname'], ['last_name', 'Nachname'], ['street', 'Strasse'],
  ['zip', 'PLZ'], ['city', 'Ort'], ['country', 'Land'], ['email', 'E-Mail'], ['phone', 'Telefon'], ['vat_number', 'UID / MWST-Nr.'],
]
const baFields: [string, string][] = [
  ['label', 'Bezeichnung'], ['company', 'Firma'], ['attention', 'z. Hd.'], ['street', 'Strasse'], ['zip', 'PLZ'],
  ['city', 'Ort'], ['email', 'Rechnungs-E-Mail'], ['reference', 'Referenz / Kostenstelle'],
]
const emptyBa = { label: '', company: '', attention: '', street: '', zip: '', city: '', country: 'CH', email: '', reference: '', is_default: false }

export default function CustomerDetail() {
  const { id } = useParams()
  const [c, setC] = useState<any>(null)
  const [ba, setBa] = useState<any>(null)
  const [msg, setMsg] = useState('')
  const load = () => api(`/customers/${id}`).then(setC)
  useEffect(() => { load() }, [id])
  if (!c) return null

  async function save() {
    try {
      const { contacts, billing_addresses, id: _i, number, created_at, ...body } = c
      await api(`/customers/${id}`, { method: 'PUT', body })
      setMsg('Gespeichert')
    } catch (e: any) { setMsg(e.message) }
  }
  async function saveBa() {
    const { id: baId, customer_id, ...body } = ba
    if (baId) await api(`/billing-addresses/${baId}`, { method: 'PUT', body })
    else await api(`/customers/${id}/billing-addresses`, { body })
    setBa(null); load()
  }

  return (
    <>
      <h1>{c.number} · {c.company || c.last_name}</h1>
      <div className="panel">
        <div className="grid">
          {fields.map(([k, l]) => (
            <div className="field" key={k}><label>{l}</label>
              <input value={c[k] ?? ''} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></div>
          ))}
          <div className="field"><label>Zahlungsfrist (Tage)</label>
            <input type="number" value={c.payment_days} onChange={(e) => setC({ ...c, payment_days: Number(e.target.value) })} /></div>
          <div className="field"><label>Kundenrabatt %</label>
            <input type="number" value={c.discount_bp / 100} onChange={(e) => setC({ ...c, discount_bp: Math.round(Number(e.target.value) * 100) })} /></div>
          <div className="field"><label>Abrechnung</label>
            <select value={c.billing_mode} onChange={(e) => setC({ ...c, billing_mode: e.target.value })}>
              <option value="per_order">Pro Auftrag</option><option value="monthly">Monatsabrechnung</option>
            </select></div>
        </div>
        <div className="toolbar" style={{ marginTop: 14 }}>
          <button className="primary" onClick={save}>Speichern</button><span className="muted">{msg}</span>
        </div>
      </div>

      <h2>Rechnungsadressen</h2>
      <table>
        <thead><tr><th>Bezeichnung</th><th>Adresse</th><th>Referenz</th><th></th></tr></thead>
        <tbody>
          {c.billing_addresses.map((b: any) => (
            <tr key={b.id} className="click" onClick={() => setBa(b)}>
              <td>{b.label} {b.is_default && <span className="badge">Standard</span>}</td>
              <td>{[b.company, b.attention, b.street, `${b.zip ?? ''} ${b.city ?? ''}`].filter(Boolean).join(', ')}</td>
              <td>{b.reference}</td><td></td>
            </tr>
          ))}
          {c.billing_addresses.length === 0 && <tr><td colSpan={4} className="muted">Keine separate Rechnungsadresse: Rechnungen gehen an die Kundenadresse.</td></tr>}
        </tbody>
      </table>
      <div className="toolbar" style={{ marginTop: 8 }}>
        <button onClick={() => setBa({ ...emptyBa })}>Rechnungsadresse hinzufügen</button>
      </div>
      {ba && (
        <div className="panel">
          <div className="grid">
            {baFields.map(([k, l]) => (
              <div className="field" key={k}><label>{l}</label>
                <input value={ba[k] ?? ''} onChange={(e) => setBa({ ...ba, [k]: e.target.value })} /></div>
            ))}
            <label><input type="checkbox" checked={ba.is_default} onChange={(e) => setBa({ ...ba, is_default: e.target.checked })} /> Standard für neue Aufträge</label>
          </div>
          <div className="toolbar" style={{ marginTop: 12 }}>
            <button className="primary" disabled={!ba.label} onClick={saveBa}>Speichern</button>
            <button onClick={() => setBa(null)}>Abbrechen</button>
            {ba.id && <button onClick={async () => { await api(`/billing-addresses/${ba.id}`, { method: 'DELETE' }); setBa(null); load() }}>Löschen</button>}
          </div>
        </div>
      )}
    </>
  )
}
