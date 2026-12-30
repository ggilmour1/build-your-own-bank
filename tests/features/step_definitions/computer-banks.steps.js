import { Given, When, Then } from '@cucumber/cucumber';
import assert from 'node:assert/strict';

import { computerLendingFloor } from '../../../src/engine/config.js';
import { soloResult } from '../../../src/engine/score.js';
import { createGame } from '../../../src/engine/state.js';
import { resolveQuarter } from '../../../src/engine/quarter.js';
import { liquidAssets, stressOutflow } from '../../../src/engine/ratios.js';

const CLOSE = 1e-9;

function bankNamed(world, name) {
  const bank = world.game.banks.find((b) => b.name === name);
  assert.ok(bank, `no bank called "${name}"`);
  return bank;
}

// Plays the rest of the game, keeping every quarter's report.
function playToTheEnd(world, decisionsFor) {
  world.reports = [];
  while (world.game.phase !== 'finished') {
    const { game, report } = resolveQuarter(world.game, decisionsFor(world.game.quarter));
    world.reports.push(report);
    world.game = game;
  }
}

Given('a solo game where the player runs a {word} bank', function (type) {
  this.game = createGame({ players: [{ name: 'Player', bankType: type }], seed: `solo-${type}` });
});

Given('a game for {int} players', function (count) {
  const types = ['traditional', 'challenger'];
  this.game = createGame({ players: Array.from({ length: count }, (_, i) => ({ bankType: types[i % 2] })) });
});

When('the whole game is played with the player changing their rates every quarter', function () {
  playToTheEnd(this, (q) => ({ p1: { savingsRate: 0.02 + 0.0025 * q, loanRate: 0.10 - 0.0025 * q, marketing: 0.1 } }));
});

When('the whole game is played with the player offering cheap 2% loans', function () {
  playToTheEnd(this, () => ({ p1: { loanRate: 0.02 } }));
});

When('the whole game is played without the player changing anything', function () {
  playToTheEnd(this, () => ({}));
});

When('a quarter is played with decisions sent for {string} and {string}', function (first, second) {
  const decisions = {};
  for (const name of [first, second]) {
    decisions[bankNamed(this, name).id] = { savingsRate: 0.08, loanRate: 0.02, giltTrade: 3, marketing: 0.5 };
  }
  const { game, report } = resolveQuarter(this.game, decisions);
  this.game = game;
  this.report = report;
});

Then('the game has {int} banks', function (count) {
  assert.equal(this.game.banks.length, count);
});

Then('{string} is a computer-run {word} bank', function (name, type) {
  const bank = bankNamed(this, name);
  assert.equal(bank.isComputer, true);
  assert.equal(bank.bankType, type);
});

Then('none of them is computer-run', function () {
  assert.ok(this.game.banks.every((b) => !b.isComputer));
});

Then('{string} pays savers {float}% and charges borrowers {float}%', function (name, savings, loan) {
  const bank = bankNamed(this, name);
  assert.ok(Math.abs(bank.rates.savings - savings / 100) < CLOSE, `savings rate ${bank.rates.savings}`);
  assert.ok(Math.abs(bank.rates.loan - loan / 100) < CLOSE, `loan rate ${bank.rates.loan}`);
});

Then('{string} did not buy any government bonds or spend on marketing', function (name) {
  const bank = bankNamed(this, name);
  const phases = this.report.banks[bank.id].phases;
  assert.equal(phases.find((p) => p.phase === 'decisions').giltTrade, 0);
  assert.equal(phases.find((p) => p.phase === 'costs').marketing, 0);
});

Then('{string} never lent its safety buffer below {int}%', function (name, percent) {
  const bank = this.game.banks.find((b) => b.name === name);
  const floor = percent / 100;
  assert.equal(floor, computerLendingFloor(bank.bankType), 'the scenario and the game settings disagree');
  for (const report of this.reports) {
    const lending = report.banks[bank.id]?.phases.find((p) => p.phase === 'lending');
    if (!lending || lending.newLoans < CLOSE) continue;
    const buffer = liquidAssets(lending.balanceSheet) / stressOutflow({ ...bank, balanceSheet: lending.balanceSheet });
    assert.ok(buffer >= floor - CLOSE, `${bank.name} lent down to ${Math.round(buffer * 100)}% in quarter ${report.quarter}`);
  }
});

Then('the player\'s rival is {string}', function (name) {
  let game = this.game;
  while (game.phase !== 'finished') game = resolveQuarter(game, {}).game;
  assert.equal(soloResult(game).rival, name);
});

Then('every computer bank finished every quarter green', function () {
  for (const bank of this.game.banks.filter((b) => b.isComputer)) {
    const notGreen = bank.history.filter((h) => h.status !== 'green').map((h) => `Q${h.quarter} ${h.status}`);
    assert.deepEqual(notGreen, [], `${bank.name}: ${notGreen.join(', ')}`);
  }
});
