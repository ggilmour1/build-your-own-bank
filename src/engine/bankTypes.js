// Bank types are data. The engine reads these values and never checks a type by name,
// so a new type (for example a building society) is a new entry here, not new code.
// Money is in £ millions; rates are annual fractions.

import { CONFIG } from './config.js';

function deepFreeze(obj) {
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') deepFreeze(value);
  }
  return Object.freeze(obj);
}

export const BANK_TYPES = deepFreeze({
  traditional: {
    id: 'traditional',
    name: 'Traditional bank',
    description: 'High-street bank with branches. Loyal savers, steady but slower to grow.',
    start: {
      reserves: 8,
      gilts: 7,
      loans: 85,
      deposits: 90,
      emergencyBorrowing: 0,
      equity: 10,
    },
    defaultRates: { savings: 0.03, loan: 0.065 },
    costs: { fixedPerQuarter: 0.15, loanServicingAnnual: 0.0075 }, // still more than a challenger, tuned so both types can win
    reach: 1,                   // size of its customer base: sets its share of the market at equal rates
    trust: 1.2,                 // wins 20% more savers at the same rate
    rateSensitivity: 1,         // how strongly savers and borrowers react to rate gaps
    withdrawals: { normal: 0.05, extraMax: 0.05 },
    marketingMultiplier: 1,
    stressOutflowRate: 0.10,    // safety buffer must cover 10% of deposits
  },
  challenger: {
    id: 'challenger',
    name: 'Challenger bank',
    description: 'App-only bank. Low costs and fast growth, but savers leave quickly.',
    start: {
      reserves: 5,
      gilts: 3,
      loans: 42,
      deposits: 44,
      emergencyBorrowing: 0,
      equity: 6,
    },
    defaultRates: { savings: 0.035, loan: 0.07 },
    costs: { fixedPerQuarter: 0.1, loanServicingAnnual: 0.005 },
    reach: 0.5,                 // half the size, so half the customers at equal rates
    trust: 1.0,
    rateSensitivity: 2,
    withdrawals: { normal: 0.08, extraMax: 0.10 },
    marketingMultiplier: 1.5,
    stressOutflowRate: 0.15,    // safety buffer must cover 15% of deposits
  },
});

export const BANK_TYPE_IDS = Object.freeze(Object.keys(BANK_TYPES));

export function getBankType(id) {
  const type = BANK_TYPES[id];
  if (!type) {
    throw new Error(`Unknown bank type "${id}". Choose one of: ${BANK_TYPE_IDS.join(', ')}`);
  }
  return type;
}

// Rates a computer bank uses in solo play: its type's defaults, moved up or down
// with Bank Rate (so they still make sense once Bank Rate changes in v0.3).
export function computerRates(type, bankRate = CONFIG.bankRate) {
  const shift = bankRate - CONFIG.bankRate;
  return {
    savings: type.defaultRates.savings + shift,
    loan: type.defaultRates.loan + shift,
  };
}
