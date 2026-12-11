/**
 * THE VENUE EDITABLE FIELDS - THE REGRESSION TEST.
 *
 * THE DEFECT THIS PREVENTS
 * -------------------------
 *
 * The submit route and the approval route each had their own list of
 * the fields a venue may edit. The two drifted: the submit list had
 * `menu_url` and `booking_url`, and the approval list did not. So a
 * venue could submit a menu URL and a booking URL, the admin could
 * approve the request, the approval route would strip both keys, and
 * the `venues` table would be unchanged - with the request marked
 * approved and no error shown anywhere.
 *
 * Two arrays that must stay identical ARE the defect. There is now one
 * array, and this test asserts that BOTH routes use it.
 *
 * HOW IT PROVES IT
 * ----------------
 *
 * It reads the two route files as text and checks that:
 *
 *   - neither file declares its own field array any more
 *   - both import the shared constant
 *   - the shared constant carries `menu_url` and `booking_url`
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  VENUE_EDITABLE_FIELDS,
  isVenueEditableField,
} from '../../src/lib/venue-editable-fields';

const ROOT = path.join(process.cwd(), 'src');

const SUBMIT_ROUTE = path.join(
  ROOT,
  'app/api/venue-portal/profile/request-change/route.ts'
);
const APPROVE_ROUTE = path.join(
  ROOT,
  'app/api/admin/venue-changes/[id]/approve/route.ts'
);

/** A field that must never be editable through the venue portal. */
const NOT_EDITABLE = [
  'id',
  'name',
  'slug',
  'password_hash',
  'approved_at',
  'created_at',
  'updated_at',
  'cr_verified',
  'is_hidden',
  'membership_tier',
];

test('the shared list carries menu_url and booking_url', () => {
  assert.ok(VENUE_EDITABLE_FIELDS.includes('menu_url'));
  assert.ok(VENUE_EDITABLE_FIELDS.includes('booking_url'));
  assert.ok(VENUE_EDITABLE_FIELDS.includes('youtube_url'));
});

test('isVenueEditableField accepts the three URL fields and rejects the rest', () => {
  assert.equal(isVenueEditableField('menu_url'), true);
  assert.equal(isVenueEditableField('booking_url'), true);
  assert.equal(isVenueEditableField('youtube_url'), true);
  for (const field of NOT_EDITABLE) {
    assert.equal(
      isVenueEditableField(field),
      false,
      `${field} must not be editable through the venue portal`
    );
  }
});

test('the shared list has no duplicates', () => {
  const seen = new Set<string>();
  const dupes: string[] = [];
  for (const f of VENUE_EDITABLE_FIELDS) {
    if (seen.has(f)) dupes.push(f);
    seen.add(f);
  }
  assert.deepEqual(dupes, []);
});

test('NEITHER route declares its own field array any more', () => {
  for (const file of [SUBMIT_ROUTE, APPROVE_ROUTE]) {
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(
      /const\s+allowedFields\s*=/.test(src),
      false,
      `${file} must not declare its own allowedFields array`
    );
    assert.equal(
      /const\s+validVenueColumns\s*=/.test(src),
      false,
      `${file} must not declare its own validVenueColumns array`
    );
  }
});

test('BOTH routes import the shared constant', () => {
  const submit = fs.readFileSync(SUBMIT_ROUTE, 'utf8');
  const approve = fs.readFileSync(APPROVE_ROUTE, 'utf8');

  assert.match(
    submit,
    /import\s*\{[^}]*VENUE_EDITABLE_FIELDS[^}]*\}\s*from\s*'@\/lib\/venue-editable-fields'/,
    'the submit route must import VENUE_EDITABLE_FIELDS'
  );
  assert.match(
    approve,
    /import\s*\{[^}]*(VENUE_EDITABLE_FIELDS|isVenueEditableField)[^}]*\}\s*from\s*'@\/lib\/venue-editable-fields'/,
    'the approve route must import from venue-editable-fields'
  );

  /* and neither route filters with a local list any more */
  assert.doesNotMatch(submit, /allowedFields\.includes/);
  assert.doesNotMatch(approve, /validVenueColumns\.includes/);
});

test('the approve route filters with the shared list, so nothing is stripped', () => {
  const approve = fs.readFileSync(APPROVE_ROUTE, 'utf8');
  assert.match(approve, /isVenueEditableField\(key\)/);
  /* the two keys that were silently dropped */
  assert.equal(isVenueEditableField('menu_url'), true);
  assert.equal(isVenueEditableField('booking_url'), true);
});
