// Coaching: the adviser's tips before a player decides, and the "why it happened" lines in the quarter report.
// Pure functions that read the game and the last report and return plain sentences, so they can be unit tested.

import { CONFIG } from '../engine/config.js';
import { liquidityCoverageRatio, lcrPercent } from '../engine/ratios.js';
import { getNews, newsForQuarter, newsEffects } from '../engine/news.js';
import { formatMoney, formatRate } from './format.js';

const BUFFER_LOW = 110;   // below this, the adviser suggests building the buffer up
const BUFFER_TIGHT = 125; // below this there is only a little room to lend more
const BUFFER_HIGH = 140;  // above this, the bank is holding more cash than it needs
const NEAR_AVERAGE = 0.0025; // within a quarter of a point counts as "about average"
const SMALL = 0.05;       // £m amounts smaller than this are not worth mentioning

function phase(bankReport, name) {
  return bankReport?.phases.find((p) => p.phase === name) || {};
}

function percentOf(bankType, balanceSheet) {
  return Math.round(liquidityCoverageRatio({ bankType, balanceSheet }) * 100);
}

function points(rateDifference) {
  const p = Math.abs(rateDifference) * 100;
  return `${Number.isInteger(p) ? p : p.toFixed(2).replace(/0$/, '')} point${p === 1 ? '' : 's'}`;
}

// ---------- adviser ----------

// Up to two tips for the bank about to decide: a warning first if there is one, then an idea.
// Each tip is { kind: 'warning' | 'idea', text }.
export function adviceFor(game, bank, lastReport = null) {
  const tips = [];
  const percent = lcrPercent(bank);
  const mine = lastReport?.banks[bank.id];
  const averages = lastReport?.market.averages;
  const lending = phase(mine, 'lending');
  const savers = phase(mine, 'savers');
  const margin = bank.rates.loan - bank.rates.savings;

  if (bank.lendingBlocked) {
    tips.push({ kind: 'warning', text: 'You cannot make new loans this quarter. Spare cash could go into government bonds, which earn a little more than cash. Sell them again when you can lend.' });
  } else if (percent < BUFFER_LOW) {
    tips.push({ kind: 'warning', text: `Your safety buffer is ${percent}%. To build it up, raise your loan rate a little: fewer borrowers means more cash stays in your bank. A higher savings rate also brings in cash, but it costs more.` });
  }
  if (mine && mine.profit < 0) {
    tips.push({ kind: 'warning', text: `You made a loss last quarter (${formatMoney(mine.profit)}). Your profit comes from the gap between your loan rate and your savings rate, so check that gap is big enough to pay your costs.` });
  }

  if (!bank.lendingBlocked && percent >= BUFFER_LOW && lending.lostDemand > 0.5) {
    tips.push({ kind: 'idea', text: `Last quarter ${formatMoney(lending.lostDemand)} of borrowers were turned away because you ran out of cash. Selling some bonds gives you cash to lend, and a higher savings rate brings in more savers.` });
  }
  if (!bank.lendingBlocked && percent >= BUFFER_LOW && percent < BUFFER_TIGHT) {
    const fx = newsEffects(newsForQuarter(game));
    const busy = fx.loans > 1 || fx.withdrawals > 1;
    tips.push({ kind: 'idea', text: `Your safety buffer is ${percent}%: only a little above 100%. ${busy ? 'This quarter\'s news means more cash could leave your bank, so be' : 'Be'} careful about cutting your loan rate: lending lots more could push your buffer into amber or red.` });
  }
  if (bank.bankType === 'traditional' && !bank.lendingBlocked && percent >= BUFFER_LOW
      && (!averages || bank.rates.loan <= averages.loanRate)) {
    tips.push({ kind: 'idea', text: `Traditional banks have loyal customers: they don't move for a small difference in rates. You could charge new borrowers a little more than other banks (your loan rate is ${formatRate(bank.rates.loan)}) and still keep most of them.` });
  }
  if (!bank.lendingBlocked && percent >= BUFFER_HIGH) {
    const how = bank.bankType === 'challenger'
      ? 'Lower your loan rate a little to win more borrowers, or put spare cash into bonds'
      : 'Try marketing to win more borrowers, or put spare cash into bonds';
    tips.push({ kind: 'idea', text: `Your safety buffer is ${percent}%, well above 100%. Cash only earns ${formatRate(game.bankRate)}, but new loans earn ${formatRate(bank.rates.loan)}. ${how} at ${formatRate(game.bankRate + CONFIG.giltPremium)}.` });
  }
  if (averages && savers.withdrawals > savers.newSavings + SMALL && bank.rates.savings < averages.savingsRate - NEAR_AVERAGE / 2) {
    tips.push({ kind: 'idea', text: `More savers left than joined last quarter, because your savings rate (${formatRate(bank.rates.savings)}) was below the market average (${formatRate(averages.savingsRate)}).` });
  }
  if (margin < 0.025) {
    tips.push({ kind: 'idea', text: `You charge borrowers only ${points(margin)} more than you pay savers. That gap has to pay your running costs. A wider gap means more profit from every loan.` });
  }

  const warning = tips.find((t) => t.kind === 'warning');
  const idea = tips.find((t) => t.kind === 'idea');
  const chosen = [warning, idea].filter(Boolean);
  if (chosen.length === 0) {
    chosen.push({ kind: 'idea', text: 'Your bank is in good shape. Keep your safety buffer a bit above 100%, then lend as much as you safely can. Small changes of 0.25% are the safest way to find out what works.' });
  }
  return chosen;
}

