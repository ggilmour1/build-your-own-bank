// The game's screens. Each one draws into the root element and calls back with what the player chose.
// No game rules live here: the engine decides everything; the screens only show it and collect choices.

import { CONFIG } from '../engine/config.js';
import { BANK_TYPES, BANK_TYPE_IDS, getBankType } from '../engine/bankTypes.js';
import { lcrPercent, safetyBufferStatus } from '../engine/ratios.js';
import { standings, soloResult } from '../engine/score.js';
import { COMPUTER_BANKS } from '../engine/state.js';
import { currentBank, humanBanks } from './modes/hotseat.js';
import { h, svg, clear } from './dom.js';
import { growthSeries, bufferHistory, tipsFor } from './history.js';
import { describeSave } from './save.js';
import { adviceFor, newsBriefing, explainQuarter } from './coach.js';
import { getNews } from '../engine/news.js';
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

// This quarter's market news, shown before players decide.
function newsCard(game, { withHint = true } = {}) {
  const news = newsBriefing(game);
  return h('section', { class: 'news', 'aria-label': 'Market news' },
    h('p', { class: 'news-label' }, `Market news · quarter ${game.quarter}`),
    h('h2', {}, news.headline),
    h('p', {}, news.detail),
    withHint ? h('p', { class: 'small' }, news.hint) : null);
}

function adviserCard(game, bank, lastReport) {
  const tips = adviceFor(game, bank, lastReport);
  return h('section', { class: 'adviser', 'aria-label': 'Adviser' },
    h('h2', {}, 'Your adviser says'),
    h('ul', {}, tips.map((t) => h('li', { class: t.kind }, t.text))));
}

function menuButton(onMenu) {
  return onMenu ? h('button', { type: 'button', class: 'link', onclick: onMenu }, 'Back to the start screen (your game is saved)') : null;
}

function typeBadge(bankType) {
  return h('span', { class: `badge ${bankType}` }, getBankType(bankType).name);
}

// ---------- setup ----------

export function renderSetup(root, { onStart, saved = null, onResume }) {
  clear(root);
  let count = 1;
  const players = [0, 1, 2, 3].map(() => ({ name: '', bankType: 'traditional' }));
  const list = h('div', { class: 'players' });
  const soloNote = h('p', { class: 'small' });
  function drawSoloNote() {
    soloNote.textContent = count === 1
      ? `Playing alone, you take on two computer banks: ${COMPUTER_BANKS.map((c) => `${c.name} (${getBankType(c.bankType).name.toLowerCase()})`).join(' and ')}. They keep the same rates all game and stop lending before their safety buffer gets low. Your goal: grow your own money faster than the computer bank of your own type, with no red quarters.`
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
    saved ? h('section', { class: 'resume' },
      h('h2', {}, 'Carry on where you left off'),
      h('p', {}, describeSave(saved)),
      h('button', { type: 'button', class: 'primary', onclick: () => onResume(saved) }, 'Continue the game'),
      h('p', { class: 'small' }, 'Or set up a new game below. Starting a new game replaces the saved one.')) : null,
    h('section', {}, h('h2', {}, 'How many players?'), h('div', { class: 'counts' }, countButtons), soloNote),
    list,
    h('button', {
      type: 'button', class: 'primary',
      onclick: () => onStart(players.slice(0, count).map((p) => ({ name: p.name.trim(), bankType: p.bankType }))),
    }, 'Start the game')));
}

// ---------- pass the device ----------

export function renderPass(root, session, { onReady, onMenu }) {
  clear(root);
  const bank = currentBank(session);
  root.append(h('main', { class: 'screen pass' },
    h('p', { class: 'small' }, `Quarter ${session.game.quarter} of ${session.game.totalQuarters}`),
    h('h1', {}, `Pass to ${bank.name}`),
    h('p', {}, 'Everyone else, look away while they choose.'),
    newsCard(session.game, { withHint: false }),
    h('button', { type: 'button', class: 'primary', onclick: onReady }, `I'm ${bank.name}: show my bank`),
    menuButton(onMenu)));
}

// ---------- decisions ----------

