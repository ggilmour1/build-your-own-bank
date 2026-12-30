// Save and resume: the game is saved in the browser after every screen, so it survives
// a closed tab, a flat battery or the end of a lesson. Nothing leaves the device.
// Functions take the storage object (window.localStorage in the browser) so they can be tested.

export const SAVE_KEY = 'build-your-own-bank:save';
const SAVE_VERSION = 1;
const SCREENS = ['pass', 'decide', 'report'];

// localStorage can be missing or blocked (some private-browsing modes): then the game simply isn't saved.
export function browserStorage() {
  try {
    const storage = globalThis.localStorage;
    const probe = `${SAVE_KEY}:probe`;
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

export function saveSession(storage, session, now = Date.now()) {
  if (!storage) return false;
  try {
    if (session.screen === 'end') {
      storage.removeItem(SAVE_KEY); // a finished game has nothing to resume
    } else {
      storage.setItem(SAVE_KEY, JSON.stringify({ saveVersion: SAVE_VERSION, savedAt: now, session }));
    }
    return true;
  } catch {
    return false;
  }
}

function looksValid(saved) {
  const s = saved?.session;
  return saved?.saveVersion === SAVE_VERSION
    && s && SCREENS.includes(s.screen)
    && s.game?.version === 2
    && Array.isArray(s.game.banks) && s.game.banks.length > 0
    && Array.isArray(s.queue);
}

// Returns the saved session ready to carry on, or null if there is none (or it can't be used).
export function loadSession(storage) {
  if (!storage) return null;
  let raw = null;
  let saved = null;
  try {
    raw = storage.getItem(SAVE_KEY);
    saved = JSON.parse(raw);
  } catch {
    saved = null;
  }
  if (!looksValid(saved)) {
    if (raw !== null) clearSave(storage); // damaged or from an older version: remove it
    return null;
  }
  const session = saved.session;
  // In a game with more than one player, never reopen straight onto someone's bank:
  // go back to the "pass to" screen so the right person has the device.
  if (session.screen === 'decide' && session.queue.length > 1) {
    return { ...session, screen: 'pass', savedAt: saved.savedAt };
  }
  return { ...session, savedAt: saved.savedAt };
}

export function clearSave(storage) {
  try {
    storage?.removeItem(SAVE_KEY);
  } catch {
    // nothing to do
  }
}

export function describeSave(session) {
  const players = session.game.banks.filter((b) => !b.isComputer).map((b) => b.name);
  const quarter = session.screen === 'report' ? session.lastReport?.quarter : session.game.quarter;
  const where = session.screen === 'report' ? `results of quarter ${quarter}` : `quarter ${quarter} of ${session.game.totalQuarters}`;
  return `${players.join(', ')}: ${where}`;
}
