/**
 * THE MODEL THAT WORKS.
 *
 * Google says:
 *
 *   "This model models/gemini-2.5-flash is no longer available to new
 *    users. Please update your code to use models/gemini-3.5-flash-lite
 *    for the latest features and improvements."
 *
 * So this calls each candidate from the live list and reports which
 * ones actually work, with the raw status and body for each.
 *
 * The order matters: the ones Google RECOMMENDS come first.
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

const CANDIDATES = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-latest',
  'gemini-3.1-flash-lite-preview',
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-3.6-flash',
];

(async () => {
  const theBody = {
    contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: OK' }] }],
    generationConfig: { maxOutputTokens: 20 },
  };

  const theWorking = [];

  for (const model of CANDIDATES) {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(theBody),
      }
    );
    const body = await r.text();
    let parsed = null;
    try {
      parsed = JSON.parse(body);
    } catch (e) {}

    if (r.status === 200 && parsed?.candidates) {
      const theText = parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
      console.log(`  --- ${model} -> HTTP 200   THE CALL WORKED`);
      console.log(`      the text: ${JSON.stringify(theText)}`);
      console.log(`      the finish reason: ${parsed.candidates?.[0]?.finishReason || '(none)'}`);
      theWorking.push(model);
    } else {
      const theMsg = parsed?.error?.message
        ? String(parsed.error.message).slice(0, 200)
        : body.slice(0, 160);
      console.log(`  --- ${model} -> HTTP ${r.status}  ${parsed?.error?.status || ''}`);
      console.log(`      ${theMsg}`);
    }
  }

  console.log('');
  console.log(`  the models that WORK: ${theWorking.length ? theWorking.join(', ') : '(none)'}`);
})();
