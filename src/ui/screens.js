// The game's screens. Each one draws into the root element and calls back with what the player chose.
// No game rules live here: the engine decides everything; the screens only show it and collect choices.

import { CONFIG } from '../engine/config.js';
import { BANK_TYPES, BANK_TYPE_IDS, getBankType } from '../engine/bankTypes.js';
import { lcrPercent, safetyBufferStatus } from '../engine/ratios.js';
import { standings, soloResult } from '../engine/score.js';
import { COMPUTER_BANKS } from '../engine/state.js';
import { currentBank, humanBanks } from './modes/hotseat.js';
import { h, clear } from './dom.js';
import {
  formatMoney, formatMoneyExact, formatChange, formatRate, formatPercent, bufferSentence, STATUS_LABEL, GLOSSARY,
} from './format.js';

// ---------- small pieces ----------

let explainCount = 0;

// A label with a "?" button that shows a plain-English explanation.
function explained(label, key) {
  const id = `explain-${++explainCount}`;
  const text = h('p', { class: 'explain', id, hidden: true }, GLOSSARY[key]);
  const button = h('button', {
    class: 'help', type: 'button', 'aria-expanded': 'false', 'aria-controls': id,
    'aria-label': `What is ${label}?`,
    onclick: () => {
      text.hidden = !text.hidden;
      button.setAttribute('aria-expanded', String(!text.hidden));
    },
  }, '?');
  return { label: h('span', { class: 'label' }, label, ' ', button), text };
}

function statusPill(status, percent) {
  return h('span', { class: `pill ${status}` }, `${STATUS_LABEL[status]} · ${percent}%`);
}

function bufferGauge(bank) {
  const percent = lcrPercent(bank);
  const status = safetyBufferStatus(bank);
  const { label, text } = explained('Safety buffer', 'buffer');
  const width = Math.max(4, Math.min(100, percent / 2)); // 200% fills the bar
  return h('section', { class: `gauge ${status}` },
    h('div', { class: 'gauge-head' }, label, statusPill(status, percent)),
    text,
    h('div', { class: 'bar', role: 'img', 'aria-label': `Safety buffer ${percent}%, ${STATUS_LABEL[status]}` },
      h('div', { class: 'fill', style: `width:${width}%` }),
      h('div', { class: 'mark amber-mark', style: 'left:37.5%' }),
      h('div', { class: 'mark green-mark', style: 'left:50%' })),
    h('div', { class: 'scale', 'aria-hidden': 'true' },
      h('span', { style: 'left:37.5%' }, '75%'), h('span', { style: 'left:50%' }, '100%')),
    h('p', { class: 'sentence' }, bufferSentence(percent)),
    bank.lendingBlocked ? h('p', { class: 'warning' }, 'The regulator has blocked new loans this quarter because your buffer was red.') : null,
    bank.amberStreak >= 1 && status === 'amber'
      ? h('p', { class: 'warning' }, `Another amber quarter in a row means a ${formatMoney(CONFIG.fines.amberRepeat)} fine.`) : null);
}

function balanceSheet(bank) {
  const bs = bank.balanceSheet;
  const row = (name, key, value) => {
    const { label, text } = explained(name, key);
    return [h('div', { class: 'bs-row' }, label, h('strong', {}, formatMoney(value))), text];
  };
  return h('section', { class: 'balance-sheet' },
    h('div', { class: 'bs-side' }, h('h3', {}, 'What your bank owns'),
      row('Cash', 'cash', bs.reserves), row('Government bonds', 'gilts', bs.gilts), row('Loans', 'loans', bs.loans)),
    h('div', { class: 'bs-side' }, h('h3', {}, 'What your bank owes, and its own money'),
      row("Savers' money", 'deposits', bs.deposits),
      bs.emergencyBorrowing > 0.05 ? row('Emergency borrowing', 'emergency', bs.emergencyBorrowing) : null,
      row('Own money', 'equity', bs.equity)));
}

function typeBadge(bankType) {
  return h('span', { class: `badge ${bankType}` }, getBankType(bankType).name);
}

// ---------- setup ----------

