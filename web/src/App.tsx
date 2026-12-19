import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import AddressList from './pages/AddressList'
import AddressMask from './pages/AddressMask'
import ArticleList from './pages/ArticleList'
import ArticleMask from './pages/ArticleMask'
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

type Entry = [string, string] | null
const menus: [string, Entry[]][] = [
  ['Stammdaten', [
    ['/adressen?art=customer', 'Kunden & Interessenten'], ['/adressen?art=supplier', 'Lieferanten'], ['/adressen?art=location', 'Eventlocations'],
    null, ['/artikel', 'Artikelliste'], ['/adressen/neu', 'Adresse anlegen'], ['/artikel/neu', 'Artikel anlegen'],
  ]],
  ['Auftrag', [
    ['/auftraege?status=quote', 'Angebotsliste'], ['/auftraege?status=confirmed,out,returned', 'Auftragsliste'], ['/auftraege', 'Alle Vorgänge'],
    null, ['/auftraege/neu', 'Mietangebot anlegen'], null, ['/dispo', 'Disposition & Konfliktliste'],
  ]],
  ['Lager', [
    ['/packscheine', 'Packscheinliste'], ['/rueckkehrer', 'Rückkehrerliste'], ['/dispo', 'Artikelverfügbarkeit'],
  ]],
  ['Faktura', [
    ['/rechnungen', 'Rechnungsausgangsbuch'], ['/rechnungen?neu=collective', 'Sammelrechnung anlegen'], ['/rechnungen?neu=monthly', 'Monatsabrechnung'],
    null, ['/op', 'Mahn- & OP-Liste'],
  ]],
  ['Statistik', [
    ['/statistik?t=articles', 'Artikel-Umsatz'], ['/statistik?t=customers', 'Kunden-Umsatz'], ['/statistik?t=monthly', 'Faktura-Umsatz'],
  ]],
]

const navigator: [string, string][] = [
  ['/auftraege?status=quote', 'Angebote'], ['/auftraege?status=confirmed,out,returned', 'Aufträge'], ['/dispo', 'Disposition'],
  ['/packscheine', 'Packscheine'], ['/rueckkehrer', 'Rückkehrer'], ['/adressen?art=customer', 'Adressen'],
  ['/artikel', 'Artikel'], ['/rechnungen', 'Rechnungen'], ['/op', 'Offene Posten'],
]

function MenuBar() {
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
      <span className="brand">Mietwerk</span>
      {menus.map(([name, entries]) => (
        <div key={name} className="menu" onMouseEnter={() => open && setOpen(name)}>
          <button className={open === name ? 'menutitle open' : 'menutitle'} onClick={() => setOpen(open === name ? null : name)}>{name}</button>
          {open === name && (
            <div className="dropdown">
              {entries.map((e, i) => e ? <Link key={i} to={e[0]}>{e[1]}</Link> : <hr key={i} />)}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export default function App() {
  const loc = useLocation()
  return (
    <div className="app">
      <MenuBar />
      <div className="shell">
        <aside className="navigator">
          <div className="navtitle">Navigator</div>
          {navigator.map(([to, label]) => (
            <NavLink key={to} to={to} className={() => (loc.pathname + loc.search === to ? 'active' : '')}>{label}</NavLink>
          ))}
        </aside>
        <main className="content">
          <Routes>
            <Route path="/" element={<OrderList />} />
            <Route path="/auftraege" element={<OrderList />} />
            <Route path="/auftraege/:id" element={<OrderMask />} />
            <Route path="/dispo" element={<Dispo />} />
            <Route path="/packscheine" element={<PackingList />} />
            <Route path="/packscheine/:id" element={<PackingMask />} />
            <Route path="/rueckkehrer" element={<Returns />} />
            <Route path="/adressen" element={<AddressList />} />
            <Route path="/adressen/:id" element={<AddressMask />} />
            <Route path="/artikel" element={<ArticleList />} />
            <Route path="/artikel/:id" element={<ArticleMask />} />
            <Route path="/rechnungen" element={<Invoices />} />
            <Route path="/rechnungen/:id" element={<InvoiceMask />} />
            <Route path="/op" element={<OpenItems />} />
            <Route path="/statistik" element={<Stats />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}
