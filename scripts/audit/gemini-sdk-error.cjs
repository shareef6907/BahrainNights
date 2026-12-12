/**
 * WHAT THE SDK ACTUALLY SEES.
 *
 * The raw Google message matches no branch in the route's catch, and
 * the live route reports `theReason: "rate_limit"` - so the message
 * the SDK produces is DIFFERENT from the raw API message.
 *
 * The SDK wraps the API error. This reads the SDK's error object
 * exactly as the route receives it: the message, the name, the status,
 * and every own property.
 */
const fs = require('fs');
const path = require('path');

const ROOT = '/Users/cheypunova/repos/BahrainNights';

const env = {};
for (const line of fs
  .readFileSync(path.join(ROOT, '.env.local'), 'utf8')
  .split('\n')) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1);
  }
  env[m[1]] = v;
}

(async () => {
  const { GoogleGenerativeAI } = await import(
    path.join(ROOT, 'node_modules/@google/generative-ai/dist/index.mjs')
  );

  const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);

  for (const model of ['gemini-2.5-flash', 'gemini-3.5-flash-lite']) {
    console.log(`  --- ${model}`);
    try {
      const m = genAI.getGenerativeModel({ model });
      const result = await m.generateContent({
        contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: OK' }] }],
        generationConfig: { maxOutputTokens: 20 },
      });
      console.log(`      IT WORKED: ${JSON.stringify(result.response.text())}`);
    } catch (error) {
      console.log(`      the name    : ${error?.name}`);
      console.log(`      the status : ${error?.status}`);
      console.log(`      the message: ${String(error?.message).slice(0, 400)}`);
      console.log('      the own properties:');
      for (const k of Object.keys(error || {})) {
        const v = error[k];
        console.log(`        ${k}: ${typeof v === 'object' ? JSON.stringify(v).slice(0, 200) : String(v).slice(0, 200)}`);
      }
      /* which branch of the route's catch does it take? */
      const msg = String(error?.message || '');
      console.log('      THE ROUTE BRANCHES:');
      console.log(`        the billing branch : ${error?.status === 402 || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('prepayment credits are depleted') || msg.includes('billing')}`);
      console.log(`        the rate branch    : ${msg.includes('quota') || msg.includes('rate')}`);
      console.log(`        the notfound branch: ${msg.includes('not found') || msg.includes('NOT_FOUND')}`);
    }
    console.log('');
  }
})();
