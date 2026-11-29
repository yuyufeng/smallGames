// Sandbox fallback harness for running the logic tests.
//
// The canonical test command is:
//     node tests/logic.test.mjs
//
// In some locked-down environments Node's module resolver cannot lstat the
// drive root (for example 'd:\\'), which makes running any .mjs/.js file by
// path fail before user code executes. fs.readFileSync on workspace files is
// still permitted, so this harness reads the logic module and the test file,
// rewrites the test's import to an inline data: URL (resolved by Node without
// touching the filesystem path chain), and runs it.
//
// Because the harness itself is also loaded by Node (and so hits the same
// resolver limit when run by path), invoke it in those environments via an
// inline evaluator rather than `node tests/run.mjs`, e.g.:
//
//     node -e "eval(require('fs').readFileSync('tests/run.mjs','utf8'))"
//
// Under a normal environment, prefer the canonical command above.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const logicSrc = readFileSync(join(root, 'super-decoder', 'src', 'logic.js'), 'utf8');
let testSrc = readFileSync(join(here, 'logic.test.mjs'), 'utf8');

const logicUrl =
  'data:text/javascript;base64,' +
  Buffer.from(logicSrc, 'utf8').toString('base64');
testSrc = testSrc.replace('../super-decoder/src/logic.js', logicUrl);

const testUrl =
  'data:text/javascript;base64,' +
  Buffer.from(testSrc, 'utf8').toString('base64');

await import(testUrl);
