import { Given, When, Then } from '@cucumber/cucumber';
import assert from 'node:assert/strict';

import { createBank } from '../../../src/engine/state.js';
import { getBankType } from '../../../src/engine/bankTypes.js';
import { lcrPercent, safetyBufferStatus, regulatorCheck } from '../../../src/engine/ratios.js';

// Buffers used by the "green / amber / red safety buffer" steps, as a share of the
// bank type's stress outflow: 120% green, 85% amber, 50% red.
const BAND_SAMPLE = { green: 1.2, amber: 0.85, red: 0.5 };

function newBank(type) {
  return createBank({ id: 'test', name: `Test ${type} bank`, bankType: type });
}

function setBuffer(bank, { reserves, gilts, deposits }) {
  Object.assign(bank.balanceSheet, { reserves, gilts, deposits });
}

Given('a new {word} bank', function (type) {
  this.bank = newBank(type);
});

Given(
  'a {word} bank with reserves of £{float}m, gilts of £{float}m and savings of £{float}m',
  function (type, reserves, gilts, deposits) {
    this.bank = newBank(type);
    setBuffer(this.bank, { reserves, gilts, deposits });
  },
);

Given('a {word} bank with a(n) {word} safety buffer', function (type, band) {
  this.bank = newBank(type);
  const deposits = 100;
  const outflow = getBankType(type).stressOutflowRate * deposits;
  setBuffer(this.bank, { reserves: outflow * BAND_SAMPLE[band], gilts: 0, deposits });
  assert.equal(safetyBufferStatus(this.bank), band, 'test set-up gave the wrong band');
});

Given('it has emergency borrowing of £{float}m', function (amount) {
  this.bank.balanceSheet.emergencyBorrowing = amount;
});

Given('its previous quarter was {word}', function (status) {
  this.bank.amberStreak = status === 'amber' ? 1 : 0;
});

When('the regulator checks the bank', function () {
  this.result = regulatorCheck(this.bank);
});

Then('its safety buffer is {int}%', function (percent) {
  assert.equal(lcrPercent(this.bank), percent);
});

Then('its status is {string}', function (status) {
  assert.equal(safetyBufferStatus(this.bank), status);
});

Then('it is fined £{float}m', function (fine) {
  assert.equal(this.result.fine, fine);
});

Then('it may lend next quarter', function () {
  assert.equal(this.result.lendingBlockedNextQuarter, false);
});

Then('it may not lend next quarter', function () {
  assert.equal(this.result.lendingBlockedNextQuarter, true);
});

Then('the quarter counts as green', function () {
  assert.equal(this.result.countsAsGreenQuarter, true);
});

Then('it has been amber for {int} quarter(s) in a row', function (count) {
  assert.equal(this.result.amberStreak, count);
});
