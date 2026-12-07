/**
 * THE CATEGORY FALLBACK CARD.
 *
 * WHY THIS EXISTS
 * ---------------
 * An event with no flyer rendered as the flat "BN" tile - a small amber
 * square with the letters BN on a grey gradient. On /events that tile
 * was next to real posters, and it read as a broken image rather than a
 * deliberate design. Shareef raised it on 7 Dec: IRONMAN 70.3 Bahrain
 * 2026, Abdulmajeed Abdullah Concert, Raffah Media Festival and others
 * all showed it.
 *
 * The fix is NOT to scrape the flyers - they are the organiser's
 * copyright. The fix is to make the absence of a flyer look deliberate.
 *
 * WHAT IT IS
 * ----------
 * A designed card per category, in the site's dark house style:
 *
 *   - a category-coloured gradient, so two events in different
 *     categories never look alike
 *   - the event's TITLE set in the site's display type
 *   - the category name, in the site's tracking style
 *   - a subtle geometric motif, so the card has texture without a
 *     photograph
 *
 * The artwork is designed, not photographic. Shareef supplies or
 * approves the final artwork; this is the interim that reads as
 * intentional.
 *
 * IT DOES NOT TOUCH SafeImage
 * ---------------------------
 * SafeImage's placeholder is site-wide - movies, venues, attractions
 * and events all use it. Changing it would change every listing on the
 * site tonight, and a broken cinema grid during a demo would be worse
 * than a flat tile. So this is a separate component, used by the event
 * surfaces only, and SafeImage is untouched.
 */

import {
  CalendarDays,
  Music,
  PartyPopper,
  Trophy,
  Palette,
  Users,
  UtensilsCrossed,
  Store,
  Building2,
  Sparkles,
  Dumbbell,
  Briefcase,
  Moon,
  Drama,
  Landmark,
  type LucideIcon,
} from 'lucide-react';

export interface EventCategoryStyle {
  /** The category label, as the site shows it. */
  label: string;
  /** The gradient, from the site's dark house palette. */
  gradient: string;
  /** The accent, for the rule and the icon. */
  accent: string;
  /** The icon, from the house icon set. */
  icon: LucideIcon;
}

/**
 * THE CATEGORY STYLES.
 *
 * Every category the site's own event filters recognise, plus the ones
 * the database carries. The gradient is dark in every case - the site's
 * house is a dark house, and a bright card would break it.
 */
