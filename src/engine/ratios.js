// Safety buffer (game LCR) and the regulator's green / amber / red check.

import { CONFIG } from './config.js';
import { getBankType } from './bankTypes.js';

// High-quality liquid assets: money the bank can use straight away.
export function liquidAssets(bs) {
  return bs.reserves + bs.gilts;
}

// Money that could leave in a bad month: a share of deposits set by bank type,
// plus all emergency borrowing, which must be repaid.
export function stressOutflow(bank) {
  const type = getBankType(bank.bankType);
  const bs = bank.balanceSheet;
  return type.stressOutflowRate * bs.deposits + bs.emergencyBorrowing;
}

// Game LCR as a fraction: 1.67 means the buffer covers 167% of the stress outflow.
export function liquidityCoverageRatio(bank) {
  const outflow = stressOutflow(bank);
  if (outflow === 0) return Infinity;
  return liquidAssets(bank.balanceSheet) / outflow;
}

// Whole-number percentage for display, e.g. 167.
export function lcrPercent(bank) {
  return Math.round(liquidityCoverageRatio(bank) * 100);
}

// The colour comes from the whole-number percentage players see, so the screen
// never shows "100%" in amber or "75%" in red.
export function statusForPercent(percent) {
  if (percent >= CONFIG.lcrBands.green * 100) return 'green';
  if (percent >= CONFIG.lcrBands.amber * 100) return 'amber';
  return 'red';
}

export function safetyBufferStatus(bank) {
  return statusForPercent(lcrPercent(bank));
}

// The regulator's end-of-quarter check. Pure: it reports what should happen
// and leaves applying it (taking the fine, blocking lending) to the quarter engine.
//   green: no action, and any amber run ends
//   amber: a warning; a second amber quarter in a row costs a fine
//   red:   a fine, and no new loans next quarter
export function regulatorCheck(bank) {
  const percent = lcrPercent(bank);
  const status = statusForPercent(percent);
  const amberStreak = status === 'amber' ? bank.amberStreak + 1 : 0;

  let fine = 0;
  if (status === 'red') fine = CONFIG.fines.red;
  else if (status === 'amber' && amberStreak >= 2) fine = CONFIG.fines.amberRepeat;

  return {
    percent,
    status,
    amberStreak,
    fine,
    lendingBlockedNextQuarter: status === 'red',
    countsAsGreenQuarter: status === 'green',
  };
}
