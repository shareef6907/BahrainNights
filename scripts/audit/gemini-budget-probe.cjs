/**
 * THE TOKEN BUDGET.
 *
 * `gemini-3.5-flash` THINKS by default. On a 500-token budget it
 * spent 479 tokens on thinking and 17 on the answer, and the finish
 * reason was MAX_TOKENS - so the description came back TRUNCATED.
 *
 * That is a real defect in the route: the route asks for 500 tokens
 * and the model spends most of them on thinking.
 *
 * So this measures what the model actually returns at several
 * budgets, and with thinking turned off if the API supports it.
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
const MODEL = 'gemini-3.5-flash';

const THE_PROMPT =
  'Write a 2-sentence description for a nightlife event at The Pearl in Bahrain. ' +
  'Keep it factual and under 60 words. No markdown.';

async function run(theLabel, theConfig) {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: THE_PROMPT }] }],
        generationConfig: theConfig,
      }),
    }
  );
  const b = await r.json();
  const c = b?.candidates?.[0];
  const theText = c?.content?.parts?.[0]?.text || '';
  console.log(`  --- ${theLabel}`);
  if (b?.error) {
    console.log(`      the error: ${String(b.error.message).slice(0, 220)}`);
    return;
  }
  console.log(`      the finish reason : ${c?.finishReason}`);
  console.log(`      the thoughts spent : ${b?.usageMetadata?.thoughtsTokenCount ?? 0}`);
  console.log(`      the answer tokens  : ${b?.usageMetadata?.candidatesTokenCount ?? 0}`);
  console.log(`      the text length    : ${theText.length} characters`);
  console.log(`      the text           : ${theText.slice(0, 220)}`);
}

(async () => {
  console.log('  === THE BUDGETS, WITH THINKING LEFT ON ===\n');
  for (const theMax of [500, 1000, 2000, 4000]) {
    await run(`maxOutputTokens: ${theMax}`, {
      temperature: 0.7,
      topK: 40,
      topP: 0.95,
      maxOutputTokens: theMax,
    });
    console.log('');
  }

  console.log('  === WITH THINKING TURNED OFF ===\n');
  await run('maxOutputTokens: 500, thinkingConfig: { thinkingBudget: 0 }', {
    temperature: 0.7,
    topK: 40,
    topP: 0.95,
    maxOutputTokens: 500,
    thinkingConfig: { thinkingBudget: 0 },
  });
})();
