// Starts the game in hot-seat mode and swaps screens as the players move through each quarter.

import { createGame } from './engine/state.js';
import { startSession, showBank, collectDecision, continueAfterReport } from './ui/modes/hotseat.js';
import { renderSetup, renderPass, renderDecide, renderReport, renderEnd } from './ui/screens.js';

const root = document.getElementById('app');
let session = null;

function show(next) {
  session = next;
  window.scrollTo(0, 0);
  switch (session.screen) {
    case 'pass': return renderPass(root, session, { onReady: () => show(showBank(session)) });
    case 'decide': return renderDecide(root, session, { onSubmit: (decision) => show(collectDecision(session, decision)) });
    case 'report': return renderReport(root, session, { onContinue: () => show(continueAfterReport(session)) });
    case 'end': return renderEnd(root, session, { onNewGame: setup });
    default: throw new Error(`Unknown screen ${session.screen}`);
  }
}

function setup() {
  session = null;
  window.scrollTo(0, 0);
  renderSetup(root, {
    onStart: (players) => show(startSession(createGame({ players, seed: `game-${Date.now()}` }))),
  });
}

setup();