// The news for the quarter about to be played: { headline, detail, hint }.
export function newsBriefing(game) {
  const { headline, detail, hint } = getNews(newsForQuarter(game));
  return { headline, detail, hint };
}

// ---------- why it happened ----------

function rank(report, game, bankId, rateOf, higherIsBetter) {
  const active = game.banks.filter((b) => report.banks[b.id]);
  const rates = active.map((b) => rateOf(b));
  const me = rateOf(game.banks.find((b) => b.id === bankId));
  const best = higherIsBetter ? Math.max(...rates) : Math.min(...rates);
  const worst = higherIsBetter ? Math.min(...rates) : Math.max(...rates);
  if (active.length < 2 || best === worst) return 'same';
  if (me === best) return rates.filter((x) => x === best).length > 1 ? 'jointBest' : 'best';
  if (me === worst) return 'worst';
  return 'middle';
}

// A few plain sentences explaining one bank's quarter. game is the game AFTER the quarter.
export function explainQuarter(report, game, bankId) {
  const bank = game.banks.find((b) => b.id === bankId);
  const r = report.banks[bankId];
  if (!bank || !r) return [];
  const lines = [];
  const avg = report.market.averages;
  const savers = phase(r, 'savers');
  const lending = phase(r, 'lending');
  const interest = phase(r, 'interest');
  const costs = phase(r, 'costs');

  // Savers
  const savingsGap = bank.rates.savings - avg.savingsRate;
  const savingsRank = rank(report, game, bankId, (b) => b.rates.savings, true);
  const won = formatMoney(savers.newSavings);
  const left = formatMoney(savers.withdrawals);
  const nervous = newsEffects(report.news).withdrawals > 1;
  if (savingsRank === 'best' || savingsRank === 'jointBest') {
    if (savingsGap >= NEAR_AVERAGE / 2) {
      const joint = savingsRank === 'jointBest' ? 'joint best' : 'best';
      lines.push(`Savers: your savings rate (${formatRate(bank.rates.savings)}) was the ${joint} in the market, so you won ${savingsRank === 'jointBest' ? 'a big' : 'the biggest'} share of new savers (${won}). ${left} of savings left${nervous ? ', more than usual because of the news' : ', as usual'}.`);
    } else {
      lines.push(`Savers: your savings rate was about the market average, so you won ${won} of new savers and ${left} left${nervous ? ' (more than usual because of the news)' : ''}.`);
    }
  } else if (savingsGap <= -NEAR_AVERAGE / 2) {
    lines.push(`Savers: your savings rate (${formatRate(bank.rates.savings)}) was below the market average (${formatRate(avg.savingsRate)}), so you won only ${won} of new savers and extra savers left (${left} in all).`);
  } else {
    lines.push(`Savers: your savings rate was about the market average, so you won ${won} of new savers and ${left} left${nervous ? ' (more than usual because of the news)' : ''}.`);
  }

  // Borrowers
  if (lending.blocked) {
    lines.push('Borrowers: the regulator stopped you making new loans, because your safety buffer was red.');
  } else if (lending.lostDemand > SMALL) {
    lines.push(`Borrowers: ${formatMoney(lending.loanDemand)} of borrowers wanted loans from you, but you only had cash for ${formatMoney(lending.newLoans)}. ${formatMoney(lending.lostDemand)} were turned away.`);
  } else {
    const loanGap = bank.rates.loan - avg.loanRate;
    if (loanGap <= -NEAR_AVERAGE / 2) {
      lines.push(`Borrowers: your loan rate (${formatRate(bank.rates.loan)}) was below the market average (${formatRate(avg.loanRate)}), so lots of borrowers came to you. You lent ${formatMoney(lending.newLoans)}.`);
    } else if (loanGap >= NEAR_AVERAGE / 2) {
      lines.push(`Borrowers: your loan rate (${formatRate(bank.rates.loan)}) was above the market average (${formatRate(avg.loanRate)}), so most borrowers went elsewhere. You lent ${formatMoney(lending.newLoans)}.`);
    } else {
      lines.push(`Borrowers: your loan rate was about the market average. You lent ${formatMoney(lending.newLoans)}.`);
    }
  }

  // Profit
  const extras = [];
  if (costs.marketing > 0) extras.push(`marketing ${formatMoney(costs.marketing)}`);
  if (r.fine > 0) extras.push(`a fine of ${formatMoney(r.fine)}`);
  const previous = bank.history.length >= 2 ? bank.history.at(-2) : null;
  let profitLine = `Profit: you earned ${formatMoney(interest.netInterest)} more interest than you paid savers, then running costs took ${formatMoney(costs.runningCosts)}${extras.length ? `, plus ${extras.join(' and ')}` : ''}. That leaves ${formatMoney(r.profit)}.`;
  if (previous) {
    const change = r.profit - previous.profit;
    if (Math.abs(change) >= SMALL) profitLine += ` That is ${formatMoney(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than last quarter.`;
  }
  lines.push(profitLine);

  // Safety buffer
  if (!r.failed) {
    const before = percentOf(bank.bankType, r.opening);
    const after = r.lcrPercent;
    const netSavers = savers.newSavings - savers.withdrawals;
    if (after <= before - 5) {
      const reason = netSavers < -SMALL
        ? 'more savers left than joined'
        : 'you lent out more cash than savers brought in';
      lines.push(`Safety buffer: it fell from ${before}% to ${after}%, because ${reason}.`);
    } else if (after >= before + 5) {
      lines.push(`Safety buffer: it rose from ${before}% to ${after}%, because savers brought in more cash than you lent out.`);
    } else {
      lines.push(`Safety buffer: it stayed about the same (${after}%).`);
    }
  }
  return lines;
}
