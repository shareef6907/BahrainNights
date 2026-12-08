/**
 * THE TEST FOR THE 500.
 *
 * Run: npx tsx scripts/test-text.ts
 *
 * A guard that cannot fail is not a guard, so this test asserts the ACTUAL
 * failure, not a paraphrase of it:
 *
 *   - the raw `.slice(0, 200)` on the real description THROWS
 *   - `truncateText(description, 200)` does NOT throw, and is well-formed
 *   - `encodeText` never throws, on any input
 */

import { encodeText, toWellFormedText, truncateText } from '../src/lib/text';

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL  ${name}`);
    console.log(`        ${(e as Error).message}`);
  }
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

/** A description whose 200th code unit is the first half of an emoji. */
const REAL_DESCRIPTION =
  '✨ LAYALICOM presents RABZ, bringing Arabic Beats and Oriental House to the dancefloor ' +
  'for a special New Year’s Eve celebration on Thursday, 31st December at the Backstage ' +
  '– Aloft by Marriott Muscat. 🗓Thursday, 31st Dec';

console.log('=== 1. the original defect is reproduced ===');

check('the raw slice(0, 200) throws URI malformed (the live 500)', () => {
  const sliced = REAL_DESCRIPTION.slice(0, 200);
  let threw = false;
  try {
    encodeURIComponent(sliced);
  } catch (e) {
    threw = (e as Error).message === 'URI malformed';
  }
  assert(threw, 'the raw slice did NOT throw — the reproduction is wrong');
});

check('the slice ends on a lone surrogate', () => {
  const sliced = REAL_DESCRIPTION.slice(0, 200);
  const last = sliced.charCodeAt(sliced.length - 1);
  const isHigh = last >= 0xd800 && last <= 0xdbff;
  assert(isHigh, `last code unit is ${last.toString(16)}, expected a lone high surrogate`);
});

console.log('=== 2. truncateText cannot split a character ===');

check('truncateText(description, 200) does not throw', () => {
  const out = truncateText(REAL_DESCRIPTION, 200);
  assert(out.length > 0, 'truncateText returned nothing');
});

check('truncateText keeps whole characters only', () => {
  const out = truncateText(REAL_DESCRIPTION, 200);
  encodeURIComponent(out); // throws if a lone surrogate survived
  const characters = Array.from(out);
  assert(characters.length <= 200, `kept ${characters.length} characters`);
});

check('truncateText counts an emoji as ONE character', () => {
  assert(truncateText('🗓🗓🗓', 2) === '🗓🗓', 'emoji were not counted as single characters');
});

check('truncateText never returns half of an emoji', () => {
  const out = truncateText('🗓🗓', 1);
  assert(out === '🗓', `expected one whole emoji, got ${JSON.stringify(out)}`);
});

check('truncateText drops a trailing joiner', () => {
  const out = truncateText('a👨‍b', 3);
  assert(!out.endsWith('‍'), 'a trailing zero-width joiner survived');
});

check('truncateText leaves a short string alone', () => {
  assert(truncateText('hello', 200) === 'hello', 'a short string was changed');
});

check('truncateText handles null and undefined', () => {
  assert(truncateText(null, 200) === '', 'null was not handled');
  assert(truncateText(undefined, 200) === '', 'undefined was not handled');
});

console.log('=== 3. encodeText cannot throw ===');

check('encodeText survives a lone surrogate', () => {
  const out = encodeText('bad \ud83d string');
  assert(typeof out === 'string' && out.length > 0, 'encodeText returned nothing');
});

check('encodeText survives a low surrogate on its own', () => {
  const out = encodeText('bad \udc00 string');
  assert(typeof out === 'string' && out.length > 0, 'encodeText returned nothing');
});

check('encodeText handles null and undefined', () => {
  assert(encodeText(null) === '', 'null was not handled');
  assert(encodeText(undefined) === '', 'undefined was not handled');
});

check('encodeText encodes ordinary text the same way', () => {
  assert(encodeText('a b&c') === encodeURIComponent('a b&c'), 'ordinary text was encoded differently');
});

console.log('=== 4. toWellFormedText ===');

check('toWellFormedText leaves valid text alone', () => {
  assert(toWellFormedText('hello 🗓 world') === 'hello 🗓 world', 'valid text was changed');
});

check('toWellFormedText replaces a lone surrogate', () => {
  const out = toWellFormedText('a\ud83db');
  assert(out.includes('�'), 'the lone surrogate was not replaced');
});

check('toWellFormedText leaves a whole emoji alone', () => {
  assert(toWellFormedText('🗓') === '🗓', 'a whole emoji was changed');
});

console.log('');
console.log(
  failed === 0
    ? `ALL PASS — ${passed} passed, 0 failed`
    : `FAILURES — ${passed} passed, ${failed} failed`,
);
process.exit(failed === 0 ? 0 : 1);
