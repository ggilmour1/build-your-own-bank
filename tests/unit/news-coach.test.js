import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../../src/engine/config.js';
import { createGame } from '../../src/engine/state.js';
import { createRng } from '../../src/engine/rng.js';
import { resolveQuarter } from '../../src/engine/quarter.js';
import { NEWS_IDS, drawNewsSchedule, newsEffects, newsForQuarter } from '../../src/engine/news.js';
import { lcrPercent } from '../../src/engine/ratios.js';
import { adviceFor, explainQuarter, newsBriefing } from '../../src/ui/coach.js';

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg ?? `${a} is not ${b}`);

function gameWithNews(newsId, players = [{ name: 'Ava', bankType: 'traditional' }, { name: 'Ben', bankType: 'challenger' }]) {
  const game = createGame({ players, seed: 'news-test' });
  return { ...game, newsSchedule: game.newsSchedule.map(() => newsId) };
}

function phaseOf(report, bankId, phase) {
  return report.banks[bankId].phases.find((p) => p.phase === phase);
}

describe('market news schedule', () => {
  test('every game has one news item per quarter, starting quiet, never the same twice in a row', () => {
    for (let i = 0; i < 300; i++) {
      const schedule = drawNewsSchedule(createRng(i), CONFIG.gameLengthQuarters);
      assert.equal(schedule.length, CONFIG.gameLengthQuarters);
      assert.equal(schedule[0], 'quiet');
      schedule.forEach((id, q) => {
        assert.ok(NEWS_IDS.includes(id), `unknown news ${id}`);
        if (q > 0) assert.notEqual(id, schedule[q - 1], `repeat in quarter ${q + 1}`);
      });
    }
  });

  test('the same seed always gives the same news; different seeds give different games', () => {
    const a = createGame({ players: [{ bankType: 'traditional' }], seed: 'class-3B' });
    const b = createGame({ players: [{ bankType: 'traditional' }], seed: 'class-3B' });
    assert.deepEqual(a.newsSchedule, b.newsSchedule);
    const distinct = new Set(Array.from({ length: 20 }, (_, i) =>
      createGame({ players: [{ bankType: 'traditional' }], seed: `game-${i}` }).newsSchedule.join()));
    assert.ok(distinct.size >= 18, `only ${distinct.size} different news runs in 20 games`);
  });

  test('every kind of news turns up across many games', () => {
    const seen = new Set();
    for (let i = 0; i < 100; i++) drawNewsSchedule(createRng(i), 12).forEach((id) => seen.add(id));
    assert.deepEqual([...seen].sort(), [...NEWS_IDS].sort());
  });

  test('each quarter report says which news it played, matching the schedule', () => {
    let game = createGame({ players: [{ bankType: 'challenger' }], seed: 'report-news' });
    const schedule = game.newsSchedule;
    while (game.phase !== 'finished') {
      const { game: next, report } = resolveQuarter(game, {});
      assert.equal(report.news, schedule[report.quarter - 1]);
      assert.equal(newsForQuarter(game), report.news);
      game = next;
    }
  });
});

describe('what the news does to the market', () => {
  const quiet = resolveQuarter(gameWithNews('quiet'), {}).report;

  test('a housing boom means 50% more loan demand', () => {
    const boom = resolveQuarter(gameWithNews('housingBoom'), {}).report;
    near(boom.market.loanDemand, quiet.market.loanDemand * 1.5);
  });

  test('pay rises mean 50% more new savings', () => {
    const rise = resolveQuarter(gameWithNews('payRise'), {}).report;
    near(rise.market.savingsPool, quiet.market.savingsPool * 1.5);
  });

  test('bank rumours make more savers take their money out', () => {
    const rumours = resolveQuarter(gameWithNews('bankRumours'), {}).report;
    for (const id of ['p1', 'p2']) {
      assert.ok(phaseOf(rumours, id, 'savers').withdrawals > phaseOf(quiet, id, 'savers').withdrawals);
    }
  });

  test('when everyone hunts for the best rate, the best savings rate wins an even bigger share', () => {
    const decisions = { p1: { savingsRate: 0.045 } };
    const calm = resolveQuarter(gameWithNews('quiet'), decisions).report;
    const hunt = resolveQuarter(gameWithNews('rateHunt'), decisions).report;
    const share = (r) => phaseOf(r, 'p1', 'savers').newSavings / r.market.savingsPool;
    assert.ok(share(hunt) > share(calm));
  });

  test('cheap adverts make the same marketing win more savers', () => {
    const decisions = { p1: { marketing: 0.25 } };
    const calm = resolveQuarter(gameWithNews('quiet'), decisions).report;
    const adverts = resolveQuarter(gameWithNews('cheapAdverts'), decisions).report;
    assert.ok(phaseOf(adverts, 'p1', 'savers').newSavings > phaseOf(calm, 'p1', 'savers').newSavings);
  });

  test('a quiet quarter changes nothing', () => {
    assert.deepEqual(newsEffects('quiet'), { savings: 1, loans: 1, withdrawals: 1, rateResponse: 1, marketing: 1 });
  });

  test('government bonds earn a little more than cash', () => {
    const { report } = resolveQuarter(gameWithNews('quiet'), { p1: { giltTrade: 0 } });
    const interest = phaseOf(report, 'p1', 'interest');
    const opening = report.banks.p1.opening;
    const fromCashAndGilts = opening.reserves * CONFIG.bankRate * 0.25 + opening.gilts * (CONFIG.bankRate + CONFIG.giltPremium) * 0.25;
    const fromLoans = opening.loans * 0.065 * 0.25;
    near(interest.interestIn, fromLoans + fromCashAndGilts);
    assert.ok(CONFIG.giltPremium > 0);
  });
});

