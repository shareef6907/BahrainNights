/**
 * THE MODEL, PROPERLY.
 *
 * `gemini-3.5-flash` returned 200 but with `finishReason: MAX_TOKENS`
 * on a 20-token budget. That is a token-budget artefact, not a model
 * fault - but it has to be PROVEN that the model produces real
 * content, because this endpoint writes descriptions that clients
 * read.
 *
 * So this calls it with a real budget and a real prompt, and prints
 * what comes back.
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

(async () => {
  const MODEL = 'gemini-3.5-flash';

  const thePrompt =
    'Write a 2-sentence description for a nightlife event at The Pearl in Bahrain. ' +
    'Keep it factual and under 60 words. No markdown.';

  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: thePrompt }] }],
        generationConfig: {
          temperature: 0.7,
          topK: 40,
          topP: 0.95,
          maxOutputTokens: 500,
        },
      }),
    }
  );

  console.log(`  --- ${MODEL} with a 500 token budget -> HTTP ${r.status}`);
  const body = await r.text();
  let parsed = null;
  try {
    parsed = JSON.parse(body);
  } catch (e) {}

  if (parsed?.error) {
    console.log(`      the error: ${JSON.stringify(parsed.error).slice(0, 300)}`);
    return;
  }

  const theCandidate = parsed?.candidates?.[0];
  const theText = theCandidate?.content?.parts?.[0]?.text || '';
  console.log(`      the finish reason: ${theCandidate?.finishReason}`);
  console.log(`      the text:`);
  console.log(`        ${theText}`);
  console.log(`      the length: ${theText.length} characters`);
  console.log(`      -> IT PRODUCES REAL CONTENT: ${theText.length > 40}`);
  console.log('');

  /* and the SDK path, exactly as the route uses it */
  const { GoogleGenerativeAI } = await import(
    '/Users/cheypunova/repos/BahrainNights/node_modules/@google/generative-ai/dist/index.mjs'
  );
  const genAI = new GoogleGenerativeAI(KEY);
  const model = genAI.getGenerativeModel({ model: MODEL });
  const result = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: thePrompt }] }],
    generationConfig: { temperature: 0.7, topK: 40, topP: 0.95, maxOutputTokens: 500 },
  });
  const theSdkText = result.response.text();
  console.log('  --- the SDK path, as the route uses it ---');
  console.log(`      the finish reason: ${result.response.candidates?.[0]?.finishReason}`);
  console.log(`      the text: ${theSdkText.slice(0, 300)}`);
  console.log(`      -> THE SDK PATH WORKS: ${theSdkText.length > 40}`);
})();
