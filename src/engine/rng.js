// Seeded random numbers (mulberry32), so a test or a classroom can replay the exact same game.
// The generator's whole state is one 32-bit number, which is saved with the game.

export function seedFromString(text) {
  // FNV-1a hash: turns a word like "class-3B" into a 32-bit seed.
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createRng(seed) {
  let state = (typeof seed === 'string' ? seedFromString(seed) : Number(seed)) >>> 0;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    next,                                   // a number from 0 (inclusive) to 1 (exclusive)
    between(min, max) {                     // a number from min to max
      return min + (max - min) * next();
    },
    int(min, max) {                         // a whole number from min to max, both included
      return min + Math.floor(next() * (max - min + 1));
    },
    getState() {
      return state;
    },
  };
}

// Rebuild a generator from a saved state, to resume a game exactly where it stopped.
export function restoreRng(savedState) {
  return createRng(savedState);
}
