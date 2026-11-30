// Purring synthesizer for the "猫猫发动机" ASMR game, using the Web Audio API
// only. No audio asset files are required; every purr is synthesized from
// oscillators and gain envelopes.
//
// Browsers block audio until a user gesture, so the AudioContext is created
// lazily and resumed on the first interaction. Every public function is
// defensively guarded and will never throw if audio is unavailable (modeled
// on super-decoder/src/audio.js).
//
// A single cat purr is a LOW-frequency rumble (~25 Hz fundamental feel) whose
// amplitude is shaped by a slow inhale/exhale LFO (~1.3 Hz, a relaxed real-cat
// breathing rate) to create the rhythmic rise and fall of a purr. For a richer low end each voice layers a
// sub-octave sine, the detuned sawtooth fundamental, and a lightly detuned
// upper partial, plus a band-limited low-noise "airflow" layer that breathes
// with the purr. The lowpass cutoff opens and closes with the purr pulse and a
// second slower LFO adds a gentle irregular wobble so the rhythm never feels
// mechanical. Multiple cats are layered as independent voices, each slightly
// detuned and phase-offset so the texture grows richer; per-voice gain scales
// down as the voice count grows to avoid clipping.

let audioContext = null;

// The master gain feeds the destination; setVolume adjusts it.
let masterGain = null;

// Active voices currently playing. Each entry holds the nodes we must stop.
let voices = [];

// Whether purring is currently running (started and not stopped/paused).
let running = false;

// Desired user volume in the 0..1 range, applied to the master gain.
let volume = 0.7;

// Tunable synthesis parameters. Defaults reproduce the engine's original
// hardcoded sound exactly, so with no setter called the output is unchanged.
// Each setter below clamps to the documented min/max; FEAT-002 builds sliders
// against these same ranges. Per-voice index spreads (e.g. baseFreq + index*3.5)
// are applied on top of these values inside buildVoice and are NOT stored here.
const params = {
  // Purr pulse LFO rate in Hz: the breathing/呼噜节奏. Range ~0.3..6.
  purrRate: 1.3,
  // Fundamental rumble pitch in Hz: the 低频频率. Range ~15..80.
  baseFreq: 26,
  // Lowpass base cutoff in Hz. Range ~60..1200.
  filterCutoff: 200,
  // Lowpass resonance (Q). Range ~0.1..12.
  filterQ: 0.8,
  // Slow irregular-wobble LFO rate in Hz. Range ~0.05..2.
  wobbleRate: 0.32,
  // Sub-octave sine layer level (gain). Range 0..1.
  subLevel: 0.5,
  // Upper triangle partial layer level (gain). Range 0..1.
  partialLevel: 0.28,
  // Airflow noise layer baseline level (gain). Range 0..1.
  noiseLevel: 0.18,
  // Per-voice fade-in duration in seconds. Range ~0.05..3.
  fadeInSeconds: 0.6,
};

/**
 * Clamp a value to [min, max], returning fallback when it is not finite.
 *
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
function clampNumber(value, min, max, fallback) {
  let v = Number(value);
  if (!Number.isFinite(v)) {
    v = fallback;
  }
  return Math.max(min, Math.min(max, v));
}

// Reference baseFreq at which the pitch-tracking filter contribution is zero.
// Equals the default baseFreq so the untouched engine's cutoff is unchanged.
const PITCH_TRACK_REF_FREQ = 26;
// How many Hz the lowpass cutoff opens per Hz of fundamental above the
// reference. Small laptop/phone speakers barely reproduce a 15-60 Hz
// fundamental, so making the cutoff follow the pitch moves the audible timbre
// (brightness) with the slider even when the deep rumble itself is inaudible.
const PITCH_TRACK_CUTOFF_GAIN = 9;

/**
 * Lowpass base cutoff for a voice, combining the user cutoff param, the
 * per-voice spread, and a term that tracks the fundamental so pitch changes are
 * audible as timbre changes. At the default baseFreq the tracking term is zero,
 * leaving the original cutoff untouched.
 *
 * @param {number} index Zero-based voice index.
 * @returns {number}
 */
