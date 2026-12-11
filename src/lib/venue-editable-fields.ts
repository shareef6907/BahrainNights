/**
 * THE FIELDS A VENUE MAY EDIT.
 *
 * ONE LIST, USED BY BOTH SIDES OF THE APPROVAL.
 *
 * A venue submits a change in the venue portal. The submit route
 * filters the submitted fields through this list. The admin approval
 * route then filters the stored change request through the SAME list
 * before it writes to the `venues` table.
 *
 * Those two filters used to be two separate arrays, and they drifted:
 * the submit list carried `menu_url` and `booking_url`, and the
 * approval list did not. So a venue could submit a menu URL and a
 * booking URL, the request was stored with both, the admin approved
 * it, the approval route silently stripped both keys, and the row was
 * marked approved with nothing written to it. No error, no warning -
 * the data was simply gone.
 *
 * Two arrays that must stay identical ARE the defect. So there is one
 * array now, and it lives here.
 *
 * THE LIST ITSELF
 * ---------------
 *
 * These are the actual database column names, from
 * src/types/database.ts. The names must match the columns exactly -
 * `cuisine_types` is plural, and that is the column.
 *
 * Every field a venue is allowed to change is in here, including the
 * three that were being dropped:
 *
 *   - menu_url     - the "Menu" button on the place page
 *   - booking_url  - the "Book Table" button on the place page
 *   - youtube_url
 */

export const VENUE_EDITABLE_FIELDS = [
  'description',
  'description_ar',
  'phone',
  'address',
  'area',
  'opening_hours',
  'instagram',
  'website',
  'whatsapp',
  'facebook',
  'tiktok',
  'twitter',
  'cuisine_types', // plural - matches database column
  'subcategories',
  'features',
  'logo_url',
  'cover_image_url',
  'gallery',
  'latitude',
  'longitude',
  'google_maps_url',
  'price_range',
  'avg_cost_per_person',
  'menu_url',
  'booking_url',
  'youtube_url',
  /*
   * Whether the venue's YouTube video plays as the page cover instead of
   * the cover image (the "Netflix style" hero).
   *
   * It lives in this ONE list, which both the submit route and the admin
   * approval route filter against. That is the whole point of this file:
   * a field that is in one list and not the other is a field that is
   * silently dropped on approval.
   *
   * It is a boolean, so the portal sends `true`/`false` and not a string.
   */
  'use_video_as_cover',
] as const;

export type VenueEditableField = (typeof VENUE_EDITABLE_FIELDS)[number];

/** Is this field one a venue may edit? */
export function isVenueEditableField(field: string): field is VenueEditableField {
  return (VENUE_EDITABLE_FIELDS as readonly string[]).includes(field);
}
