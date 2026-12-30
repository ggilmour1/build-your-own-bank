// Turns a bank's quarter-by-quarter history into what the end screen shows.
// Pure functions, so they can be unit tested without a screen.

import { formatMoney } from './format.js';

// Growth in own money (%) at the start (quarter 0) and after each quarter played.
export function growthSeries(bank) {
  return [
    { quarter: 0, growthPercent: 0 },
    ...bank.history.map((h) => ({
      quarter: h.quarter,
      growthPercent: (h.balanceSheet.equity / bank.startingEquity - 1) * 100,
    })),
  ];
}

// Safety buffer colour and % at the end of each quarter played.
export function bufferHistory(bank) {
  return bank.history.map((h) => ({ quarter: h.quarter, status: h.status, percent: h.lcrPercent }));
}

export function gameSummary(bank) {
  const history = bank.history;
  const count = (status) => history.filter((h) => h.status === status).length;
  const lowest = history.reduce((min, h) => (!min || h.lcrPercent < min.lcrPercent ? h : min), null);
  const best = history.reduce((top, h) => (!top || h.profit > top.profit ? h : top), null);
  return {
    quartersPlayed: history.length,
    green: count('green'),
    amber: count('amber'),
    red: count('red'),
    finesPaid: history.reduce((sum, h) => sum + h.fine, 0),
    lowestBuffer: lowest && { quarter: lowest.quarter, percent: lowest.lcrPercent },
    bestQuarter: best && { quarter: best.quarter, profit: best.profit },
    failed: history.some((h) => h.failed),
  };
}

// Up to three short "what went well / what to try next" messages for a player's bank.
export function tipsFor(bank) {
  const s = gameSummary(bank);
  const tips = [];
  if (s.quartersPlayed === 0) return tips;

  if (s.failed) {
    tips.push('Your bank failed because it ran out of cash. Next time, keep more cash and bonds, and lend less when your safety buffer is low.');
  } else if (s.red > 0) {
    tips.push(`Your safety buffer went red in ${s.red} quarter${s.red === 1 ? '' : 's'}. Lending less, or paying savers a little more to bring cash in, keeps you out of the red.`);
  } else if (s.green === s.quartersPlayed) {
    tips.push('Green every quarter: a safe, well-run bank!');
  }

  if (s.finesPaid > 0) {
    tips.push(`Fines cost you ${formatMoney(s.finesPaid)} of your own money. Your lowest safety buffer was ${s.lowestBuffer.percent}% in quarter ${s.lowestBuffer.quarter}.`);
  } else if (!s.failed && s.amber > 0) {
    tips.push(`You were amber in ${s.amber} quarter${s.amber === 1 ? '' : 's'} but never fined. Your lowest safety buffer was ${s.lowestBuffer.percent}% in quarter ${s.lowestBuffer.quarter}.`);
  }

  if (s.bestQuarter && s.bestQuarter.profit > 0) {
    tips.push(`Your best quarter was quarter ${s.bestQuarter.quarter}, with ${formatMoney(s.bestQuarter.profit)} of profit.`);
  }
  return tips.slice(0, 3);
}
