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

function marketingBoost(participant, type, newsMultiplier = 1) {
  return 1 + (participant.marketing || 0) * CONFIG.market.marketingBonusPerMillion * type.marketingMultiplier * newsMultiplier;
}

// How strongly a bank pulls customers. rateGap is in rate units (0.01 = 1 point),
// positive when the offer is better for the customer than the market average.
// Challengers' customers react more to the same gap (higher rateSensitivity).
// A bigger bank (more reach) has more customers to start with.
// rateResponse can be raised by market news (savers hunting for the best rate).
export function attractiveness(type, rateGap, boost, { useTrust, rateResponse = CONFIG.market.rateResponse }) {
  const pull = Math.exp(rateResponse * type.rateSensitivity * (rateGap / PERCENT_POINT));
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
// News can make normal withdrawals bigger (withdrawalMultiplier).
export function withdrawalRate(bankType, savingsRate, averageSavingsRate, withdrawalMultiplier = 1) {
  const type = getBankType(bankType);
  const below = Math.max(0, averageSavingsRate - savingsRate);
  const extraShare = Math.min(1, below / CONFIG.market.fullExtraWithdrawalGap);
  return type.withdrawals.normal * withdrawalMultiplier + type.withdrawals.extraMax * extraShare;
}

// Resolve the whole market for one quarter.
// Returns the £m of new savings and loan demand each bank wins, keyed by bank id.
// effects: this quarter's news multipliers (see news.js); missing ones mean no change.
export function resolveMarket(participants, { savingsPool = savingsPoolFor(totalReach(participants)), effects = {} } = {}) {
  const fx = { loans: 1, withdrawals: 1, rateResponse: 1, marketing: 1, ...effects };
  const rateResponse = CONFIG.market.rateResponse * fx.rateResponse;
  const averages = marketAverages(participants);
  const types = participants.map((p) => getBankType(p.bankType));

  const savingsWeights = participants.map((p, i) =>
    attractiveness(types[i], p.savingsRate - averages.savingsRate, marketingBoost(p, types[i], fx.marketing), { useTrust: true, rateResponse }),
  );

  // Borrowers prefer a LOWER rate, so the gap is turned round.
  // A bank that may not lend gets no share; its demand goes to the others.
  const loanWeights = participants.map((p, i) =>
    p.canLend === false
      ? 0
      : attractiveness(types[i], averages.loanRate - p.loanRate, marketingBoost(p, types[i], fx.marketing), { useTrust: false, rateResponse }),
  );

  const totalLoanDemand = loanDemand(averages.loanRate, totalReach(participants)) * fx.loans;
  const anyoneCanLend = loanWeights.some((w) => w > 0);

  const newSavings = shareOut(savingsPool, savingsWeights);
  const newLoanDemand = shareOut(anyoneCanLend ? totalLoanDemand : 0, loanWeights);

  const result = { averages, savingsPool, loanDemand: totalLoanDemand, banks: {} };
  participants.forEach((p, i) => {
    result.banks[p.id] = {
      newSavings: newSavings[i],
      newLoanDemand: newLoanDemand[i],
      withdrawalRate: withdrawalRate(p.bankType, p.savingsRate, averages.savingsRate, fx.withdrawals),
    };
  });
  return result;
}
