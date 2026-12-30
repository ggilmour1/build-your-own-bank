import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { createGame } from '../../src/engine/state.js';
import { resolveQuarter } from '../../src/engine/quarter.js';
import { startSession, showBank, collectDecision, continueAfterReport } from '../../src/ui/modes/hotseat.js';
import { SAVE_KEY, saveSession, loadSession, clearSave, describeSave } from '../../src/ui/save.js';
import { growthSeries, bufferHistory, gameSummary, tipsFor } from '../../src/ui/history.js';

// A stand-in for the browser's localStorage.
class FakeStorage {
  constructor() { this.items = new Map(); }
  getItem(key) { return this.items.has(key) ? this.items.get(key) : null; }
  setItem(key, value) { this.items.set(key, String(value)); }
  removeItem(key) { this.items.delete(key); }
}

class BrokenStorage {
  getItem() { throw new Error('blocked'); }
  setItem() { throw new Error('full'); }
  removeItem() { throw new Error('blocked'); }
}

const players = (...types) => types.map((bankType, i) => ({ name: `P${i + 1}`, bankType }));

function playWholeGame(decide = () => ({}), bankType = 'traditional') {
  let game = createGame({ players: players(bankType), seed: 'history' });
  while (game.phase !== 'finished') game = resolveQuarter(game, { p1: decide(game.quarter) }).game;
  return game;
}

describe('save and resume', () => {
  test('a saved game comes back exactly as it was', () => {
    const storage = new FakeStorage();
    let s = startSession(createGame({ players: players('challenger') }));
    s = continueAfterReport(collectDecision(s, { savingsRate: 0.045 }));
    assert.equal(saveSession(storage, s, 1234), true);
    const back = loadSession(storage);
    assert.deepEqual(back.game, s.game);
    assert.equal(back.screen, 'decide');
    assert.equal(back.savedAt, 1234);
  });

  test('a resumed game carries on to the same result as one never stopped', () => {
    const storage = new FakeStorage();
    let s = startSession(createGame({ players: players('traditional'), seed: 'resume' }));
    let control = s;
    for (let q = 0; q < 6; q++) {
      s = continueAfterReport(collectDecision(s, { loanRate: 0.07 }));
      control = continueAfterReport(collectDecision(control, { loanRate: 0.07 }));
      saveSession(storage, s);
      s = loadSession(storage);
    }
    assert.deepEqual(s.game, control.game);
  });

  test('with two or more players, resuming never opens straight onto someone\'s bank', () => {
    const storage = new FakeStorage();
    let s = showBank(startSession(createGame({ players: players('traditional', 'challenger') })));
    assert.equal(s.screen, 'decide');
    saveSession(storage, s);
    const back = loadSession(storage);
    assert.equal(back.screen, 'pass');
    assert.equal(back.current, 'p1');
  });

  test('decisions already made this quarter are kept when the game is resumed', () => {
    const storage = new FakeStorage();
    let s = collectDecision(showBank(startSession(createGame({ players: players('traditional', 'challenger') }))), { savingsRate: 0.05 });
    saveSession(storage, s);
    const back = loadSession(storage);
    assert.equal(back.current, 'p2');
    assert.deepEqual(back.decisions, { p1: { savingsRate: 0.05 } });
  });

  test('a finished game clears the save', () => {
    const storage = new FakeStorage();
    let s = startSession(createGame({ players: players('traditional') }));
    saveSession(storage, s);
    for (let q = 0; q < 12; q++) s = continueAfterReport(collectDecision(s, {}));
    assert.equal(s.screen, 'end');
    saveSession(storage, s);
    assert.equal(storage.getItem(SAVE_KEY), null);
    assert.equal(loadSession(storage), null);
  });

  test('a damaged or old save is ignored and removed', () => {
    const storage = new FakeStorage();
    storage.setItem(SAVE_KEY, '{not json');
    assert.equal(loadSession(storage), null);
    assert.equal(storage.getItem(SAVE_KEY), null);
    storage.setItem(SAVE_KEY, JSON.stringify({ saveVersion: 99, session: {} }));
    assert.equal(loadSession(storage), null);
    assert.equal(storage.getItem(SAVE_KEY), null);
  });

  test('no storage, or blocked storage, never breaks the game', () => {
    const s = startSession(createGame({ players: players('traditional') }));
    assert.equal(saveSession(null, s), false);
    assert.equal(loadSession(null), null);
    assert.equal(saveSession(new BrokenStorage(), s), false);
    assert.equal(loadSession(new BrokenStorage()), null);
    clearSave(new BrokenStorage());
  });

  test('the saved game is described in plain words', () => {
    const s = startSession(createGame({ players: [{ name: 'Alva Savings', bankType: 'traditional' }, { name: 'Zoom Money', bankType: 'challenger' }] }));
    assert.equal(describeSave(s), 'Alva Savings, Zoom Money: quarter 1 of 12');
  });
});

describe('end-of-game history', () => {
  const game = playWholeGame();
  const me = game.banks[0];

  test('growth starts at 0% and has one point per quarter after that', () => {
    const series = growthSeries(me);
    assert.equal(series.length, 13);
    assert.deepEqual(series[0], { quarter: 0, growthPercent: 0 });
    const last = series.at(-1);
    assert.ok(Math.abs(last.growthPercent - (me.balanceSheet.equity / me.startingEquity - 1) * 100) < 1e-9);
  });

  test('buffer history has the colour and % for every quarter', () => {
    const history = bufferHistory(me);
    assert.equal(history.length, 12);
    for (const h of history) {
      assert.ok(['green', 'amber', 'red'].includes(h.status));
      assert.ok(Number.isInteger(h.percent));
    }
  });

  test('the summary adds up', () => {
    const s = gameSummary(me);
    assert.equal(s.green + s.amber + s.red, 12);
    assert.equal(s.green, me.greenQuarters);
    const fines = me.history.reduce((sum, h) => sum + h.fine, 0);
    assert.ok(Math.abs(s.finesPaid - fines) < 1e-9);
    assert.equal(s.lowestBuffer.percent, Math.min(...me.history.map((h) => h.lcrPercent)));
  });

  test('tips: at most three, and a green-every-quarter bank is praised', () => {
    assert.ok(tipsFor(me).length <= 3);
    const careful = playWholeGame(() => ({ loanRate: 0.15 }));
    assert.equal(gameSummary(careful.banks[0]).green, 12);
    assert.ok(tipsFor(careful.banks[0]).some((t) => t.includes('Green every quarter')));
  });

  test('a bank that went red is told how to stay out of the red', () => {
    const risky = playWholeGame(() => ({ loanRate: 0.02 }), 'challenger'); // lends every penny of cash
    const s = gameSummary(risky.banks[0]);
    assert.ok(s.red > 0 || s.failed);
    assert.ok(tipsFor(risky.banks[0]).some((t) => /red|failed/.test(t)));
  });
});
