import { NavLink, Route, Routes } from 'react-router-dom'
import Customers from './pages/Customers'
import CustomerDetail from './pages/CustomerDetail'
import Articles from './pages/Articles'
import ArticleDetail from './pages/ArticleDetail'
import Orders from './pages/Orders'
import OrderEdit from './pages/OrderEdit'
import Dispo from './pages/Dispo'
import Scan from './pages/Scan'
import Invoices from './pages/Invoices'
import InvoiceDetail from './pages/InvoiceDetail'

const nav = [
  ['/', 'Aufträge & Offerten'],
  ['/dispo', 'Disposition'],
  ['/scan', 'Lager-Scan'],
  ['/kunden', 'Adressen'],
  ['/artikel', 'Artikel'],
  ['/rechnungen', 'Rechnungen'],
]

export default function App() {
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Mietwerk</div>
        <nav>
          {nav.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>
          ))}
        </nav>
      </aside>
      <main className="content">
        <Routes>
          <Route path="/" element={<Orders />} />
          <Route path="/auftraege/:id" element={<OrderEdit />} />
          <Route path="/dispo" element={<Dispo />} />
          <Route path="/scan" element={<Scan />} />
          <Route path="/kunden" element={<Customers />} />
          <Route path="/kunden/:id" element={<CustomerDetail />} />
          <Route path="/artikel" element={<Articles />} />
          <Route path="/artikel/:id" element={<ArticleDetail />} />
          <Route path="/rechnungen" element={<Invoices />} />
          <Route path="/rechnungen/:id" element={<InvoiceDetail />} />
        </Routes>
      </main>
    </div>
  )
}
