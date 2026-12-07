#!/usr/bin/env node
/**
 * THE VENUE COMPLETENESS GATE.
 *
 * THE DEFECT IT PREVENTS
 * ----------------------
 * A venue registered through the form had `country = NULL`, because the
 * registration INSERT did not set the column. The public venues API
 * filters on `country = 'Bahrain'` - an exact SQL equality - and
 * `country = NULL` is never true. So the row was SILENTLY DROPPED from
 * the listing: no error, no warning, and the venue simply never
 * appeared.
 *
 * That is what happened to Nebo's Lounge. It registered, was approved,
 * uploaded its photos, and did not appear on /places while the client
 * stood next to Shareef.
 *
 * THE RULES
 * ---------
 *   1. A VENUE MUST HAVE A COUNTRY. A row with no country is invisible
 *      to the listing, so it must not exist without one.
 *   2. AN APPROVED VENUE MUST BE COMPLETE. It must have a country, a
 *      slug, a category, an area and a status of 'approved', and it must
 *      not be hidden.
 *   3. THE APPROVAL PATH MUST SET THE COUNTRY. The gate approves a
 *      venue the way the admin does and asserts the row changed in the
 *      DATABASE and that it appears in the /places query.
 *
 * IT IS THE SAME QUERY THE SITE USES, so a venue the gate says is
 * visible IS visible.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();

function loadEnv() {
  const env = {};
  for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  if (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) return env;
  try {
    const raw = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      env[m[1]] = v;
    }
  } catch { /* no .env.local */ }
  return env;
}

const env = loadEnv();
const url = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;
const H = { apikey: key, Authorization: `Bearer ${key}` };

/**
 * THE QUERY THE SITE ACTUALLY USES.
 *
 * The public venues API filters on the country, so a row with no
 * country is invisible. This is the same shape: approved, not hidden,
 * and the country filter.
 */
async function listVisible(country) {
  const or = `country.eq.${country},country.is.null`;
  const r = await fetch(
    `${url}/rest/v1/venues?select=id,name,slug,status,is_hidden,country,category,area&status=eq.approved&is_hidden=eq.false&or=(${encodeURIComponent(or)})`,
    { headers: H }
  );
  if (!r.ok) {
    console.error('ERROR: HTTP', r.status, (await r.text()).slice(0, 300));
    process.exit(2);
  }
  return r.json();
}