describe('the adviser', () => {
  test('always gives one or two tips, and never two of the same kind', () => {
    const rng = createRng(7);
    for (let i = 0; i < 50; i++) {
      let session = { game: createGame({ players: [{ bankType: i % 2 ? 'challenger' : 'traditional' }], seed: `adv-${i}` }), report: null };
      while (session.game.phase !== 'finished' && session.game.banks[0].status === 'active') {
        const tips = adviceFor(session.game, session.game.banks[0], session.report);
        assert.ok(tips.length >= 1 && tips.length <= 2);
        assert.ok(new Set(tips.map((t) => t.kind)).size === tips.length);
        const { game, report } = resolveQuarter(session.game, { p1: { savingsRate: rng.between(0, 0.08), loanRate: rng.between(0.02, 0.15) } });
        session = { game, report };
      }
    }
  });

  test('a low safety buffer gets a warning to raise the loan rate', () => {
    const game = createGame({ players: [{ bankType: 'challenger' }], seed: 'low' });
    const bank = game.banks[0];
    bank.balanceSheet.reserves -= 2;
    bank.balanceSheet.loans += 2;
    assert.ok(lcrPercent(bank) < 110);
    const [first] = adviceFor(game, bank, null);
    assert.equal(first.kind, 'warning');
    assert.match(first.text, /raise your loan rate/);
  });

  test('a challenger with a big safety buffer gets an idea to lend more or buy bonds', () => {
    const game = createGame({ players: [{ bankType: 'challenger' }], seed: 'high' });
    const bank = game.banks[0];
    bank.balanceSheet.loans -= 5;
    bank.balanceSheet.reserves += 5;
    assert.ok(lcrPercent(bank) >= 140);
    const tips = adviceFor(game, bank, null);
    assert.ok(tips.some((t) => t.kind === 'idea' && /Lower your loan rate/.test(t.text)));
  });

  test('a traditional bank is told its loyal customers mean it can charge a little more', () => {
    const game = createGame({ players: [{ bankType: 'traditional' }], seed: 'loyal' });
    const tips = adviceFor(game, game.banks[0], null);
    assert.ok(tips.some((t) => /loyal customers/.test(t.text)));
    assert.ok(!tips.some((t) => /Lower your loan rate/.test(t.text)));
  });

  test('a bank blocked by the regulator is told it cannot lend', () => {
    const game = createGame({ players: [{ bankType: 'traditional' }], seed: 'blocked' });
    game.banks[0].lendingBlocked = true;
    assert.match(adviceFor(game, game.banks[0], null)[0].text, /cannot make new loans/);
  });

  test('borrowers turned away last quarter are pointed out', () => {
    const start = gameWithNews('housingBoom', [{ bankType: 'challenger' }]);
    const { game, report } = resolveQuarter(start, { p1: { loanRate: 0.03, savingsRate: 0.045 } });
    assert.ok(phaseOf(report, 'p1', 'lending').lostDemand > 0.5);
    const bank = game.banks[0];
    if (lcrPercent(bank) >= 110 && !bank.lendingBlocked) {
      assert.ok(adviceFor(game, bank, report).some((t) => /turned away/.test(t.text)));
    }
  });

  test('the news briefing for a quarter has a headline, detail and hint', () => {
    const b = newsBriefing(gameWithNews('housingBoom'));
    assert.match(b.headline, /loans/);
    assert.ok(b.detail && b.hint);
  });
});

describe('why it happened', () => {
  test('explains savers, borrowers, profit and the safety buffer for each human bank', () => {
    const { game, report } = resolveQuarter(gameWithNews('quiet'), {});
    for (const id of ['p1', 'p2']) {
      const lines = explainQuarter(report, game, id);
      assert.deepEqual(lines.map((l) => l.split(':')[0]), ['Savers', 'Borrowers', 'Profit', 'Safety buffer']);
    }
  });

  test('a savings rate below the market average is given as the reason savers left', () => {
    const { game, report } = resolveQuarter(gameWithNews('quiet'), { p1: { savingsRate: 0.01 } });
    assert.match(explainQuarter(report, game, 'p1')[0], /below the market average/);
  });

  test('running out of cash is given as the reason borrowers were turned away', () => {
    const { game, report } = resolveQuarter(gameWithNews('housingBoom', [{ bankType: 'challenger' }]), { p1: { loanRate: 0.03 } });
    assert.match(explainQuarter(report, game, 'p1')[1], /turned away/);
  });

  test('profit is compared with last quarter', () => {
    let { game } = resolveQuarter(gameWithNews('quiet'), {});
    const { game: after, report } = resolveQuarter(game, { p1: { marketing: 0.5 } });
    assert.match(explainQuarter(report, after, 'p1')[2], /less than last quarter/);
  });
});