function computeBaseCutoff(index) {
  const track = (params.baseFreq - PITCH_TRACK_REF_FREQ) * PITCH_TRACK_CUTOFF_GAIN;
  const cutoff = params.filterCutoff + index * 35 + track;
  // Keep the cutoff in a sane audible band regardless of slider combinations.
  return Math.max(60, cutoff);
}

/**
 * Report whether the Web Audio API constructor exists, WITHOUT constructing an
 * AudioContext. This lets us answer isAvailable() at load time without
 * triggering a browser autoplay warning or leaving a suspended context behind.
 *
 * @returns {boolean}
 */
function hasWebAudioSupport() {
  try {
    return typeof window !== 'undefined'
      && !!(window.AudioContext || window.webkitAudioContext);
  } catch (error) {
    return false;
  }
}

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
 * Lazily create the master gain node and connect it to the destination.
 *
 * @returns {GainNode|null}
 */
function getMasterGain() {
  const ctx = getContext();
  if (!ctx) {
    return null;
  }
  if (masterGain) {
    return masterGain;
  }
  try {
    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(volume, ctx.currentTime);
    masterGain.connect(ctx.destination);
    return masterGain;
  } catch (error) {
    return null;
  }
}

/**
 * Resume the AudioContext. Must be called from within a user-gesture handler
 * (touch/click) to satisfy browser autoplay policies.
 */
