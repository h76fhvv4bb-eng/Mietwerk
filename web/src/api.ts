export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: opts.body ? { 'content-type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  // Sitzung abgelaufen: Anmeldedialog zeigen
  if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('mw-logout'))
  if (!res.ok) throw new Error(data.error ?? `Fehler ${res.status}`)
  return data
}

/** Rappen -> "1'234.50" */
export const chf = (rappen: number) =>
  (rappen / 100).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** "45.50" -> 4550 */
export const toRappen = (s: string) => Math.round(parseFloat(s.replace(/'/g, '').replace(',', '.')) * 100) || 0

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('de-CH')
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })

export const customerName = (c: { company?: string | null; first_name?: string | null; last_name?: string | null }) =>
  c.company || [c.first_name, c.last_name].filter(Boolean).join(' ')

export const orderStatus: Record<string, string> = {
  quote: 'Offerte', confirmed: 'Bestätigt', out: 'Ausgegeben', returned: 'Zurück', invoiced: 'Verrechnet', cancelled: 'Storniert',
}
export const invoiceKind: Record<string, string> = {
  single: 'Einzelrechnung', collective: 'Sammelrechnung', monthly: 'Monatsabrechnung', credit_note: 'Gutschrift',
}

export const addressKind: Record<string, string> = {
  customer: 'Kunde', prospect: 'Interessent', supplier: 'Lieferant', location: 'Location', billing: 'Rechnungsadresse', employee: 'Mitarbeiter',
}
export const deviceStatus: Record<string, string> = {
  available: 'Im Lager', out: 'Ausgegeben', repair: 'Werkstatt', lost: 'Verloren', retired: 'Ausgesondert',
}
export const packingStatus: Record<string, string> = {
  open: 'Offen', packed: 'Gepackt', out: 'Ausgebucht', returned: 'Zurück', cancelled: 'Storniert',
}
export const invoiceStatus: Record<string, string> = { draft: 'Entwurf', issued: 'Offen', paid: 'Bezahlt', cancelled: 'Storniert' }
/** ISO -> Wert für datetime-local */
export const toLocalInput = (iso?: string | null) => {
  if (!iso) return ''
  const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16)
}
export const fromLocalInput = (v?: string | null) => (v ? new Date(v).toISOString() : null)

export const itemTypeLabel: Record<string, string> = {
  rental: 'Miete', sale: 'Verkauf', service: 'Service', transport: 'Transport', chapter: 'Kapitel', heading: 'Überschrift', subtotal: 'Zwischensumme', text: 'Text',
}
export type Session = { user_id: number; user_name: string; role: string; mandant_id: number; mandant_name: string; mandant_code: string; warehouse_id: number | null; warehouse_name: string | null }
