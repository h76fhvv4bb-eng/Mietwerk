import { test } from "node:test";
import assert from "node:assert/strict";
import { lineNet, totals, billedDaysMilli, monthRange, round5 } from "./billing.js";

test("Positionsbetrag mit Faktor und Rabatt", () => {
  assert.equal(lineNet({ quantity: 2, unit_price: 5000, billed_days_milli: 1500, discount_bp: 1000, vat_rate_bp: 810 }), 13500);
});

test("Summen mit MWST und 5-Rappen-Rundung", () => {
  const t = totals([{ quantity: 1, unit_price: 10000, billed_days_milli: 1000, discount_bp: 0, vat_rate_bp: 810 }]);
  assert.deepEqual([t.net, t.vat, t.gross], [10000, 810, 10810]);
  assert.equal(round5(10812), 10810);
  assert.equal(round5(10813), 10815);
});

test("Miettage aus Faktortabelle", () => {
  const f = new Map([[1, 1000], [2, 1500], [7, 3000]]);
  const d = (s: string) => new Date(s);
  assert.equal(billedDaysMilli(d("2026-01-01T08:00Z"), d("2026-01-02T08:00Z"), f), 1000);
  assert.equal(billedDaysMilli(d("2026-01-01T08:00Z"), d("2026-01-03T08:00Z"), f), 1500);
  assert.equal(billedDaysMilli(d("2026-01-01T08:00Z"), d("2026-01-15T08:00Z"), f), 6000);
});

test("Monatsgrenzen", () => {
  assert.deepEqual(monthRange("2026-02"), { from: "2026-02-01", to: "2026-02-28" });
});
