// All tunable game numbers live here, so balancing never means hunting through code.
// Money is in £ millions. Rates are annual fractions (0.04 = 4%); the engine applies rate ÷ 4 each quarter.

function deepFreeze(obj) {
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') deepFreeze(value);
  }
  return Object.freeze(obj);
}

export const CONFIG = deepFreeze({
  gameLengthQuarters: 12,
  minPlayers: 1,
  maxPlayers: 4,

  // Central bank
  bankRate: 0.04,              // fixed in v0.1
  giltSpread: 0.0025,          // gilts earn Bank Rate minus this
  emergencyPremium: 0.02,      // emergency borrowing costs Bank Rate plus this

  // Market (shared by all banks each quarter)
  market: {
    newSavingsPool: 20,        // £m of new savings looking for a home
    loanDemandPool: 25,        // £m of loan demand at the average rate
    loanDemandAverageRate: 0.06,
  },
  loanRepaymentRate: 0.05,     // share of each loan book repaid per quarter

  // Safety buffer (game LCR) bands, as fractions: 1.0 = 100%
  lcrBands: { green: 1.0, amber: 0.75 },
  fines: { amberRepeat: 0.2, red: 0.5 },
  greenQuarterBonus: 2,        // score points per green quarter

  // Player decision limits
  decisions: {
    rateStep: 0.0025,
    savingsRate: { min: 0, max: 0.08 },
    loanRate: { min: 0.02, max: 0.15 },
    giltStep: 1,
    marketingLevels: [0, 0.1, 0.25, 0.5],
  },
});
