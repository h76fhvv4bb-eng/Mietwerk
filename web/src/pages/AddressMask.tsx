import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { FilePlus2 } from 'lucide-react'
import { addressKind, api, chf, customerName, fmtDate, invoiceKind, invoiceStatus, orderStatus } from '../api'
import Win from '../components/Win'
import { pick } from '../components/ui'

const keys = ['kind', 'matchcode', 'salutation', 'company', 'first_name', 'last_name', 'address_extra', 'street', 'zip', 'city', 'country',
  'email', 'phone', 'mobile', 'website', 'vat_number', 'payment_days', 'discount_bp', 'billing_mode', 'dunning_enabled', 'active', 'notes',
  'attention', 'invoice_reference', 'invoice_email', 'invoice_recipient_id', 'is_person', 'title', 'nickname', 'address_extra2', 'department', 'region',
  'address_group', 'language', 'vip', 'birthday', 'fax', 'newsletter', 'credit_rating', 'credit_limit', 'iban', 'bank_name', 'bic', 'account_holder',
  'our_customer_no', 'popup_info', 'source', 'location_category', 'capacity', 'access_info', 'loading_info', 'power_info', 'rigging_info',
  'parking_info', 'house_rules', 'smoke_ban', 'venue_manager', 'venue_manager_phone']