export function renderSetup(root, { onStart }) {
  clear(root);
  let count = 1;
  const players = [0, 1, 2, 3].map(() => ({ name: '', bankType: 'traditional' }));
  const list = h('div', { class: 'players' });
  const soloNote = h('p', { class: 'small' });
  function drawSoloNote() {
    soloNote.textContent = count === 1
      ? `Playing alone, you take on two computer banks: ${COMPUTER_BANKS.map((c) => `${c.name} (${getBankType(c.bankType).name.toLowerCase()})`).join(' and ')}. They keep the same rates all game and stop lending before their safety buffer drops below ${Math.round(CONFIG.computerBanks.lendingBufferFloor * 100)}%. Can you grow faster than both?`
      : 'Playing alone? Two computer banks join you, one of each type.';
  }

  function drawPlayers() {
    clear(list);
    for (let i = 0; i < count; i++) {
      const p = players[i];
      const typeButtons = BANK_TYPE_IDS.map((id) => {
        const t = BANK_TYPES[id];
        return h('button', {
          type: 'button',
          class: `type-card ${p.bankType === id ? 'chosen' : ''}`,
          'aria-pressed': String(p.bankType === id),
          onclick: () => { p.bankType = id; drawPlayers(); },
        },
        h('strong', {}, t.name),
        h('span', {}, t.description),
        h('span', { class: 'small' }, `Starts with ${formatMoney(t.start.reserves + t.start.gilts + t.start.loans)} · own money ${formatMoney(t.start.equity)}`));
      });
      list.append(h('fieldset', { class: 'player' },
        h('legend', {}, `Player ${i + 1}`),
        h('label', {}, 'Bank name ',
          h('input', {
            type: 'text', maxlength: '24', placeholder: `Player ${i + 1}'s bank`, value: p.name,
            oninput: (e) => { p.name = e.target.value; },
          })),
        h('div', { class: 'types' }, typeButtons)));
    }
  }

  const countButtons = [1, 2, 3, 4].map((n) => h('button', {
    type: 'button', class: `count ${n === count ? 'chosen' : ''}`, 'aria-pressed': String(n === count),
    onclick: () => {
      count = n;
      countButtons.forEach((b, i) => { b.classList.toggle('chosen', i + 1 === n); b.setAttribute('aria-pressed', String(i + 1 === n)); });
      drawPlayers();
      drawSoloNote();
    },
  }, String(n)));

  drawPlayers();
  drawSoloNote();
  root.append(h('main', { class: 'screen setup' },
    h('h1', {}, 'Build your own bank'),
    h('p', { class: 'lead' }, `Run a bank for ${CONFIG.gameLengthQuarters} quarters. Win savers, lend to borrowers, pay your costs and keep your safety buffer green.`),
    h('section', {}, h('h2', {}, 'How many players?'), h('div', { class: 'counts' }, countButtons), soloNote),
    list,
    h('button', {
      type: 'button', class: 'primary',
      onclick: () => onStart(players.slice(0, count).map((p) => ({ name: p.name.trim(), bankType: p.bankType }))),
    }, 'Start the game')));
}

// ---------- pass the device ----------

export function renderPass(root, session, { onReady }) {
  clear(root);
  const bank = currentBank(session);
  root.append(h('main', { class: 'screen pass' },
    h('p', { class: 'small' }, `Quarter ${session.game.quarter} of ${session.game.totalQuarters}`),
    h('h1', {}, `Pass to ${bank.name}`),
    h('p', {}, 'Everyone else, look away while they choose.'),
    h('button', { type: 'button', class: 'primary', onclick: onReady }, `I'm ${bank.name}: show my bank`)));
}

// ---------- decisions ----------

