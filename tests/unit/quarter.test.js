import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG, computerLendingFloor } from '../../src/engine/config.js';
import { createGame, isBalanced } from '../../src/engine/state.js';
import { createRng } from '../../src/engine/rng.js';
import { resolveQuarter, normaliseDecision, PHASES } from '../../src/engine/quarter.js';

const CLOSE = 1e-9;
const TYPES = ['traditional', 'challenger'];
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < CLOSE, msg ?? `${a} is not ${b}`);

function twoPlayerGame() {
  return createGame({
    players: [{ name: 'Ava', bankType: 'traditional' }, { name: 'Ben', bankType: 'challenger' }],
    seed: 'quarter-test',
  });
}

function phaseOf(report, bankId, phase) {
  return report.banks[bankId].phases.find((p) => p.phase === phase);
}

// Random but legal-ish decisions, including silly ones (selling gilts you don't have, huge buys).
function randomDecision(rng) {
  const { savingsRate, loanRate, marketingLevels } = CONFIG.decisions;
  return {
    savingsRate: rng.between(savingsRate.min - 0.01, savingsRate.max + 0.01),
    loanRate: rng.between(loanRate.min - 0.01, loanRate.max + 0.01),
    giltTrade: rng.int(-20, 20),
    marketing: marketingLevels[rng.int(0, marketingLevels.length - 1)],
  };
}

function playRandomGame(seed) {
  const rng = createRng(seed);
  const players = Array.from({ length: rng.int(1, 4) }, () => ({ bankType: TYPES[rng.int(0, 1)] }));
  let game = createGame({ players, seed });
  const reports = [];
  while (game.phase !== 'finished') {
    const decisions = {};
    for (const bank of game.banks) decisions[bank.id] = randomDecision(rng);
    const result = resolveQuarter(game, decisions);
    reports.push(result.report);
    game = result.game;
  }
  return { game, reports };
}

describe('the balance sheet balances after every phase', () => {
  test('every phase of every quarter of 100 random games balances', () => {
    let phasesChecked = 0;
    for (let g = 0; g < 100; g++) {
      const { reports } = playRandomGame(`balance-${g}`);
      for (const report of reports) {
        for (const [id, bank] of Object.entries(report.banks)) {
          assert.deepEqual(bank.phases.map((p) => p.phase), PHASES, `phases out of order for ${id}`);
          for (const p of bank.phases) {
            assert.ok(isBalanced(p.balanceSheet), `game ${g}, quarter ${report.quarter}, ${id}, after ${p.phase}`);
            phasesChecked++;
          }
        }
      }
    }
    assert.ok(phasesChecked > 10000, `only ${phasesChecked} phases checked`);
  });

  test('at the end of every quarter, cash and emergency borrowing are never negative', () => {
    for (let g = 0; g < 100; g++) {
      for (const report of playRandomGame(`signs-${g}`).reports) {
        for (const bank of Object.values(report.banks)) {
          assert.ok(bank.closing.reserves >= -CLOSE);
          assert.ok(bank.closing.emergencyBorrowing >= -CLOSE);
          assert.ok(bank.closing.gilts >= -CLOSE);
          assert.ok(bank.closing.loans >= -CLOSE);
        }
      }
    }
  });

  test('a bank never holds cash and emergency borrowing at the same time', () => {
    for (let g = 0; g < 50; g++) {
      for (const report of playRandomGame(`settle-${g}`).reports) {
        for (const bank of Object.values(report.banks)) {
          assert.ok(bank.closing.reserves < CLOSE || bank.closing.emergencyBorrowing < CLOSE);
        }
      }
    }
  });

  test('equity changes by exactly the quarter\'s profit', () => {
    for (let g = 0; g < 20; g++) {
      for (const report of playRandomGame(`profit-${g}`).reports) {
        for (const bank of Object.values(report.banks)) {
          near(bank.closing.equity - bank.opening.equity, bank.profit);
        }
      }
    }
  });
});

describe('interest and costs', () => {
  const { report } = resolveQuarter(twoPlayerGame(), {});

  test('a traditional bank on default rates makes £0.56m profit in quarter 1', () => {
    // income 1.38125 + cash 0.08 + gilts 0.07875 (4.5%) - savers 0.675 - running costs (0.15 + 85 × 0.75% ÷ 4) 0.309375
    near(report.banks.p1.profit, 0.555625);
  });

  test('a challenger bank on default rates makes £0.28m profit in quarter 1', () => {
    // income 0.735 + cash 0.05 + gilts 0.03375 (4.5%) - savers 0.385 - running costs 0.1525
    near(report.banks.p2.profit, 0.28125);
  });

  test('marketing is paid for out of profit', () => {
    const plain = resolveQuarter(twoPlayerGame(), {}).report.banks.p1.profit;
    const withAds = resolveQuarter(twoPlayerGame(), { p1: { marketing: 0.25 } }).report.banks.p1.profit;
    near(plain - withAds, 0.25);
  });

  test('emergency borrowing costs Bank Rate + 2%', () => {
    const game = twoPlayerGame();
    game.banks[0].balanceSheet.emergencyBorrowing = 4;
    game.banks[0].balanceSheet.reserves += 4;
    const interest = phaseOf(resolveQuarter(game, {}).report, 'p1', 'interest');
    const withoutEmergency = phaseOf(resolveQuarter(twoPlayerGame(), {}).report, 'p1', 'interest');
    // £4m more cash earns Bank Rate; £4m borrowed costs Bank Rate + 2%: net cost 4 × 2% ÷ 4
    near(withoutEmergency.netInterest - interest.netInterest, 4 * 0.02 / 4);
  });
});

