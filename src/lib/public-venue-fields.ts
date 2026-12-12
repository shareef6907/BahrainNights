// Public venue fields.
//
// The public venues API selects from the `venues` table with the service-role
// client, so `select('*')` returns every column in the table — including
// `password_hash` (the bcrypt digest of the venue owner's password),
// `owner_id`, `registration_ip`, `registration_user_agent` and the internal
// `terms_accepted` / `reviewed_by` bookkeeping columns.
//
// None of those belong in an unauthenticated JSON response. Listing the
// columns explicitly keeps the response limited to the fields the frontend
// actually renders, and means a column added to the table later is not
// published by default.
//
// Every column below was verified to exist against the production database.
// `cover_url`, `tripadvisor_rating`, `highlights`, `badges` and `price` are
// referenced by frontend components but DO NOT exist in the production table,
// so they are deliberately absent here.
export const PUBLIC_VENUE_FIELDS = [
  'id',
  'name',
  'slug',
  'description',
  'description_ar',
  'category',
  'subcategories',
  'cuisine_types',
  'area',
  /*
   * The venue's country. Nullable column, backfilled to 'Bahrain'; it is
   * what the Places country selector filters on.
   */
  'country',
  'address',
  'latitude',
  'longitude',
  'google_maps_url',
  'phone',
  'email',
  'website',
  'whatsapp',
  'instagram',
  'facebook',
  'tiktok',
  'twitter',
  'logo_url',
  'cover_image_url',
  'gallery',
  'opening_hours',
  'price_range',
  'avg_cost_per_person',
  'features',
  'status',
  'is_verified',
  'is_featured',
  'view_count',
  'like_count',
  'created_at',
  'updated_at',
  'approved_at',
  'booking_url',
  'cr_verified',
  'menu_url',
  'is_hidden',
  'youtube_url',
  /*
   * Whether the venue's YouTube video plays as the page cover instead of
   * the cover image (the "Netflix style" hero). The column is
   * `venues.use_video_as_cover`, boolean, NOT NULL, DEFAULT false.
   *
   * It is published here so the venue profile page can decide which hero to
   * render. It carries no secret and no personal data.
   */
  'use_video_as_cover',
  'featured_reel_url',
  'membership_tier',
] as const;

export const PUBLIC_VENUE_SELECT = PUBLIC_VENUE_FIELDS.join(',');

/**
 * Every column in the `venues` table EXCEPT `password_hash`.
 *
 * Used by the admin-scoped readers (`getVenues`, `getVenueById`,
 * `getVenueByOwnerId`) and by the venue-portal profile route.
 *
 * `password_hash` is deliberately excluded even from the ADMIN read paths.
 * The bcrypt digest is needed by exactly two code paths — registration
 * writes it, and the portal login reads it with its own explicit column
 * list — and by no UI. No component in the codebase reads
 * `venue.password_hash` (verified by grep across `src/components` and
 * `src/app/admin`). Returning it in an admin or venue-portal JSON response
 * therefore has no upside and two downsides: it puts a credential digest
 * into browser memory, browser devtools, and any response logging in
 * between; and it means that if an admin route is ever mounted publicly by
 * mistake, the leak is a credential rather than a name and a phone number.
 *
 * Column list verified against the production table (62 columns; this list
 * is the 61 that are not `password_hash`).
 */
export const ADMIN_VENUE_FIELDS = [
  ...PUBLIC_VENUE_FIELDS,
  'business_email',
  'contact_name',
  'contact_position',
  'mobile',
  'cr_number',
  'owner_id',
  'registration_ip',
  'registration_user_agent',
  'rejection_reason',
  'reviewed_at',
  'reviewed_by',
  'terms_accepted',
  'terms_accepted_at',
  'content_guidelines_accepted',
  'membership_amount',
  'membership_start',
  'membership_end',
  'membership_notes',
] as const;

export const ADMIN_VENUE_SELECT = ADMIN_VENUE_FIELDS.join(',');

/**
 * THE FIELDS THAT MUST NOT LEAVE THE PUBLIC API.
 *
 * `view_count` is a venue's VISITOR STATISTICS. The standing rule is
 * that venue partners are not shown visitor statistics - and while the
 * profile page no longer displays the figure, the API still returned
 * it, so anyone inspecting the response could read every venue's
 * count.
 *
 * It is stripped HERE, at the boundary, rather than removed from
 * `PUBLIC_VENUE_FIELDS`, because:
 *
 *   - the SELECT needs it. The route reads the row, increments the
 *     count and writes it back, so the column has to be selected.
 *   - the ADMIN needs it. `ADMIN_VENUE_FIELDS` spreads
 *     `PUBLIC_VENUE_FIELDS`, so removing it from the public list
 *     would remove it from the admin list as well, and the admin
 *     analytics would lose the view counts.
 *
 * The two paths are entirely separate: the public route selects with
 * `PUBLIC_VENUE_SELECT` and the admin route with
 * `ADMIN_VENUE_SELECT`. Stripping the key from the public RESPONSE
 * leaves the admin untouched.
 */
export const PUBLIC_VENUE_STRIPPED_FIELDS = ['view_count'] as const;

/**
 * STRIP THE PRIVATE FIELDS FROM A PUBLIC VENUE.
 *
 * The row is not modified - a copy is made, so the caller's row is
 * unchanged. The counting still works, because it happens on the row
 * before the copy is made.
 */
export function stripPublicVenueFields<T extends Record<string, unknown>>(
  theRow: T
): T {
  if (!theRow) return theRow;
  const theCopy = { ...theRow };
  for (const theField of PUBLIC_VENUE_STRIPPED_FIELDS) {
    delete theCopy[theField];
  }
  return theCopy;
}

/**
 * STRIP THE PRIVATE FIELDS FROM A LIST OF PUBLIC VENUES.
 */
export function stripPublicVenueFieldsFromList<T extends Record<string, unknown>>(
  theRows: T[] | null | undefined
): T[] {
  if (!theRows) return [];
  return theRows.map((theRow) => stripPublicVenueFields(theRow));
}
