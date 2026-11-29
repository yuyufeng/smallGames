// View/render module for the "猫猫发动机" game. DOM-only: it builds the
// sleeping-cat elements into the stage container. No audio here.
//
// Each cat is a pure CSS/emoji cartoon: a rounded body built from divs with
// CSS gradients, a sleepy face emoji, and floating "Zzz" accents. Every cat
// carries the `breathing` animation class so the stylesheet can animate a
// gentle scale/opacity pulse in sync with the purr rhythm.

/**
 * Build a single sleeping-cat element.
 *
 * @param {number} index Zero-based index, used to vary animation delay so the
 *   cats do not all breathe in perfect lockstep.
 * @returns {HTMLElement}
 */
function buildCat(index) {
  const cat = document.createElement('div');
  cat.className = 'cat breathing';
  cat.setAttribute('role', 'img');
  cat.setAttribute('aria-label', '熟睡的小猫');
  // Stagger the breathing so a group looks natural rather than synchronized.
  cat.style.animationDelay = `${(index % 4) * 0.7}s`;

  // The cat body/face, drawn with CSS plus a sleepy emoji.
  const body = document.createElement('div');
  body.className = 'cat-body';

  const ears = document.createElement('div');
  ears.className = 'cat-ears';
  ears.setAttribute('aria-hidden', 'true');

  const face = document.createElement('div');
  face.className = 'cat-face';
  face.setAttribute('aria-hidden', 'true');
  // Sleepy cat face emoji (no image asset).
  face.textContent = '😴';

  const tail = document.createElement('div');
  tail.className = 'cat-tail';
  tail.setAttribute('aria-hidden', 'true');

  body.appendChild(ears);
  body.appendChild(face);
  body.appendChild(tail);

  // Floating sleep accents.
  const zzz = document.createElement('div');
  zzz.className = 'cat-zzz';
  zzz.setAttribute('aria-hidden', 'true');
  zzz.textContent = '💤';

  cat.appendChild(zzz);
  cat.appendChild(body);
  return cat;
}

/**
 * Render exactly `count` sleeping cats into the container, replacing whatever
 * was there before.
 *
 * @param {HTMLElement} container The stage element.
 * @param {number} count Number of cats to render (clamped to 1-4).
 */
export function renderCats(container, count) {
  if (!container) {
    return;
  }
  const n = Math.max(1, Math.min(4, Math.floor(count) || 1));

  // Clear existing cats.
  container.textContent = '';

  // Reflect the count on the container so CSS can adjust the grid layout.
  container.setAttribute('data-count', String(n));

  const frag = document.createDocumentFragment();
  for (let i = 0; i < n; i += 1) {
    frag.appendChild(buildCat(i));
  }
  container.appendChild(frag);
}

/**
 * Toggle the breathing animation on all rendered cats (used for pause/resume
 * so the visuals match the audio state).
 *
 * @param {HTMLElement} container The stage element.
 * @param {boolean} active When false, add a paused class to freeze breathing.
 */
export function setBreathing(container, active) {
  if (!container) {
    return;
  }
  const cats = container.querySelectorAll('.cat');
  cats.forEach((cat) => {
    cat.classList.toggle('paused', !active);
  });
}
