// The market: shares new savers and borrowers out between the banks each quarter,
// and works out how many existing savers leave.
// Pure functions. Money in £ millions; rates are annual fractions (0.03 = 3%).
//
// A participant is one bank's offer this quarter:
//   { id, bankType, savingsRate, loanRate, marketing, canLend }
// marketing is the £m spent this quarter; canLend is false for a bank blocked by the regulator.

import { CONFIG } from './config.js';
import { getBankType } from './bankTypes.js';

const PERCENT_POINT = 0.01;

function average(values) {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;
}

export function marketAverages(participants) {
  return {
    savingsRate: average(participants.map((p) => p.savingsRate)),
    loanRate: average(participants.map((p) => p.loanRate)),
  };
}

function marketingBoost(participant, type) {
  return 1 + (participant.marketing || 0) * CONFIG.market.marketingBonusPerMillion * type.marketingMultiplier;
}

// How strongly a bank pulls customers. rateGap is in rate units (0.01 = 1 point),
// positive when the offer is better for the customer than the market average.
// Challengers' customers react more to the same gap (higher rateSensitivity).
// A bigger bank (more reach) has more customers to start with.
export function attractiveness(type, rateGap, boost, { useTrust }) {
  const pull = Math.exp(CONFIG.market.rateResponse * type.rateSensitivity * (rateGap / PERCENT_POINT));
  return type.reach * (useTrust ? type.trust : 1) * pull * boost;
}

// Split an amount in proportion to weights. The parts always add up to the amount.
export function shareOut(amount, weights) {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0 || amount <= 0) return weights.map(() => 0);
  return weights.map((w) => (amount * w) / total);
}

// Total reach of the banks in a market: traditional banks count 1, challengers 0.5.
export function totalReach(participants) {
  return participants.reduce((sum, p) => sum + getBankType(p.bankType).reach, 0);
}

// The pool of new savings for a market with this much reach.
export function savingsPoolFor(reach) {
  return CONFIG.market.newSavingsPerReach * reach;
}

// Loan demand grows with the market's reach, and falls as the average loan rate rises above the normal 6%.
export function loanDemand(averageLoanRate, reach = 1) {
  const { loanDemandPerReach, loanDemandAverageRate, loanDemandElasticity } = CONFIG.market;
  const pointsAbove = (averageLoanRate - loanDemandAverageRate) / PERCENT_POINT;
  return loanDemandPerReach * reach * Math.exp(-loanDemandElasticity * pointsAbove);
}

// Share of a bank's existing savings that leave this quarter.
// Normal withdrawals, plus extra (up to the type's maximum) if its rate is below average.
export function withdrawalRate(bankType, savingsRate, averageSavingsRate) {
  const type = getBankType(bankType);
  const below = Math.max(0, averageSavingsRate - savingsRate);
  const extraShare = Math.min(1, below / CONFIG.market.fullExtraWithdrawalGap);
  return type.withdrawals.normal + type.withdrawals.extraMax * extraShare;
}

// Resolve the whole market for one quarter.
// Returns the £m of new savings and loan demand each bank wins, keyed by bank id.
export function resolveMarket(participants, { savingsPool = savingsPoolFor(totalReach(participants)) } = {}) {
  const averages = marketAverages(participants);
  const types = participants.map((p) => getBankType(p.bankType));

  const savingsWeights = participants.map((p, i) =>
    attractiveness(types[i], p.savingsRate - averages.savingsRate, marketingBoost(p, types[i]), { useTrust: true }),
  );

  // Borrowers prefer a LOWER rate, so the gap is turned round.
  // A bank that may not lend gets no share; its demand goes to the others.
  const loanWeights = participants.map((p, i) =>
    p.canLend === false
      ? 0
      : attractiveness(types[i], averages.loanRate - p.loanRate, marketingBoost(p, types[i]), { useTrust: false }),
  );

  const totalLoanDemand = loanDemand(averages.loanRate, totalReach(participants));
  const anyoneCanLend = loanWeights.some((w) => w > 0);

  const newSavings = shareOut(savingsPool, savingsWeights);
  const newLoanDemand = shareOut(anyoneCanLend ? totalLoanDemand : 0, loanWeights);

  const result = { averages, savingsPool, loanDemand: totalLoanDemand, banks: {} };
  participants.forEach((p, i) => {
    result.banks[p.id] = {
      newSavings: newSavings[i],
      newLoanDemand: newLoanDemand[i],
      withdrawalRate: withdrawalRate(p.bankType, p.savingsRate, averages.savingsRate),
    };
  });
  return result;
}
