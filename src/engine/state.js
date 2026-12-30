// Creating a new game and its banks. Pure functions: no screen code, no Math.random.

import { CONFIG } from './config.js';
import { getBankType, computerRates } from './bankTypes.js';
import { createRng, seedFromString } from './rng.js';
import { drawNewsSchedule } from './news.js';

const BALANCE_TOLERANCE = 1e-9;

// The two computer banks that join a solo game, one of each type.
export const COMPUTER_BANKS = Object.freeze([
  Object.freeze({ id: 'cpu1', name: 'High Street Bank', bankType: 'traditional' }),
  Object.freeze({ id: 'cpu2', name: 'Zoom Bank', bankType: 'challenger' }),
]);

export function totalAssets(bs) {
  return bs.reserves + bs.gilts + bs.loans;
}

export function totalLiabilitiesAndEquity(bs) {
  return bs.deposits + bs.emergencyBorrowing + bs.equity;
}

// The rule the engine always enforces: Reserves + Gilts + Loans = Deposits + Emergency borrowing + Equity
export function isBalanced(bs) {
  return Math.abs(totalAssets(bs) - totalLiabilitiesAndEquity(bs)) < BALANCE_TOLERANCE;
}

export function createBank({ id, name, bankType, isComputer = false }) {
  const type = getBankType(bankType);
  return {
    id,
    name,
    bankType: type.id,
    isComputer,
    status: 'active',             // later: 'failed'
    balanceSheet: { ...type.start },
    rates: isComputer ? computerRates(type) : { ...type.defaultRates },
    // Average rate earned on the loans the bank already holds. Loans keep the rate they were made at.
    loanBookRate: (isComputer ? computerRates(type) : type.defaultRates).loan,
    startingEquity: type.start.equity,
    greenQuarters: 0,
    amberStreak: 0,
    lendingBlocked: false,
    history: [],                  // one entry per finished quarter
  };
}

export function createGame({ players, seed = 'build-your-own-bank' } = {}) {
  if (!Array.isArray(players) || players.length < CONFIG.minPlayers || players.length > CONFIG.maxPlayers) {
    throw new Error(`A game needs ${CONFIG.minPlayers} to ${CONFIG.maxPlayers} players`);
  }

  const banks = players.map((p, i) =>
    createBank({
      id: `p${i + 1}`,
      name: (p.name && p.name.trim()) || `Player ${i + 1}'s bank`,
      bankType: p.bankType,
    }),
  );

  // Solo play: two computer banks join, one of each type, so there is a market average to beat.
  if (players.length === 1) {
    for (const cpu of COMPUTER_BANKS) banks.push(createBank({ ...cpu, isComputer: true }));
  }

  const numericSeed = typeof seed === 'string' ? seedFromString(seed) : seed >>> 0;
  const rng = createRng(numericSeed);
  const newsSchedule = drawNewsSchedule(rng, CONFIG.gameLengthQuarters);

  return {
    version: 2,                   // 2: market news added
    seed: numericSeed,
    rngState: rng.getState(),
    quarter: 1,
    totalQuarters: CONFIG.gameLengthQuarters,
    bankRate: CONFIG.bankRate,
    bankRateSchedule: [],         // hook for v0.3: Bank Rate changes
    newsSchedule,                 // one market news id per quarter (news.js)
    events: [],                   // hook for v0.2+: bad debts, bank runs
    pendingSavings: 0,            // savers from a failed bank, looking for a new bank next quarter
    phase: 'decide',
    banks,
  };
}
