// Starts the game in hot-seat mode and swaps screens as the players move through each quarter.
// The game is saved in the browser after every screen, so it can be picked up again later.

import { createGame } from './engine/state.js';
import { startSession, showBank, collectDecision, continueAfterReport } from './ui/modes/hotseat.js';
import { renderSetup, renderPass, renderDecide, renderReport, renderEnd } from './ui/screens.js';
import { browserStorage, saveSession, loadSession, clearSave } from './ui/save.js';

const root = document.getElementById('app');
const storage = browserStorage();
let session = null;

function show(next) {
  session = next;
  saveSession(storage, session);
  window.scrollTo(0, 0);
  const onMenu = setup;
  switch (session.screen) {
    case 'pass': return renderPass(root, session, { onReady: () => show(showBank(session)), onMenu });
    case 'decide': return renderDecide(root, session, { onSubmit: (decision) => show(collectDecision(session, decision)), onMenu });
    case 'report': return renderReport(root, session, { onContinue: () => show(continueAfterReport(session)), onMenu });
    case 'end': return renderEnd(root, session, { onNewGame: setup });
    default: throw new Error(`Unknown screen ${session.screen}`);
  }
}

function setup() {
  session = null;
  window.scrollTo(0, 0);
  renderSetup(root, {
    saved: loadSession(storage),
    onResume: (saved) => show(saved),
    onStart: (players) => {
      clearSave(storage);
      show(startSession(createGame({ players, seed: `game-${Date.now()}` })));
    },
  });
}

setup();
