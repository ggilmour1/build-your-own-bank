import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../../src/engine/config.js';
import { BANK_TYPES } from '../../src/engine/bankTypes.js';
import { createRng } from '../../src/engine/rng.js';
import { resolveMarket, loanDemand, withdrawalRate, shareOut, totalReach, savingsPoolFor } from '../../src/engine/market.js';

const STEP = CONFIG.decisions.rateStep;
const CLOSE = 1e-9;
const TYPES = ['traditional', 'challenger'];

// Random but repeatable markets: 1 to 4 banks, any mix of types, any legal decisions.
function randomMarket(rng) {
  const count = rng.int(1, 4);
  const { savingsRate, loanRate, marketingLevels } = CONFIG.decisions;
  const stepsBetween = (min, max) => min + STEP * rng.int(0, Math.round((max - min) / STEP));
  return Array.from({ length: count }, (_, i) => ({
    id: `b${i}`,
    bankType: TYPES[rng.int(0, 1)],
    savingsRate: stepsBetween(savingsRate.min, savingsRate.max),
    loanRate: stepsBetween(loanRate.min, loanRate.max),
    marketing: marketingLevels[rng.int(0, marketingLevels.length - 1)],
    canLend: rng.next() > 0.2,
  }));
}

function forManyMarkets(seed, check) {
  const rng = createRng(seed);
  for (let n = 0; n < 500; n++) check(randomMarket(rng), rng);
}

const sum = (values) => values.reduce((s, v) => s + v, 0);
const withChange = (market, index, change) => market.map((p, i) => (i === index ? { ...p, ...change } : p));

describe('shares always add up to the pool', () => {
  test('new savings shared out add up to the savings pool (500 random markets)', () => {
    forManyMarkets('savings-sum', (market) => {
      const result = resolveMarket(market);
      const total = sum(Object.values(result.banks).map((b) => b.newSavings));
      assert.ok(Math.abs(total - savingsPoolFor(totalReach(market))) < CLOSE, `got ${total}`);
    });
  });

  test('loans shared out add up to the loan demand, or to nothing if no bank may lend', () => {
    forManyMarkets('loan-sum', (market) => {
      const result = resolveMarket(market);
      const total = sum(Object.values(result.banks).map((b) => b.newLoanDemand));
      const expected = market.some((p) => p.canLend) ? result.loanDemand : 0;
      assert.ok(Math.abs(total - expected) < CLOSE, `got ${total}, expected ${expected}`);
    });
  });

  test('no bank ever gets a negative share', () => {
    forManyMarkets('no-negatives', (market) => {
      for (const b of Object.values(resolveMarket(market).banks)) {
        assert.ok(b.newSavings >= 0 && b.newLoanDemand >= 0);
      }
    });
  });

  test('shareOut splits in proportion and adds up exactly', () => {
    assert.deepEqual(shareOut(20, [1, 1, 2]), [5, 5, 10]);
    assert.deepEqual(shareOut(20, [0, 0]), [0, 0]);
  });
});

describe('a better rate never wins a smaller share', () => {
  test('raising your savings rate never wins you less new savings (500 random markets)', () => {
    forManyMarkets('savings-monotonic', (market, rng) => {
      const i = rng.int(0, market.length - 1);
      if (market[i].savingsRate + STEP > CONFIG.decisions.savingsRate.max) return;
      const before = resolveMarket(market).banks[market[i].id].newSavings;
      const after = resolveMarket(withChange(market, i, { savingsRate: market[i].savingsRate + STEP }))
        .banks[market[i].id].newSavings;
      assert.ok(after >= before - CLOSE, `${before} -> ${after}`);
    });
  });

  test('cutting your loan rate never wins you less loan demand (500 random markets)', () => {
    forManyMarkets('loan-monotonic', (market, rng) => {
      const i = rng.int(0, market.length - 1);
      if (market[i].loanRate - STEP < CONFIG.decisions.loanRate.min) return;
      const before = resolveMarket(market).banks[market[i].id].newLoanDemand;
      const after = resolveMarket(withChange(market, i, { loanRate: market[i].loanRate - STEP }))
        .banks[market[i].id].newLoanDemand;
      assert.ok(after >= before - CLOSE, `${before} -> ${after}`);
    });
  });

  test('more marketing never wins you a smaller share', () => {
    forManyMarkets('marketing-monotonic', (market, rng) => {
      const i = rng.int(0, market.length - 1);
      const before = resolveMarket(withChange(market, i, { marketing: 0 })).banks[market[i].id];
      const after = resolveMarket(withChange(market, i, { marketing: 0.5 })).banks[market[i].id];
      assert.ok(after.newSavings >= before.newSavings - CLOSE);
      assert.ok(after.newLoanDemand >= before.newLoanDemand - CLOSE);
    });
  });
});