export function resume() {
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

// A shared buffer of low-passed brown-ish noise, created once and reused by
// every voice's airflow layer. Cached so we never allocate a buffer per voice
// or per start. Null until the first successful build.
let noiseBuffer = null;

/**
 * Lazily build a short, loopable buffer of low-frequency noise. The samples are
 * integrated white noise (a cheap brown-noise approximation) so the spectrum is
 * already tilted toward the low end before any filtering. Returns null if the
 * buffer cannot be created so callers can simply skip the noise layer.
 *
 * @param {AudioContext} ctx
 * @returns {AudioBuffer|null}
 */
function getNoiseBuffer(ctx) {
  if (noiseBuffer) {
    return noiseBuffer;
  }
  try {
    // ~2 seconds is long enough to avoid an audible loop at these low rates.
    const length = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      // Leaky integrator: pushes energy toward low frequencies (brown noise).
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    noiseBuffer = buffer;
    return noiseBuffer;
  } catch (error) {
    return null;
  }
}

/**
 * Build a single purr voice and wire it to the master gain.
 *
 * Each voice stacks several low-frequency layers for a fuller rumble:
 *   - a sub-octave sine for pure low-end weight,
 *   - the detuned sawtooth fundamental (the body of the rumble),
 *   - a lightly detuned upper partial (triangle) for harmonic richness,
 *   - a band-limited low-noise layer for the breathy "airflow" grain.
 * The lowpass cutoff and the per-layer amplitude are modulated by a slow purr
 * LFO (plus a second slower LFO for an irregular wobble), so the whole voice
 * opens and closes with the inhale/exhale pulse instead of sitting static. The
 * index controls the small detune and LFO offsets that keep layered voices
 * from sounding identical.
 *
 * @param {AudioContext} ctx
 * @param {GainNode} dest Destination gain node (the master gain).
 * @param {number} index Zero-based voice index.
 * @param {number} count Total number of voices being created.
 * @returns {Object|null} The voice's stoppable nodes, or null on failure.
 */
function buildVoice(ctx, dest, index, count) {
  try {
    const now = ctx.currentTime;

    // Low rumble fundamental, roughly 20-35 Hz, detuned slightly per voice so
    // that layered cats beat gently against one another.
    const baseFreq = params.baseFreq + index * 3.5;

    // Scale each voice down as the count grows so the sum stays below clipping.
    // sqrt keeps a fuller texture than dividing linearly by count. Slightly
    // lower than before because each voice now sums several internal layers.
    const voiceGain = 0.28 / Math.sqrt(count);

    // --- Oscillator layers --------------------------------------------------

    // Sub-octave sine: pure low-frequency weight under the fundamental.
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(baseFreq * 0.5, now);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(params.subLevel, now);

    // The main rumble oscillator (the body of the purr).
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseFreq, now);
    // A touch of detune per voice so stacked cats beat instead of phase-locking.
    osc.detune.setValueAtTime(index * 4, now);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(1.0, now);

    // A lightly detuned upper partial near a fifth above, triangle-shaped so it
    // adds harmonic colour without the buzz of another sawtooth.
    const partial = ctx.createOscillator();
    partial.type = 'triangle';
    partial.frequency.setValueAtTime(baseFreq * 1.5, now);
    partial.detune.setValueAtTime(6 + index * 3, now);
    const partialGain = ctx.createGain();
    partialGain.gain.setValueAtTime(params.partialLevel, now);

    // --- Airflow noise layer ------------------------------------------------

    // Band-limited low noise for the grainy breath of a purr. Its own gain is
    // driven by the purr LFO so the grain swells and fades with the rhythm.
    const noise = getNoiseBuffer(ctx);
    let noiseSource = null;
    let noiseGain = null;
    if (noise) {
      noiseSource = ctx.createBufferSource();
      noiseSource.buffer = noise;
      noiseSource.loop = true;
      noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(params.noiseLevel, now);
      noiseSource.connect(noiseGain);
    }

    // --- Lowpass (dynamic) --------------------------------------------------

    // A gentle lowpass tames the sawtooth into a soft rumble instead of a buzz.
    // Its cutoff is modulated by the purr LFO so the tone opens and closes with
    // the pulse (see filterLfoGain below) for a more dynamic low end.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const baseCutoff = computeBaseCutoff(index);
    filter.frequency.setValueAtTime(baseCutoff, now);
    filter.Q.setValueAtTime(params.filterQ, now);

    // --- Mixing and amplitude envelope --------------------------------------

    // The voice amplitude envelope: baseline level plus the LFO-driven pulse.
    // A deeper pulse makes each breath rise and fall clearly so the 呼噜节奏
    // (tempo) slider is plainly audible rather than a subtle shimmer.
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(voiceGain * 0.5, now);

    // The purr pulse LFO (~1.3 Hz, a relaxed real-cat breathing rate). Only a
    // tiny per-voice offset so layered cats stay nearly in step rhythmically;
    // the richness comes from detune and phase, not from each cat breathing at
    // a visibly different speed (which made the texture sound like extra cats).
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(params.purrRate + index * 0.05, now);

    // Scale the LFO so it swings the amplitude around the baseline. The swing
    // is nearly as large as the baseline so the purr clearly pulses between a
    // near-silent trough and a full crest; that strong beat is what makes a
    // change in LFO rate (呼噜节奏) immediately perceptible.
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(voiceGain * 0.48, now);
    lfo.connect(lfoGain);
    lfoGain.connect(amp.gain);

    // The same purr LFO sweeps the filter cutoff so the low end breathes.
    const filterLfoGain = ctx.createGain();
    filterLfoGain.gain.setValueAtTime(baseCutoff * 0.5, now);
    lfo.connect(filterLfoGain);
    filterLfoGain.connect(filter.frequency);

    // The purr LFO also modulates the noise grain so airflow rides the pulse.
    if (noiseGain) {
      const noiseLfoGain = ctx.createGain();
      noiseLfoGain.gain.setValueAtTime(0.12, now);
      lfo.connect(noiseLfoGain);
      noiseLfoGain.connect(noiseGain.gain);
    }

    // A second, slower LFO adds a gentle irregular wobble to the amplitude so
    // the purr rhythm never feels perfectly mechanical.
    const wobble = ctx.createOscillator();
    wobble.type = 'sine';
    wobble.frequency.setValueAtTime(params.wobbleRate + index * 0.03, now);
    const wobbleGain = ctx.createGain();
    wobbleGain.gain.setValueAtTime(voiceGain * 0.12, now);
    wobble.connect(wobbleGain);
    wobbleGain.connect(amp.gain);

    // Mix all tonal layers into the filter, then through the amp to the master.
    sub.connect(subGain);
    osc.connect(oscGain);
    partial.connect(partialGain);
    subGain.connect(filter);
    oscGain.connect(filter);
    partialGain.connect(filter);
    if (noiseGain) {
      noiseGain.connect(filter);
    }
    filter.connect(amp);
    amp.connect(dest);

    // Fade the voice in so starting does not click.
    amp.gain.cancelScheduledValues(now);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(voiceGain * 0.5, now + params.fadeInSeconds);

    sub.start(now);
    osc.start(now);
    partial.start(now);
    lfo.start(now);
    wobble.start(now);
    if (noiseSource) {
      noiseSource.start(now);
    }

    return {
      // Oscillator sources and the amp (needed by stopVoices).
      osc, sub, partial, lfo, wobble, noiseSource, amp, filter, lfoGain,
      // Live-setter targets: per-voice gain nodes and the index used for the
      // per-voice frequency/cutoff spreads so setters can recompute them.
      index,
      subGain,
      partialGain,
      noiseGain,
      filterLfoGain,
    };
  } catch (error) {
    return null;
  }
}

