// Hot-seat mode: players take turns on one device.
// A pure state machine, so it can be unit tested without a screen.
// A later projector mode only needs its own way to collect the same decisions
// ({ [bankId]: decision }) and hand them to resolveQuarter.
//
// Screens, in order, each quarter:
//   pass (to player 1) -> decide -> pass (to player 2) -> decide -> ... -> report
// With one human player there is no pass screen.

import { resolveQuarter } from '../../engine/quarter.js';

export function humanBanks(game) {
  return game.banks.filter((b) => !b.isComputer && b.status === 'active');
}

export function startSession(game) {
  return beginQuarter({ game, screen: null, queue: [], current: null, decisions: {}, lastReport: null });
}

export function beginQuarter(session) {
  const queue = humanBanks(session.game).map((b) => b.id);
  if (queue.length === 0 || session.game.phase === 'finished') {
    return { ...session, screen: 'end', queue: [], current: null, decisions: {} };
  }
  return {
    ...session,
    queue,
    current: queue[0],
    decisions: {},
    screen: queue.length > 1 ? 'pass' : 'decide',
  };
}

// The player whose turn it is has the device and wants to see their bank.
export function showBank(session) {
  if (session.screen !== 'pass') throw new Error('Not on the pass screen');
  return { ...session, screen: 'decide' };
}

// Collect one player's decision. When everyone has chosen, the quarter is played.
export function collectDecision(session, decision) {
  if (session.screen !== 'decide') throw new Error('Not on the decision screen');
  const decisions = { ...session.decisions, [session.current]: decision };
  const nextIndex = session.queue.indexOf(session.current) + 1;

  if (nextIndex < session.queue.length) {
    return { ...session, decisions, current: session.queue[nextIndex], screen: 'pass' };
  }

  const { game, report } = resolveQuarter(session.game, decisions);
  return { ...session, game, decisions: {}, current: null, lastReport: report, screen: 'report' };
}

// After everyone has seen the results: the next quarter, or the end of the game.
export function continueAfterReport(session) {
  if (session.screen !== 'report') throw new Error('Not on the report screen');
  return beginQuarter(session);
}

export function currentBank(session) {
  return session.game.banks.find((b) => b.id === session.current) || null;
}
