import { useEffect, useRef, useState } from 'react'
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  CalendarDays, Search, Building2, UserPlus, Users, PackagePlus, Boxes, FilePlus2, ClipboardList, FileQuestion,
  CalendarRange, PackageCheck, Undo2, Receipt, BookOpen, Wallet, BarChart3,
} from 'lucide-react'
import { api } from './api'
import type { Session } from './api'
import { SessionContext } from './session'
import Login from './pages/Login'
import AddressList from './pages/AddressList'
import AddressMask from './pages/AddressMask'
import ContactList from './pages/ContactList'
import ArticleList from './pages/ArticleList'
import ArticleMask from './pages/ArticleMask'
import ArticleSearch from './pages/ArticleSearch'
import OrderList from './pages/OrderList'
import OrderMask from './pages/OrderMask'
import Dispo from './pages/Dispo'
import PackingList from './pages/PackingList'
import PackingMask from './pages/PackingMask'
import Returns from './pages/Returns'
import Invoices from './pages/Invoices'
import InvoiceMask from './pages/InvoiceMask'
import OpenItems from './pages/OpenItems'
import Stats from './pages/Stats'
import Agenda from './pages/Agenda'
import Settings from './pages/Settings'

type Entry = [string, string] | null
const menus: [string, Entry[]][] = [
  ['Datei', [['/einstellungen', 'Einstellungen (Benutzer, Mandanten, Staffeln)'], null, ['#mandant', 'Mandantenwechsel'], ['#logout', 'Abmelden']]],
  ['Stammdaten', [
    ['/adressen?art=customer', 'Adressliste'], ['/adressen/neu', 'Adresse anlegen'], ['/adressen?art=supplier', 'Lieferanten'], ['/adressen?art=location', 'Eventlocationliste'], ['/adressen?art=billing', 'Rechnungsadressen'],
    ['/ansprechpartner', 'Ansprechpartnerliste'], ['/adressen?art=employee', 'Mitarbeiter'],
    null, ['/artikel', 'Artikelliste'], ['/artikel/neu', 'Artikel anlegen'], ['/artikel/neu?bundle=virtual', 'Virtuelles Bundle (Set) anlegen'], ['/artikel?bundle=any', 'Bundle-Liste'], ['/artikelsuche', 'Artikelsuche'],
  ]],
  ['Auftrag', [
    ['/auftraege/neu', 'Mietangebot anlegen'], null, ['/auftraege?typ=AN', 'Angebotsliste'], ['/auftraege?typ=AU', 'Auftragsliste'], ['/auftraege', 'Alle Vorgänge'],
    null, ['/dispo', 'Disposition Konfliktliste'], ['/agenda', 'Team Agenda'],
  ]],
  ['Lager', [['/packscheine', 'Packscheinliste'], ['/rueckkehrer', 'Rückkehrerliste'], ['/dispo', 'Artikelverfügbarkeit']]],
  ['Faktura', [
    ['/rechnungen', 'Rechnungsausgangsbuch'], ['/rechnungen?neu=collective', 'Sammelrechnung anlegen'], ['/rechnungen?neu=monthly', 'Monatsabrechnung'],
    null, ['/op', 'Mahn- & OP-Liste'],
  ]],
  ['Statistik', [['/statistik?t=articles', 'Artikel-Umsatz'], ['/statistik?t=customers', 'Kunden-Umsatz'], ['/statistik?t=monthly', 'Faktura Umsatz']]],
]