/**
 * Stop and disconnect every active voice.
 */
function stopVoices() {
  const ctx = audioContext;
  voices.forEach((voice) => {
    try {
      const now = ctx ? ctx.currentTime : 0;
      if (voice.amp && ctx) {
        // Short fade-out to avoid a click when stopping.
        voice.amp.gain.cancelScheduledValues(now);
        voice.amp.gain.setValueAtTime(voice.amp.gain.value, now);
        voice.amp.gain.linearRampToValueAtTime(0.0001, now + 0.25);
      }
      if (voice.osc) {
        voice.osc.stop(now + 0.3);
      }
      if (voice.sub) {
        voice.sub.stop(now + 0.3);
      }
      if (voice.partial) {
        voice.partial.stop(now + 0.3);
      }
      if (voice.lfo) {
        voice.lfo.stop(now + 0.3);
      }
      if (voice.wobble) {
        voice.wobble.stop(now + 0.3);
      }
      if (voice.noiseSource) {
        voice.noiseSource.stop(now + 0.3);
      }
    } catch (error) {
      // Ignore; the voice is being discarded regardless.
    }
  });
  voices = [];
}

/**
 * Start purring with the given number of layered cat voices (1-4). Any voices
 * already playing are stopped first so the count stays in sync.
 *
 * @param {number} count Number of cats/voices to layer.
 */
export function start(count) {
  const n = Math.max(1, Math.min(4, Math.floor(count) || 1));
  const ctx = getContext();
  if (!ctx) {
    return;
  }
  const dest = getMasterGain();
  if (!dest) {
    return;
  }
  try {
    stopVoices();
    for (let i = 0; i < n; i += 1) {
      const voice = buildVoice(ctx, dest, i, n);
      if (voice) {
        voices.push(voice);
      }
    }
    running = voices.length > 0;
  } catch (error) {
    // Never let an audio failure break the game.
  }
}

/**
 * Stop all purring. Safe to call when nothing is playing.
 */
export function stop() {
  try {
    stopVoices();
  } catch (error) {
    // Ignore.
  }
  running = false;
}

/**
 * Change the number of layered voices while keeping playback going. When not
 * currently running this just records intent via a restart on the next start.
 *
 * @param {number} count Number of cats/voices to layer.
 */
