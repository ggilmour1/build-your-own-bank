import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../../src/engine/config.js';
import { BANK_TYPES, BANK_TYPE_IDS, getBankType } from '../../src/engine/bankTypes.js';
import { createGame, createBank, isBalanced, totalAssets } from '../../src/engine/state.js';
import { lcrPercent } from '../../src/engine/ratios.js';
import { createRng, restoreRng } from '../../src/engine/rng.js';

describe('bank types', () => {
  test('there are exactly two types in v0.1: traditional and challenger', () => {
    assert.deepEqual([...BANK_TYPE_IDS].sort(), ['challenger', 'traditional']);
  });

  for (const id of ['traditional', 'challenger']) {
    test(`${id} starting balance sheet balances`, () => {
      assert.ok(isBalanced(BANK_TYPES[id].start));
    });
  }

  test('traditional bank is £100m, challenger is £50m', () => {
    assert.equal(totalAssets(BANK_TYPES.traditional.start), 100);
    assert.equal(totalAssets(BANK_TYPES.challenger.start), 50);
  });

  test('an unknown bank type is refused with a helpful message', () => {
    assert.throws(() => getBankType('crypto'), /Unknown bank type "crypto"/);
  });

  test('config and bank types cannot be changed by accident', () => {
    assert.throws(() => { CONFIG.bankRate = 0.1; }, TypeError);
    assert.throws(() => { BANK_TYPES.traditional.start.reserves = 999; }, TypeError);
  });
});

describe('new game', () => {
  const game = createGame({
    players: [
      { name: 'Ava', bankType: 'traditional' },
      { name: 'Ben', bankType: 'challenger' },
    ],
    seed: 'test',
  });
  const [traditional, challenger] = game.banks;

  test('every bank starts balanced', () => {
    for (const bank of game.banks) assert.ok(isBalanced(bank.balanceSheet), bank.name);
  });

  test('traditional bank starts with a safety buffer of 167%', () => {
    assert.equal(lcrPercent(traditional), 167);
  });

  test('challenger bank starts with a safety buffer of 121%', () => {
    assert.equal(lcrPercent(challenger), 121);
  });

  test('game starts at quarter 1 of 12 with Bank Rate 4%', () => {
    assert.equal(game.quarter, 1);
    assert.equal(game.totalQuarters, 12);
    assert.equal(game.bankRate, 0.04);
  });

  test('banks get their own copy of the starting balance sheet', () => {
    traditional.balanceSheet.reserves -= 1;
    assert.equal(BANK_TYPES.traditional.start.reserves, 8);
    traditional.balanceSheet.reserves += 1;
  });

  test('players start on their bank type\'s default rates', () => {
    assert.deepEqual(traditional.rates, { savings: 0.03, loan: 0.065 });
    assert.deepEqual(challenger.rates, { savings: 0.035, loan: 0.07 });
  });

  test('a blank name becomes "Player N\'s bank"', () => {
    const g = createGame({ players: [{ name: '  ', bankType: 'traditional' }, { bankType: 'challenger' }] });
    assert.equal(g.banks[0].name, "Player 1's bank");
    assert.equal(g.banks[1].name, "Player 2's bank");
  });
});

describe('players', () => {
  test('solo play adds two computer banks, one of each type', () => {
    const g = createGame({ players: [{ name: 'Solo', bankType: 'challenger' }] });
    assert.equal(g.banks.length, 3);
    const cpu = g.banks.filter((b) => b.isComputer);
    assert.deepEqual(cpu.map((b) => b.bankType).sort(), ['challenger', 'traditional']);
    for (const bank of g.banks) assert.ok(isBalanced(bank.balanceSheet));
  });

  test('four players get four banks and no computer banks', () => {
    const g = createGame({
      players: [
        { bankType: 'traditional' }, { bankType: 'challenger' },
        { bankType: 'traditional' }, { bankType: 'challenger' },
      ],
    });
    assert.equal(g.banks.length, 4);
    assert.ok(g.banks.every((b) => !b.isComputer));
  });

  test('0 or 5 players are refused', () => {
    assert.throws(() => createGame({ players: [] }), /1 to 4 players/);
    const five = Array.from({ length: 5 }, () => ({ bankType: 'traditional' }));
    assert.throws(() => createGame({ players: five }), /1 to 4 players/);
  });

  test('an unknown bank type is refused when creating a bank', () => {
    assert.throws(() => createBank({ id: 'x', name: 'X', bankType: 'mystery' }), /Unknown bank type/);
  });
});

describe('seeded random numbers', () => {
  test('the same seed gives the same sequence', () => {
    const a = createRng('class-3B');
    const b = createRng('class-3B');
    for (let i = 0; i < 20; i++) assert.equal(a.next(), b.next());
  });

  test('different seeds give different sequences', () => {
    assert.notEqual(createRng(1).next(), createRng(2).next());
  });

  test('numbers stay between 0 and 1, and int() stays in range', () => {
    const rng = createRng(42);
    for (let i = 0; i < 1000; i++) {
      const n = rng.next();
      assert.ok(n >= 0 && n < 1);
      const k = rng.int(1, 6);
      assert.ok(Number.isInteger(k) && k >= 1 && k <= 6);
    }
  });

  test('a saved state resumes the exact same sequence', () => {
    const rng = createRng(7);
    rng.next(); rng.next();
    const resumed = restoreRng(rng.getState());
    assert.equal(resumed.next(), rng.next());
  });

  test('a new game stores its seed so it can be replayed', () => {
    const g1 = createGame({ players: [{ bankType: 'traditional' }], seed: 'replay' });
    const g2 = createGame({ players: [{ bankType: 'traditional' }], seed: 'replay' });
    assert.equal(g1.seed, g2.seed);
    assert.equal(g1.rngState, g2.rngState);
  });
});
