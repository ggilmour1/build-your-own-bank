// One quarter of the game: nextGame = resolveQuarter(game, decisions).report holds what happened.
// Pure: the game passed in is never changed; a new game is returned.
// Money in £ millions; rates are annual fractions, applied as rate ÷ 4 each quarter.
//
// decisions: { [bankId]: { savingsRate, loanRate, giltTrade, marketing } }
//   giltTrade: £m of gilts to buy (positive) or sell (negative).
// Computer banks need no decisions: they keep their rates, trade no gilts and spend nothing on marketing.
//
// Each quarter's market news (news.js) changes the pools of savers and borrowers and how they behave.
//
// Phases, in order. Every phase keeps the balance sheet balanced, and the engine checks it after each one:
//   1. decisions    rates set, gilts bought or sold (cash <-> gilts)
//   2. savers       existing savers withdraw, new savers deposit (cash <-> deposits)
//   3. repayments   borrowers repay part of their loans (loans -> cash)
//   4. lending      new loans, only as far as the bank has cash (cash -> loans);
//                   computer banks also keep their safety buffer above a floor
//   5. interest     interest earned and paid on the opening balances (cash <-> equity).
//                   Loans keep the rate they were made at: a bank's loan rate only applies to NEW loans,
//                   and its loan book earns the average rate of the loans in it (bank.loanBookRate).
//   6. costs        running costs and marketing (cash -> equity)
//   7. emergency    borrow if cash is below zero, repay if there is spare cash
//   8. regulator    safety buffer checked, any fine paid, emergency settled again

import { CONFIG, computerLendingFloor } from './config.js';
import { getBankType } from './bankTypes.js';
import { resolveMarket, savingsPoolFor, totalReach } from './market.js';
import { regulatorCheck, liquidAssets, stressOutflow } from './ratios.js';
import { isBalanced } from './state.js';
import { newsForQuarter, newsEffects } from './news.js';

const QUARTER = 0.25;

export const PHASES = Object.freeze([
  'decisions', 'savers', 'repayments', 'lending', 'interest', 'costs', 'emergency', 'regulator',
]);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function snapToStep(value, step) {
  return Math.round(value / step) * step;
}

// Turn whatever the UI sends into a legal decision. Missing values keep the bank's current choice.
export function normaliseDecision(bank, decision = {}) {
  const { rateStep, savingsRate, loanRate, giltStep, marketingLevels } = CONFIG.decisions;
  const pick = (v, fallback) => (Number.isFinite(v) ? v : fallback);
  const marketing = pick(decision.marketing, 0);
  return {
    savingsRate: clamp(snapToStep(pick(decision.savingsRate, bank.rates.savings), rateStep), savingsRate.min, savingsRate.max),
    loanRate: clamp(snapToStep(pick(decision.loanRate, bank.rates.loan), rateStep), loanRate.min, loanRate.max),
    giltTrade: snapToStep(pick(decision.giltTrade, 0), giltStep),
    // the highest marketing level that does not exceed what was asked for
    marketing: marketingLevels.filter((level) => level <= marketing + 1e-9).at(-1) ?? 0,
  };
}

function settleEmergency(bs) {
  if (bs.reserves < 0) {
    const borrow = -bs.reserves;
    bs.emergencyBorrowing += borrow;
    bs.reserves = 0;
    return { borrowed: borrow, repaid: 0 };
  }
  const repay = Math.min(bs.reserves, bs.emergencyBorrowing);
  bs.emergencyBorrowing -= repay;
  bs.reserves -= repay;
  return { borrowed: 0, repaid: repay };
}

function checkBalanced(bank, phase, quarter) {
  if (!isBalanced(bank.balanceSheet)) {
    throw new Error(`Balance sheet of ${bank.name} does not balance after "${phase}" in quarter ${quarter}`);
  }
}