export function setVoiceCount(count) {
  if (running) {
    start(count);
  }
}

/**
 * Set the master volume. The value is always recorded so it takes effect the
 * next time a context/master gain is created (e.g. when playback starts after
 * the first user gesture). It never constructs an AudioContext on its own, so
 * calling it during page load does not trigger an autoplay warning.
 *
 * @param {number} value A number in the 0..1 range.
 */
export function setVolume(value) {
  let v = Number(value);
  if (!Number.isFinite(v)) {
    v = 0;
  }
  v = Math.max(0, Math.min(1, v));
  volume = v;
  // Only apply to an existing gain node; do NOT create a context here.
  if (!masterGain || !audioContext) {
    return;
  }
  try {
    const ctx = audioContext;
    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setValueAtTime(masterGain.gain.value, now);
    masterGain.gain.linearRampToValueAtTime(v, now + 0.1);
  } catch (error) {
    // Ignore volume failures.
  }
}

/**
 * Shared smoothing helper: schedule a glide on an AudioParam toward a target
 * value using setTargetAtTime when available (click-free) and falling back to a
 * short linear ramp. No-ops safely when the param is missing or audio is gone.
 *
 * @param {AudioParam} param
 * @param {number} target
 * @param {number} [timeConstant] setTargetAtTime time constant in seconds; a
 *   smaller value snaps to the target faster. Defaults to a gentle ~0.08s.
 */
function glideParam(param, target, timeConstant = 0.08) {
  const ctx = audioContext;
  if (!param || !ctx) {
    return;
  }
  try {
    const now = ctx.currentTime;
    if (typeof param.setTargetAtTime === 'function') {
      param.cancelScheduledValues(now);
      param.setTargetAtTime(target, now, timeConstant);
    } else {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(target, now + Math.max(0.02, timeConstant));
    }
  } catch (error) {
    // Ignore scheduling failures; the engine stays silent-safe.
  }
}

/**
 * Whether live setters can touch active voices. They must never build a
 * context on their own, so an unavailable/not-running engine is a safe no-op.
 *
 * @returns {boolean}
 */
function canTuneLive() {
  return !!audioContext && running && voices.length > 0;
}

/**
 * Set the purr pulse LFO rate (呼噜节奏) in Hz. Updates every playing voice.
 *
 * @param {number} hz Range ~0.3..6.
 */
export function setPurrRate(hz) {
  const value = clampNumber(hz, 0.3, 6, params.purrRate);
  params.purrRate = value;
  if (!canTuneLive()) {
    return;
  }
  voices.forEach((voice) => {
    if (voice.lfo) {
      // Snap the pulse rate quickly (short time constant) so the new tempo is
      // felt within a beat or two instead of slowly drifting into place.
      glideParam(voice.lfo.frequency, value + voice.index * 0.05, 0.02);
    }
  });
}

/**
 * Set the fundamental rumble pitch (低频频率) in Hz. Every oscillator layer is
 * retuned by its ratio to the new fundamental, preserving the per-voice spread.
 *
 * @param {number} hz Range ~15..80.
 */
export function setBaseFreq(hz) {
  const value = clampNumber(hz, 15, 80, params.baseFreq);
  params.baseFreq = value;
  if (!canTuneLive()) {
    return;
  }
  voices.forEach((voice) => {
    const voiceBase = value + voice.index * 3.5;
    if (voice.sub) {
      glideParam(voice.sub.frequency, voiceBase * 0.5);
    }
    if (voice.osc) {
      glideParam(voice.osc.frequency, voiceBase);
    }
    if (voice.partial) {
      glideParam(voice.partial.frequency, voiceBase * 1.5);
    }
    // Move the lowpass with the pitch so the timbre brightens/darkens audibly
    // even on small speakers that barely reproduce the deep fundamental.
    const baseCutoff = computeBaseCutoff(voice.index);
    if (voice.filter) {
      glideParam(voice.filter.frequency, baseCutoff);
    }
    if (voice.filterLfoGain) {
      glideParam(voice.filterLfoGain.gain, baseCutoff * 0.5);
    }
  });
}

