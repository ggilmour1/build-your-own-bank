// Market news: each quarter starts with a headline that changes the market for every bank.
// The news for the whole game is drawn when the game is created, from the game's seed,
// so every new game is different but a saved or replayed game always gets the same news.
// Players see the headline before they decide, so they can react to it.
//
// Effects are multipliers (1 = no change):
//   savings       size of the pool of new savings
//   loans         loan demand
//   withdrawals   normal withdrawals by existing savers
//   rateResponse  how strongly savers and borrowers chase a better rate
//   marketing     how well marketing works

import { CONFIG } from './config.js';

function deepFreeze(obj) {
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') deepFreeze(value);
  }
  return Object.freeze(obj);
}

export const NEWS = deepFreeze({
  quiet: {
    headline: 'A quiet quarter',
    detail: 'Nothing unusual is happening in the town.',
    hint: 'A good time to try one change and see what it does.',
    weight: 2,
    effects: {},
  },
  housingBoom: {
    headline: 'House prices are rising: more people want loans',
    detail: 'Loan demand is 50% higher than usual.',
    hint: 'Borrowers are everywhere. If you have spare cash, you could lend more, or even charge a little more.',
    weight: 1.5,
    effects: { loans: 1.5 },
  },
  businessWorry: {
    headline: 'Businesses are worried: fewer want to borrow',
    detail: 'Loan demand is 40% lower than usual.',
    hint: 'There are fewer borrowers to share. A lower loan rate wins a bigger share, or you could keep your cash safe in bonds.',
    weight: 1,
    effects: { loans: 0.6 },
  },
  payRise: {
    headline: 'Pay rises: people have more to save',
    detail: 'There are 50% more new savings looking for a bank.',
    hint: 'Lots of new savers. A good savings rate now could fill up your cash for lending later.',
    weight: 1.5,
    effects: { savings: 1.5 },
  },
  spending: {
    headline: 'Big spending season: people dip into their savings',
    detail: 'Half the usual new savings, and more savers take money out.',
    hint: 'Cash will leave your bank. Keep enough so your safety buffer stays green.',
    weight: 1,
    effects: { savings: 0.5, withdrawals: 1.3 },
  },
  rateHunt: {
    headline: 'Money tips on TV: everyone hunts for the best rate',
    detail: 'Savers and borrowers move for even a small difference in rates.',
    hint: 'The best savings rate and the lowest loan rate win far more customers than usual this quarter.',
    weight: 1,
    effects: { rateResponse: 2 },
  },
  newFactory: {
    headline: 'A new factory opens: the town is busy',
    detail: '25% more new savings and 25% more loan demand.',
    hint: 'More savers and more borrowers. A good quarter to grow.',
    weight: 1,
    effects: { savings: 1.25, loans: 1.25 },
  },
  bankRumours: {
    headline: 'Rumours about banks: savers are nervous',
    detail: 'More savers than usual take their money out, and fewer new savers arrive.',
    hint: 'Your safety buffer will be tested. Holding some extra cash or bonds this quarter is wise.',
    weight: 0.75,
    effects: { savings: 0.8, withdrawals: 1.4 },
  },
  cheapAdverts: {
    headline: 'Cheap TV adverts this quarter',
    detail: 'Marketing works twice as well as usual.',
    hint: 'If you were thinking about marketing, this is the quarter to do it.',
    weight: 1,
    effects: { marketing: 2 },
  },
});

export const NEWS_IDS = Object.freeze(Object.keys(NEWS));

const NO_EFFECT = Object.freeze({ savings: 1, loans: 1, withdrawals: 1, rateResponse: 1, marketing: 1 });

export function getNews(id) {
  return NEWS[id] || NEWS.quiet;
}

// Every effect filled in, with 1 for "no change".
export function newsEffects(id) {
  return { ...NO_EFFECT, ...getNews(id).effects };
}

// Draw the news for a whole game. The first quarter is always quiet, so players can learn the game,
// and the same news never comes two quarters running.
export function drawNewsSchedule(rng, quarters = CONFIG.gameLengthQuarters) {
  const schedule = ['quiet'];
  while (schedule.length < quarters) {
    const options = NEWS_IDS.filter((id) => id !== schedule.at(-1));
    const total = options.reduce((sum, id) => sum + NEWS[id].weight, 0);
    let pick = rng.next() * total;
    let chosen = options.at(-1);
    for (const id of options) {
      pick -= NEWS[id].weight;
      if (pick < 0) { chosen = id; break; }
    }
    schedule.push(chosen);
  }
  return schedule;
}

// The news for a quarter of a game (quiet if the game has none).
export function newsForQuarter(game, quarter = game.quarter) {
  return game.newsSchedule?.[quarter - 1] || 'quiet';
}