describe('challengers react more to rate gaps', () => {
  // A market of two steady rivals plus one test bank, whose savings rate we move.
  function savingsShare(bankType, gap) {
    const base = { savingsRate: 0.03, loanRate: 0.065, marketing: 0, canLend: true };
    const market = [
      { ...base, id: 'r1', bankType: 'traditional' },
      { ...base, id: 'r2', bankType: 'challenger' },
      { ...base, id: 'me', bankType, savingsRate: 0.03 + gap },
    ];
    return resolveMarket(market).banks.me.newSavings;
  }

  function loanShare(bankType, gap) {
    const base = { savingsRate: 0.03, loanRate: 0.065, marketing: 0, canLend: true };
    const market = [
      { ...base, id: 'r1', bankType: 'traditional' },
      { ...base, id: 'r2', bankType: 'challenger' },
      { ...base, id: 'me', bankType, loanRate: 0.065 - gap },
    ];
    return resolveMarket(market).banks.me.newLoanDemand;
  }

  for (const gap of [0.0025, 0.005, 0.01, 0.02]) {
    test(`paying ${gap * 100} points above the others grows a challenger's savings share more`, () => {
      const traditionalGain = savingsShare('traditional', gap) / savingsShare('traditional', 0);
      const challengerGain = savingsShare('challenger', gap) / savingsShare('challenger', 0);
      assert.ok(challengerGain > traditionalGain, `${challengerGain} vs ${traditionalGain}`);
    });

    test(`paying ${gap * 100} points below the others shrinks a challenger's savings share more`, () => {
      const traditionalKept = savingsShare('traditional', -gap) / savingsShare('traditional', 0);
      const challengerKept = savingsShare('challenger', -gap) / savingsShare('challenger', 0);
      assert.ok(challengerKept < traditionalKept, `${challengerKept} vs ${traditionalKept}`);
    });

    test(`charging ${gap * 100} points less grows a challenger's loan share more`, () => {
      const traditionalGain = loanShare('traditional', gap) / loanShare('traditional', 0);
      const challengerGain = loanShare('challenger', gap) / loanShare('challenger', 0);
      assert.ok(challengerGain > traditionalGain, `${challengerGain} vs ${traditionalGain}`);
    });
  }

  test("a challenger's savers leave faster when its rate is below average", () => {
    const avg = 0.03;
    assert.ok(withdrawalRate('challenger', 0.025, avg) > withdrawalRate('traditional', 0.025, avg));
  });
});

describe('other market rules', () => {
  const offer = (id, bankType, extra = {}) => ({
    id, bankType, savingsRate: 0.03, loanRate: 0.065, marketing: 0, canLend: true, ...extra,
  });

  test('at the same rate, a traditional bank wins more savers (trust)', () => {
    const r = resolveMarket([offer('t', 'traditional'), offer('c', 'challenger')]).banks;
    assert.ok(r.t.newSavings > r.c.newSavings);
  });

  test("a bank blocked from lending gets no loans, and the others pick up its demand", () => {
    const r = resolveMarket([offer('a', 'traditional', { canLend: false }), offer('b', 'traditional')]);
    assert.equal(r.banks.a.newLoanDemand, 0);
    assert.ok(Math.abs(r.banks.b.newLoanDemand - r.loanDemand) < CLOSE);
  });

  test('loan demand at a 6% average rate is £9m per unit of reach, and shrinks as rates rise', () => {
    assert.ok(Math.abs(loanDemand(0.06, 1) - CONFIG.market.loanDemandPerReach) < CLOSE);
    assert.ok(Math.abs(loanDemand(0.06, 2.5) - 2.5 * CONFIG.market.loanDemandPerReach) < CLOSE);
    assert.ok(loanDemand(0.08, 1) < loanDemand(0.06, 1));
    assert.ok(loanDemand(0.04, 1) > loanDemand(0.06, 1));
  });

  test('the market grows with the banks in it: traditional banks count 1, challengers 0.5', () => {
    const market = [offer('a', 'traditional'), offer('b', 'challenger'), offer('c', 'challenger')];
    assert.equal(totalReach(market), 2);
    const r = resolveMarket(market);
    assert.ok(Math.abs(r.savingsPool - 2 * CONFIG.market.newSavingsPerReach) < CLOSE);
    assert.ok(Math.abs(r.loanDemand - loanDemand(0.065, 2)) < CLOSE);
  });

  test('at equal rates, a challenger wins about half the borrowers a traditional bank does (reach)', () => {
    const r = resolveMarket([offer('t', 'traditional'), offer('c', 'challenger')]).banks;
    assert.ok(Math.abs(r.c.newLoanDemand / r.t.newLoanDemand - 0.5) < CLOSE);
  });

  test('savers leave at the normal rate when a bank pays the average or more', () => {
    for (const type of TYPES) {
      assert.equal(withdrawalRate(type, 0.03, 0.03), BANK_TYPES[type].withdrawals.normal);
      assert.equal(withdrawalRate(type, 0.04, 0.03), BANK_TYPES[type].withdrawals.normal);
    }
  });

  test('extra withdrawals rise to the full amount at 1 point below average, and no further', () => {
    const t = BANK_TYPES.traditional.withdrawals;
    assert.ok(Math.abs(withdrawalRate('traditional', 0.025, 0.03) - (t.normal + t.extraMax / 2)) < CLOSE);
    assert.ok(Math.abs(withdrawalRate('traditional', 0.02, 0.03) - (t.normal + t.extraMax)) < CLOSE);
    assert.ok(Math.abs(withdrawalRate('traditional', 0.00, 0.03) - (t.normal + t.extraMax)) < CLOSE);
  });

  test('a single bank wins the whole savings pool', () => {
    const r = resolveMarket([offer('solo', 'challenger')]);
    assert.ok(Math.abs(r.banks.solo.newSavings - r.savingsPool) < CLOSE);
  });
});
