// Node-runnable assertions for the pure game logic. No browser needed.
// Run from the workspace root: `node tests/logic.test.mjs`

import assert from 'node:assert/strict';
import {
  COLORS,
  CODE_LENGTH,
  MAX_ATTEMPTS,
  generateSecret,
  scoreGuess,
  directHint,
  createGame,
  submitGuess,
} from '../super-decoder/src/logic.js';

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(`      ${error && error.message ? error.message : error}`);
  }
}

// (a) generateSecret with a stubbed rng is deterministic, length 4, valid colors.
test('generateSecret with stubbed rng is deterministic and valid', () => {
  // Sequence of rng values maps to indices via Math.floor(rng * 6).
  // 0 -> red, 0.2 -> orange(1), 0.5 -> yellow(2)... choose values that hit
  // distinct, known indices: 0/6, 1/6, 2/6, 3/6 -> red, orange, yellow, green.
  const values = [0 / 6, 1 / 6, 2 / 6, 3 / 6];
  let i = 0;
  const rng = () => values[i++];

  const secret = generateSecret({ rng });
  assert.equal(secret.length, CODE_LENGTH);
  assert.deepEqual(secret, ['red', 'orange', 'yellow', 'green']);
  for (const color of secret) {
    assert.ok(COLORS.includes(color), `unexpected color ${color}`);
  }
});

// (a cont.) allowDuplicates:false produces no repeats.
test('generateSecret without duplicates has unique positions', () => {
  const secret = generateSecret({ allowDuplicates: false });
  const unique = new Set(secret);
  assert.equal(secret.length, CODE_LENGTH);
  assert.equal(unique.size, CODE_LENGTH);
});

// (b) exact-match case.
test('scoreGuess exact match returns exact:4 colorOnly:0', () => {
  const secret = ['red', 'orange', 'yellow', 'green'];
  const result = scoreGuess(secret, ['red', 'orange', 'yellow', 'green']);
  assert.deepEqual(result, { exact: 4, colorOnly: 0 });
});

// (c) duplicate colors must not double-count colorOnly.
test('scoreGuess handles duplicates without double-counting', () => {
  const secret = ['red', 'red', 'blue', 'green'];
  const guess = ['red', 'blue', 'red', 'red'];
  // Position 0 red==red -> exact 1.
  // Leftover secret: {red:1, blue:1, green:1}; leftover guess: {blue:1, red:2}.
  // colorOnly = min(blue 1,1) + min(red 1,2) = 2.
  const result = scoreGuess(secret, guess);
  assert.deepEqual(result, { exact: 1, colorOnly: 2 });
});

// (c cont.) a fully-wrong-color guess scores zero.
test('scoreGuess with no shared colors returns zeros', () => {
  const secret = ['red', 'red', 'red', 'red'];
  const guess = ['blue', 'blue', 'blue', 'blue'];
  assert.deepEqual(scoreGuess(secret, guess), { exact: 0, colorOnly: 0 });
});

// scoreGuess validates length.
test('scoreGuess rejects wrong-length input', () => {
  assert.throws(() => scoreGuess(['red'], ['red', 'red', 'red', 'red']));
  assert.throws(() => scoreGuess(['red', 'red', 'red', 'red'], ['red']));
});

// (f) directHint flags exactly the correct positions.
test('directHint flags exactly the correct positions', () => {
  const secret = ['red', 'orange', 'yellow', 'green'];
  const guess = ['red', 'blue', 'yellow', 'purple'];
  assert.deepEqual(directHint(secret, guess), [true, false, true, false]);
});

// (d) submitGuess flips to 'won' on a full match.
test('submitGuess sets status to won on full match', () => {
  const secret = ['red', 'orange', 'yellow', 'green'];
  const state = createGame({ secret });
  const result = submitGuess(state, ['red', 'orange', 'yellow', 'green']);
  assert.deepEqual(result, { exact: 4, colorOnly: 0 });
  assert.equal(state.status, 'won');
  assert.equal(state.attemptsUsed, 1);
  assert.equal(state.history.length, 1);
});

// (d cont.) submitGuess flips to 'lost' after MAX_ATTEMPTS wrong guesses.
test('submitGuess sets status to lost after MAX_ATTEMPTS wrong guesses', () => {
  const secret = ['red', 'red', 'red', 'red'];
  const state = createGame({ secret });
  const wrong = ['blue', 'blue', 'blue', 'blue'];
  for (let i = 0; i < MAX_ATTEMPTS - 1; i += 1) {
    submitGuess(state, wrong);
    assert.equal(state.status, 'playing', `still playing at attempt ${i + 1}`);
  }
  submitGuess(state, wrong);
  assert.equal(state.attemptsUsed, MAX_ATTEMPTS);
  assert.equal(state.status, 'lost');
});

// (e) submitGuess throws once the game is over.
test('submitGuess throws when game is not playing', () => {
  const secret = ['red', 'orange', 'yellow', 'green'];
  const state = createGame({ secret });
  submitGuess(state, secret); // win
  assert.equal(state.status, 'won');
  assert.throws(() => submitGuess(state, secret));
});

// createGame carries the chosen hint mode and defaults.
test('createGame sets defaults and hint mode', () => {
  const state = createGame({ secret: ['red', 'red', 'red', 'red'] });
  assert.equal(state.hintMode, 'indirect');
  assert.equal(state.maxAttempts, MAX_ATTEMPTS);
  assert.equal(state.status, 'playing');
  const direct = createGame({ hintMode: 'direct', secret: ['red', 'red', 'red', 'red'] });
  assert.equal(direct.hintMode, 'direct');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
