// Pure, DOM-free game logic for the H5 Super Decoder (classic Mastermind).
// This module must not reference window, document, or any DOM/browser global
// so it can be imported and unit-tested under Node.

/** The 6 available color identifiers. */
export const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];

/** Number of positions in a code. */
export const CODE_LENGTH = 4;

/** Maximum number of guesses a player is allowed. */
export const MAX_ATTEMPTS = 7;

/**
 * Generate a secret code of CODE_LENGTH colors.
 *
 * @param {Object} [options]
 * @param {boolean} [options.allowDuplicates=true] Whether positions may repeat
 *   a color. Classic 6-color Mastermind allows duplicates.
 * @param {() => number} [options.rng=Math.random] Injectable random source in
 *   the range [0, 1); made injectable so tests can be deterministic.
 * @returns {string[]} Array of CODE_LENGTH color ids.
 */
export function generateSecret(options = {}) {
  const { allowDuplicates = true, rng = Math.random } = options;

  if (!allowDuplicates && CODE_LENGTH > COLORS.length) {
    throw new Error(
      'Cannot generate a duplicate-free code longer than the color count.'
    );
  }

  const secret = [];
  const pool = COLORS.slice();

  for (let i = 0; i < CODE_LENGTH; i += 1) {
    if (allowDuplicates) {
      const index = Math.floor(rng() * COLORS.length);
      secret.push(COLORS[index]);
    } else {
      const index = Math.floor(rng() * pool.length);
      secret.push(pool[index]);
      pool.splice(index, 1);
    }
  }

  return secret;
}

/**
 * Score a guess against a secret using classic Mastermind rules.
 *
 * Uses the standard two-pass frequency-count algorithm so that colorOnly pegs
 * are never double-counted when colors repeat.
 *
 * @param {string[]} secret
 * @param {string[]} guess
 * @returns {{ exact: number, colorOnly: number }}
 */
export function scoreGuess(secret, guess) {
  if (!Array.isArray(secret) || secret.length !== CODE_LENGTH) {
    throw new Error(`secret must be an array of length ${CODE_LENGTH}.`);
  }
  if (!Array.isArray(guess) || guess.length !== CODE_LENGTH) {
    throw new Error(`guess must be an array of length ${CODE_LENGTH}.`);
  }

  let exact = 0;

  // Frequency tables for the non-exact remainder on each side.
  const secretCounts = Object.create(null);
  const guessCounts = Object.create(null);

  // First pass: count exact matches and tally the leftovers by color.
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    if (secret[i] === guess[i]) {
      exact += 1;
    } else {
      secretCounts[secret[i]] = (secretCounts[secret[i]] || 0) + 1;
      guessCounts[guess[i]] = (guessCounts[guess[i]] || 0) + 1;
    }
  }

  // Second pass: for each color, the color-only matches are the minimum of the
  // leftover counts on each side.
  let colorOnly = 0;
  for (const color in guessCounts) {
    if (secretCounts[color]) {
      colorOnly += Math.min(guessCounts[color], secretCounts[color]);
    }
  }

  return { exact, colorOnly };
}

/**
 * Per-position correctness, used by the 'direct' hint mode so the UI can reveal
 * which specific positions are exactly right.
 *
 * @param {string[]} secret
 * @param {string[]} guess
 * @returns {boolean[]} Array of CODE_LENGTH booleans, true where exact.
 */
export function directHint(secret, guess) {
  if (!Array.isArray(secret) || secret.length !== CODE_LENGTH) {
    throw new Error(`secret must be an array of length ${CODE_LENGTH}.`);
  }
  if (!Array.isArray(guess) || guess.length !== CODE_LENGTH) {
    throw new Error(`guess must be an array of length ${CODE_LENGTH}.`);
  }

  const flags = [];
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    flags.push(secret[i] === guess[i]);
  }
  return flags;
}

/**
 * Create a new game state object.
 *
 * @param {Object} [options]
 * @param {boolean} [options.allowDuplicates=true]
 * @param {'indirect'|'direct'} [options.hintMode='indirect']
 * @param {() => number} [options.rng=Math.random]
 * @param {string[]} [options.secret] Explicit secret (mainly for tests); when
 *   omitted a secret is generated.
 * @returns {{
 *   secret: string[],
 *   attemptsUsed: number,
 *   maxAttempts: number,
 *   history: Array<{ guess: string[], exact: number, colorOnly: number }>,
 *   status: 'playing'|'won'|'lost',
 *   hintMode: 'indirect'|'direct'
 * }}
 */
export function createGame(options = {}) {
  const {
    allowDuplicates = true,
    hintMode = 'indirect',
    rng = Math.random,
    secret,
  } = options;

  return {
    secret: secret || generateSecret({ allowDuplicates, rng }),
    attemptsUsed: 0,
    maxAttempts: MAX_ATTEMPTS,
    history: [],
    status: 'playing',
    hintMode,
  };
}

/**
 * Submit a guess against the game state. Mutates the state: scores the guess,
 * appends to history, increments attemptsUsed, and updates status.
 *
 * @param {ReturnType<typeof createGame>} state
 * @param {string[]} guess
 * @returns {{ exact: number, colorOnly: number }} The scoring result.
 * @throws {Error} When the game is no longer in the 'playing' status.
 */
export function submitGuess(state, guess) {
  if (!state || state.status !== 'playing') {
    throw new Error('Cannot submit a guess: the game is not in play.');
  }

  const result = scoreGuess(state.secret, guess);

  state.history.push({
    guess: guess.slice(),
    exact: result.exact,
    colorOnly: result.colorOnly,
  });
  state.attemptsUsed += 1;

  if (result.exact === CODE_LENGTH) {
    state.status = 'won';
  } else if (state.attemptsUsed >= state.maxAttempts) {
    state.status = 'lost';
  }

  return result;
}