export function renderDecide(root, session, { onSubmit }) {
  clear(root);
  const bank = currentBank(session);
  const bs = bank.balanceSheet;
  const { decisions: limits } = CONFIG;
  const choice = { savingsRate: bank.rates.savings, loanRate: bank.rates.loan, giltTrade: 0, marketing: 0 };
  const averages = session.lastReport?.market.averages;

  function rateControl(name, key, field, range) {
    const { label, text } = explained(name, key);
    const value = h('output', { class: 'value' }, formatRate(choice[field]));
    const input = h('input', {
      type: 'range', min: String(range.min * 100), max: String(range.max * 100), step: String(limits.rateStep * 100),
      value: String(choice[field] * 100), 'aria-label': name,
      oninput: (e) => { choice[field] = Number(e.target.value) / 100; value.textContent = formatRate(choice[field]); },
    });
    const avgKey = field === 'savingsRate' ? 'savingsRate' : 'loanRate';
    return h('div', { class: 'control' },
      h('div', { class: 'control-head' }, label, value), text, input,
      averages ? h('p', { class: 'small' }, `Market average last quarter: ${formatRate(averages[avgKey])}`) : null);
  }

  // Gilts: buy only with whole £m of cash you have; sell only bonds you hold.
  const maxBuy = Math.max(0, Math.floor(bs.reserves + 1e-9));
  const maxSell = Math.max(0, Math.floor(bs.gilts + 1e-9));
  const giltValue = h('output', { class: 'value' }, 'No change');
  const sellButton = h('button', { type: 'button', class: 'step', onclick: () => moveGilts(-1) }, `Sell £1m`);
  const buyButton = h('button', { type: 'button', class: 'step', onclick: () => moveGilts(1) }, `Buy £1m`);
  function moveGilts(step) {
    choice.giltTrade = Math.max(-maxSell, Math.min(maxBuy, choice.giltTrade + step));
    giltValue.textContent = choice.giltTrade === 0 ? 'No change'
      : choice.giltTrade > 0 ? `Buy ${formatMoney(choice.giltTrade)}` : `Sell ${formatMoney(-choice.giltTrade)}`;
    sellButton.disabled = choice.giltTrade <= -maxSell;
    buyButton.disabled = choice.giltTrade >= maxBuy;
  }
  moveGilts(0);
  const gilts = explained('Government bonds', 'gilts');

  const marketing = explained('Marketing', 'marketing');
  const marketingButtons = limits.marketingLevels.map((level) => h('button', {
    type: 'button', class: `option ${level === choice.marketing ? 'chosen' : ''}`, 'aria-pressed': String(level === choice.marketing),
    onclick: () => {
      choice.marketing = level;
      marketingButtons.forEach((b, i) => {
        const on = limits.marketingLevels[i] === level;
        b.classList.toggle('chosen', on); b.setAttribute('aria-pressed', String(on));
      });
    },
  }, level === 0 ? 'None' : formatMoneyExact(level)));

  root.append(h('main', { class: 'screen decide' },
    h('header', { class: 'bank-head' },
      h('p', { class: 'small' }, `Quarter ${session.game.quarter} of ${session.game.totalQuarters}`),
      h('h1', {}, bank.name), typeBadge(bank.bankType)),
    bufferGauge(bank),
    balanceSheet(bank),
    h('section', { class: 'controls' },
      h('h2', {}, 'Your decisions this quarter'),
      rateControl('Savings rate', 'savingsRate', 'savingsRate', limits.savingsRate),
      rateControl('Loan rate', 'loanRate', 'loanRate', limits.loanRate),
      h('div', { class: 'control' },
        h('div', { class: 'control-head' }, gilts.label, giltValue), gilts.text,
        h('div', { class: 'steps' }, sellButton, buyButton),
        h('p', { class: 'small' }, 'Moving money between cash and bonds does not change your safety buffer, but bonds earn a little less and cannot be lent out.')),
      h('div', { class: 'control' },
        h('div', { class: 'control-head' }, marketing.label), marketing.text,
        h('div', { class: 'options' }, marketingButtons))),
    h('button', { type: 'button', class: 'primary', onclick: () => onSubmit({ ...choice }) }, 'Lock in my decisions')));
}

// ---------- quarter report ----------

const PHASE_LINES = [
  ['savers', (p) => [['New savers', formatChange(p.newSavings)], ['Savers who left', formatChange(-p.withdrawals)]]],
  ['repayments', (p) => [['Loans paid back', formatChange(p.repayments)]]],
  ['lending', (p) => [
    ['New loans made', formatChange(-p.newLoans)],
    p.blocked ? ['Lending', 'blocked by the regulator'] : null,
    !p.blocked && p.lostDemand > 0.05 ? ['Borrowers turned away (not enough cash)', formatMoney(p.lostDemand)] : null,
  ]],
  ['interest', (p) => [['Interest earned', formatChange(p.interestIn)], ['Interest paid to savers', formatChange(-p.interestOut)]]],
  ['costs', (p) => [['Running costs', formatChange(-p.runningCosts)], p.marketing > 0 ? ['Marketing', formatChange(-p.marketing)] : null]],
  ['emergency', (p) => [
    p.borrowed > 0.005 ? ['Emergency borrowing taken', formatMoney(p.borrowed)] : null,
    p.repaid > 0.005 ? ['Emergency borrowing paid back', formatMoney(p.repaid)] : null,
  ]],
  ['regulator', (p) => [p.fine > 0 ? ['Regulator fine', formatChange(-p.fine)] : null]],
];

