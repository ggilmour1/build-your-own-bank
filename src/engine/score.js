// Scoring and standings. Pure functions.
//   Score = % growth in equity + 2 points for every green quarter.
//   Surviving banks always rank above failed ones.
//   Solo goal: grow your own money (% growth in equity) faster than the computer bank of your own type,
//   with no red quarters. Same starting bank, so it comes down to who runs it better.

import { CONFIG } from './config.js';

export function growthPercent(bank) {
  return (bank.balanceSheet.equity / bank.startingEquity - 1) * 100;
}

export function scoreFor(bank) {
  return growthPercent(bank) + bank.greenQuarters * CONFIG.greenQuarterBonus;
}

export function standings(game) {
  const rows = game.banks.map((bank) => ({
    id: bank.id,
    name: bank.name,
    bankType: bank.bankType,
    isComputer: bank.isComputer,
    survived: bank.status === 'active',
    startingEquity: bank.startingEquity,
    equity: bank.balanceSheet.equity,
    growthPercent: growthPercent(bank),
    greenQuarters: bank.greenQuarters,
    redQuarters: bank.history.filter((h) => h.status === 'red').length,
    score: scoreFor(bank),
  }));
  rows.sort((a, b) => (b.survived - a.survived) || (b.score - a.score));
  rows.forEach((row, i) => { row.rank = i + 1; });
  return rows;
}

// For a one-player game: did the player meet the solo goal?
export function soloResult(game) {
  const humans = game.banks.filter((b) => !b.isComputer);
  if (humans.length !== 1) return null;
  const me = humans[0];
  const computers = game.banks.filter((b) => b.isComputer);
  const rival = computers.find((c) => c.bankType === me.bankType);
  const survived = me.status === 'active';
  const aheadOfRival = growthPercent(me) > growthPercent(rival);
  const aheadOfBoth = computers.every((c) => growthPercent(me) > growthPercent(c));
  const noRedQuarters = me.history.every((h) => h.status !== 'red');
  return {
    survived, rival: rival.name, aheadOfRival, aheadOfBoth, noRedQuarters,
    goalMet: survived && aheadOfRival && noRedQuarters,
  };
}