const toolbar: [string, string, any][] = [
  ['/agenda', 'Team Agenda', CalendarDays], ['/artikelsuche', 'Artikelsuche', Search], [],
  ['/adressen?art=customer', 'Adressliste', Building2], ['/adressen/neu', 'Adresse anlegen', UserPlus], ['/adressen?art=location', 'Eventlocations', Users], [],
  ['/artikel/neu', 'Artikel anlegen', PackagePlus], ['/artikel', 'Artikelliste', Boxes], [],
  ['/auftraege/neu', 'Mietangebot anlegen', FilePlus2], ['/auftraege?typ=AN', 'Angebotsliste', FileQuestion], ['/auftraege?typ=AU', 'Auftragsliste', ClipboardList], ['/dispo', 'Disposition', CalendarRange], [],
  ['/packscheine', 'Packscheinliste', PackageCheck], ['/rueckkehrer', 'Rückkehrerliste', Undo2], [],
  ['/rechnungen?neu=collective', 'Sammelrechnung', Receipt], ['/rechnungen', 'Rechnungsausgangsbuch', BookOpen], ['/op', 'Mahn- & OP-Liste', Wallet], ['/statistik', 'Statistik', BarChart3],
] as any

function MenuBar({ onAction }: { onAction: (a: string) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const loc = useLocation()
  useEffect(() => setOpen(null), [loc])
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(null) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  return (
    <div className="menubar" ref={ref}>
      {menus.map(([name, entries]) => (
        <div key={name} className="menu" onMouseEnter={() => open && setOpen(name)}>
          <button className={open === name ? 'menutitle open' : 'menutitle'} onClick={() => setOpen(open === name ? null : name)}>{name}</button>
          {open === name && (
            <div className="dropdown">
              {entries.map((e, i) => !e ? <hr key={i} /> : e[0].startsWith('#')
                ? <a key={i} href="#" onClick={(ev) => { ev.preventDefault(); setOpen(null); onAction(e[0]) }}>{e[1]}</a>
                : <Link key={i} to={e[0]}>{e[1]}</Link>)}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const nav = useNavigate()
  useEffect(() => {
    api('/auth/me').then(setSession).catch(() => setSession(null))
    const out = () => setSession(null)
    window.addEventListener('mw-logout', out)
    return () => window.removeEventListener('mw-logout', out)
  }, [])

  async function onAction(a: string) {
    if (a === '#logout' || a === '#mandant') { await api('/auth/logout', { body: {} }).catch(() => {}); setSession(null); nav('/') }
  }
  if (session === undefined) return null
  if (!session) return <Login onDone={(s) => { setSession(s); nav('/') }} />

  return (
    <SessionContext.Provider value={session}>
      <div className="app">
        <MenuBar onAction={onAction} />
        <div className="toolwin">
          <div className="tooltitle">Mietwerk Toolbar [M: {session.mandant_name}{session.warehouse_name ? ` L: ${session.warehouse_name}` : ''}]</div>
          <div className="toolbar-icons">
            {toolbar.map((t, i) => {
              if (!t.length) return <span key={i} className="tsep" />
              const [to, label, Icon] = t
              return <Link key={i} to={to} title={label} className="ticon"><Icon size={26} strokeWidth={1.8} /></Link>
            })}
          </div>
          <div className="userbar">{session.user_name}</div>
        </div>
        <main className="desk">
          <Routes>
            <Route path="/" element={<OrderList />} />
            <Route path="/auftraege" element={<OrderList />} />
            <Route path="/auftraege/:id" element={<OrderMask />} />
            <Route path="/dispo" element={<Dispo />} />
            <Route path="/agenda" element={<Agenda />} />
            <Route path="/packscheine" element={<PackingList />} />
            <Route path="/packscheine/:id" element={<PackingMask />} />
            <Route path="/rueckkehrer" element={<Returns />} />
            <Route path="/adressen" element={<AddressList />} />
            <Route path="/adressen/:id" element={<AddressMask />} />
            <Route path="/ansprechpartner" element={<ContactList />} />
            <Route path="/artikel" element={<ArticleList />} />
            <Route path="/artikel/:id" element={<ArticleMask />} />
            <Route path="/artikelsuche" element={<ArticleSearch />} />
            <Route path="/rechnungen" element={<Invoices />} />
            <Route path="/rechnungen/:id" element={<InvoiceMask />} />
            <Route path="/op" element={<OpenItems />} />
            <Route path="/statistik" element={<Stats />} />
            <Route path="/einstellungen" element={<Settings />} />
          </Routes>
        </main>
      </div>
    </SessionContext.Provider>
  )
}
