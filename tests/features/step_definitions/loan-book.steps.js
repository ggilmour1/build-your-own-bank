import { When, Then } from '@cucumber/cucumber';
import assert from 'node:assert/strict';

import { createGame } from '../../../src/engine/state.js';
import { resolveQuarter } from '../../../src/engine/quarter.js';
import { soloResult } from '../../../src/engine/score.js';

const interestOf = (report) => report.banks.p1.phases.find((p) => p.phase === 'interest').interestIn;

When('the player raises their loan rate to {int}%', function (percent) {
  this.raised = resolveQuarter(this.game, { p1: { loanRate: percent / 100 } }).report;
});

Then('the interest earned on their existing loans is the same as at {float}%', function (percent) {
  const plain = resolveQuarter(this.game, { p1: { loanRate: percent / 100 } }).report;
  assert.ok(Math.abs(interestOf(this.raised) - interestOf(plain)) < 1e-9);
});

When('the player sets their loan rate to {int}% and a quarter is played', function (percent) {
  this.game = resolveQuarter(this.game, { p1: { loanRate: percent / 100 } }).game;
});

Then('the average rate on their loans is between {float}% and {int}%', function (low, high) {
  const rate = this.game.banks[0].loanBookRate * 100;
  assert.ok(rate > low && rate < high, `average rate ${rate}%`);
});

When('{int} solo games are played as a {word} bank charging {int}% on loans', function (count, bankType, percent) {
  this.results = Array.from({ length: count }, (_, i) => {
    let game = createGame({ players: [{ bankType }], seed: `feature-max-${i}` });
    while (game.phase !== 'finished') game = resolveQuarter(game, { p1: { loanRate: percent / 100 } }).game;
    return soloResult(game);
  });
});

Then('the solo goal is met in none of them', function () {
  assert.equal(this.results.filter((r) => r.goalMet).length, 0);
});