function whatHappened(bankReport) {
  const lines = [];
  for (const [phase, describe] of PHASE_LINES) {
    const p = bankReport.phases.find((x) => x.phase === phase);
    if (p) lines.push(...describe(p).filter(Boolean));
  }
  return [
    h('p', { class: 'small' }, 'How your cash changed this quarter: + is money in, − is money out.'),
    h('dl', { class: 'happened' }, lines.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
  ];
}

function newsFor(bankReport) {
  if (bankReport.failed) return 'Failed: emergency borrowing was more than its own money';
  const news = [];
  if (bankReport.fine > 0) news.push(`Fined ${formatMoney(bankReport.fine)}`);
  if (bankReport.status === 'red') news.push('No new loans next quarter');
  if (bankReport.status === 'amber' && bankReport.fine === 0) news.push('Warning from the regulator');
  return news.join(' · ') || '—';
}

export function renderReport(root, session, { onContinue }) {
  clear(root);
  const { game, lastReport: report } = session;
  const rows = game.banks
    .filter((b) => report.banks[b.id])
    .map((b) => ({ bank: b, r: report.banks[b.id] }));
  const finished = humanBanks(game).length === 0 || game.phase === 'finished';

  root.append(h('main', { class: 'screen report' },
    h('h1', {}, `Quarter ${report.quarter} results`),
    h('p', { class: 'small' },
      `Average savings rate ${formatRate(report.market.averages.savingsRate)} · average loan rate ${formatRate(report.market.averages.loanRate)} · `,
      `${formatMoney(report.market.savingsPool)} of new savings · ${formatMoney(report.market.loanDemand)} of loan demand`),
    h('div', { class: 'table-wrap' },
      h('table', {},
        h('thead', {}, h('tr', {}, ['Bank', 'Savings / loan rate', 'Profit', 'Own money', 'Safety buffer', 'News'].map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, rows.map(({ bank, r }) => h('tr', { class: r.failed ? 'failed' : '' },
          h('th', { scope: 'row' }, bank.name, bank.isComputer ? h('span', { class: 'small' }, ' (computer)') : null),
          h('td', {}, `${formatRate(bank.rates.savings)} / ${formatRate(bank.rates.loan)}`),
          h('td', {}, formatChange(r.profit)),
          h('td', {}, formatMoney(r.closing.equity)),
          h('td', {}, statusPill(r.status, r.lcrPercent)),
          h('td', {}, newsFor(r))))))),
    rows.filter(({ bank }) => !bank.isComputer).map(({ bank, r }) =>
      h('details', { class: 'detail' }, h('summary', {}, `What happened at ${bank.name}`), whatHappened(r))),
    h('button', { type: 'button', class: 'primary', onclick: onContinue }, finished ? 'See final results' : 'Next quarter')));
}

// ---------- end of game ----------

export function renderEnd(root, session, { onNewGame }) {
  clear(root);
  const table = standings(session.game);
  const solo = soloResult(session.game);
  let soloMessage = null;
  if (solo) {
    soloMessage = solo.goalMet
      ? h('p', { class: 'result good' }, 'You beat both computer banks with no red quarters. Solo goal met!')
      : h('p', { class: 'result' }, !solo.survived ? 'Your bank failed. Try keeping more cash or bonds next time.'
        : !solo.aheadOfComputers ? 'A computer bank grew faster than yours. Try again!'
          : 'You beat the computer banks, but had a red quarter. Try to stay out of the red.');
  }
  root.append(h('main', { class: 'screen end' },
    h('h1', {}, 'Final results'),
    soloMessage,
    h('div', { class: 'table-wrap' },
      h('table', {},
        h('thead', {}, h('tr', {}, ['', 'Bank', 'Own money', 'Growth', 'Green quarters', 'Score'].map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, table.map((row) => h('tr', { class: row.survived ? '' : 'failed' },
          h('td', {}, row.survived ? String(row.rank) : '✗'),
          h('th', { scope: 'row' }, row.name, ' ', typeBadge(row.bankType), row.isComputer ? h('span', { class: 'small' }, ' (computer)') : null),
          h('td', {}, `${formatMoney(row.startingEquity)} → ${formatMoney(row.equity)}`),
          h('td', {}, formatPercent(row.growthPercent)),
          h('td', {}, String(row.greenQuarters)),
          h('td', {}, row.survived ? String(Math.round(row.score)).replace('-', '−') : 'failed')))))),
    h('p', { class: 'small' }, `Score = growth in own money (%) + ${CONFIG.greenQuarterBonus} points for every green quarter.`),
    h('button', { type: 'button', class: 'primary', onclick: onNewGame }, 'Play again')));
}
