/**
 * THE GOOGLE CHECKS.
 *
 * 1. A direct generateContent call, for each model, with the key the
 *    site uses - the RAW status and the RAW body.
 *
 * 2. The LIVE model list for this project - what Google says this
 *    project can actually call. A paid tier does not grant every
 *    model, and a bad model name can fail in a way that looks like a
 *    quota problem.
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
if (!KEY) {
  console.log('  no GEMINI_API_KEY in .env.local');
  process.exit(1);
}

(async () => {
  // ── 1. THE DIRECT CALL, FOR EACH MODEL ──────────────────────────────
  console.log('  === 1. THE DIRECT CALL TO GOOGLE ===');
  console.log('  the key: the last 6 characters are ' + KEY.slice(-6) + '\n');

  const models = [
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-flash-latest',
    'gemini-2.5-flash-lite',
  ];

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: OK' }] }],
        generationConfig: { maxOutputTokens: 20 },
      }),
    });
    const body = await r.text();
    let parsed = null;
    try {
      parsed = JSON.parse(body);
    } catch (e) {}

    console.log(`  --- ${model} -> HTTP ${r.status}`);
    if (parsed && parsed.error) {
      console.log(`      the status: ${parsed.error.status || '(none)'}`);
      console.log(`      the code  : ${parsed.error.code || '(none)'}`);
      console.log(`      the message: ${String(parsed.error.message).slice(0, 300)}`);
    } else if (parsed && parsed.candidates) {
      const theText = parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
      console.log(`      THE CALL SUCCEEDED. the text: ${JSON.stringify(theText)}`);
      console.log(`      the finish reason: ${parsed.candidates?.[0]?.finishReason || '(none)'}`);
    } else {
      console.log(`      the raw body: ${body.slice(0, 300)}`);
    }
    console.log('');
  }

  // ── 2. THE LIVE MODEL LIST FOR THIS PROJECT ─────────────────────────
  console.log('  === 2. THE LIVE MODEL LIST FOR THIS PROJECT ===\n');

  const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${KEY}&pageSize=200`;
  const r = await fetch(listUrl);
  console.log(`  the ListModels call -> HTTP ${r.status}`);
  const body = await r.text();
  let parsed = null;
  try {
    parsed = JSON.parse(body);
  } catch (e) {}

  if (parsed && parsed.error) {
    console.log(`      the error: ${JSON.stringify(parsed.error).slice(0, 300)}`);
  } else if (parsed && parsed.models) {
    const names = parsed.models.map((m) => m.name).sort();
    console.log(`      the models this project can call (${names.length}):`);
    names.forEach((n) => console.log(`        ${n}`));
    console.log('');
    const theFlash = names.filter((n) => /flash/i.test(n));
    console.log(`      the FLASH models: ${theFlash.length ? theFlash.join(', ') : '(none)'}`);
    console.log(
      `      -> "gemini-2.5-flash" IS AVAILABLE: ${names.includes('models/gemini-2.5-flash')}`
    );
  } else {
    console.log(`      the raw body: ${body.slice(0, 500)}`);
  }
})();
