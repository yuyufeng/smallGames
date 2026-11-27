# Super Decoder

A touch-friendly H5 (HTML5) web game for phones and tablets. It is a classic
Mastermind style code-breaking game: a secret 4-color code is hidden and you
have 7 tries to crack it. After each guess the game tells you how close you
were.

## Rules

- The secret code has **4 positions**, each one of **6 colors** (red, orange,
  yellow, green, blue, purple).
- You get **7 attempts**. Build a 4-peg guess from the palette and submit it.
- Feedback comes in two selectable hint modes:
  - **Indirect** (classic Mastermind): you only see aggregate counts. How many
    pegs are the right color in the right place (exact), and how many are the
    right color in the wrong place (color only). Positions are not revealed.
  - **Direct**: the game marks exactly which positions are correct. Easier.
- **Duplicates** are optional. When enabled, the secret may repeat a color;
  when disabled, all 4 colors are distinct.
- You **win** the moment all 4 pegs are exact. You **lose** after 7 failed
  attempts, and the secret code is revealed. Play again resets the game.

## How to play (controls)

- Tap a palette color to drop it into the next empty peg of the current guess.
- Tap a filled peg in the current-guess row to clear just that peg, or use
  **Clear** to empty the whole guess.
- Tap **Submit** once all 4 pegs are filled.
- **Sound on / Sound off** toggles the audio cues. **New game** returns to the
  start screen.

## Tech choice

The game is dependency-free vanilla **HTML + CSS + ES-module JavaScript**. There
is no build system, no framework, and no npm packages. The reasons:

- It keeps the project tiny and easy to serve as static files anywhere.
- It has no toolchain to install, update, or break.
- The code splits cleanly into ES modules:
  - `src/logic.js` - pure game logic (code generation, scoring, state
    transitions). It has no DOM access, so it is unit-testable in Node.
  - `src/ui.js` - all DOM rendering of the board, pegs, and feedback.
  - `src/audio.js` - Web Audio API feedback cues (no audio files needed).
  - `src/main.js` - the controller that wires input, logic, UI, and audio.
- The CSS is mobile-first with large touch targets (around 44px or larger) and
  media queries for tablet and landscape layouts.

## Run locally

ES modules do not load from a `file://` path in most browsers, so you must
serve the folder over `http://` rather than opening `index.html` directly.

From the project root, start a static server with either of these:

```bash
python -m http.server 8080
```

```bash
npx serve
```

Then open `http://localhost:8080` in a browser.

To play on a real phone or tablet, make sure the device is on the same network
as your computer and open `http://<your-computer-ip>:8080`. You can also use a
desktop browser's device emulation (for example Chrome DevTools device toolbar)
to simulate a phone or tablet.

## Run the logic tests

The pure game logic has a Node test suite that needs no browser:

```bash
node tests/logic.test.mjs
```

It exits with code 0 and prints a pass/fail summary when all assertions pass.
