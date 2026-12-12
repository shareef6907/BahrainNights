/**
 * WHY IS EVERY generateContent CALL 403?
 *
 * The ListModels call returns HTTP 200 with 70 models, including
 * gemini-2.5-flash. But EVERY generateContent call returns HTTP 403
 * PERMISSION_DENIED.
 *
 * That combination is unusual. A model that is not enabled for the
 * project would normally be a 404 NOT_FOUND, and a billing problem
 * is a 402. A 403 on the SERVICE, with a working model list, points
 * at something else.
 *
 * This tests:
 *   1. A model from the list, called the same way.
 *   2. The API version - v1beta vs v1.
 *   3. The Google AI Studio endpoint, which is a different host.
 *   4. A models/<name> GET - reading one model's own record, which
 *      says whether it is enabled and what it supports.
 */
const fs = require('fs');

const env = {};
for (const line of fs
  .readFileSync('/Users/cheypunova/repos/BahrainNights/.env.local', 'utf8')
  .split('\n')) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1);
  }
  env[m[1]] = v;
}

const KEY = env.GEMINI_API_KEY;

async function call(theUrl, theBody, theLabel) {
  const r = await fetch(theUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(theBody),
  });
  const body = await r.text();
  let parsed = null;
  try {
    parsed = JSON.parse(body);
  } catch (e) {}
  const theMsg = parsed?.error?.message
    ? String(parsed.error.message).slice(0, 260)
    : body.slice(0, 200);
  console.log(`  --- ${theLabel}`);
  console.log(`      HTTP ${r.status}  ${parsed?.error?.status || ''} ${parsed?.error?.code ? '/ code ' + parsed.error.code : ''}`);
  console.log(`      ${theMsg}`);
  return { r, parsed };
}

(async () => {
  const theBody = {
    contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: OK' }] }],
    generationConfig: { maxOutputTokens: 20 },
  };

  console.log('  === A. THE SAME MODEL, DIFFERENT API VERSIONS ===\n');
  for (const theVersion of ['v1beta', 'v1']) {
    await call(
      `https://generativelanguage.googleapis.com/${theVersion}/models/gemini-2.5-flash:generateContent?key=${KEY}`,
      theBody,
      `${theVersion} / gemini-2.5-flash`
    );
  }

  console.log('\n  === B. THE GOOGLE AI STUDIO ENDPOINT (a different host) ===\n');
  await call(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${KEY}&alt=sse`,
    theBody,
    'v1beta with alt=sse'
  );

  console.log('\n  === C. READING ONE MODEL\'S OWN RECORD ===\n');
  for (const theModel of ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-3.5-flash']) {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${theModel}?key=${KEY}`
    );
    const body = await r.text();
    let parsed = null;
    try {
      parsed = JSON.parse(body);
    } catch (e) {}
    console.log(`  --- models/${theModel} -> HTTP ${r.status}`);
    if (parsed && parsed.name) {
      console.log(`      the display name: ${parsed.displayName || '(none)'}`);
      console.log(`      the description: ${String(parsed.description || '').slice(0, 120)}`);
      console.log(
        `      the input methods: ${JSON.stringify(parsed.supportedGenerationMethods || [])}`
      );
      console.log(`      the version: ${parsed.version || '(none)'}`);
    } else {
      console.log(`      ${body.slice(0, 220)}`);
    }
  }

  console.log('\n  === D. THE ERROR, IN FULL ===\n');
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(theBody),
    }
  );
  console.log('  the raw body:');
  console.log('  ' + (await r.text()).slice(0, 700));
  console.log('');
  console.log('  the response headers:');
  r.headers.forEach((v, k) => {
    if (/google|x-|content-type|server/i.test(k)) console.log(`    ${k}: ${v}`);
  });
})();
