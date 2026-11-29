// Audio feedback for the H5 Super Decoder, using the Web Audio API only.
// No audio asset files are required; every cue is synthesized from oscillators.
//
// Browsers block audio until a user gesture, so the AudioContext is created
// lazily and resumed on the first interaction. Every public function is
// defensively guarded and will never throw if audio is unavailable.

let audioContext = null;
let muted = false;

/**
 * Create the AudioContext on demand. Returns null when the Web Audio API is
 * not available in this browser.
 *
 * @returns {AudioContext|null}
 */
function getContext() {
  if (audioContext) {
    return audioContext;
  }
  try {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) {
      return null;
    }
    audioContext = new Ctor();
    return audioContext;
  } catch (error) {
    // Audio is simply unavailable; stay silent.
    return null;
  }
}

/**
 * Resume the AudioContext. Must be called from within a user-gesture handler
 * (touch/click) to satisfy browser autoplay policies.
 */
export function resumeAudio() {
  const ctx = getContext();
  if (!ctx) {
    return;
  }
  try {
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
  } catch (error) {
    // Ignore resume failures.
  }
}

/**
 * Play a single tone.
 *
 * @param {Object} options
 * @param {number} options.freq Frequency in Hz.
 * @param {number} [options.start=0] Delay before the tone starts, in seconds.
 * @param {number} [options.duration=0.15] Tone length in seconds.
 * @param {OscillatorType} [options.type='sine'] Oscillator wave type.
 * @param {number} [options.gain=0.2] Peak gain.
 */
function tone(options) {
  if (muted) {
    return;
  }
  const ctx = getContext();
  if (!ctx) {
    return;
  }
  try {
    const {
      freq,
      start = 0,
      duration = 0.15,
      type = 'sine',
      gain = 0.2,
    } = options;

    const now = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    // Short attack and exponential release so cues do not click.
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch (error) {
    // Never let an audio failure break gameplay.
  }
}

/** Short soft tap/place sound, used when a peg is placed. */
export function playTap() {
  tone({ freq: 440, duration: 0.08, type: 'triangle', gain: 0.15 });
}

/** Slightly lower click, used when a peg is cleared. */
export function playClear() {
  tone({ freq: 300, duration: 0.08, type: 'triangle', gain: 0.12 });
}

/** Two-note confirmation, used when a guess is submitted. */
export function playSubmit() {
  tone({ freq: 523.25, duration: 0.1, type: 'square', gain: 0.14 });
  tone({ freq: 659.25, start: 0.08, duration: 0.12, type: 'square', gain: 0.14 });
}

/** Rising chime, used on a win. */
export function playWin() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) => {
    tone({ freq, start: i * 0.12, duration: 0.18, type: 'sine', gain: 0.2 });
  });
}

/** Descending low tone, used on a loss. */
export function playLoss() {
  tone({ freq: 311.13, duration: 0.3, type: 'sawtooth', gain: 0.16 });
  tone({ freq: 233.08, start: 0.22, duration: 0.4, type: 'sawtooth', gain: 0.16 });
}

/**
 * Toggle or set the mute state.
 *
 * @param {boolean} [force] When provided, set mute to this value; otherwise
 *   flip the current state.
 * @returns {boolean} The resulting muted state.
 */
export function toggleMute(force) {
  muted = typeof force === 'boolean' ? force : !muted;
  return muted;
}

/** @returns {boolean} Whether audio is currently muted. */
export function isMuted() {
  return muted;
}
