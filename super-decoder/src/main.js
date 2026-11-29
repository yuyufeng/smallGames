// Controller for the H5 Super Decoder. Owns the single game-state object,
// wires touch/click interaction to the pure logic in logic.js, and drives the
// render module in ui.js plus the audio cues in audio.js.

import { CODE_LENGTH, createGame, submitGuess } from './logic.js';
import {
  initUI,
  buildBoard,
  buildPalette,
  buildCurrentGuess,
  render,
  renderCurrentGuess,
  setSelectedColor,
  showGameScreen,
  showStartScreen,
  showOverlay,
} from './ui.js';
import {
  resumeAudio,
  playTap,
  playClear,
  playSubmit,
  playWin,
  playLoss,
  toggleMute,
  isMuted,
} from './audio.js';

// The single mutable game state. Null until a game is started.
let state = null;

// The in-progress guess being assembled. Length CODE_LENGTH; entries are a
// color id or undefined for an empty peg.
let currentGuess = new Array(CODE_LENGTH).fill(undefined);

/** Reset the in-progress guess to all empty. */
function resetCurrentGuess() {
  currentGuess = new Array(CODE_LENGTH).fill(undefined);
}

/** @returns {number} Index of the first empty peg, or -1 when full. */
function firstEmptyIndex() {
  return currentGuess.findIndex((c) => c === undefined);
}

/** @returns {boolean} Whether every peg in the current guess is filled. */
function guessIsComplete() {
  return currentGuess.every((c) => c !== undefined);
}

/**
 * Place a color into the next empty peg of the current guess.
 *
 * @param {string} color
 */
function placeColor(color) {
  if (!state || state.status !== 'playing') {
    return;
  }
  const index = firstEmptyIndex();
  if (index === -1) {
    return;
  }
  currentGuess[index] = color;
  playTap();
  renderCurrentGuess(currentGuess, true);
}

/**
 * Clear a specific peg of the current guess (tap a filled peg to remove it).
 *
 * @param {number} index
 */
function clearPeg(index) {
  if (!state || state.status !== 'playing') {
    return;
  }
  if (currentGuess[index] !== undefined) {
    currentGuess[index] = undefined;
    playClear();
    renderCurrentGuess(currentGuess, true);
  }
}

/** Clear the entire current guess. */
function clearGuess() {
  if (!state || state.status !== 'playing') {
    return;
  }
  resetCurrentGuess();
  playClear();
  renderCurrentGuess(currentGuess, true);
}

/** Submit the current guess if complete, then update the board and status. */
function submit() {
  if (!state || state.status !== 'playing') {
    return;
  }
  if (!guessIsComplete()) {
    return;
  }

  const guess = currentGuess.slice();
  submitGuess(state, guess);
  resetCurrentGuess();
  render(state, currentGuess);

  if (state.status === 'won') {
    playWin();
    window.setTimeout(() => showOverlay(state), 350);
  } else if (state.status === 'lost') {
    playLoss();
    window.setTimeout(() => showOverlay(state), 350);
  } else {
    playSubmit();
  }
}

/**
 * Start a new game using the chosen options and render the fresh board.
 *
 * @param {Object} options
 * @param {'indirect'|'direct'} options.hintMode
 * @param {boolean} options.allowDuplicates
 */
function startGame(options) {
  state = createGame({
    hintMode: options.hintMode,
    allowDuplicates: options.allowDuplicates,
  });
  resetCurrentGuess();
  buildBoard();
  buildCurrentGuess();
  render(state, currentGuess);
  setSelectedColor(null);
  showGameScreen();
}

/** Read the start-screen form controls into an options object. */
function readStartOptions() {
  const hintEl = document.querySelector('input[name="hint-mode"]:checked');
  const dupEl = document.getElementById('allow-duplicates');
  return {
    hintMode: hintEl ? hintEl.value : 'indirect',
    allowDuplicates: dupEl ? dupEl.checked : true,
  };
}

/** Wire all event listeners once on load. */
function bindEvents() {
  const startBtn = document.getElementById('start-btn');
  const submitBtn = document.getElementById('submit-btn');
  const clearBtn = document.getElementById('clear-btn');
  const playAgainBtn = document.getElementById('play-again-btn');
  const newGameBtn = document.getElementById('new-game-btn');
  const muteBtn = document.getElementById('mute-btn');
  const palette = document.getElementById('palette');
  const currentGuessEl = document.getElementById('current-guess');

  // The first interaction resumes audio to satisfy autoplay policies.
  const resumeOnce = () => resumeAudio();
  document.addEventListener('pointerdown', resumeOnce, { once: true });

  startBtn.addEventListener('click', () => {
    resumeAudio();
    startGame(readStartOptions());
  });

  submitBtn.addEventListener('click', submit);
  clearBtn.addEventListener('click', clearGuess);

  playAgainBtn.addEventListener('click', () => {
    showStartScreen();
  });

  newGameBtn.addEventListener('click', () => {
    showStartScreen();
  });

  muteBtn.addEventListener('click', () => {
    const muted = toggleMute();
    muteBtn.textContent = muted ? '声音关' : '声音开';
    muteBtn.setAttribute('aria-pressed', String(muted));
  });

  // Palette: delegate clicks to the color buttons.
  palette.addEventListener('click', (event) => {
    const btn = event.target.closest('.palette-color');
    if (!btn) {
      return;
    }
    const color = btn.dataset.color;
    placeColor(color);
    setSelectedColor(color);
  });

  // Current guess: tap a filled peg to clear it.
  currentGuessEl.addEventListener('click', (event) => {
    const peg = event.target.closest('.current-peg');
    if (!peg) {
      return;
    }
    clearPeg(Number(peg.dataset.index));
  });
}

/** Entry point: cache elements, build static UI, and bind events. */
function init() {
  initUI();
  buildPalette();
  buildBoard();
  buildCurrentGuess();
  bindEvents();

  const muteBtn = document.getElementById('mute-btn');
  if (muteBtn) {
    muteBtn.textContent = isMuted() ? '声音关' : '声音开';
  }

  showStartScreen();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