export function renderDecide(root, session, { onSubmit, onMenu }) {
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
      averages ? h('p', { class: 'small' }, `Market average last quarter: ${formatRate(averages[avgKey])}`) : null,
      field === 'loanRate'
        ? h('p', { class: 'small' }, `The loans you already have earn ${formatRate(bank.loanBookRate ?? bank.rates.loan)} on average. A new loan rate only applies to new borrowers.`)
        : null);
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
    newsCard(session.game),
    adviserCard(session.game, bank, session.lastReport),
    bufferGauge(bank),
    balanceSheet(bank),
    h('section', { class: 'controls' },
      h('h2', {}, 'Your decisions this quarter'),
      rateControl('Savings rate', 'savingsRate', 'savingsRate', limits.savingsRate),
      rateControl('Loan rate', 'loanRate', 'loanRate', limits.loanRate),
      h('div', { class: 'control' },
        h('div', { class: 'control-head' }, gilts.label, giltValue), gilts.text,
        h('div', { class: 'steps' }, sellButton, buyButton),
        h('p', { class: 'small' }, 'Moving money between cash and bonds does not change your safety buffer. Bonds earn a little more than cash, but cannot be lent out until you sell them.')),
      h('div', { class: 'control' },
        h('div', { class: 'control-head' }, marketing.label), marketing.text,
        h('div', { class: 'options' }, marketingButtons))),
    h('button', { type: 'button', class: 'primary', onclick: () => onSubmit({ ...choice }) }, 'Lock in my decisions'),
    menuButton(onMenu)));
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