describe('savers, repayments and lending', () => {
  test('withdrawals and new savings change deposits and cash by the same amount', () => {
    const { report } = resolveQuarter(twoPlayerGame(), {});
    for (const id of ['p1', 'p2']) {
      const before = phaseOf(report, id, 'decisions').balanceSheet;
      const savers = phaseOf(report, id, 'savers');
      const change = savers.newSavings - savers.withdrawals;
      near(savers.balanceSheet.deposits - before.deposits, change);
      near(savers.balanceSheet.reserves - before.reserves, change);
    }
  });

  test('borrowers repay 5% of the loan book, which becomes cash', () => {
    const { report } = resolveQuarter(twoPlayerGame(), {});
    const before = phaseOf(report, 'p1', 'savers').balanceSheet;
    const after = phaseOf(report, 'p1', 'repayments');
    near(after.repayments, before.loans * 0.05);
    near(after.balanceSheet.reserves - before.reserves, after.repayments);
  });

  test('a bank can only lend the cash it has; the rest of the demand is lost', () => {
    const game = twoPlayerGame();
    // Put nearly all the traditional bank's cash into gilts, so it cannot fund its loan demand.
    const { report } = resolveQuarter(game, { p1: { giltTrade: 8 } });
    const lending = phaseOf(report, 'p1', 'lending');
    const cashBefore = phaseOf(report, 'p1', 'repayments').balanceSheet.reserves;
    assert.ok(lending.loanDemand > cashBefore, 'test needs demand above cash');
    near(lending.newLoans, cashBefore);
    near(lending.lostDemand, lending.loanDemand - cashBefore);
  });

  test('a bank blocked by the regulator makes no new loans', () => {
    const game = twoPlayerGame();
    game.banks[0].lendingBlocked = true;
    const lending = phaseOf(resolveQuarter(game, {}).report, 'p1', 'lending');
    assert.equal(lending.newLoans, 0);
    assert.equal(lending.blocked, true);
  });
});

describe('gilts', () => {
  test('buying gilts moves cash into gilts', () => {
    const p = phaseOf(resolveQuarter(twoPlayerGame(), { p1: { giltTrade: 3 } }).report, 'p1', 'decisions');
    assert.equal(p.giltTrade, 3);
    assert.equal(p.balanceSheet.gilts, 10);
    assert.equal(p.balanceSheet.reserves, 5);
  });

  test('you cannot sell more gilts than you hold, or buy with cash you do not have', () => {
    const sell = phaseOf(resolveQuarter(twoPlayerGame(), { p1: { giltTrade: -50 } }).report, 'p1', 'decisions');
    assert.equal(sell.giltTrade, -7);
    const buy = phaseOf(resolveQuarter(twoPlayerGame(), { p1: { giltTrade: 50 } }).report, 'p1', 'decisions');
    assert.equal(buy.giltTrade, 8);
  });
});

describe('emergency borrowing', () => {
  test('a bank that runs out of cash borrows exactly the shortfall', () => {
    const game = twoPlayerGame();
    // All cash into gilts and maximum marketing: costs push cash below zero.
    const { report } = resolveQuarter(game, { p1: { giltTrade: 8, marketing: 0.5, savingsRate: 0 } });
    const emergency = phaseOf(report, 'p1', 'emergency');
    const beforeCosts = phaseOf(report, 'p1', 'costs').balanceSheet.reserves;
    assert.ok(beforeCosts < 0, 'test needs a cash shortfall');
    near(emergency.borrowed, -beforeCosts);
    assert.equal(emergency.balanceSheet.reserves, 0);
  });

  test('emergency borrowing is repaid as soon as there is spare cash', () => {
    const game = twoPlayerGame();
    game.banks[0].balanceSheet.emergencyBorrowing = 1;
    game.banks[0].balanceSheet.reserves += 1;
    const emergency = phaseOf(resolveQuarter(game, {}).report, 'p1', 'emergency');
    near(emergency.repaid, 1);
    assert.equal(emergency.balanceSheet.emergencyBorrowing, 0);
  });
});

