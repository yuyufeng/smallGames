// Controller for the "猫猫发动机" ASMR game. Wires the cat-count selector, the
// start/wake button, pause/resume, and the volume slider to the purr
// synthesizer (purr.js) and the cat view (cats.js).
//
// Audio only starts from a user gesture to satisfy autoplay policy, following
// super-decoder/src/main.js's resume-on-first-pointerdown pattern. The UI
// still renders cats and works even when audio is unavailable.

import {
  resume as resumeAudio,
  start as startPurr,
  stop as stopPurr,
  setVolume as setPurrVolume,
  setVoiceCount,
  isRunning,
  isAvailable,
} from './purr.js';
import { renderCats, setBreathing } from './cats.js';

// Cached DOM references, populated on init.
let stageEl = null;
let statusEl = null;
let startBtn = null;
let toggleBtn = null;
let volumeSlider = null;

// The currently selected number of cats (1-4).
let selectedCount = 1;

// Whether the engine has been started at least once (so the toggle button is
// meaningful), and whether it is currently playing.
let started = false;

/**
 * Update the aria-live status line.
 *
 * @param {string} message
 */
function setStatus(message) {
  if (statusEl) {
    statusEl.textContent = message;
  }
}

/** @returns {number} The selected cat count from the radio group (1-4). */
function readSelectedCount() {
  const checked = document.querySelector('input[name="cat-count"]:checked');
  const value = checked ? Number(checked.value) : 1;
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.max(1, Math.min(4, value));
}

/** Render the chosen number of cats into the stage. */
function renderStage() {
  renderCats(stageEl, selectedCount);
  // Match the breathing animation to the current audio state.
  setBreathing(stageEl, started && isRunning());
}

/** Start (or restart) purring and reflect state in the UI. */
function startEngine() {
  resumeAudio();
  startPurr(selectedCount);
  started = true;
  setBreathing(stageEl, true);
  if (toggleBtn) {
    toggleBtn.textContent = '暂停呼噜';
    toggleBtn.disabled = false;
    toggleBtn.setAttribute('aria-pressed', 'false');
  }
  if (isAvailable()) {
    setStatus(`${selectedCount} 只猫咪正在呼噜…放松一下吧`);
  } else {
    setStatus('当前环境无法播放声音，但猫咪依旧在安睡');
  }
}

/** Pause purring without losing the selection. */
function pauseEngine() {
  stopPurr();
  setBreathing(stageEl, false);
  if (toggleBtn) {
    toggleBtn.textContent = '继续呼噜';
    toggleBtn.setAttribute('aria-pressed', 'true');
  }
  setStatus('呼噜已暂停');
}

/** Toggle between pause and resume once the engine has been started. */
function toggleEngine() {
  resumeAudio();
  if (isRunning()) {
    pauseEngine();
  } else {
    startEngine();
  }
}

/** Handle a change of the selected cat count. */
function onCountChange() {
  selectedCount = readSelectedCount();
  renderStage();
  // Keep the audio voice count in sync when already playing.
  if (started && isRunning()) {
    setVoiceCount(selectedCount);
    setBreathing(stageEl, true);
    setStatus(`${selectedCount} 只猫咪正在呼噜…放松一下吧`);
  } else {
    setStatus(`已选择 ${selectedCount} 只猫咪，点我开始呼噜`);
  }
}

/** Wire all event listeners once on load. */
function bindEvents() {
  // The first interaction resumes audio to satisfy autoplay policies.
  const resumeOnce = () => resumeAudio();
  document.addEventListener('pointerdown', resumeOnce, { once: true });

  const radios = document.querySelectorAll('input[name="cat-count"]');
  radios.forEach((radio) => {
    radio.addEventListener('change', onCountChange);
  });

  if (startBtn) {
    startBtn.addEventListener('click', startEngine);
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', toggleEngine);
  }

  if (volumeSlider) {
    volumeSlider.addEventListener('input', () => {
      const v = Number(volumeSlider.value) / 100;
      setPurrVolume(v);
    });
  }
}

/** Entry point: cache elements, render initial cats, bind events. */
function init() {
  stageEl = document.getElementById('cat-stage');
  statusEl = document.getElementById('status');
  startBtn = document.getElementById('start-btn');
  toggleBtn = document.getElementById('toggle-btn');
  volumeSlider = document.getElementById('volume');

  selectedCount = readSelectedCount();

  // Set the initial volume from the slider's default.
  if (volumeSlider) {
    setPurrVolume(Number(volumeSlider.value) / 100);
  }

  // The toggle is only useful once the engine has started.
  if (toggleBtn) {
    toggleBtn.disabled = true;
  }

  renderStage();
  bindEvents();

  if (isAvailable()) {
    setStatus(`已选择 ${selectedCount} 只猫咪，点我开始呼噜`);
  } else {
    setStatus('当前环境无法播放声音，但你仍然可以欣赏安睡的猫咪');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