export function renderReport(root, session, { onContinue, onMenu }) {
  clear(root);
  const { game, lastReport: report } = session;
  const rows = game.banks
    .filter((b) => report.banks[b.id])
    .map((b) => ({ bank: b, r: report.banks[b.id] }));
  const finished = humanBanks(game).length === 0 || game.phase === 'finished';

  root.append(h('main', { class: 'screen report' },
    h('h1', {}, `Quarter ${report.quarter} results`),
    h('p', { class: 'news-line' }, h('strong', {}, 'This quarter\'s news: '), getNews(report.news).headline, '. ', getNews(report.news).detail),
    h('p', { class: 'small' },
      `Average savings rate ${formatRate(report.market.averages.savingsRate)} · average loan rate ${formatRate(report.market.averages.loanRate)} · `,
      `${formatMoney(report.market.savingsPool)} of new savings · ${formatMoney(report.market.loanDemand)} of loan demand`),
    h('div', { class: 'table-wrap' },
      h('table', {},
        h('thead', {}, h('tr', {}, ['Bank', 'Savings / loan rate', 'Profit', 'Own money', 'Safety buffer', 'Regulator'].map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, rows.map(({ bank, r }) => h('tr', { class: r.failed ? 'failed' : '' },
          h('th', { scope: 'row' }, bank.name, bank.isComputer ? h('span', { class: 'small' }, ' (computer)') : null),
          h('td', {}, `${formatRate(bank.rates.savings)} / ${formatRate(bank.rates.loan)}`),
          h('td', {}, formatChange(r.profit)),
          h('td', {}, formatMoney(r.closing.equity)),
          h('td', {}, statusPill(r.status, r.lcrPercent)),
          h('td', {}, newsFor(r))))))),
    rows.filter(({ bank }) => !bank.isComputer).map(({ bank, r }) =>
      h('section', { class: 'why' },
        h('h2', {}, `Why it happened at ${bank.name}`),
        h('ul', {}, explainQuarter(report, game, bank.id).map((line) => {
          const [topic, ...rest] = line.split(': ');
          return h('li', {}, h('strong', {}, `${topic}: `), rest.join(': '));
        })),
        h('details', { class: 'detail' }, h('summary', {}, 'Every cash movement'), whatHappened(r)))),
    h('button', { type: 'button', class: 'primary', onclick: onContinue }, finished ? 'See final results' : 'Next quarter'),
    menuButton(onMenu)));
}

// ---------- end of game ----------

const BANK_COLOURS = ['#1f5fd1', '#c2410c', '#0f766e', '#7c3aed', '#4b5563', '#9ca3af'];

// Line chart: growth in own money (%) after each quarter, one line per bank.
function growthChart(game) {
  const W = 640, H = 280, left = 48, right = 56, top = 16, bottom = 36;
  const lines = game.banks.map((bank, i) => ({ bank, colour: BANK_COLOURS[i % BANK_COLOURS.length], points: growthSeries(bank) }));
  const values = lines.flatMap((l) => l.points.map((p) => p.growthPercent));
  const yMin = Math.min(0, Math.floor(Math.min(...values) / 10) * 10);
  const yMax = Math.max(10, Math.ceil(Math.max(...values) / 10) * 10);
  const tickStep = yMax - yMin > 80 ? 20 : 10;
  const x = (q) => left + (q / game.totalQuarters) * (W - left - right);
  const y = (v) => top + ((yMax - v) / (yMax - yMin)) * (H - top - bottom);

  const grid = [];
  for (let v = yMin; v <= yMax; v += tickStep) {
    grid.push(svg('line', { x1: left, x2: W - right, y1: y(v), y2: y(v), class: v === 0 ? 'axis' : 'grid' }));
    grid.push(svg('text', { x: left - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, `${v}%`));
  }
  const xTicks = [0, 3, 6, 9, 12].filter((q) => q <= game.totalQuarters).map((q) =>
    svg('text', { x: x(q), y: H - bottom + 20, 'text-anchor': 'middle', class: 'tick' }, q === 0 ? 'Start' : `Q${q}`));

  // End labels: placed beside each line's last point, nudged apart so close finishes don't overlap.
  const labelY = new Map();
  const ends = lines.map((l) => ({ l, y: y(l.points.at(-1).growthPercent) })).sort((a, b) => a.y - b.y);
  let previous = -Infinity;
  for (const end of ends) {
    const placed = Math.max(end.y, previous + 15);
    labelY.set(end.l, placed);
    previous = placed;
  }

  const drawn = lines.map((l) => {
    const last = l.points.at(-1);
    return svg('g', {},
      svg('polyline', {
        points: l.points.map((p) => `${x(p.quarter)},${y(p.growthPercent)}`).join(' '),
        fill: 'none', stroke: l.colour, 'stroke-width': l.bank.isComputer ? 2 : 3,
        'stroke-dasharray': l.bank.isComputer ? '6 4' : null, 'stroke-linejoin': 'round',
      }),
      svg('circle', { cx: x(last.quarter), cy: y(last.growthPercent), r: 4, fill: l.colour }),
      svg('text', { x: x(last.quarter) + 8, y: labelY.get(l) + 4, class: 'end-label', fill: l.colour }, formatPercent(last.growthPercent)));
  });

  const summary = lines.map((l) => `${l.bank.name} ${formatPercent(l.points.at(-1).growthPercent)}`).join(', ');
  return h('figure', { class: 'chart' },
    svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Growth in own money over the game: ${summary}` }, grid, xTicks, drawn),
    h('figcaption', { class: 'legend' }, lines.map((l) => h('span', { class: 'key' },
      h('span', { class: `swatch ${l.bank.isComputer ? 'dashed' : ''}`, style: `border-color:${l.colour}` }),
      l.bank.name, l.bank.isComputer ? ' (computer)' : ''))));
}

// A row of coloured squares per bank: its safety buffer at the end of every quarter.
function bufferTable(game) {
  const quarters = Array.from({ length: game.totalQuarters }, (_, i) => i + 1);
  return h('div', { class: 'table-wrap' },
    h('table', { class: 'buffers' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Bank'), quarters.map((q) => h('th', { scope: 'col' }, `Q${q}`)))),
      h('tbody', {}, game.banks.map((bank) => {
        const byQuarter = new Map(bufferHistory(bank).map((b) => [b.quarter, b]));
        return h('tr', {},
          h('th', { scope: 'row' }, bank.name),
          quarters.map((q) => {
            const b = byQuarter.get(q);
            return b
              ? h('td', { class: `cell ${b.status}`, title: `Quarter ${q}: ${STATUS_LABEL[b.status]}, ${b.percent}%` }, `${b.percent}`)
              : h('td', { class: 'cell none' }, '–');
          }));
      }))));
}

export function renderEnd(root, session, { onNewGame }) {
  clear(root);
  const { game } = session;
  const table = standings(game);
  const solo = soloResult(game);
  let soloMessage = null;
  if (solo) {
    soloMessage = solo.goalMet
      ? h('p', { class: 'result good' }, `You beat ${solo.rival} with no red quarters. Solo goal met!${solo.aheadOfBoth ? ' You even beat both computer banks.' : ''}`)
      : h('p', { class: 'result' }, !solo.survived ? 'Your bank failed. Try keeping more cash or bonds next time.'
        : !solo.aheadOfRival ? `${solo.rival} grew its own money faster than you. Try again!`
          : `You beat ${solo.rival}, but had a red quarter. Try to stay out of the red.`);
  }
  const players = game.banks.filter((b) => !b.isComputer);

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

    h('h2', {}, 'How each bank grew its own money'),
    growthChart(game),

    h('h2', {}, 'Safety buffer, quarter by quarter'),
    h('p', { class: 'small' }, 'Green is 100% or more, amber is 75% to 99%, red is below 75%.'),
    bufferTable(game),

    players.map((bank) => {
      const tips = tipsFor(bank);
      return tips.length ? h('section', { class: 'tips' }, h('h2', {}, `How did ${bank.name} do?`), h('ul', {}, tips.map((t) => h('li', {}, t)))) : null;
    }),

    h('button', { type: 'button', class: 'primary', onclick: onNewGame }, 'Play again')));
}