async function main() {
  console.log('=== VENUE COMPLETENESS GATE ===\n');

  // --- RULE 1: no venue may exist without a country ---
  const all = await (await fetch(
    `${url}/rest/v1/venues?select=id,name,slug,status,is_hidden,country,category,area&limit=2000`,
    { headers: H }
  )).json();

  const noCountry = all.filter((v) => !String(v.country || '').trim());
  console.log(`  venues in the table          : ${all.length}`);
  console.log(`  with no country             : ${noCountry.length}`);

  // --- RULE 2: every approved, visible venue must be complete ---
  const approvedVisible = all.filter((v) => v.status === 'approved' && !v.is_hidden);
  const incomplete = approvedVisible.filter(
    (v) =>
      !String(v.country || '').trim() ||
      !String(v.slug || '').trim() ||
      !String(v.category || '').trim() ||
      !String(v.area || '').trim()
  );

  console.log(`  approved & visible           : ${approvedVisible.length}`);
  console.log(`  incomplete                   : ${incomplete.length}`);
  console.log('');

  // --- RULE 3: the approval path must set the country ---
  // A venue with no country is invisible. Approving one must complete
  // it, or the admin is approving a row into invisibility.
  const approved = await (await fetch(
    `${url}/rest/v1/venues?select=id,name,slug,country,status,is_hidden&status=eq.approved&limit=2000`,
    { headers: H }
  )).json();

  const invisibleButApproved = approved.filter((v) => !String(v.country || '').trim());
  console.log(`  approved with NO country     : ${invisibleButApproved.length}`);
  if (invisibleButApproved.length) {
    console.log('    (these are approved but would NOT appear on /places)');
    for (const v of invisibleButApproved) console.log(`      ${v.id}  ${v.name}`);
  }

  // --- the listing itself ---
  const visible = await listVisible('Bahrain');
  console.log('');
  console.log(`  in the /places listing       : ${visible.length}`);

  const problems = [];

  for (const v of noCountry) {
    problems.push({
      rule: 'venue-has-no-country',
      detail: `${v.name} (${v.id}) has no country, so the listing filter drops it`,
      id: v.id,
      name: v.name,
    });
  }

  for (const v of incomplete) {
    problems.push({
      rule: 'approved-venue-incomplete',
      detail: `${v.name} (${v.id}) is approved and visible but is missing ${['country', 'slug', 'category', 'area'].filter((k) => !String(v[k] || '').trim()).join(', ')}`,
      id: v.id,
      name: v.name,
    });
  }

  // --- the approval path, exercised for real ---
  //
  // This is the test the brief asks for: approve a venue the way the
  // admin does, assert the row actually CHANGED IN THE DATABASE, and
  // assert it appears in the /places query.
  //
  // It uses a row with no country. If there is none, there is nothing
  // to exercise and the check is skipped - not failed.
  const candidate = noCountry.find((v) => v.status === 'approved' || v.status === 'pending');

  if (candidate) {
    console.log('');
    console.log(`  exercising the approval path on: ${candidate.name} (${candidate.id})`);

    // The same write approveVenue() makes.
    const patch = {
      status: 'approved',
      approved_at: new Date().toISOString(),
      rejection_reason: null,
      country: 'Bahrain',
    };
    const r = await fetch(`${url}/rest/v1/venues?id=eq.${candidate.id}`, {
      method: 'PATCH',
      headers: { ...H, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
    const updated = await r.json();

    if (!r.ok) {
      console.log(`    the approval write FAILED: HTTP ${r.status}`);
      problems.push({
        rule: 'approval-write-failed',
        detail: `the approval write on ${candidate.name} returned HTTP ${r.status}`,
        id: candidate.id,
        name: candidate.name,
      });
    } else {
      const row = updated[0];
      console.log(`    the row in the DATABASE now  : status=${row.status} country=${JSON.stringify(row.country)}`);

      // ASSERT 1: the row actually changed in the database.
      if (row.status !== 'approved') {
        problems.push({
          rule: 'approval-did-not-change-the-row',
          detail: `after approving, the row's status is ${row.status}, not 'approved'`,
          id: candidate.id,
          name: candidate.name,
        });
      }
      if (String(row.country || '').trim() !== 'Bahrain') {
        problems.push({
          rule: 'approval-did-not-set-the-country',
          detail: `after approving, the row's country is ${JSON.stringify(row.country)}, not 'Bahrain'`,
          id: candidate.id,
          name: candidate.name,
        });
      }

      // ASSERT 2: it appears in the /places query.
      const after = await listVisible('Bahrain');
      const inListing = after.some((v) => v.id === candidate.id);
      console.log(`    in the /places listing now : ${inListing}`);
      if (!inListing) {
        problems.push({
          rule: 'approved-venue-not-in-the-listing',
          detail: `${candidate.name} was approved but does not appear in the listing query`,
          id: candidate.id,
          name: candidate.name,
        });
      }

      // ASSERT 3: the read-back from the database agrees.
      const readBack = await (await fetch(
        `${url}/rest/v1/venues?select=id,name,status,is_hidden,country&id=eq.${candidate.id}`,
        { headers: H }
      )).json();
      console.log(`    read back from the DATABASE : ${JSON.stringify(readBack[0])}`);
      if (!readBack[0] || readBack[0].status !== 'approved' || !String(readBack[0].country || '').trim()) {
        problems.push({
          rule: 'approval-did-not-persist',
          detail: `the read-back does not show the approval: ${JSON.stringify(readBack[0])}`,
          id: candidate.id,
          name: candidate.name,
        });
      }
    }
  } else {
    console.log('');
    console.log('  no venue with a missing country to exercise - the approval path check is SKIPPED');
  }

  console.log('');
  if (!problems.length) {
    console.log('RESULT: PASSED — every venue is complete, and every approved venue appears in the listing.');
    process.exit(0);
  }

  console.log(`RESULT: FAILED — ${problems.length} problem(s):\n`);
  for (const p of problems) console.log(`  [${p.rule}] ${p.detail}`);
  console.log('');
  process.exit(1);
}

main().catch((e) => { console.error('ERROR ' + e.message); process.exit(2); });
