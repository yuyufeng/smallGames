// Render module for the H5 Super Decoder. All DOM access lives here and in
// main.js; logic.js stays pure. This module reads the game state produced by
// logic.js and (re)builds the board, current guess, attempts counter, and
// feedback. It never mutates game state.

import { COLORS, CODE_LENGTH, MAX_ATTEMPTS, directHint } from './logic.js';

// Cached element references, populated by initUI().
let els = null;

// Chinese display names for the six color ids, used for accessible labels.
const COLOR_NAMES = {
  red: '红色',
  orange: '橙色',
  yellow: '黄色',
  green: '绿色',
  blue: '蓝色',
  purple: '紫色',
};

/**
 * Look up and cache the DOM elements the UI needs. Call once on load, after
 * the document is ready.
 *
 * @returns {Object} The cached element map.
 */
export function initUI() {
  els = {
    startScreen: document.getElementById('start-screen'),
    gameScreen: document.getElementById('game-screen'),
    attemptsValue: document.getElementById('attempts-value'),
    board: document.getElementById('board'),
    currentGuess: document.getElementById('current-guess'),
    palette: document.getElementById('palette'),
    overlay: document.getElementById('overlay'),
    overlayTitle: document.getElementById('overlay-title'),
    overlayMessage: document.getElementById('overlay-message'),
    overlaySecret: document.getElementById('overlay-secret'),
  };
  return els;
}

/**
 * Build the fixed set of board rows once. Each row has CODE_LENGTH pegs plus a
 * feedback cell. Rows are reused across renders and simply updated in place.
 */
export function buildBoard() {
  if (!els) {
    initUI();
  }
  els.board.innerHTML = '';
  for (let r = 0; r < MAX_ATTEMPTS; r += 1) {
    const row = document.createElement('div');
    row.className = 'board-row';
    row.dataset.row = String(r);

    const pegs = document.createElement('div');
    pegs.className = 'row-pegs';
    for (let c = 0; c < CODE_LENGTH; c += 1) {
      const peg = document.createElement('span');
      peg.className = 'peg';
      pegs.appendChild(peg);
    }

    const feedback = document.createElement('div');
    feedback.className = 'feedback';

    row.appendChild(pegs);
    row.appendChild(feedback);
    els.board.appendChild(row);
  }
}

/**
 * Create the 6 color palette buttons. Each button carries a data-color
 * attribute and uses the matching CSS color variable.
 */
export function buildPalette() {
  if (!els) {
    initUI();
  }
  els.palette.innerHTML = '';
  for (const color of COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'palette-color';
    btn.dataset.color = color;
    btn.style.setProperty('--peg-color', `var(--color-${color})`);
    btn.setAttribute('aria-label', `选择${COLOR_NAMES[color] || color}`);
    els.palette.appendChild(btn);
  }
}

/**
 * Build the current-guess pegs (one per code position). Reused across renders.
 */
export function buildCurrentGuess() {
  if (!els) {
    initUI();
  }
  els.currentGuess.innerHTML = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    const peg = document.createElement('span');
    peg.className = 'peg current-peg';
    peg.dataset.index = String(i);
    els.currentGuess.appendChild(peg);
  }
}

/** Apply a color to a peg element, or clear it when color is falsy. */
function paintPeg(peg, color) {
  if (color) {
    peg.classList.add('filled');
    peg.style.setProperty('--peg-color', `var(--color-${color})`);
    peg.dataset.color = color;
  } else {
    peg.classList.remove('filled');
    peg.style.removeProperty('--peg-color');
    delete peg.dataset.color;
  }
}

/**
 * Render an indirect-mode feedback cell: aggregate clusters of exact pegs
 * (filled) and color-only pegs (hollow), with no position information.
 *
 * @param {HTMLElement} cell
 * @param {number} exact
 * @param {number} colorOnly
 */
function renderIndirectFeedback(cell, exact, colorOnly) {
  cell.innerHTML = '';
  cell.classList.add('feedback-indirect');
  cell.classList.remove('feedback-direct');
  for (let i = 0; i < exact; i += 1) {
    const dot = document.createElement('span');
    dot.className = 'fb-dot fb-exact';
    cell.appendChild(dot);
  }
  for (let i = 0; i < colorOnly; i += 1) {
    const dot = document.createElement('span');
    dot.className = 'fb-dot fb-coloronly';
    cell.appendChild(dot);
  }
  // Pad with excluded markers up to CODE_LENGTH for a stable layout.
  const remaining = CODE_LENGTH - exact - colorOnly;
  for (let i = 0; i < remaining; i += 1) {
    const dot = document.createElement('span');
    dot.className = 'fb-dot fb-excluded';
    cell.appendChild(dot);
  }
}