export const EVENT_CATEGORY_STYLES: Record<string, EventCategoryStyle> = {
  concerts: {
    label: 'Concerts',
    gradient: 'from-purple-950 via-purple-900/70 to-slate-950',
    accent: 'text-purple-300',
    icon: Music,
  },
  music: {
    label: 'Live Music',
    gradient: 'from-fuchsia-950 via-purple-900/70 to-slate-950',
    accent: 'text-fuchsia-300',
    icon: Music,
  },
  comedy: {
    label: 'Comedy',
    gradient: 'from-amber-950 via-amber-900/60 to-slate-950',
    accent: 'text-amber-300',
    icon: Drama,
  },
  nightlife: {
    label: 'Nightlife',
    gradient: 'from-indigo-950 via-indigo-900/70 to-slate-950',
    accent: 'text-indigo-300',
    icon: Moon,
  },
  sports: {
    label: 'Sports',
    gradient: 'from-blue-950 via-blue-900/70 to-slate-950',
    accent: 'text-blue-300',
    icon: Trophy,
  },
  family: {
    label: 'Family',
    gradient: 'from-emerald-950 via-emerald-900/60 to-slate-950',
    accent: 'text-emerald-300',
    icon: Users,
  },
  dining: {
    label: 'Dining',
    gradient: 'from-orange-950 via-orange-900/60 to-slate-950',
    accent: 'text-orange-300',
    icon: UtensilsCrossed,
  },
  exhibitions: {
    label: 'Exhibitions',
    gradient: 'from-pink-950 via-pink-900/60 to-slate-950',
    accent: 'text-pink-300',
    icon: Palette,
  },
  festivals: {
    label: 'Festivals',
    gradient: 'from-rose-950 via-rose-900/60 to-slate-950',
    accent: 'text-rose-300',
    icon: PartyPopper,
  },
  shopping: {
    label: 'Shopping',
    gradient: 'from-yellow-950 via-yellow-900/50 to-slate-950',
    accent: 'text-yellow-300',
    icon: Store,
  },
  community: {
    label: 'Community',
    gradient: 'from-red-950 via-red-900/60 to-slate-950',
    accent: 'text-red-300',
    icon: Landmark,
  },
  business: {
    label: 'Business',
    gradient: 'from-slate-800 via-slate-800/70 to-slate-950',
    accent: 'text-slate-300',
    icon: Briefcase,
  },
  wellness: {
    label: 'Wellness',
    gradient: 'from-teal-950 via-teal-900/60 to-slate-950',
    accent: 'text-teal-300',
    icon: Dumbbell,
  },
  arts: {
    label: 'Arts & Culture',
    gradient: 'from-violet-950 via-violet-900/60 to-slate-950',
    accent: 'text-violet-300',
    icon: Palette,
  },
  entertainment: {
    label: 'Entertainment',
    gradient: 'from-sky-950 via-sky-900/60 to-slate-950',
    accent: 'text-sky-300',
    icon: Sparkles,
  },
  cultural: {
    label: 'Arts & Culture',
    gradient: 'from-violet-950 via-violet-900/60 to-slate-950',
    accent: 'text-violet-300',
    icon: Palette,
  },
};

/** The style for a category, with a house default. */
export function eventCategoryStyle(category: string | null | undefined): EventCategoryStyle {
  const key = String(category || '').trim().toLowerCase();
  return (
    EVENT_CATEGORY_STYLES[key] || {
      label: key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Event',
      gradient: 'from-slate-800 via-slate-800/70 to-slate-950',
      accent: 'text-slate-300',
      icon: CalendarDays,
    }
  );
}

/**
 * THE CARD.
 *
 * `title` is the event's name, set in the site's display type, so the
 * card reads as a designed poster rather than a missing image.
 */
export default function EventCategoryFallback({
  category,
  title,
  className = '',
  compact = false,
}: {
  category: string | null | undefined;
  title: string;
  className?: string;
  /** The compact form is for the small side-by-side card. */
  compact?: boolean;
}) {
  const style = eventCategoryStyle(category);
  const Icon = style.icon;

  return (
    <div
      data-testid="event-category-fallback"
      className={`absolute inset-0 flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br ${style.gradient} ${className}`}
    >
      {/*
       * The motif. Two soft rings, low opacity, positioned off-centre so
       * the card has depth without a photograph. Purely decorative.
       */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full border border-white/5"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 -left-6 h-36 w-36 rounded-full border border-white/5"
      />

      <Icon
        aria-hidden="true"
        className={`relative mb-2 shrink-0 ${style.accent} ${compact ? 'h-5 w-5' : 'h-7 w-7'} opacity-90`}
      />

      <span
        className={`relative line-clamp-3 text-center font-black leading-tight text-white/95 ${
          compact ? 'px-3 text-[11px]' : 'px-4 text-sm'
        }`}
      >
        {title}
      </span>

      <span
        className={`relative mt-2 font-semibold uppercase tracking-[0.2em] ${style.accent} ${
          compact ? 'text-[9px]' : 'text-[10px]'
        }`}
      >
        {style.label}
      </span>

      {/* A hairline in the accent, so the card has a designed edge. */}
      <div
        aria-hidden="true"
        className={`absolute bottom-0 left-0 h-px w-full bg-gradient-to-r from-transparent via-current to-transparent ${style.accent} opacity-30`}
      />
    </div>
  );
}
