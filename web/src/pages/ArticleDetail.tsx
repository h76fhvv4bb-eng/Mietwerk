import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, chf, toRappen } from '../api'

const deviceStatus: Record<string, string> = { available: 'Im Lager', out: 'Ausgegeben', repair: 'Reparatur', lost: 'Verloren', retired: 'Ausgemustert' }

export default function ArticleDetail() {
  const { id } = useParams()
  const [a, setA] = useState<any>(null)
  const [msg, setMsg] = useState('')
  const [labels, setLabels] = useState(false)
  const load = () => api(`/articles/${id}`).then(setA)
  useEffect(() => { load() }, [id])
  if (!a) return null

  async function save() {
    try {
      const { devices, id: _i, number, qr_token, ...body } = a
      await api(`/articles/${id}`, { method: 'PUT', body })
      setMsg('Gespeichert')
    } catch (e: any) { setMsg(e.message) }
  }
  async function addDevice() {
    const serial = prompt('Seriennummer (optional)') ?? ''
    const n = a.devices.length + 1
    await api(`/articles/${id}/devices`, { body: { serial_number: serial || null, inventory_no: `${a.number}-${String(n).padStart(3, '0')}` } })
    load()
  }

  if (labels) return (
    <>
      <div className="toolbar"><button className="primary" onClick={() => print()}>Drucken</button><button onClick={() => setLabels(false)}>Zurück</button></div>
      <div className="labels">
        {(a.tracking === 'serial' ? a.devices : [null]).map((d: any) => (
          <div className="label" key={d?.id ?? 'a'}>
            <img src={d ? `/api/qr/device/${d.id}.svg` : `/api/qr/article/${a.id}.svg`} alt="QR" />
            <div><b>{a.name}</b><small>{d ? d.inventory_no : a.number}</small>{d?.serial_number && <small>SN {d.serial_number}</small>}</div>
          </div>
        ))}
      </div>
    </>
  )

  return (
    <>
      <h1>{a.number} · {a.name}</h1>
      <div className="panel">
        <div className="grid">
          <div className="field"><label>Bezeichnung</label><input value={a.name} onChange={(e) => setA({ ...a, name: e.target.value })} /></div>
          <div className="field"><label>Art</label>
            <select value={a.kind} onChange={(e) => setA({ ...a, kind: e.target.value })}>
              <option value="rental">Mietartikel</option><option value="sale">Verkaufsartikel</option><option value="service">Dienstleistung</option>
            </select></div>
          <div className="field"><label>Bestandsführung</label>
            <select value={a.tracking} onChange={(e) => setA({ ...a, tracking: e.target.value })}>
              <option value="serial">Einzelgeräte (Seriennummer)</option><option value="bulk">Menge (z. B. Kabel)</option>
            </select></div>
          {a.tracking === 'bulk' && <div className="field"><label>Bestand</label>
            <input type="number" value={a.bulk_quantity} onChange={(e) => setA({ ...a, bulk_quantity: Number(e.target.value) })} /></div>}
          <div className="field"><label>Tagesmietpreis CHF</label>
            <input defaultValue={chf(a.day_price)} onBlur={(e) => setA({ ...a, day_price: toRappen(e.target.value) })} /></div>
          <div className="field"><label>Verkaufspreis CHF</label>
            <input defaultValue={chf(a.sale_price)} onBlur={(e) => setA({ ...a, sale_price: toRappen(e.target.value) })} /></div>
          <div className="field"><label>MWST %</label>
            <input type="number" step="0.1" value={a.vat_rate_bp / 100} onChange={(e) => setA({ ...a, vat_rate_bp: Math.round(Number(e.target.value) * 100) })} /></div>
          <div className="field"><label>Wiederbeschaffungswert CHF</label>
            <input defaultValue={a.replacement_value ? chf(a.replacement_value) : ''} onBlur={(e) => setA({ ...a, replacement_value: e.target.value ? toRappen(e.target.value) : null })} /></div>
          <div className="field"><label>Gewicht (g)</label>
            <input type="number" value={a.weight_g ?? ''} onChange={(e) => setA({ ...a, weight_g: e.target.value ? Number(e.target.value) : null })} /></div>
        </div>
        <div className="field" style={{ marginTop: 10 }}><label>Beschreibung</label>
          <textarea rows={3} value={a.description ?? ''} onChange={(e) => setA({ ...a, description: e.target.value })} /></div>
        <div className="toolbar" style={{ marginTop: 14 }}>
          <button className="primary" onClick={save}>Speichern</button>
          <button onClick={() => setLabels(true)}>QR-Etiketten drucken</button>
          <span className="muted">{msg}</span>
        </div>
      </div>

      {a.tracking === 'serial' && (
        <>
          <h2>Einzelgeräte</h2>
          <table>
            <thead><tr><th>QR</th><th>Inventar-Nr.</th><th>Seriennummer</th><th>Status</th></tr></thead>
            <tbody>
              {a.devices.map((d: any) => (
                <tr key={d.id}>
                  <td><img src={`/api/qr/device/${d.id}.svg`} width={48} height={48} alt="" /></td>
                  <td>{d.inventory_no}</td><td>{d.serial_number}</td><td>{deviceStatus[d.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="toolbar" style={{ marginTop: 8 }}><button onClick={addDevice}>Gerät hinzufügen</button></div>
        </>
      )}
    </>
  )
}
