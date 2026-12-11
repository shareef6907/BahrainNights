/**
 * THE HERO SOUND PREFERENCE.
 *
 * The rule the brief sets out:
 *
 *   "Persist the user's explicit choice in sessionStorage. If they mute
 *    it once, every venue page in that session starts muted. Their
 *    choice beats the auto-unmute attempt."
 *
 * And:
 *
 *   "prefers-reduced-motion still wins over all of this - static image,
 *    no iframe, no audio."
 *
 * WHY A UNIT TEST AND NOT ONLY A BROWSER TEST
 * -------------------------------------------
 *
 * The browser CAN reach the "Sound On" state only when the browser
 * allows unmuted autoplay. Headless Chromium does not - the unmuted
 * start is refused and the hero falls back to muted. So the mute path
 * (click while the sound is ON) is unreachable in the harness, and the
 * preference logic is asserted here instead.
 *
 * The browser test still proves the parts it CAN prove: the auto-unmute
 * attempt is made, the fallback re-mutes, the reduced-motion guard wins,
 * and the preference is read on the next page.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const HERO = path.join(process.cwd(), 'src/components/places/PlaceHero.tsx');
const REFERENCE = path.join(process.cwd(), 'src/components/places/PlaceYouTubeVideo.tsx');

const src = fs.readFileSync(HERO, 'utf8');

test('the preference is stored in sessionStorage under the shared key', () => {
  /* the SAME key the cinema hero uses, so the two agree */
  const trailer = fs.readFileSync(
    path.join(process.cwd(), 'src/components/cinema/TrailerPlayer.tsx'),
    'utf8'
  );
  const keyMatch = src.match(/const SOUND_PREF_KEY = '([^']+)'/);
  assert.ok(keyMatch, 'PlaceHero must declare a sound preference key');
  assert.ok(
    trailer.includes(`const SOUND_PREF_KEY = '${keyMatch[1]}'`),
    `the key must be the one the cinema hero uses: ${keyMatch[1]}`
  );
});

test('the preference is written with sessionStorage, not localStorage', () => {
  assert.match(src, /window\.sessionStorage\.setItem\(/);
  assert.doesNotMatch(src, /window\.localStorage\.setItem\(/);
});

test('an explicit MUTE writes "off" and an explicit UNMUTE writes "on"', () => {
  assert.match(src, /writeSoundPreference\(!newMuteState\)/);
  assert.match(src, /sessionStorage\.setItem\(SOUND_PREF_KEY, soundOn \? 'on' : 'off'\)/);
});

test('an explicit "off" preference beats the auto-unmute attempt', () => {
  /*
   * The attempt reads the preference and returns WITHOUT attempting
   * when the visitor has explicitly muted.
   */
  const attempt = src.slice(src.indexOf('const attemptAutoUnmute'));
  const check = attempt.slice(0, attempt.indexOf('sendCommand(\'unMute\')'));
  assert.match(check, /readSoundPreference\(\)/);
  assert.match(check, /preference === false/);
  assert.match(check, /sendCommand\('mute'\)/);
});

test('the embed URL keeps mute=1 - the video must ALWAYS play', () => {
  const url = src.match(/youtube\.com\/embed\/\$\{videoId\}\?([^`]*)/);
  assert.ok(url, 'the hero must build a YouTube embed URL');
  assert.match(url[1], /mute=1/);
  assert.match(url[1], /autoplay=1/);
  assert.match(url[1], /enablejsapi=1/);
});

test('the hero video sizing uses NO viewport units', () => {
  /*
   * The iframe must be sized against its CONTAINER. The only vh in the
   * file may be the hero BOX height, which is a box, not the video.
   */
  const iframeBlock = src.slice(
    src.indexOf('<iframe'),
    src.indexOf('</iframe>')
  );
  assert.doesNotMatch(iframeBlock, /vh\]|vw\]|\dvh|\dvw/, 'the iframe must not use viewport units');
  /* and it is sized from the measured container */
  assert.match(src, /new ResizeObserver\(/);
  assert.match(src, /Math\.max\(w, \(h \* 16\) \/ 9\)/);
  assert.match(src, /Math\.max\(h, \(w \* 9\) \/ 16\)/);
});

test('the hero box is taller ONLY when the video is playing', () => {
  assert.match(src, /heroBoxClass/);
  const block = src.slice(src.indexOf('const heroBoxClass'));
  assert.match(block.slice(0, 400), /showVideoHero\s*\?/);
  /* and the flag-off height is EXACTLY the old one */
  assert.match(src, /'h-\[300px\] md:h-\[400px\] lg:h-\[450px\]'/);
});

test('the unmute button reuses the reference postMessage logic verbatim', () => {
  const ref = fs.readFileSync(REFERENCE, 'utf8');

  /* the mute/unmute command */
  assert.ok(
    ref.includes("func: newMuteState ? 'mute' : 'unMute',"),
    'the reference must contain the mute/unmute command'
  );
  assert.ok(
    src.includes(
      "func: newMuteState ? 'mute' : 'unMute',"
    ),
    'the hero must send the same mute/unmute command as the reference'
  );

  /* and the volume */
  assert.ok(
    src.includes('func: \'setVolume\'') && src.includes('args: [75]'),
    'the hero must set the volume to 75, like the reference'
  );
});

test('the unmute button is a SIBLING of the iframe, not inside it', () => {
  /*
   * The iframe is pointer-events: none, so a button inside it would
   * never receive a click.
   */
  const buttonIndex = src.indexOf("aria-label={isMuted ? 'Unmute video' : 'Mute video'}");
  assert.ok(buttonIndex > 0);

  /* the button's own classes carry pointer-events-auto */
  const buttonTag = src.slice(buttonIndex - 400, buttonIndex + 400);
  assert.match(buttonTag, /pointer-events-auto/);

  /*
   * AND IT IS NOT INSIDE THE IFRAME'S WRAPPER.
   *
   * The iframe's wrapper is a separate `{showVideoHero && videoId && (`
   * block that CLOSES before the button's block opens. So between the
   * iframe's closing `</div>` and the button's opening there must be a
   * `)}` - the end of the iframe's block.
   */
  const iframeBlockEnd = src.lastIndexOf(')}', buttonIndex);
  const iframeBlockStart = src.lastIndexOf('{showVideoHero && videoId && (', iframeBlockEnd);
  assert.ok(iframeBlockStart > 0 && iframeBlockEnd > iframeBlockStart);
  /* the iframe block must contain the iframe, and end before the button */
  assert.match(
    src.slice(iframeBlockStart, iframeBlockEnd),
    /<iframe/,
    'the iframe must be in its own block'
  );
  assert.ok(
    !src.slice(iframeBlockStart, iframeBlockEnd).includes('aria-label={isMuted'),
    'the unmute button must NOT be inside the iframe block'
  );
});

test('the reduced-motion guard wins over the video hero', () => {
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /showVideoHero = videoHeroEligible && mounted && !reducedMotion/);
});
