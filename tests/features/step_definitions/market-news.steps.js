import { Given, When, Then } from '@cucumber/cucumber';
import assert from 'node:assert/strict';

import { createGame } from '../../../src/engine/state.js';
import { resolveQuarter } from '../../../src/engine/quarter.js';
import { getNews, newsForQuarter } from '../../../src/engine/news.js';
import { lcrPercent } from '../../../src/engine/ratios.js';
import { adviceFor } from '../../../src/ui/coach.js';

const TWO_PLAYERS = [{ bankType: 'traditional' }, { bankType: 'challenger' }];
const MEASURES = { 'loan demand': 'loanDemand', 'pool of new savings': 'savingsPool' };
const CHANGES = { '1.5 times': 1.5, '1.25 times': 1.25, half: 0.5 };

function withNews(newsId) {
  const game = createGame({ players: TWO_PLAYERS, seed: 'feature-news' });
  return { ...game, newsSchedule: game.newsSchedule.map(() => newsId) };
}

Given('a new game with the seed {string}', function (seed) {
  this.game = createGame({ players: [{ bankType: 'traditional' }], seed });
});

Then('the news for quarter {int} is {string}', function (quarter, headline) {
  assert.equal(getNews(newsForQuarter(this.game, quarter)).headline, headline);
});

When('{int} games are started with different seeds', function (count) {
  this.schedules = Array.from({ length: count }, (_, i) =>
    createGame({ players: [{ bankType: 'traditional' }], seed: `feature-${i}` }).newsSchedule.join());
});

Then('at least {int} of them have a different run of news', function (min) {
  assert.ok(new Set(this.schedules).size >= min);
});

Given('a game for 2 players where every quarter\'s news is {string}', function (newsId) {
  this.game = withNews(newsId);
});

When('a quarter is played', function () {
  this.report = resolveQuarter(this.game, {}).report;
  this.quietReport = resolveQuarter(withNews('quiet'), {}).report;
});

Then(/^the (loan demand|pool of new savings) is (1\.5 times|1\.25 times|half) what it is in a quiet quarter$/, function (measure, change) {
  const key = MEASURES[measure];
  const expected = this.quietReport.market[key] * CHANGES[change];
  assert.ok(Math.abs(this.report.market[key] - expected) < 1e-9, `${this.report.market[key]} is not ${expected}`);
});

Given('a challenger bank whose safety buffer has fallen below {int}%', function (limit) {
  this.game = createGame({ players: [{ bankType: 'challenger' }], seed: 'feature-low' });
  const bs = this.game.banks[0].balanceSheet;
  bs.reserves -= 2;
  bs.loans += 2;
  assert.ok(lcrPercent(this.game.banks[0]) < limit);
});

Then('the adviser\'s first tip is a warning that says {string}', function (words) {
  const [first] = adviceFor(this.game, this.game.banks[0], null);
  assert.equal(first.kind, 'warning');
  assert.ok(first.text.includes(words), first.text);
});
