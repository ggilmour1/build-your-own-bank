// Formatting and plain-English explanations for the screen.

export function formatMoney(millions) {
  const value = Math.abs(millions) < 0.05 ? 0 : millions; // never show "-£0.0m"
  const sign = value < 0 ? '−' : '';
  return `${sign}£${Math.abs(value).toFixed(1)}m`;
}

// For amounts players choose, such as marketing: £0.25m stays £0.25m.
export function formatMoneyExact(millions) {
  return `£${Number(millions.toFixed(2))}m`;
}

export function formatChange(millions) {
  if (Math.abs(millions) < 0.05) return '£0.0m';
  return `${millions > 0 ? '+' : '−'}£${Math.abs(millions).toFixed(1)}m`;
}

export function formatRate(rate) {
  return `${(rate * 100).toFixed(2)}%`;
}

export function formatPercent(value) {
  const rounded = Math.round(value);
  return `${rounded < 0 ? '−' : ''}${Math.abs(rounded)}%`;
}

export const STATUS_LABEL = { green: 'Green', amber: 'Amber', red: 'Red' };

export function bufferSentence(percent) {
  return `Your cash and bonds would cover ${percent}% of the money savers might take out in a bad month.`;
}

// Tap-to-learn explanations, written for S1 to S3.
export const GLOSSARY = {
  cash: 'Money your bank can use straight away. It is kept at the central bank and earns Bank Rate.',
  gilts: 'Government bonds. Your bank lends money to the government. They earn a little more than cash, and you can sell them quickly if you need money, but you cannot lend them out until you sell them.',
  loans: 'Money your bank has lent to people and businesses. Loans earn the most, but the money is tied up until it is paid back.',
  deposits: "Money savers have put in your bank. It belongs to them, so your bank owes it back whenever they ask.",
  equity: "Your bank's own money. Profits make it grow, losses and fines make it shrink. If it runs out, your bank fails.",
  emergency: 'If your cash runs out, your bank has to borrow from the central bank at a penalty rate. It counts against your safety buffer.',
  buffer: 'Your cash and bonds, compared with the money savers might take out in a bad month. The real name is the Liquidity Coverage Ratio (LCR). Keep it at 100% or more.',
  savingsRate: 'What you pay savers each year. A higher rate wins more savers, but costs you more.',
  loanRate: 'What you charge new borrowers each year. A lower rate wins more borrowers, but earns you less. Loans you have already made keep the rate they were made at.',
  marketing: 'Adverts to win more customers this quarter. Challenger banks get more from marketing.',
  profit: 'Interest earned, minus interest paid to savers, running costs, marketing and any fines.',
};