/**
 * Render a direct-mode feedback cell: one marker per position showing whether
 * that specific position was exactly correct.
 *
 * @param {HTMLElement} cell
 * @param {boolean[]} flags
 */
function renderDirectFeedback(cell, flags) {
  cell.innerHTML = '';
  cell.classList.add('feedback-direct');
  cell.classList.remove('feedback-indirect');
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    const dot = document.createElement('span');
    dot.className = `fb-dot ${flags[i] ? 'fb-exact' : 'fb-excluded'}`;
    cell.appendChild(dot);
  }
}

/**
 * (Re)render the whole board, attempts counter, and current guess from state.
 *
 * @param {Object} state Game state from logic.js.
 * @param {string[]} currentGuess The in-progress guess (colors or undefined).
 */
export function render(state, currentGuess) {
  if (!els) {
    initUI();
  }

  const remaining = state.maxAttempts - state.attemptsUsed;
  els.attemptsValue.textContent = String(Math.max(0, remaining));

  const rows = els.board.querySelectorAll('.board-row');
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    const pegs = row.querySelectorAll('.peg');
    const feedback = row.querySelector('.feedback');
    const entry = state.history[r];

    if (entry) {
      for (let c = 0; c < CODE_LENGTH; c += 1) {
        paintPeg(pegs[c], entry.guess[c]);
      }
      if (state.hintMode === 'direct') {
        renderDirectFeedback(feedback, directHint(state.secret, entry.guess));
      } else {
        renderIndirectFeedback(feedback, entry.exact, entry.colorOnly);
      }
      row.classList.add('played');
    } else {
      for (let c = 0; c < CODE_LENGTH; c += 1) {
        paintPeg(pegs[c], null);
      }
      feedback.innerHTML = '';
      feedback.classList.remove('feedback-direct', 'feedback-indirect');
      row.classList.remove('played');
    }
  }

  renderCurrentGuess(currentGuess, state.status === 'playing');
}

/**
 * Render just the current-guess pegs.
 *
 * @param {string[]} currentGuess
 * @param {boolean} active Whether input is still allowed.
 */
export function renderCurrentGuess(currentGuess, active) {
  if (!els) {
    initUI();
  }
  const pegs = els.currentGuess.querySelectorAll('.current-peg');
  for (let i = 0; i < pegs.length; i += 1) {
    paintPeg(pegs[i], currentGuess[i]);
  }
  els.currentGuess.classList.toggle('inactive', !active);
}

/**
 * Highlight the selected palette color (visual only).
 *
 * @param {string|null} color
 */
export function setSelectedColor(color) {
  if (!els) {
    initUI();
  }
  const buttons = els.palette.querySelectorAll('.palette-color');
  buttons.forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.color === color);
  });
}

/** Switch from the start screen to the game screen. */
export function showGameScreen() {
  if (!els) {
    initUI();
  }
  els.startScreen.classList.add('hidden');
  els.gameScreen.classList.remove('hidden');
}

/** Switch back to the start screen. */
export function showStartScreen() {
  if (!els) {
    initUI();
  }
  els.gameScreen.classList.add('hidden');
  els.startScreen.classList.remove('hidden');
  hideOverlay();
}

/**
 * Show the win/loss overlay. On a loss the secret is revealed as colored pegs.
 *
 * @param {Object} state Finished game state.
 */
export function showOverlay(state) {
  if (!els) {
    initUI();
  }
  const won = state.status === 'won';
  els.overlay.classList.remove('hidden');
  els.overlay.classList.toggle('overlay-win', won);
  els.overlay.classList.toggle('overlay-loss', !won);

  els.overlayTitle.textContent = won ? '破解成功！' : '机会用完了';
  els.overlayMessage.textContent = won
    ? `用 ${state.attemptsUsed} 次就猜中了。`
    : '正确的密码是：';

  // Always render the secret; it is the result on a loss and a victory recap.
  els.overlaySecret.innerHTML = '';
  for (const color of state.secret) {
    const peg = document.createElement('span');
    peg.className = 'peg filled';
    peg.style.setProperty('--peg-color', `var(--color-${color})`);
    els.overlaySecret.appendChild(peg);
  }
  els.overlaySecret.classList.toggle('hidden', won);
}

/** Hide the win/loss overlay. */
export function hideOverlay() {
  if (!els) {
    initUI();
  }
  els.overlay.classList.add('hidden');
}
