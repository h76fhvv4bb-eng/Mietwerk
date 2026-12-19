import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { addressKind, api, chf, fmtDate, invoiceKind, invoiceStatus, orderStatus } from '../api'
import Win from '../components/Win'
import { Field, MaskFooter, Tabs, pick } from '../components/ui'

const keys = ['kind', 'matchcode', 'salutation', 'company', 'first_name', 'last_name', 'address_extra', 'street', 'zip', 'city', 'country',
  'email', 'phone', 'mobile', 'website', 'vat_number', 'payment_days', 'discount_bp', 'billing_mode', 'dunning_enabled', 'active', 'notes']
const contactKeys = ['salutation', 'first_name', 'last_name', 'department', 'role', 'email', 'phone', 'mobile']
const baKeys = ['label', 'company', 'attention', 'street', 'zip', 'city', 'country', 'email', 'reference', 'is_default']
const emptyBa = { label: '', country: 'CH', is_default: false }

export default function AddressMask() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const isNew = id === 'neu'
  const nav = useNavigate()
  const [c, setC] = useState<any>(isNew ? { kind: params.get('art') ?? 'customer', country: 'CH', payment_days: 30, discount_bp: 0, billing_mode: 'per_order', dunning_enabled: true, active: true, contacts: [], billing_addresses: [], orders: [], invoices: [] } : null)
  const [edit, setEdit] = useState<{ type: 'contact' | 'ba'; row: any } | null>(null)
  const [msg, setMsg] = useState('')
  const load = () => api(`/customers/${id}`).then(setC)
  useEffect(() => { if (!isNew) load() }, [id])
  if (!c) return null
  const set = (k: string) => (v: any) => setC({ ...c, [k]: v })

  async function save() {
    try {
      const body = { ...pick(c, keys), payment_days: Number(c.payment_days ?? 30), discount_bp: Number(c.discount_bp ?? 0) }
      if (isNew) { const r = await api('/customers', { body }); nav(`/adressen/${r.id}`, { replace: true }) }
      else { await api(`/customers/${id}`, { method: 'PUT', body }); setMsg('Gespeichert') }
    } catch (e: any) { setMsg(e.message) }
  }
  async function saveSub() {
    if (!edit) return
    try {
      const { type, row } = edit
      if (type === 'contact') {
        const body = pick(row, contactKeys)
        if (row.id) await api(`/contacts/${row.id}`, { method: 'PUT', body }); else await api(`/customers/${id}/contacts`, { body })
      } else {
        const body = { ...pick(row, baKeys), is_default: !!row.is_default, country: row.country || 'CH' }
        if (row.id) await api(`/billing-addresses/${row.id}`, { method: 'PUT', body }); else await api(`/customers/${id}/billing-addresses`, { body })
      }
      setEdit(null); load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function removeSub() {
    if (!edit?.row.id) return
    await api(edit.type === 'contact' ? `/contacts/${edit.row.id}` : `/billing-addresses/${edit.row.id}`, { method: 'DELETE' })
    setEdit(null); load()
  }
  const setRow = (k: string) => (v: any) => edit && setEdit({ ...edit, row: { ...edit.row, [k]: v } })
  const open = c.invoices.filter((i: any) => i.status === 'issued').reduce((s: number, i: any) => s + i.total_gross - i.paid, 0)

  return (
    <Win title={isNew ? 'Neue Adresse' : `Adresse ${c.number}`} wide>
      <div className="maskhead">
        <h1>{isNew ? 'Neue Adresse' : `${c.number} · ${c.company || [c.first_name, c.last_name].filter(Boolean).join(' ')}`}</h1>
        <span className="badge">{addressKind[c.kind]}</span>
        <span className="spacer" />
        {!isNew && c.kind !== 'supplier' && <button onClick={() => nav(`/auftraege/neu?kunde=${c.id}`)}>Mietangebot erstellen</button>}
      </div>
      <Tabs tabs={isNew ? ['Basisdaten', 'Kommunikation', 'Kondition'] : ['Basisdaten', 'Kommunikation', 'Ansprechpartner', 'Rechnungsadressen', 'Kondition', 'Vorgänge']}>
        {(tab) => <>
          {tab === 'Basisdaten' && <div className="grid">
            <Field label="Art" value={c.kind} onChange={set('kind')} options={Object.entries(addressKind)} />
            <Field label="Matchcode" value={c.matchcode} onChange={set('matchcode')} />
            <Field label="Anrede" value={c.salutation} onChange={set('salutation')} options={[['', ''], ['Firma', 'Firma'], ['Herr', 'Herr'], ['Frau', 'Frau']]} />
            <Field label="Firma" value={c.company} onChange={set('company')} />
            <Field label="Vorname" value={c.first_name} onChange={set('first_name')} />
            <Field label="Nachname" value={c.last_name} onChange={set('last_name')} />
            <Field label="Adresszusatz" value={c.address_extra} onChange={set('address_extra')} />
            <Field label="Strasse / Postfach" value={c.street} onChange={set('street')} />
            <Field label="PLZ" value={c.zip} onChange={set('zip')} />
            <Field label="Ort" value={c.city} onChange={set('city')} />
            <Field label="Land" value={c.country} onChange={set('country')} options={[['CH', 'Schweiz'], ['LI', 'Liechtenstein'], ['DE', 'Deutschland'], ['AT', 'Österreich'], ['FR', 'Frankreich'], ['IT', 'Italien']]} />
            <Field label="Aktiv" type="checkbox" value={c.active} onChange={set('active')} />
            <Field label="Bemerkung" type="textarea" wide value={c.notes} onChange={set('notes')} />
          </div>}
          {tab === 'Kommunikation' && <div className="grid">
            <Field label="Telefon" value={c.phone} onChange={set('phone')} />
            <Field label="Mobil" value={c.mobile} onChange={set('mobile')} />
            <Field label="E-Mail" value={c.email} onChange={set('email')} />
            <Field label="Webseite" value={c.website} onChange={set('website')} />
          </div>}
          {tab === 'Kondition' && <div className="grid">
            <Field label="Zahlungsziel (Tage)" type="number" value={c.payment_days} onChange={set('payment_days')} />
            <Field label="Kundenrabatt %" type="number" value={(c.discount_bp ?? 0) / 100} onChange={(v) => set('discount_bp')(Math.round((v ?? 0) * 100))} />
            <Field label="Abrechnung" value={c.billing_mode} onChange={set('billing_mode')} options={[['per_order', 'Pro Auftrag'], ['monthly', 'Monatsabrechnung']]} />
            <Field label="UID / MWST-Nr." value={c.vat_number} onChange={set('vat_number')} />
            <Field label="Mahnwesen aktiv" type="checkbox" value={c.dunning_enabled} onChange={set('dunning_enabled')} />
          </div>}
          {tab === 'Ansprechpartner' && <>
            <table>
              <thead><tr><th>Name</th><th>Abteilung</th><th>Funktion</th><th>Telefon</th><th>Mobil</th><th>E-Mail</th></tr></thead>
              <tbody>{c.contacts.map((p: any) => (
                <tr key={p.id} className="click" onClick={() => setEdit({ type: 'contact', row: p })}>
                  <td>{[p.salutation, p.first_name, p.last_name].filter(Boolean).join(' ')}</td><td>{p.department}</td><td>{p.role}</td><td>{p.phone}</td><td>{p.mobile}</td><td>{p.email}</td>
                </tr>))}
                {c.contacts.length === 0 && <tr><td colSpan={6} className="muted">Noch keine Ansprechpartner.</td></tr>}</tbody>
            </table>
            <MaskFooter><button onClick={() => setEdit({ type: 'contact', row: {} })}>Ansprechpartner anlegen</button></MaskFooter>
          </>}
          {tab === 'Rechnungsadressen' && <>
            <table>
              <thead><tr><th>Bezeichnung</th><th>Anschrift</th><th>Rechnungs-E-Mail</th><th>Referenz</th></tr></thead>
              <tbody>{c.billing_addresses.map((b: any) => (
                <tr key={b.id} className="click" onClick={() => setEdit({ type: 'ba', row: b })}>
                  <td>{b.label} {b.is_default && <span className="badge">Standard</span>}</td>
                  <td>{[b.company, b.attention, b.street, `${b.zip ?? ''} ${b.city ?? ''}`].filter((x) => x && x.trim()).join(', ')}</td>
                  <td>{b.email}</td><td>{b.reference}</td>
                </tr>))}
                {c.billing_addresses.length === 0 && <tr><td colSpan={4} className="muted">Keine separate Rechnungsadresse: Rechnungen gehen an die Hauptadresse.</td></tr>}</tbody>
            </table>
            <MaskFooter><button onClick={() => setEdit({ type: 'ba', row: { ...emptyBa } })}>Rechnungsadresse hinzufügen</button></MaskFooter>
          </>}
          {tab === 'Vorgänge' && <>
            <div className="kpi"><div>Offener Betrag<b>CHF {chf(open)}</b></div><div>Vorgänge<b>{c.orders.length}</b></div><div>Rechnungen<b>{c.invoices.length}</b></div></div>
            <h2>Angebote & Aufträge</h2>
            <table><thead><tr><th>Nr.</th><th>Status</th><th>Projekt</th><th>Von</th><th>Bis</th></tr></thead>
              <tbody>{c.orders.map((o: any) => (
                <tr key={o.id} className="click" onClick={() => nav(`/auftraege/${o.id}`)}>
                  <td>{o.number}</td><td><span className={`badge ${o.status}`}>{orderStatus[o.status]}</span></td><td>{o.title}</td><td>{fmtDate(o.start_at)}</td><td>{fmtDate(o.end_at)}</td>
                </tr>))}</tbody></table>
            <h2>Rechnungen</h2>
            <table><thead><tr><th>Nr.</th><th>Art</th><th>Datum</th><th>Status</th><th className="num">Betrag CHF</th><th className="num">Bezahlt</th></tr></thead>
              <tbody>{c.invoices.map((i: any) => (
                <tr key={i.id} className="click" onClick={() => nav(`/rechnungen/${i.id}`)}>
                  <td>{i.number}</td><td>{invoiceKind[i.kind]}</td><td>{fmtDate(i.invoice_date)}</td><td>{invoiceStatus[i.status]}</td>
                  <td className="num">{chf(i.total_gross)}</td><td className="num">{chf(i.paid)}</td>
                </tr>))}</tbody></table>
          </>}
        </>}
      </Tabs>

      {edit && (
        <div className="mask"><div className="tabbody">
          <h2 style={{ marginTop: 0 }}>{edit.type === 'contact' ? 'Ansprechpartner' : 'Rechnungsadresse'}</h2>
          {edit.type === 'contact' ? <div className="grid">
            <Field label="Anrede" value={edit.row.salutation} onChange={setRow('salutation')} options={[['', ''], ['Herr', 'Herr'], ['Frau', 'Frau']]} />
            <Field label="Vorname" value={edit.row.first_name} onChange={setRow('first_name')} />
            <Field label="Nachname" value={edit.row.last_name} onChange={setRow('last_name')} />
            <Field label="Abteilung" value={edit.row.department} onChange={setRow('department')} />
            <Field label="Funktion" value={edit.row.role} onChange={setRow('role')} />
            <Field label="Telefon" value={edit.row.phone} onChange={setRow('phone')} />
            <Field label="Mobil" value={edit.row.mobile} onChange={setRow('mobile')} />
            <Field label="E-Mail" value={edit.row.email} onChange={setRow('email')} />
          </div> : <div className="grid">
            <Field label="Bezeichnung" value={edit.row.label} onChange={setRow('label')} placeholder="z. B. Buchhaltung Hauptsitz" />
            <Field label="Firma" value={edit.row.company} onChange={setRow('company')} />
            <Field label="z. Hd." value={edit.row.attention} onChange={setRow('attention')} />
            <Field label="Strasse / Postfach" value={edit.row.street} onChange={setRow('street')} />
            <Field label="PLZ" value={edit.row.zip} onChange={setRow('zip')} />
            <Field label="Ort" value={edit.row.city} onChange={setRow('city')} />
            <Field label="Rechnungs-E-Mail" value={edit.row.email} onChange={setRow('email')} />
            <Field label="Referenz / Kostenstelle" value={edit.row.reference} onChange={setRow('reference')} />
            <Field label="Standard für neue Aufträge" type="checkbox" value={edit.row.is_default} onChange={setRow('is_default')} />
          </div>}
          <MaskFooter>
            <button className="primary" onClick={saveSub}>Übernehmen</button>
            <button onClick={() => setEdit(null)}>Abbrechen</button>
            {edit.row.id && <button onClick={removeSub}>Löschen</button>}
          </MaskFooter>
        </div></div>
      )}

      <MaskFooter msg={msg}>
        <button className="primary" onClick={save}>Speichern</button>
        <button onClick={() => nav(-1)}>Schliessen</button>
      </MaskFooter>
    </Win>
  )
}
