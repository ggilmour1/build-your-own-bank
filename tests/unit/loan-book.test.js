import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { createGame } from '../../src/engine/state.js';
import { resolveQuarter } from '../../src/engine/quarter.js';
import { soloResult } from '../../src/engine/score.js';
import { liquidityCoverageRatio } from '../../src/engine/ratios.js';

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg ?? `${a} is not ${b}`);
const phaseOf = (report, id, phase) => report.banks[id].phases.find((p) => p.phase === phase);

function solo(bankType, seed = 'loan-book') {
  return createGame({ players: [{ name: 'Ava', bankType }], seed });
}

function playSolo(bankType, seed, decide) {
  let game = solo(bankType, seed);
  while (game.phase !== 'finished') {
    const me = game.banks[0];
    game = resolveQuarter(game, me.status === 'active' ? { p1: decide(me) } : {}).game;
  }
  return game;
}

describe('loans keep the rate they were made at', () => {
  test('every bank starts with its loan book earning its starting loan rate', () => {
    const game = createGame({ players: [{ bankType: 'traditional' }], seed: 'start' });
    for (const bank of game.banks) assert.equal(bank.loanBookRate, bank.rates.loan);
  });

  test('raising the loan rate does not change the interest on loans already made', () => {
    const plain = phaseOf(resolveQuarter(solo('traditional'), {}).report, 'p1', 'interest');
    const raised = phaseOf(resolveQuarter(solo('traditional'), { p1: { loanRate: 0.15 } }).report, 'p1', 'interest');
    near(raised.interestIn, plain.interestIn);
    near(raised.loanBookRate, 0.065);
  });

  test('new loans join the loan book at the new rate, so its average rate moves', () => {
    const { game, report } = resolveQuarter(solo('traditional'), { p1: { loanRate: 0.08 } });
    const lending = phaseOf(report, 'p1', 'lending');
    const before = phaseOf(report, 'p1', 'repayments').balanceSheet.loans;
    const expected = (before * 0.065 + lending.newLoans * 0.08) / (before + lending.newLoans);
    assert.ok(lending.newLoans > 0);
    near(game.banks[0].loanBookRate, expected);
    assert.ok(game.banks[0].loanBookRate > 0.065 && game.banks[0].loanBookRate < 0.08);
  });

  test('repayments do not change the average rate', () => {
    const start = solo('traditional');
    start.banks[0].lendingBlocked = true; // no new loans, only repayments
    const { game } = resolveQuarter(start, { p1: { loanRate: 0.12 } });
    near(game.banks[0].loanBookRate, 0.065);
  });

  test('a game saved before this rule still plays, starting from the current loan rate', () => {
    const old = solo('challenger');
    for (const bank of old.banks) delete bank.loanBookRate;
    const { game } = resolveQuarter(old, {});
    for (const bank of game.banks) assert.ok(Number.isFinite(bank.loanBookRate));
  });
});

describe('solo balance', () => {
  test('charging the maximum loan rate never meets the solo goal', () => {
    for (const type of ['traditional', 'challenger']) {
      for (let i = 0; i < 20; i++) {
        const result = soloResult(playSolo(type, `max-${i}`, () => ({ loanRate: 0.15 })));
        assert.equal(result.goalMet, false, `${type} game ${i}`);
      }
    }
  });

  test('a challenger that keeps its safety buffer healthy beats Zoom Bank in at least a third of games', () => {
    let wins = 0;
    for (let i = 0; i < 60; i++) {
      const game = playSolo('challenger', `careful-${i}`, (me) => {
        const buffer = liquidityCoverageRatio(me);
        let loanRate = me.rates.loan;
        if (buffer < 1.3) loanRate += 0.0025;
        else if (buffer > 1.55) loanRate -= 0.0025;
        return { loanRate };
      });
      if (soloResult(game).goalMet) wins++;
    }
    assert.ok(wins >= 20, `only ${wins} wins in 60`);
  });

  test('a traditional bank that charges a little more than High Street Bank usually beats it', () => {
    let wins = 0;
    for (let i = 0; i < 40; i++) {
      if (soloResult(playSolo('traditional', `loyal-${i}`, () => ({ loanRate: 0.075 }))).goalMet) wins++;
    }
    assert.ok(wins >= 20, `only ${wins} wins in 40`);
  });

  test('leaving everything alone rarely meets the solo goal', () => {
    for (const type of ['traditional', 'challenger']) {
      let wins = 0;
      for (let i = 0; i < 40; i++) if (soloResult(playSolo(type, `lazy-${i}`, () => ({}))).goalMet) wins++;
      assert.ok(wins <= 8, `${type}: ${wins} wins in 40 without changing anything`);
    }
  });
});
