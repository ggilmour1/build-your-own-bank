import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { createGame } from '../../src/engine/state.js';
import { resolveQuarter } from '../../src/engine/quarter.js';
import { standings, soloResult, growthPercent, scoreFor } from '../../src/engine/score.js';
import { startSession, showBank, collectDecision, continueAfterReport, currentBank } from '../../src/ui/modes/hotseat.js';
import { formatMoney, formatMoneyExact, formatChange, formatRate, formatPercent } from '../../src/ui/format.js';

const players = (...types) => types.map((bankType, i) => ({ name: `P${i + 1}`, bankType }));

describe('hot-seat turns', () => {
  test('with two players: pass, decide, pass, decide, then the report', () => {
    let s = startSession(createGame({ players: players('traditional', 'challenger') }));
    assert.equal(s.screen, 'pass');
    assert.equal(currentBank(s).id, 'p1');
    s = showBank(s);
    assert.equal(s.screen, 'decide');
    s = collectDecision(s, { savingsRate: 0.04 });
    assert.equal(s.screen, 'pass');
    assert.equal(currentBank(s).id, 'p2');
    assert.equal(s.game.quarter, 1, 'nothing is played until everyone has chosen');
    s = collectDecision(showBank(s), {});
    assert.equal(s.screen, 'report');
    assert.equal(s.game.quarter, 2);
    assert.equal(s.lastReport.quarter, 1);
  });

  test("each player's decision reaches the engine", () => {
    let s = startSession(createGame({ players: players('traditional', 'challenger'), seed: 'same' }));
    s = collectDecision(showBank(s), { savingsRate: 0.05, marketing: 0.25 });
    s = collectDecision(showBank(s), { loanRate: 0.09 });
    const direct = resolveQuarter(createGame({ players: players('traditional', 'challenger'), seed: 'same' }),
      { p1: { savingsRate: 0.05, marketing: 0.25 }, p2: { loanRate: 0.09 } });
    assert.deepEqual(s.game.banks, direct.game.banks);
  });

  test('a solo player skips the pass screen', () => {
    const s = startSession(createGame({ players: players('challenger') }));
    assert.equal(s.screen, 'decide');
    assert.equal(collectDecision(s, {}).screen, 'report');
  });

  test('after 12 quarters the game ends', () => {
    let s = startSession(createGame({ players: players('traditional') }));
    for (let q = 0; q < 12; q++) {
      s = collectDecision(s, {});
      s = continueAfterReport(s);
    }
    assert.equal(s.screen, 'end');
  });

  test('screens cannot be skipped', () => {
    const s = startSession(createGame({ players: players('traditional', 'challenger') }));
    assert.throws(() => collectDecision(s, {}), /decision screen/);
    assert.throws(() => continueAfterReport(s), /report screen/);
  });

  test('a player whose bank has failed is skipped', () => {
    const game = createGame({ players: players('traditional', 'challenger', 'traditional') });
    game.banks[1].status = 'failed';
    let s = startSession(game);
    assert.deepEqual(s.queue, ['p1', 'p3']);
  });

  test('if every player has failed, the game ends', () => {
    const game = createGame({ players: players('traditional') });
    game.banks[0].status = 'failed';
    assert.equal(startSession(game).screen, 'end');
  });
});

describe('scoring', () => {
  test('score is growth in own money plus 2 points per green quarter', () => {
    const game = createGame({ players: players('traditional') });
    const bank = game.banks[0];
    bank.balanceSheet.equity = 13;
    bank.greenQuarters = 5;
    assert.ok(Math.abs(growthPercent(bank) - 30) < 1e-9);
    assert.ok(Math.abs(scoreFor(bank) - 40) < 1e-9);
  });

  test('surviving banks rank above failed ones, then by score', () => {
    const game = createGame({ players: players('traditional', 'challenger', 'traditional') });
    game.banks[0].balanceSheet.equity = 11; // +10%
    game.banks[1].balanceSheet.equity = 9;  // +50%, but failed
    game.banks[1].status = 'failed';
    game.banks[2].balanceSheet.equity = 12; // +20%
    assert.deepEqual(standings(game).map((r) => r.id), ['p3', 'p1', 'p2']);
  });

  test('solo goal: ahead of the computer bank of your own type, with no red quarters', () => {
    let game = createGame({ players: players('traditional') });
    while (game.phase !== 'finished') game = resolveQuarter(game, { p1: { loanRate: 0.15 } }).game;
    const result = soloResult(game);
    assert.equal(typeof result.goalMet, 'boolean');
    assert.equal(result.goalMet, result.survived && result.aheadOfRival && result.noRedQuarters);
    assert.equal(result.rival, 'High Street Bank');
    assert.equal(soloResult(createGame({ players: players('challenger') })).rival, 'Zoom Bank');
    assert.equal(soloResult(createGame({ players: players('traditional', 'challenger') })), null);
  });
});

describe('formatting money and rates', () => {
  test('money shows as £ millions to one decimal place', () => {
    assert.equal(formatMoney(8), '£8.0m');
    assert.equal(formatMoney(12.345), '£12.3m');
    assert.equal(formatMoney(-0.5), '−£0.5m');
    assert.equal(formatMoney(-0.01), '£0.0m');
  });

  test('changes show a plus or minus sign', () => {
    assert.equal(formatChange(0.34), '+£0.3m');
    assert.equal(formatChange(-2), '−£2.0m');
    assert.equal(formatChange(0.001), '£0.0m');
  });

  test('amounts players choose keep their exact value', () => {
    assert.equal(formatMoneyExact(0.25), '£0.25m');
    assert.equal(formatMoneyExact(0.1), '£0.1m');
    assert.equal(formatMoneyExact(0.5), '£0.5m');
  });

  test('rates show as percentages to two decimal places', () => {
    assert.equal(formatRate(0.0325), '3.25%');
    assert.equal(formatRate(0.065), '6.50%');
  });

  test('growth shows as a whole percentage with a proper minus sign', () => {
    assert.equal(formatPercent(56.4), '56%');
    assert.equal(formatPercent(-11.2), '−11%');
  });
});
