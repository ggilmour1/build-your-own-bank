// Safety buffer (game LCR). Status bands and fines come in the next step.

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
