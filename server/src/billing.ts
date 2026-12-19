/** Reine Rechenlogik für Positionen und Rechnungssummen (Beträge in Rappen). */

export interface Line {
  quantity: number;
  unit_price: number;
  billed_days_milli: number;
  discount_bp: number;
  vat_rate_bp: number;
}

/** Auf 5 Rappen runden (Schweizer Rundung). */
export const round5 = (rappen: number) => Math.round(rappen / 5) * 5;

export function lineNet(l: Line): number {
  const gross = (l.quantity * l.unit_price * l.billed_days_milli) / 1000;
  return Math.round(gross * (1 - l.discount_bp / 10000));
}

export function totals(lines: Line[], headerDiscountBp = 0) {
  const byRate = new Map<number, number>();
  for (const l of lines) {
    const net = Math.round(lineNet(l) * (1 - headerDiscountBp / 10000));
    byRate.set(l.vat_rate_bp, (byRate.get(l.vat_rate_bp) ?? 0) + net);
  }
  let net = 0;
  let vat = 0;
  const vatLines = [...byRate].map(([rate, base]) => {
    const amount = Math.round((base * rate) / 10000);
    net += base;
    vat += amount;
    return { rate_bp: rate, base, amount };
  });
  return { net, vat, gross: round5(net + vat), vatLines };
}

/** Berechnete Miettage aus Zeitraum und Faktortabelle (ab 8 Tagen linear weiter). */
export function billedDaysMilli(start: Date, end: Date, factors: Map<number, number>): number {
  const days = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86_400_000));
  if (factors.has(days)) return factors.get(days)!;
  const maxKnown = Math.max(0, ...factors.keys());
  if (maxKnown === 0) return days * 1000;
  const perExtraDay = (factors.get(maxKnown)! / maxKnown);
  return Math.round(factors.get(maxKnown)! + (days - maxKnown) * perExtraDay);
}

/** Monatsgrenzen für Monatsabrechnung, z. B. "2026-11" -> [2026-11-01, 2026-11-30]. */
export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) throw new Error(`Ungültiger Monat: ${ym}`);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
}