/**
 * Set the lowpass base cutoff in Hz. Updates each voice's filter cutoff base
 * (with its per-voice spread) and the proportional LFO sweep-depth node.
 *
 * @param {number} hz Range ~60..1200.
 */
export function setFilterCutoff(hz) {
  const value = clampNumber(hz, 60, 1200, params.filterCutoff);
  params.filterCutoff = value;
  if (!canTuneLive()) {
    return;
  }
  voices.forEach((voice) => {
    const baseCutoff = computeBaseCutoff(voice.index);
    if (voice.filter) {
      glideParam(voice.filter.frequency, baseCutoff);
    }
    if (voice.filterLfoGain) {
      // Keep the sweep depth proportional to the base cutoff (base * 0.5).
      glideParam(voice.filterLfoGain.gain, baseCutoff * 0.5);
    }
  });
}

/**
 * Set the lowpass resonance (Q) on every playing voice.
 *
 * @param {number} q Range ~0.1..12.
 */
export function setFilterQ(q) {
  const value = clampNumber(q, 0.1, 12, params.filterQ);
  params.filterQ = value;
  if (!canTuneLive()) {
    return;
  }
  voices.forEach((voice) => {
    if (voice.filter) {
      glideParam(voice.filter.Q, value);
    }
  });
}

/**
 * Set the slow irregular-wobble LFO rate in Hz on every playing voice.
 *
 * @param {number} hz Range ~0.05..2.
 */
export function setWobbleRate(hz) {
  const value = clampNumber(hz, 0.05, 2, params.wobbleRate);
  params.wobbleRate = value;
  if (!canTuneLive()) {
    return;
  }
  voices.forEach((voice) => {
    if (voice.wobble) {
      glideParam(voice.wobble.frequency, value + voice.index * 0.03);
    }
  });
}

/**
 * Set the sub-octave sine layer level (gain) on every playing voice.
 *
 * @param {number} v Range 0..1.
 */
export function setSubLevel(v) {
  const value = clampNumber(v, 0, 1, params.subLevel);
  params.subLevel = value;
  if (!canTuneLive()) {
    return;
  }
  voices.forEach((voice) => {
    if (voice.subGain) {
      glideParam(voice.subGain.gain, value);
    }
  });
}

/**
 * Set the upper triangle partial layer level (gain) on every playing voice.
 *
 * @param {number} v Range 0..1.
 */
export function setPartialLevel(v) {
  const value = clampNumber(v, 0, 1, params.partialLevel);
  params.partialLevel = value;
  if (!canTuneLive()) {
    return;
  }
  voices.forEach((voice) => {
    if (voice.partialGain) {
      glideParam(voice.partialGain.gain, value);
    }
  });
}

/**
 * Set the airflow noise layer baseline level (gain) on every playing voice.
 * The purr LFO still modulates the grain on top of this baseline.
 *
 * @param {number} v Range 0..1.
 */
export function setNoiseLevel(v) {
  const value = clampNumber(v, 0, 1, params.noiseLevel);
  params.noiseLevel = value;
  if (!canTuneLive()) {
    return;
  }
  voices.forEach((voice) => {
    if (voice.noiseGain) {
      glideParam(voice.noiseGain.gain, value);
    }
  });
}

/** @returns {boolean} Whether purring is currently running. */
export function isRunning() {
  return running;
}

/**
 * @returns {boolean} Whether the Web Audio API is available at all. This checks
 * for constructor support only and does NOT construct an AudioContext, so the
 * "audio unavailable" UI branch reflects a genuinely missing Web Audio API
 * rather than a context that is merely suspended before the first gesture.
 */
export function isAvailable() {
  return hasWebAudioSupport();
}
