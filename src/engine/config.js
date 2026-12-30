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
  giltPremium: 0.005,          // gilts earn Bank Rate plus this: a bit more than cash, but they can't be lent out
  emergencyPremium: 0.02,      // emergency borrowing costs Bank Rate plus this

  // Market (shared by all banks each quarter)
  market: {
    // Pools grow with the banks in the game (by their reach: traditional 1, challenger 0.5),
    // so a bank faces a similar market whether 1, 2, 3 or 4 banks are playing.
    newSavingsPerReach: 8,     // £m of new savings looking for a home, per unit of reach
    loanDemandPerReach: 9,     // £m of loan demand at the normal 6% rate, per unit of reach
    loanDemandAverageRate: 0.06,
    rateResponse: 0.5,           // pull of each 1 percentage point of rate gap (× bank type's rateSensitivity)
    loanDemandElasticity: 0.1,   // loan demand shrinks ~10% for each 1 point the average loan rate is above 6%
    marketingBonusPerMillion: 1, // £0.5m of marketing = +50% attractiveness (× bank type's marketingMultiplier)
    fullExtraWithdrawalGap: 0.01, // savings rate this far below average triggers the full extra withdrawals
  },
  loanRepaymentRate: 0.05,     // share of each loan book repaid per quarter

  // Computer banks (solo play) keep fixed rates but stop lending before their safety buffer gets low.
  // Each type has its own floor: it lends only while its buffer stays at this level or more.
  computerBanks: { lendingBufferFloor: { traditional: 1.15, challenger: 1.3 } },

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

// The safety-buffer floor below which a computer bank of this type stops lending.
export function computerLendingFloor(bankType) {
  return CONFIG.computerBanks.lendingBufferFloor[bankType];
}
