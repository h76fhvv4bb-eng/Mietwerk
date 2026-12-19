import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { FilePlus2 } from 'lucide-react'
import { addressKind, api, chf, customerName, fmtDate, invoiceKind, invoiceStatus, orderStatus } from '../api'
import Win from '../components/Win'
import { pick } from '../components/ui'

const keys = ['kind', 'matchcode', 'salutation', 'company', 'first_name', 'last_name', 'address_extra', 'street', 'zip', 'city', 'country',
  'email', 'phone', 'mobile', 'website', 'vat_number', 'payment_days', 'discount_bp', 'billing_mode', 'dunning_enabled', 'active', 'notes',
  'attention', 'invoice_reference', 'invoice_email', 'invoice_recipient_id']
const contactKeys = ['salutation', 'first_name', 'last_name', 'department', 'role', 'email', 'phone', 'mobile']
const countries: [string, string][] = [['CH', 'Schweiz'], ['LI', 'Liechtenstein'], ['DE', 'Deutschland'], ['AT', 'Österreich'], ['FR', 'Frankreich'], ['IT', 'Italien']]
const oneLine = (a: any) => [customerName(a), a.street, [a.zip, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')

/** Adressmaske: Kunden, Interessenten, Lieferanten, Locations und Rechnungsadressen */
export default function AddressMask() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const isNew = id === 'neu'
  const nav = useNavigate()
  const [c, setC] = useState<any>(isNew ? {
    kind: params.get('art') ?? 'customer', country: 'CH', payment_days: 30, discount_bp: 0, billing_mode: 'per_order', dunning_enabled: true,
    active: true, contacts: [], billed_for: [], orders: [], invoices: [],
  } : null)
  const [tab, setTab] = useState('Adresse')
  const [all, setAll] = useState<any[]>([])
  const [contact, setContact] = useState<any>(null)
  const [msg, setMsg] = useState('')
  const load = () => api(`/customers/${id}`).then(setC)
  useEffect(() => { api('/customers?kind=customer,prospect,billing').then(setAll); if (!isNew) load() }, [id])
  if (!c) return null
  const set = (k: string) => (v: any) => setC({ ...c, [k]: v })
  const inp = (k: string, extra: any = {}) => <input value={c[k] ?? ''} onChange={(e) => set(k)(e.target.value)} {...extra} />
  const chk = (k: string, label: string) => <label className="check"><input type="checkbox" checked={!!c[k]} onChange={(e) => set(k)(e.target.checked)} /> {label}</label>

  async function save(close = false) {
    try {
      const body = { ...pick(c, keys), payment_days: Number(c.payment_days ?? 30), discount_bp: Number(c.discount_bp ?? 0),
        active: !!c.active, dunning_enabled: !!c.dunning_enabled, invoice_recipient_id: c.invoice_recipient_id ? Number(c.invoice_recipient_id) : null }
      if (isNew) { const r = await api('/customers', { body }); nav(`/adressen/${r.id}`, { replace: true }); return }
      await api(`/customers/${id}`, { method: 'PUT', body })
      if (close) { nav(-1); return }
      setMsg('Gespeichert'); load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function saveContact() {
    try {
      const body = pick(contact, contactKeys)
      if (contact.id) await api(`/contacts/${contact.id}`, { method: 'PUT', body }); else await api(`/customers/${id}/contacts`, { body })
      setContact(null); load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function removeContact() {
    if (!contact?.id || !confirm('Ansprechpartner löschen?')) return
    await api(`/contacts/${contact.id}`, { method: 'DELETE' }); setContact(null); load()
  }
  const setCt = (k: string) => (e: { target: { value: string } }) => setContact({ ...contact, [k]: e.target.value })
  const open = c.invoices.filter((i: any) => i.status === 'issued').reduce((s: number, i: any) => s + i.total_gross - i.paid, 0)
  const recipient = all.find((a) => a.id === Number(c.invoice_recipient_id))
  const tabs = isNew ? ['Adresse', 'Rechnung'] : ['Adresse', 'Ansprechpartner', 'Rechnung', 'Vorgänge']

  const info = <>
    <span className="muted">Adressart</span>
    <select value={c.kind} onChange={(e) => set('kind')(e.target.value)}>{Object.entries(addressKind).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    {chk('active', 'Aktiv')}
    <span className="spacer" />
    <span className="muted">Adress-Nr. <b>{c.number ?? 'neu'}</b></span>
    {!isNew && !['supplier', 'billing'].includes(c.kind) && <button onClick={() => nav(`/auftraege/neu?kunde=${c.id}`)}><FilePlus2 size={14} /> Mietangebot anlegen</button>}
  </>

  return (
    <Win title={isNew ? 'Neue Adresse' : `Adresse ${c.number} ${customerName(c)}`} info={info} wide>
      <div className="tabbar">
        {tabs.map((t) => <button key={t} className={t === tab ? 'tab active' : 'tab'} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div className="tabbody">
        {tab === 'Adresse' && <div className="cols2">
          <div>
            <div className="sect">Anschrift</div>
            <div className="form2">
              <label>Matchcode</label>{inp('matchcode')}
              <label>Anrede</label>
              <select value={c.salutation ?? ''} onChange={(e) => set('salutation')(e.target.value)}>
                {['', 'Firma', 'Herr', 'Frau', 'Familie'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <label>Firma</label>{inp('company', { autoFocus: isNew })}
              <label>Vorname</label>{inp('first_name')}
              <label>Nachname</label>{inp('last_name')}
              <label>Adresszusatz</label>{inp('address_extra')}
              <label>Strasse / Postfach</label>{inp('street')}
              <label>PLZ / Ort</label><div className="cols">{inp('zip', { style: { width: 70 } })}{inp('city', { style: { flex: 1 } })}</div>
              <label>Land</label>
              <select value={c.country ?? 'CH'} onChange={(e) => set('country')(e.target.value)}>{countries.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </div>
          </div>
          <div>
            <div className="sect">Kommunikation</div>
            <div className="form2">
              <label>Telefon</label>{inp('phone')}
              <label>Mobil</label>{inp('mobile')}
              <label>E-Mail</label>{inp('email')}
              <label>Webseite</label>{inp('website')}
            </div>
            <div className="sect">Bemerkung</div>
            <textarea rows={6} style={{ width: '100%' }} value={c.notes ?? ''} onChange={(e) => set('notes')(e.target.value)} />
          </div>
        </div>}

        {tab === 'Ansprechpartner' && <>
          <table>
            <thead><tr><th>Name</th><th>Abteilung</th><th>Funktion</th><th>Telefon</th><th>Mobil</th><th>E-Mail</th></tr></thead>
            <tbody>{c.contacts.map((p: any) => (
              <tr key={p.id} className={contact?.id === p.id ? 'click sel' : 'click'} onClick={() => setContact(p)}>
                <td>{[p.salutation, p.first_name, p.last_name].filter(Boolean).join(' ')}</td><td>{p.department}</td><td>{p.role}</td><td>{p.phone}</td><td>{p.mobile}</td><td>{p.email}</td>
              </tr>))}
              {c.contacts.length === 0 && <tr><td colSpan={6} className="muted">Noch keine Ansprechpartner.</td></tr>}</tbody>
          </table>
          <div className="btnrow"><button onClick={() => setContact({})}>+ Ansprechpartner</button></div>
          {contact && <div className="panel">
            <div className="form2" style={{ maxWidth: 520 }}>
              <label>Anrede</label><select value={contact.salutation ?? ''} onChange={setCt('salutation')}>{['', 'Herr', 'Frau'].map((s) => <option key={s} value={s}>{s}</option>)}</select>
              <label>Vorname</label><input value={contact.first_name ?? ''} onChange={setCt('first_name')} />
              <label>Nachname</label><input value={contact.last_name ?? ''} onChange={setCt('last_name')} />
              <label>Abteilung</label><input value={contact.department ?? ''} onChange={setCt('department')} />
              <label>Funktion</label><input value={contact.role ?? ''} onChange={setCt('role')} />
              <label>Telefon</label><input value={contact.phone ?? ''} onChange={setCt('phone')} />
              <label>Mobil</label><input value={contact.mobile ?? ''} onChange={setCt('mobile')} />
              <label>E-Mail</label><input value={contact.email ?? ''} onChange={setCt('email')} />
            </div>
            <div className="btnrow">
              <button className="primary" onClick={saveContact}>Übernehmen</button><button onClick={() => setContact(null)}>Abbrechen</button>
              {contact.id && <button onClick={removeContact}>Löschen</button>}
            </div>
          </div>}
        </>}

        {tab === 'Rechnung' && <div className="cols2">
          <div>
            <div className="sect">Rechnungsempfänger</div>
            <p className="muted" style={{ marginTop: 0 }}>Rechnungen für diese Adresse gehen an folgende Adresse. Dieselbe Rechnungsadresse kann bei mehreren Kunden hinterlegt werden und lässt sich pro Auftrag ändern.</p>
            <div className="form2">
              <label>Rechnung an</label>
              <select value={c.invoice_recipient_id ?? ''} onChange={(e) => set('invoice_recipient_id')(e.target.value ? Number(e.target.value) : null)}>
                <option value="">diese Adresse selbst</option>
                {all.filter((a) => a.id !== c.id).map((a) => <option key={a.id} value={a.id}>{a.number} · {customerName(a)}{a.city ? `, ${a.city}` : ''}{a.kind === 'billing' ? ' (Rechnungsadresse)' : ''}</option>)}
              </select>
              <span />
              <div className="muted">{recipient ? oneLine(recipient) : oneLine(c)}
                {recipient && <> · <a href={`/adressen/${recipient.id}`} onClick={(e) => { e.preventDefault(); nav(`/adressen/${recipient.id}`) }}>öffnen</a></>}</div>
            </div>
            <div className="btnrow"><button onClick={() => nav('/adressen/neu?art=billing')}>Neue Rechnungsadresse anlegen</button></div>
            <div className="sect">Angaben auf Rechnungen an diese Adresse</div>
            <div className="form2">
              <label>z. Hd.</label>{inp('attention')}
              <label>Referenz / Kostenstelle</label>{inp('invoice_reference')}
              <label>Rechnungs-E-Mail</label>{inp('invoice_email', { placeholder: c.email ?? '' })}
              <label>UID / MWST-Nr.</label>{inp('vat_number')}
            </div>
            {c.billed_for?.length > 0 && <>
              <div className="sect">Rechnungsadresse für</div>
              <table><tbody>{c.billed_for.map((b: any) => (
                <tr key={b.id} className="click" onDoubleClick={() => nav(`/adressen/${b.id}`)}><td>{b.number}</td><td>{customerName(b)}</td><td>{b.city}</td></tr>
              ))}</tbody></table>
            </>}
          </div>
          <div>
            <div className="sect">Kondition</div>
            <div className="form2">
              <label>Zahlungsziel (Tage)</label><input type="number" value={c.payment_days ?? 30} onChange={(e) => set('payment_days')(e.target.value)} />
              <label>Kundenrabatt %</label><input type="number" value={(c.discount_bp ?? 0) / 100} onChange={(e) => set('discount_bp')(Math.round(Number(e.target.value) * 100) || 0)} />
              <label>Abrechnung</label>
              <select value={c.billing_mode} onChange={(e) => set('billing_mode')(e.target.value)}><option value="per_order">pro Auftrag</option><option value="monthly">Monatsabrechnung</option></select>
              <span />{chk('dunning_enabled', 'Mahnwesen aktiv')}
            </div>
          </div>
        </div>}

        {tab === 'Vorgänge' && <>
          <div className="kpi"><div>Offener Betrag<b>CHF {chf(open)}</b></div><div>Vorgänge<b>{c.orders.length}</b></div><div>Rechnungen<b>{c.invoices.length}</b></div></div>
          <div className="sect">Angebote & Aufträge</div>
          <table><thead><tr><th>SA</th><th>Nr.</th><th>Status</th><th>Projekt</th><th>Von</th><th>Bis</th></tr></thead>
            <tbody>{c.orders.map((o: any) => (
              <tr key={o.id} className="click" onDoubleClick={() => nav(`/auftraege/${o.id}`)}>
                <td><span className={`sa ${o.status}`} /></td><td>{o.number}</td><td>{orderStatus[o.status]}</td><td>{o.title}</td><td>{fmtDate(o.start_at)}</td><td>{fmtDate(o.end_at)}</td>
              </tr>))}</tbody></table>
          <div className="sect">Rechnungen an diese Adresse</div>
          <table><thead><tr><th>Nr.</th><th>Art</th><th>Datum</th><th>Status</th><th className="num">Betrag CHF</th><th className="num">Bezahlt</th></tr></thead>
            <tbody>{c.invoices.map((i: any) => (
              <tr key={i.id} className="click" onDoubleClick={() => nav(`/rechnungen/${i.id}`)}>
                <td>{i.number}</td><td>{invoiceKind[i.kind]}</td><td>{fmtDate(i.invoice_date)}</td><td>{invoiceStatus[i.status]}</td>
                <td className="num">{chf(i.total_gross)}</td><td className="num">{chf(i.paid)}</td>
              </tr>))}</tbody></table>
        </>}
      </div>
      <div className="maskfooter">
        <span className="muted">{msg}</span>
        <span className="spacer" />
        <button onClick={() => nav(-1)}>Abbrechen</button>
        {!isNew && <button onClick={() => save(false)}>Zwischenspeichern</button>}
        <button className="primary" onClick={() => save(!isNew)}>Sichern</button>
      </div>
    </Win>
  )
}