export function resolveQuarter(game, decisions = {}) {
  if (game.phase === 'finished') throw new Error('The game has finished');

  const next = clone(game);
  const quarter = next.quarter;
  const bankRate = next.bankRate;
  const active = next.banks.filter((b) => b.status === 'active');

  const news = newsForQuarter(next, quarter);
  const effects = newsEffects(news);
  const report = { quarter, bankRate, news, market: null, banks: {} };
  const record = (bank, phase, details = {}) => {
    checkBalanced(bank, phase, quarter);
    report.banks[bank.id].phases.push({ phase, balanceSheet: { ...bank.balanceSheet }, ...details });
  };

  // ---- 1. decisions ----
  const chosen = {};
  for (const bank of active) {
    const opening = { ...bank.balanceSheet };
    report.banks[bank.id] = { opening, phases: [] };
    const d = bank.isComputer
      ? { savingsRate: bank.rates.savings, loanRate: bank.rates.loan, giltTrade: 0, marketing: 0 }
      : normaliseDecision(bank, decisions[bank.id]);

    if (!Number.isFinite(bank.loanBookRate)) bank.loanBookRate = bank.rates.loan; // games saved before this rule
    bank.rates = { savings: d.savingsRate, loan: d.loanRate };
    const bs = bank.balanceSheet;
    // Buy only with cash the bank has; sell only gilts it holds.
    const trade = d.giltTrade >= 0 ? Math.min(d.giltTrade, Math.max(0, bs.reserves)) : -Math.min(-d.giltTrade, bs.gilts);
    bs.gilts += trade;
    bs.reserves -= trade;
    chosen[bank.id] = { ...d, giltTrade: trade };
    record(bank, 'decisions', { giltTrade: trade });
  }

  // ---- market ----
  const savingsPool = savingsPoolFor(totalReach(active)) * effects.savings + (next.pendingSavings || 0);
  next.pendingSavings = 0;
  const market = resolveMarket(
    active.map((b) => ({
      id: b.id,
      bankType: b.bankType,
      savingsRate: b.rates.savings,
      loanRate: b.rates.loan,
      marketing: chosen[b.id].marketing,
      canLend: !b.lendingBlocked,
    })),
    { savingsPool, effects },
  );
  report.market = { averages: market.averages, savingsPool, loanDemand: market.loanDemand };

  for (const bank of active) {
    const bs = bank.balanceSheet;
    const type = getBankType(bank.bankType);
    const opening = report.banks[bank.id].opening;
    const offer = market.banks[bank.id];

    // ---- 2. savers ----
    const withdrawals = opening.deposits * offer.withdrawalRate;
    bs.deposits += offer.newSavings - withdrawals;
    bs.reserves += offer.newSavings - withdrawals;
    record(bank, 'savers', { newSavings: offer.newSavings, withdrawals });

    // ---- 3. repayments ----
    const repayments = bs.loans * CONFIG.loanRepaymentRate;
    bs.loans -= repayments;
    bs.reserves += repayments;
    record(bank, 'repayments', { repayments });

    // ---- 4. lending ----
    const demand = bank.lendingBlocked ? 0 : offer.newLoanDemand;
    let lendable = Math.max(0, bs.reserves);
    if (bank.isComputer) {
      // Computer banks stop lending before their safety buffer falls below the floor.
      const spare = liquidAssets(bs) - computerLendingFloor(bank.bankType) * stressOutflow(bank);
      lendable = Math.min(lendable, Math.max(0, spare));
    }
    const newLoans = Math.min(demand, lendable);
    // The loan book earned its old rate this quarter; new loans join it at today's rate from next quarter.
    const loanBookRate = bank.loanBookRate;
    if (bs.loans + newLoans > 0) {
      bank.loanBookRate = (bs.loans * loanBookRate + newLoans * bank.rates.loan) / (bs.loans + newLoans);
    }
    bs.loans += newLoans;
    bs.reserves -= newLoans;
    record(bank, 'lending', { loanDemand: demand, newLoans, lostDemand: demand - newLoans, blocked: bank.lendingBlocked });

    // ---- 5. interest (on the opening balances) ----
    const interestIn =
      opening.loans * loanBookRate * QUARTER +
      Math.max(0, opening.reserves) * bankRate * QUARTER +
      opening.gilts * (bankRate + CONFIG.giltPremium) * QUARTER;
    const interestOut =
      opening.deposits * bank.rates.savings * QUARTER +
      opening.emergencyBorrowing * (bankRate + CONFIG.emergencyPremium) * QUARTER;
    const netInterest = interestIn - interestOut;
    bs.reserves += netInterest;
    bs.equity += netInterest;
    record(bank, 'interest', { interestIn, interestOut, netInterest, loanBookRate });

    // ---- 6. costs ----
    const runningCosts = type.costs.fixedPerQuarter + opening.loans * type.costs.loanServicingAnnual * QUARTER;
    const marketing = chosen[bank.id].marketing;
    bs.reserves -= runningCosts + marketing;
    bs.equity -= runningCosts + marketing;
    record(bank, 'costs', { runningCosts, marketing });

    // ---- 7. emergency ----
    record(bank, 'emergency', settleEmergency(bs));

    // ---- 8. regulator ----
    const check = regulatorCheck(bank);
    bs.reserves -= check.fine;
    bs.equity -= check.fine;
    const afterFine = settleEmergency(bs);
    record(bank, 'regulator', { ...check, emergencyAfterFine: afterFine });

    // ---- bookkeeping ----
    const profit = netInterest - runningCosts - marketing - check.fine;
    bank.amberStreak = check.amberStreak;
    bank.lendingBlocked = check.lendingBlockedNextQuarter;
    if (check.countsAsGreenQuarter) bank.greenQuarters += 1;

    const failed = bs.equity < 0 || bs.emergencyBorrowing > bs.equity;
    if (failed) {
      bank.status = 'failed';
      next.pendingSavings += Math.max(0, bs.deposits); // its savers look for new banks next quarter
    }

    const summary = {
      quarter,
      profit,
      news,
      status: check.status,
      lcrPercent: check.percent,
      fine: check.fine,
      failed,
      balanceSheet: { ...bs },
    };
    bank.history.push(summary);
    Object.assign(report.banks[bank.id], summary, { closing: { ...bs } });
  }

  next.quarter += 1;
  if (next.quarter > next.totalQuarters || next.banks.every((b) => b.status !== 'active')) {
    next.phase = 'finished';
  }
  return { game: next, report };
}