const bools = ['active', 'dunning_enabled', 'is_person', 'vip', 'newsletter', 'smoke_ban']
const contactKeys = ['salutation', 'title', 'first_name', 'last_name', 'department', 'role', 'email', 'phone', 'mobile', 'birthday', 'notes', 'is_primary', 'newsletter', 'active']
const roomKeys = ['name', 'area_m2', 'length_m', 'width_m', 'height_m', 'capacity_seated', 'capacity_standing', 'power', 'rigging', 'notes']
const roomNums = ['area_m2', 'length_m', 'width_m', 'height_m', 'capacity_seated', 'capacity_standing']
const commKinds: Record<string, string> = { phone: 'Telefon', mobile: 'Mobil', fax: 'Fax', email: 'E-Mail', web: 'Webseite', social: 'Social Media', other: 'Andere' }
const activityKinds: Record<string, string> = { phone: 'Telefonat', email: 'E-Mail', visit: 'Besuch', remote: 'Online-Meeting', letter: 'Brief', note: 'Notiz' }
const creditRatings: Record<string, string> = { ok: 'in Ordnung', check: 'prüfen', prepay: 'nur gegen Vorauskasse', blocked: 'gesperrt' }
const languages: [string, string][] = [['de', 'Deutsch'], ['fr', 'Französisch'], ['it', 'Italienisch'], ['en', 'Englisch']]
const regions = ['', 'AG', 'AI', 'AR', 'BE', 'BL', 'BS', 'FR', 'GE', 'GL', 'GR', 'JU', 'LU', 'NE', 'NW', 'OW', 'SG', 'SH', 'SO', 'SZ', 'TG', 'TI', 'UR', 'VD', 'VS', 'ZG', 'ZH']
const locationCats = ['', 'Halle / Saal', 'Hotel', 'Kongresszentrum', 'Theater / Kultur', 'Club / Bar', 'Restaurant', 'Kirche', 'Schule / Turnhalle', 'Firmengelände', 'Open Air', 'Zelt', 'Andere']
const toLocal = (iso?: string) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16) }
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
    active: true, contacts: [], billed_for: [], orders: [], invoices: [], comm: [], activities: [], rooms: [], language: 'de', credit_rating: 'ok',
    is_person: false,
  } : null)
  const [tab, setTab] = useState('Adresse')
  const [all, setAll] = useState<any[]>([])
  const [contact, setContact] = useState<any>(null)
  const [act, setAct] = useState<any>(null)
  const [msg, setMsg] = useState('')
  const load = () => api(`/customers/${id}`).then(setC)
  useEffect(() => { api('/customers?kind=customer,prospect,billing').then(setAll); if (!isNew) load() }, [id])
  if (!c) return null
  const set = (k: string) => (v: any) => setC({ ...c, [k]: v })
  const inp = (k: string, extra: any = {}) => <input value={c[k] ?? ''} onChange={(e) => set(k)(e.target.value)} {...extra} />
  const chk = (k: string, label: string) => <label className="check"><input type="checkbox" checked={!!c[k]} onChange={(e) => set(k)(e.target.checked)} /> {label}</label>

  async function save(close = false) {
    try {
      const body: Record<string, any> = { ...pick(c, keys), payment_days: Number(c.payment_days ?? 30), discount_bp: Number(c.discount_bp ?? 0),
        invoice_recipient_id: c.invoice_recipient_id ? Number(c.invoice_recipient_id) : null,
        capacity: c.capacity === '' || c.capacity == null ? null : Number(c.capacity), birthday: c.birthday || null,
        language: c.language || 'de', credit_rating: c.credit_rating || 'ok' }
      for (const k of bools) body[k] = !!c[k]
      const r = isNew ? await api('/customers', { body }) : await api(`/customers/${id}`, { method: 'PUT', body })
      const cid = isNew ? r.id : id
      await api(`/customers/${cid}/comm`, { method: 'PUT', body: c.comm.filter((x: any) => x.value?.trim()).map((x: any) => ({ kind: x.kind, label: x.label || null, value: x.value.trim() })) })
      if (c.kind === 'location')
        await api(`/customers/${cid}/rooms`, { method: 'PUT', body: c.rooms.filter((x: any) => x.name?.trim()).map((x: any) => {
          const o: any = pick(x, roomKeys)
          for (const k of roomNums) o[k] = x[k] === '' || x[k] == null ? null : Number(x[k])
          return o
        }) })
      if (isNew) { nav(`/adressen/${cid}`, { replace: true }); return }
      if (close) { nav(-1); return }
      setMsg('Gespeichert'); load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function saveContact() {
    try {
      const body: Record<string, any> = { ...pick(contact, contactKeys), birthday: contact.birthday || null }
      for (const k of ['is_primary', 'newsletter']) body[k] = !!contact[k]
      body.active = contact.active !== false
      if (contact.id) await api(`/contacts/${contact.id}`, { method: 'PUT', body }); else await api(`/customers/${id}/contacts`, { body })
      setContact(null); load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function removeContact() {
    if (!contact?.id || !confirm('Ansprechpartner löschen?')) return
    await api(`/contacts/${contact.id}`, { method: 'DELETE' }); setContact(null); load()
  }
  async function saveActivity() {
    try {
      const body = { contact_id: act.contact_id ? Number(act.contact_id) : null, at: act.at ? new Date(act.at).toISOString() : null, kind: act.kind,
        duration_min: act.duration_min ? Number(act.duration_min) : null, subject: act.subject ?? '', text: act.text || null, follow_up: act.follow_up || null }
      if (act.id) await api(`/activities/${act.id}`, { method: 'PUT', body }); else await api(`/customers/${id}/activities`, { body })
      setAct(null); load()
    } catch (e: any) { setMsg(e.message) }
  }
  async function removeActivity() {
    if (!act?.id || !confirm('Eintrag löschen?')) return
    await api(`/activities/${act.id}`, { method: 'DELETE' }); setAct(null); load()
  }
  const setList = (k: string, i: number, patch: any) => setC({ ...c, [k]: c[k].map((x: any, j: number) => (j === i ? { ...x, ...patch } : x)) })
  const delList = (k: string, i: number) => setC({ ...c, [k]: c[k].filter((_: any, j: number) => j !== i) })
  const area = (k: string, rows = 3, ph = '') => <textarea rows={rows} value={c[k] ?? ''} placeholder={ph} onChange={(e) => set(k)(e.target.value)} />
  const setCt = (k: string) => (e: { target: { value: string } }) => setContact({ ...contact, [k]: e.target.value })
  const open = c.invoices.filter((i: any) => i.status === 'issued').reduce((s: number, i: any) => s + i.total_gross - i.paid, 0)
  const recipient = all.find((a) => a.id === Number(c.invoice_recipient_id))
  const isLoc = c.kind === 'location'
  const tabs = [...['Adresse', 'Kommunikation'], ...(isLoc ? ['Location', 'Räume / Flächen'] : []), ...(isNew ? [] : ['Ansprechpartner', 'Kontakthistorie']),
    'Rechnung & Bank', 'Notizen', ...(isNew ? [] : ['Vorgänge'])]
  const activeTab = tabs.includes(tab) ? tab : 'Adresse'
  const followUps = c.activities.filter((x: any) => x.follow_up && new Date(x.follow_up) <= new Date())

  const info = <>
    <span className="muted">Adressart</span>
    <select value={c.kind} onChange={(e) => set('kind')(e.target.value)}>{Object.entries(addressKind).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    {chk('active', 'Aktiv')}
    {chk('vip', 'V.I.P.')}
    {c.credit_rating && c.credit_rating !== 'ok' && <span className="badge cancelled">Bonität: {creditRatings[c.credit_rating]}</span>}
    {followUps.length > 0 && <span className="badge quote">{followUps.length} Wiedervorlage(n) fällig</span>}
    <span className="spacer" />
    <span className="muted">Adress-Nr. <b>{c.number ?? 'neu'}</b></span>
    {!isNew && !['supplier', 'billing'].includes(c.kind) && <button onClick={() => nav(`/auftraege/neu?kunde=${c.id}`)}><FilePlus2 size={14} /> Mietangebot anlegen</button>}
  </>

  return (
    <Win title={isNew ? 'Neue Adresse' : `Adresse ${c.number} ${customerName(c)}`} info={info} wide>
      <div className="tabbar">
        {tabs.map((t) => <button key={t} className={t === activeTab ? 'tab active' : 'tab'} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div className="tabbody">
        {activeTab === 'Adresse' && <div className="cols2">
          <div>
            <div className="sect">Anschrift</div>
            <div className="form2">
              <span />
              <div className="cols">
                <label className="check"><input type="radio" checked={!c.is_person} onChange={() => set('is_person')(false)} /> Firma</label>
                <label className="check"><input type="radio" checked={!!c.is_person} onChange={() => set('is_person')(true)} /> Einzelperson</label>
              </div>
              <label>Matchcode</label>{inp('matchcode', { placeholder: 'Suchbegriff, z. B. Kurzname' })}
              {!c.is_person && <><label>Firma</label>{inp('company', { autoFocus: isNew })}
                <label>Zusatz / Abteilung</label><div className="cols">{inp('address_extra2', { style: { flex: 1 }, placeholder: 'Firmenzusatz' })}{inp('department', { style: { flex: 1 }, placeholder: 'Abteilung' })}</div></>}
              <label>Anrede / Titel</label>
              <div className="cols">
                <select value={c.salutation ?? ''} onChange={(e) => set('salutation')(e.target.value)} style={{ flex: 1 }}>
                  {['', 'Firma', 'Herr', 'Frau', 'Familie', 'Divers'].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
                {inp('title', { style: { flex: 1 }, placeholder: 'Dr., Prof.' })}
              </div>
              <label>Vorname</label>{inp('first_name', c.is_person && isNew ? { autoFocus: true } : {})}
              <label>Nachname</label>{inp('last_name')}
              {c.is_person && <><label>Spitzname</label>{inp('nickname')}<label>Geburtstag</label><input type="date" value={c.birthday ?? ''} onChange={(e) => set('birthday')(e.target.value)} /></>}
              <label>Adresszusatz</label>{inp('address_extra', { placeholder: 'c/o, Gebäude, Stockwerk' })}
              <label>Strasse / Postfach</label>{inp('street')}
              <label>PLZ / Ort</label><div className="cols">{inp('zip', { style: { width: 70 } })}{inp('city', { style: { flex: 1 } })}</div>
              <label>Kanton / Land</label>
              <div className="cols">
                <select value={c.region ?? ''} onChange={(e) => set('region')(e.target.value)} style={{ width: 70 }}>{regions.map((x) => <option key={x} value={x}>{x}</option>)}</select>
                <select value={c.country ?? 'CH'} onChange={(e) => set('country')(e.target.value)} style={{ flex: 1 }}>{countries.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </div>
            </div>
          </div>
          <div>
            <div className="sect">Einordnung</div>
            <div className="form2">
              <label>Adressgruppe</label>{inp('address_group', { placeholder: 'z. B. Agentur, Verein, Gemeinde', list: 'addrgroups' })}
              <datalist id="addrgroups">{['Agentur', 'Firma / Corporate', 'Verein', 'Gemeinde / Öffentlich', 'Privat', 'Hochzeit', 'Band / Künstler', 'Kirche', 'Schule'].map((x) => <option key={x} value={x} />)}</datalist>
              <label>Sprache</label>
              <select value={c.language ?? 'de'} onChange={(e) => set('language')(e.target.value)}>{languages.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <label>Gewonnen durch</label>{inp('source', { placeholder: 'Empfehlung, Website, Messe …' })}
              {c.kind === 'supplier' && <><label>Unsere Kunden-Nr.</label>{inp('our_customer_no', { placeholder: 'beim Lieferanten' })}</>}
              <span />{chk('newsletter', 'Newsletter / Serienbrief')}
            </div>
            <div className="sect">Kommunikation (Hauptnummern)</div>
            <div className="form2">
              <label>Telefon</label>{inp('phone')}
              <label>Mobil</label>{inp('mobile')}
              <label>E-Mail</label>{inp('email', { type: 'email' })}
              <label>Webseite</label>{inp('website')}
            </div>
          </div>
        </div>}

        {activeTab === 'Kommunikation' && <>
          <div className="form2" style={{ maxWidth: 520 }}>
            <label>Telefon</label>{inp('phone')}
            <label>Mobil</label>{inp('mobile')}
            <label>Fax</label>{inp('fax')}
            <label>E-Mail</label>{inp('email', { type: 'email' })}
            <label>Webseite</label>{inp('website')}
          </div>
          <div className="sect">Weitere Nummern und Adressen</div>
          <table className="postable">
            <thead><tr><th style={{ width: 140 }}>Art</th><th style={{ width: 200 }}>Bezeichnung</th><th>Nummer / Adresse</th><th style={{ width: 30 }}></th></tr></thead>
            <tbody>
              {c.comm.map((x: any, i: number) => (
                <tr key={i}>
                  <td><select value={x.kind} onChange={(e) => setList('comm', i, { kind: e.target.value })}>{Object.entries(commKinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                  <td><input value={x.label ?? ''} placeholder="z. B. Zentrale, Notfall, Lager" onChange={(e) => setList('comm', i, { label: e.target.value })} /></td>
                  <td><input value={x.value ?? ''} onChange={(e) => setList('comm', i, { value: e.target.value })} /></td>
                  <td><button onClick={() => delList('comm', i)}>×</button></td>
                </tr>))}
              {c.comm.length === 0 && <tr><td colSpan={4} className="muted">Keine weiteren Einträge.</td></tr>}
            </tbody>
          </table>
          <div className="btnrow"><button onClick={() => set('comm')([...c.comm, { kind: 'phone', value: '' }])}>+ Eintrag</button></div>
        </>}

        {activeTab === 'Location' && <div className="cols2">
          <div>
            <div className="sect">Location</div>
            <div className="form2">
              <label>Kategorie</label>
              <select value={c.location_category ?? ''} onChange={(e) => set('location_category')(e.target.value)}>{locationCats.map((x) => <option key={x} value={x}>{x || '–'}</option>)}</select>
              <label>Kapazität (Pers.)</label><input type="number" value={c.capacity ?? ''} onChange={(e) => set('capacity')(e.target.value)} />
              <label>Hausdienst / Verwalter</label>{inp('venue_manager')}
              <label>Telefon Hausdienst</label>{inp('venue_manager_phone')}
              <span />{chk('smoke_ban', 'Rauch-/Nebelverbot (Brandmelder)')}
            </div>
            <div className="sect">Anlieferung</div>
            <div className="form2">
              <label>Zufahrt / Ladezone</label>{area('access_info', 3, 'Einfahrtshöhe, Ladezone, max. Fahrzeuggrösse, Schlüssel/Badge')}
              <label>Tragwege</label>{area('loading_info', 3, 'Lift (Masse, Traglast), Rampe, Treppen, Distanz')}
              <label>Parkplätze</label>{area('parking_info', 2)}
            </div>
          </div>
          <div>
            <div className="sect">Technik vor Ort</div>
            <div className="form2">
              <label>Stromanschlüsse</label>{area('power_info', 3, 'z. B. 2× CEE 32 A Bühne links, 1× CEE 63 A Hof')}
              <label>Hängepunkte / Rigging</label>{area('rigging_info', 3, 'Traversen, Hängepunkte, Traglasten, Rigger nötig?')}
            </div>
            <div className="sect">Regeln</div>
            <div className="form2">
              <label>Hausordnung / Zeiten</label>{area('house_rules', 4, 'Auf-/Abbauzeiten, Lärmschutz, Bodenschutz, Sperrstunde')}
            </div>
          </div>
        </div>}

        {activeTab === 'Räume / Flächen' && <>
          <table className="postable">
            <thead><tr><th>Raum / Fläche</th><th className="num" style={{ width: 70 }}>m²</th><th className="num" style={{ width: 60 }}>L m</th><th className="num" style={{ width: 60 }}>B m</th>
              <th className="num" style={{ width: 60 }}>H m</th><th className="num" style={{ width: 70 }} title="Kapazität bestuhlt">Pers. sitz.</th><th className="num" style={{ width: 70 }} title="Kapazität stehend">Pers. steh.</th>
              <th>Strom</th><th>Rigging</th><th>Notiz</th><th style={{ width: 30 }}></th></tr></thead>
            <tbody>
              {c.rooms.map((x: any, i: number) => (
                <tr key={i}>
                  <td><input value={x.name ?? ''} onChange={(e) => setList('rooms', i, { name: e.target.value })} /></td>
                  {roomNums.map((k) => <td key={k}><input className="num" value={x[k] ?? ''} onChange={(e) => setList('rooms', i, { [k]: e.target.value.replace(',', '.') })} /></td>)}
                  <td><input value={x.power ?? ''} onChange={(e) => setList('rooms', i, { power: e.target.value })} /></td>
                  <td><input value={x.rigging ?? ''} onChange={(e) => setList('rooms', i, { rigging: e.target.value })} /></td>
                  <td><input value={x.notes ?? ''} onChange={(e) => setList('rooms', i, { notes: e.target.value })} /></td>
                  <td><button onClick={() => delList('rooms', i)}>×</button></td>
                </tr>))}
              {c.rooms.length === 0 && <tr><td colSpan={11} className="muted">Noch keine Räume erfasst.</td></tr>}
            </tbody>
          </table>
          <div className="btnrow"><button onClick={() => set('rooms')([...c.rooms, { name: '' }])}>+ Raum / Fläche</button></div>
        </>}

        {activeTab === 'Kontakthistorie' && <>
          <table>
            <thead><tr><th>Datum</th><th>Art</th><th>Betreff</th><th>Ansprechpartner</th><th className="num">Dauer</th><th>Wiedervorlage</th><th>Bearbeiter</th></tr></thead>
            <tbody>{c.activities.map((x: any) => (
              <tr key={x.id} className={act?.id === x.id ? 'click sel' : 'click'} onClick={() => setAct({ ...x, at: toLocal(x.at) })}>
                <td>{new Date(x.at).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })}</td><td>{activityKinds[x.kind]}</td><td>{x.subject}</td>
                <td>{x.contact_name}</td><td className="num">{x.duration_min ? `${x.duration_min} min` : ''}</td>
                <td className={x.follow_up && new Date(x.follow_up) <= new Date() ? 'warn' : ''}>{x.follow_up && fmtDate(x.follow_up)}</td><td>{x.user_name}</td>
              </tr>))}
              {c.activities.length === 0 && <tr><td colSpan={7} className="muted">Noch keine Einträge.</td></tr>}</tbody>
          </table>
          <div className="btnrow"><button onClick={() => setAct({ kind: 'phone', at: toLocal(new Date().toISOString()) })}>+ Kontakt erfassen</button></div>
          {act && <div className="panel">
            <div className="form2" style={{ maxWidth: 620 }}>
              <label>Datum / Zeit</label><input type="datetime-local" value={act.at ?? ''} onChange={(e) => setAct({ ...act, at: e.target.value })} />
              <label>Art</label><select value={act.kind} onChange={(e) => setAct({ ...act, kind: e.target.value })}>{Object.entries(activityKinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <label>Ansprechpartner</label>
              <select value={act.contact_id ?? ''} onChange={(e) => setAct({ ...act, contact_id: e.target.value })}>
                <option value="">–</option>{c.contacts.map((p: any) => <option key={p.id} value={p.id}>{[p.first_name, p.last_name].filter(Boolean).join(' ')}</option>)}
              </select>
              <label>Betreff</label><input value={act.subject ?? ''} onChange={(e) => setAct({ ...act, subject: e.target.value })} />
              <label>Dauer (min)</label><input type="number" value={act.duration_min ?? ''} onChange={(e) => setAct({ ...act, duration_min: e.target.value })} />
              <label>Notiz</label><textarea rows={4} value={act.text ?? ''} onChange={(e) => setAct({ ...act, text: e.target.value })} />
              <label>Wiedervorlage am</label><input type="date" value={act.follow_up ?? ''} onChange={(e) => setAct({ ...act, follow_up: e.target.value })} />
            </div>
            <div className="btnrow">
              <button className="primary" onClick={saveActivity}>Übernehmen</button><button onClick={() => setAct(null)}>Abbrechen</button>
              {act.id && <button onClick={removeActivity}>Löschen</button>}
            </div>
          </div>}
        </>}

        {activeTab === 'Notizen' && <div className="cols2">
          <div>
            <div className="sect">Bemerkung</div>
            <textarea rows={10} style={{ width: '100%' }} value={c.notes ?? ''} onChange={(e) => set('notes')(e.target.value)} />
          </div>
          <div>
            <div className="sect">Popup-Hinweis</div>
            <p className="muted hint">Erscheint als Hinweis, sobald diese Adresse in einem Angebot oder Auftrag gewählt wird (z. B. «nur gegen Vorauskasse», «Lieferung nur bis 7 Uhr»).</p>
            <textarea rows={6} style={{ width: '100%' }} value={c.popup_info ?? ''} onChange={(e) => set('popup_info')(e.target.value)} />
          </div>
        </div>}

        {activeTab === 'Ansprechpartner' && <>
          <table>
            <thead><tr><th></th><th>Name</th><th>Abteilung</th><th>Funktion</th><th>Telefon</th><th>Mobil</th><th>E-Mail</th></tr></thead>
            <tbody>{c.contacts.map((p: any) => (
              <tr key={p.id} className={contact?.id === p.id ? 'click sel' : 'click'} onClick={() => setContact(p)} style={{ opacity: p.active === false ? 0.5 : 1 }}>
                <td title={p.is_primary ? 'Hauptansprechpartner' : ''}>{p.is_primary ? '★' : ''}</td>
                <td>{[p.salutation, p.title, p.first_name, p.last_name].filter(Boolean).join(' ')}</td><td>{p.department}</td><td>{p.role}</td><td>{p.phone}</td><td>{p.mobile}</td><td>{p.email}</td>
              </tr>))}
              {c.contacts.length === 0 && <tr><td colSpan={7} className="muted">Noch keine Ansprechpartner.</td></tr>}</tbody>
          </table>
          <div className="btnrow"><button onClick={() => setContact({ active: true, is_primary: c.contacts.length === 0 })}>+ Ansprechpartner</button></div>
          {contact && <div className="panel">
            <div className="cols2"><div className="form2">
              <label>Anrede / Titel</label><div className="cols"><select value={contact.salutation ?? ''} onChange={setCt('salutation')} style={{ flex: 1 }}>{['', 'Herr', 'Frau', 'Divers'].map((s) => <option key={s} value={s}>{s}</option>)}</select>
                <input value={contact.title ?? ''} placeholder="Titel" onChange={setCt('title')} style={{ flex: 1 }} /></div>
              <label>Vorname</label><input value={contact.first_name ?? ''} onChange={setCt('first_name')} />
              <label>Nachname</label><input value={contact.last_name ?? ''} onChange={setCt('last_name')} />
              <label>Abteilung</label><input value={contact.department ?? ''} onChange={setCt('department')} />
              <label>Funktion</label><input value={contact.role ?? ''} onChange={setCt('role')} />
              <label>Telefon</label><input value={contact.phone ?? ''} onChange={setCt('phone')} />
              <label>Mobil</label><input value={contact.mobile ?? ''} onChange={setCt('mobile')} />
              <label>E-Mail</label><input value={contact.email ?? ''} onChange={setCt('email')} />
            </div><div className="form2">
              <label>Geburtstag</label><input type="date" value={contact.birthday ?? ''} onChange={setCt('birthday')} />
              <label>Notiz</label><textarea rows={4} value={contact.notes ?? ''} onChange={setCt('notes')} />
              <span /><label className="check"><input type="checkbox" checked={!!contact.is_primary} onChange={(e) => setContact({ ...contact, is_primary: e.target.checked })} /> Hauptansprechpartner</label>
              <span /><label className="check"><input type="checkbox" checked={!!contact.newsletter} onChange={(e) => setContact({ ...contact, newsletter: e.target.checked })} /> Newsletter</label>
              <span /><label className="check"><input type="checkbox" checked={contact.active !== false} onChange={(e) => setContact({ ...contact, active: e.target.checked })} /> aktiv (noch in der Firma)</label>
            </div></div>
            <div className="btnrow">
              <button className="primary" onClick={saveContact}>Übernehmen</button><button onClick={() => setContact(null)}>Abbrechen</button>
              {contact.id && <button onClick={removeContact}>Löschen</button>}
            </div>
          </div>}
        </>}

        {activeTab === 'Rechnung & Bank' && <div className="cols2">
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
              <label>Bonität</label>
              <select value={c.credit_rating ?? 'ok'} onChange={(e) => set('credit_rating')(e.target.value)}>{Object.entries(creditRatings).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <label>Kreditlimite CHF</label><input type="number" value={c.credit_limit == null ? '' : c.credit_limit / 100} onChange={(e) => set('credit_limit')(e.target.value === '' ? null : Math.round(Number(e.target.value) * 100))} />
            </div>
            <div className="sect">Bankverbindung</div>
            <div className="form2">
              <label>IBAN</label>{inp('iban', { placeholder: 'CH00 0000 0000 0000 0000 0' })}
              <label>Bank</label>{inp('bank_name')}
              <label>BIC / SWIFT</label>{inp('bic')}
              <label>Kontoinhaber</label>{inp('account_holder')}
            </div>
          </div>
        </div>}

        {activeTab === 'Vorgänge' && <>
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