describe('regulator and failure', () => {
  test('a red bank is fined £0.5m and blocked from lending next quarter', () => {
    const game = twoPlayerGame();
    Object.assign(game.banks[0].balanceSheet, { reserves: 1, gilts: 0, loans: 99 });
    const { game: after, report } = resolveQuarter(game, { p1: { savingsRate: 0 } });
    assert.equal(report.banks.p1.status, 'red');
    assert.equal(report.banks.p1.fine, 0.5);
    assert.equal(after.banks[0].lendingBlocked, true);
  });

  test('green and amber quarters are scored correctly', () => {
    // A high loan rate means few new loans, so the traditional bank keeps its cash and stays green.
    const { game, report } = resolveQuarter(twoPlayerGame(), { p1: { loanRate: 0.15 }, p2: { giltTrade: 3 } });
    assert.equal(report.banks.p1.status, 'green');
    assert.equal(game.banks[0].greenQuarters, 1);
    assert.equal(game.banks[0].amberStreak, 0);
    assert.notEqual(report.banks.p2.status, 'green');
    assert.equal(game.banks[1].greenQuarters, 0);
  });

  test('a bank whose emergency borrowing is more than its equity fails, and its savers move next quarter', () => {
    const game = twoPlayerGame();
    Object.assign(game.banks[1].balanceSheet, { reserves: 0, gilts: 0, loans: 50 }); // challenger: £44m deposits, £6m equity
    game.banks[1].balanceSheet.emergencyBorrowing = 0;
    // Pay 8% to savers, keep nothing liquid, spend on marketing: cash runs out.
    let state = game;
    let failedAt = null;
    for (let q = 0; q < 12 && !failedAt; q++) {
      const r = resolveQuarter(state, { p2: { savingsRate: 0.08, loanRate: 0.02, marketing: 0.5 } });
      state = r.game;
      if (r.report.banks.p2.failed) failedAt = r;
    }
    assert.ok(failedAt, 'challenger should have failed');
    const bank = state.banks.find((b) => b.id === 'p2');
    assert.equal(bank.status, 'failed');
    assert.ok(state.pendingSavings > 0);

    if (state.phase !== 'finished') {
      const next = resolveQuarter(state, {});
      assert.equal(next.report.banks.p2, undefined, 'a failed bank takes no part');
      // only the traditional bank (reach 1) is left, plus the failed bank's savers
      near(next.report.market.savingsPool, CONFIG.market.newSavingsPerReach * 1 + state.pendingSavings);
    }
  });
});

describe('computer banks', () => {
  test('a computer bank never lends its safety buffer below its floor', () => {
    for (const type of TYPES) {
      let game = createGame({ players: [{ bankType: type }], seed: `cpu-${type}` });
      while (game.phase !== 'finished') {
        const { game: next, report } = resolveQuarter(game, { p1: { loanRate: 0.02 } }); // a rival offering cheap loans
        for (const bank of game.banks.filter((b) => b.isComputer && b.status === 'active')) {
          const lending = report.banks[bank.id].phases.find((p) => p.phase === 'lending');
          const bs = lending.balanceSheet;
          const stressRate = { traditional: 0.10, challenger: 0.15 }[bank.bankType];
          const buffer = (bs.reserves + bs.gilts) / (stressRate * bs.deposits + bs.emergencyBorrowing);
          const floor = computerLendingFloor(bank.bankType);
          assert.ok(lending.newLoans < CLOSE || buffer >= floor - CLOSE, `${bank.id} lent down to ${buffer}`);
        }
        game = next;
      }
    }
  });

  test('left alone, the computer banks stay green all game', () => {
    let game = createGame({ players: [{ bankType: 'traditional' }], seed: 'cpu-green' });
    while (game.phase !== 'finished') game = resolveQuarter(game, {}).game;
    for (const bank of game.banks.filter((b) => b.isComputer)) {
      assert.ok(bank.history.every((h) => h.status === 'green'), `${bank.name}: ${bank.history.map((h) => h.status)}`);
    }
  });
});

describe('the game moves on', () => {
  test('each quarter moves the game on by one, and it finishes after 12', () => {
    let game = twoPlayerGame();
    for (let q = 1; q <= 12; q++) {
      assert.equal(game.quarter, q);
      game = resolveQuarter(game, {}).game;
    }
    assert.equal(game.phase, 'finished');
    assert.throws(() => resolveQuarter(game, {}), /finished/);
    assert.equal(game.banks[0].history.length, 12);
  });

  test('the game passed in is never changed', () => {
    const game = twoPlayerGame();
    const copy = JSON.parse(JSON.stringify(game));
    resolveQuarter(game, { p1: { giltTrade: 5, marketing: 0.5 } });
    assert.deepEqual(game, copy);
  });

  test('the same game and decisions always give the same result', () => {
    const a = playRandomGame('repeat');
    const b = playRandomGame('repeat');
    assert.deepEqual(a.game, b.game);
  });
});

describe('decisions from the screen are made legal', () => {
  const bank = twoPlayerGame().banks[0];

  test('rates snap to 0.25% steps and stay in range', () => {
    const d = normaliseDecision(bank, { savingsRate: 0.0312, loanRate: 0.99 });
    near(d.savingsRate, 0.0300);
    assert.equal(d.loanRate, CONFIG.decisions.loanRate.max);
  });

  test('missing choices keep the current rates, with no gilt trade or marketing', () => {
    assert.deepEqual(normaliseDecision(bank, {}), { savingsRate: 0.03, loanRate: 0.065, giltTrade: 0, marketing: 0 });
  });

  test('marketing becomes the highest level not above what was asked', () => {
    assert.equal(normaliseDecision(bank, { marketing: 0.3 }).marketing, 0.25);
  });
});
