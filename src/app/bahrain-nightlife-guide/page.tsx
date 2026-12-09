import { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { createClient } from '@supabase/supabase-js';
import { endAtAfterNow } from '@/lib/utils/event-filter';
import { toSafeJsonLd } from '@/lib/json-ld';
import { 
  MapPin, Star, Clock, Music, Wine, Moon, Sparkles,
  Users, Calendar, ArrowRight, Volume2, PartyPopper,
  Martini, Mic2, Guitar, Disc3, Heart, Camera
} from 'lucide-react';

// SEO Optimized Metadata
export const metadata: Metadata = {
  title: 'Bahrain Nightlife Guide: Lounges & Clubs',
  description: 'The ultimate Bahrain nightlife guide for 2026. Discover the best lounges, clubs and party spots in Juffair, Adliya and beyond.',
  keywords: [
    'Bahrain nightlife', 'lounges in Bahrain', 'clubs in Bahrain', 'Bahrain party',
    'Juffair nightlife', 'Adliya lounges', 'Bahrain ladies night', 'nightclubs Bahrain',
    'best lounges Bahrain', 'Bahrain clubbing', 'party in Bahrain', 'live music Bahrain',
    'Bahrain lounges', 'rooftop lounges Bahrain', 'where to party Bahrain',
    'Bahrain night out', 'Bahrain DJ', 'Bahrain weekend'
  ].join(', '),
  alternates: {
    canonical: 'https://www.bahrainnights.com/bahrain-nightlife-guide',
  },
  openGraph: {
    title: 'Bahrain Nightlife Guide (2026) — Best Lounges, Clubs & Parties',
    description: 'Your complete guide to nightlife in Bahrain. From upscale lounges to legendary clubs.',
    url: 'https://www.bahrainnights.com/bahrain-nightlife-guide',
    siteName: 'Bahrain Nights',
    images: [
      {
        url: 'https://www.bahrainnights.com/og-nightlife.jpg',
        width: 1200,
        height: 630,
        alt: 'Bahrain Nightlife Guide',
      },
    ],
    type: 'article',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Bahrain Nightlife Guide (2026)',
    description: 'Best lounges, clubs & parties in Bahrain!',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const revalidate = 3600;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

interface NightlifeEvent {
  id: string;
  title: string;
  slug: string;
  venue_name: string;
  date: string;
  category: string;
  cover_url: string;
}

async function getNightlifeEvents(): Promise<NightlifeEvent[]> {
  try {
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const today = new Date().toISOString().split('T')[0];
    
    const { data } = await supabase
      .from('events')
      .select('id, title, slug, venue_name, date, category, cover_url')
      .eq('status', 'published')
      .eq('is_hidden', false)
      .in('category', ['nightlife', 'music', 'party', 'concert'])
      .gte('date', today)
      .gt('end_at', endAtAfterNow())
      .order('date', { ascending: true })
      .limit(6);
    
    return data || [];
  } catch {
    return [];
  }
}

// JSON-LD Schema
function generateSchema() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': 'https://www.bahrainnights.com/bahrain-nightlife-guide#article',
        headline: 'Bahrain Nightlife Guide — Best Lounges, Clubs & Parties 2026',
        description: 'The complete guide to nightlife in Bahrain. Discover the best lounges, clubs, and party spots.',
        author: {
          '@type': 'Organization',
          name: 'Bahrain Nights'
        },
        publisher: {
          '@type': 'Organization',
          name: 'Bahrain Nights',
          logo: {
            '@type': 'ImageObject',
            url: 'https://www.bahrainnights.com/logo-wordmark.png'
          }
        },
        datePublished: '2026-01-15',
        dateModified: new Date().toISOString().split('T')[0],
      },
      /*
       * THERE IS NO ItemList HERE, AND THERE DELIBERATELY IS NOT ONE.
       *
       * It used to name five venues as the "Best Nightlife Spots in
       * Bahrain" - Club Downtown, CUT Lounge, Block 338, Bushido Lounge and
       * JJ's Irish Pub. None was confirmed with the venue.
       *
       * An ItemList is a claim that these are the best, and that they
       * exist. We do not publish that without checking.
       */
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.bahrainnights.com' },
          { '@type': 'ListItem', position: 2, name: 'Bahrain Nightlife Guide', item: 'https://www.bahrainnights.com/bahrain-nightlife-guide' }
        ]
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Is nightlife good in Bahrain?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes! Bahrain has the most liberal nightlife in the Gulf region. You\'ll find everything from sophisticated rooftop lounges to pumping nightclubs, live music venues, and beach clubs. The scene is diverse and welcoming to all nationalities.'
            }
          },
          {
            '@type': 'Question',
            name: 'Where is the best nightlife area in Bahrain?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Juffair is the main nightlife hub with numerous clubs and lounges. Adliya is more upscale with cocktail lounges and restaurants. Hotel lounges (Four Seasons, Ritz-Carlton, Gulf Hotel) offer sophisticated lounges. Each area has its own vibe.'
            }
          }
        ]
      }
    ]
  };
}

/*
 * THE VENUE CARDS THAT WERE HERE HAVE BEEN REMOVED.
 *
 * This array listed twenty-one venues across the neighbourhoods, each
 * with a description and an opening-hours string:
 *
 *   Club Downtown, Wrangler's, Diggers, Club Paparazzi, Typhoon,
 *   JJ's Irish Pub, Block 338, Hazel Rooftop, Coda Jazz Lounge,
 *   Segafredo, Zoe's, CUT Lounge, Bushido Lounge, Trader Vic's,
 *   Sherlock Holmes, Typhoon Terrace, Club Lounge, Coral Bay,
 *   Royal Beach Club, La Plage, The Art Hotel Amwaj
 *
 * None of it was confirmed with the venue. The February 2026 audit found
 * that Coda Jazz Lounge had SHUT DOWN, that Zoe's DOES NOT EXIST, and
 * that Coral Bay did not belong - and all three were still listed here.
 *
 * An opening-hours string is a claim about how a business actually
 * behaves, and venues close, move and change their hours without telling
 * us.
 *
 * What remains is the NEIGHBOURHOOD and what it is. That is geography,
 * and it does not go out of date the way a venue's trading status does.
 *
 * The pages that carry verified content are linked instead.
 */
const neighborhoods = [
  {
    name: 'Juffair',
    tagline: 'The Party District',
    icon: PartyPopper,
    color: 'from-pink-500 to-rose-600',
    description: 'The heart of Bahrain\'s nightlife scene. Multiple clubs, lounges, and late-night venues packed into a few blocks. This is where the party happens every night of the week.',
    vibe: 'Energetic, diverse, loud, fun',
    bestFor: 'Clubbing, lounge hopping, late nights',
    venues: [],
  },
  {
    name: 'Adliya',
    tagline: 'The Trendy Quarter',
    icon: Martini,
    color: 'from-purple-500 to-indigo-600',
    description: 'Bahrain\'s coolest neighborhood. Art galleries, boutique lounges, rooftop terraces, and the famous Block 338. More sophisticated than Juffair, perfect for a classy night out.',
    vibe: 'Trendy, artistic, upscale casual',
    bestFor: 'Cocktails, dinner dates, lounge hopping',
    venues: [],
  },
  {
    name: 'Hotel Scene',
    tagline: 'Sophisticated Elegance',
    icon: Wine,
    color: 'from-amber-500 to-orange-600',
    description: 'Bahrain\'s luxury hotels host world-class lounges. Expect premium service, creative mixology, and stunning settings. Perfect for special occasions or a refined night out.',
    vibe: 'Luxurious, elegant, exclusive',
    bestFor: 'Fine cocktails, date nights, celebrations',
    venues: [],
  },
  {
    name: 'Beach Clubs',
    tagline: 'Day-to-Night Parties',
    icon: Moon,
    color: 'from-cyan-500 to-blue-600',
    description: 'Bahrain\'s beach clubs offer the complete experience — pool parties during the day, sunset cocktails, and some continue into the night with DJs and dancing.',
    vibe: 'Relaxed, fun, social',
    bestFor: 'Pool parties, sunset drinks, weekend vibes',
    venues: [],
  }
];

/*
 * THE LADIES-NIGHT DAY TABLE THAT WAS HERE HAS BEEN REMOVED.
 *
 * It assigned named venues to named days:
 *
 *   Sunday    Bushido Lounge, Trader Vic's
 *   Monday    CUT Lounge, Block 338
 *   Tuesday   Typhoon Terrace, Club Downtown
 *   Wednesday Hazel Rooftop, Coda
 *   Thursday  Most hotels, Juffair lounges
 *
 * None of it was verified with the venue. It was the same false data as
 * /ladies-night-bahrain and /nightlife-bahrain, on a third URL.
 */

/*
 * THE LIVE-MUSIC TABLE THAT WAS HERE HAS BEEN REMOVED.
 *
 * It asserted, for six named venues, both a genre and the exact days they
 * play: "JJ's Irish Pub, Rock/Pop covers, Daily", "Coda Jazz Lounge,
 * Jazz/Blues, Thu-Sat", "Sherlock Holmes, Acoustic/Pop, Wed-Sat", and so
 * on. None of it was confirmed with the venue, and some of those venues
 * have closed. A weekly schedule is a claim about a business's behaviour,
 * and we do not publish those without checking.
 */

const tips = [
  { title: 'Dress Code', desc: 'Smart casual is standard. No shorts, flip-flops, or sportswear at upscale venues. Clubs require stylish attire — when in doubt, overdress.' },
  { title: 'Timing', desc: 'Bahrainis eat late. Lounges fill up around 10-11pm. Clubs don\'t get busy until midnight. The party peaks between midnight and 2am on weekends.' },
  { title: 'ID Required', desc: 'Always carry ID (passport or CPR). 21+ for lounges and clubs. Hotels may be stricter about dress and age policies.' },
  { title: 'Transportation', desc: 'Use taxis or ride-hailing apps. Never drink and drive — Bahrain has zero tolerance. Parking is available but limited in busy areas.' },
  { title: 'Prices', desc: 'Drinks cost 4-8 BHD at lounges, 8-15 BHD at upscale lounges. Happy hours offer 50% off. Ladies-night offers vary by venue and change often - ask the venue directly.' },
  { title: 'Weekend', desc: 'The weekend runs Thursday-Friday. Thursday night is the main party night. Wednesday is also popular (ladies nights). Friday is more relaxed.' },
];

export default async function NightlifePage() {
  const events = await getNightlifeEvents();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toSafeJsonLd(generateSchema()) }}
      />
      
      <main className="min-h-screen bg-gradient-to-b from-gray-900 via-gray-900 to-black text-white">
        {/* Hero Section */}
        <section className="relative py-20 px-4 overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-purple-900/40 to-pink-900/40" />
          <div className="absolute top-20 left-10 w-72 h-72 bg-purple-500/30 rounded-full blur-3xl animate-pulse" />
          <div className="absolute bottom-20 right-10 w-96 h-96 bg-pink-500/30 rounded-full blur-3xl animate-pulse" />
          
          <div className="max-w-6xl mx-auto relative z-10">
            <nav className="mb-8">
              <ol className="flex items-center gap-2 text-sm text-gray-400">
                <li><Link href="/" className="hover:text-white transition">Home</Link></li>
                <li>/</li>
                <li className="text-white">Bahrain Nightlife Guide</li>
              </ol>
            </nav>

            <div className="text-center">
              <span className="inline-block px-4 py-1.5 bg-gradient-to-r from-purple-500/20 to-pink-500/20 rounded-full text-purple-300 text-sm mb-4">
                🌙 Where to Go Tonight
              </span>
              <h1 className="text-4xl md:text-6xl font-bold mb-6 bg-gradient-to-r from-white via-purple-200 to-pink-200 bg-clip-text text-transparent">
                Bahrain Nightlife Guide
              </h1>
              <p className="text-xl text-gray-300 max-w-3xl mx-auto leading-relaxed">
                The most comprehensive guide to Bahrain's lounges, clubs, and party scene. 
                From rooftop cocktails to legendary dance floors — this is where the night comes alive.
              </p>
              
              <div className="flex flex-wrap justify-center gap-8 mt-10">
                <div className="text-center">
                  <div className="text-3xl font-bold text-purple-400">50+</div>
                  <div className="text-sm text-gray-400">Venues</div>
                </div>
                <div className="text-center">
                  <div className="text-3xl font-bold text-pink-400">4</div>
                  <div className="text-sm text-gray-400">Areas</div>
                </div>
                <div className="text-center">
                  <div className="text-3xl font-bold text-cyan-400">7</div>
                  <div className="text-sm text-gray-400">Nights a Week</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Links */}
        <section className="py-8 px-4 border-y border-gray-800">
          <div className="max-w-6xl mx-auto">
            <div className="flex flex-wrap justify-center gap-3">
              {neighborhoods.map((n) => (
                <a
                  key={n.name}
                  href={`#${n.name.toLowerCase().replace(/\s+/g, '-')}`}
                  className={`px-4 py-2 rounded-full bg-gradient-to-r ${n.color} text-white text-sm font-medium hover:opacity-90 transition flex items-center gap-2`}
                >
                  <n.icon className="w-4 h-4" />
                  {n.name}
                </a>
              ))}
              <a href="#ladies-nights" className="px-4 py-2 rounded-full bg-pink-600 text-white text-sm font-medium hover:opacity-90 transition">
                👠 Ladies Nights
              </a>
              <a href="#live-music" className="px-4 py-2 rounded-full bg-amber-600 text-white text-sm font-medium hover:opacity-90 transition">
                🎵 Live Music
              </a>
            </div>
          </div>
        </section>

        {/* Introduction */}
        <section className="py-16 px-4">
          <div className="max-w-4xl mx-auto prose prose-invert prose-lg">
            <h2 className="text-3xl font-bold text-white mb-6">Why Bahrain for Nightlife?</h2>
            <p className="text-gray-300 leading-relaxed">
              Bahrain has long been the Gulf's party destination. While its neighbors have varying restrictions, 
              Bahrain offers a <strong>liberal and welcoming nightlife scene</strong> that draws visitors from 
              Saudi Arabia, Qatar, and beyond.
            </p>
            <p className="text-gray-300 leading-relaxed">
              The scene is remarkably diverse. You'll find everything from <strong>sophisticated hotel lounges</strong> 
              serving craft cocktails with stunning views, to <strong>pumping nightclubs</strong> with international 
              DJs, to <strong>cozy pubs</strong> with live music and friendly faces. Every night of the week has 
              something going on.
            </p>
            <p className="text-gray-300 leading-relaxed">
              This guide breaks down the best venues by neighborhood and gives you
              insider tips to make the most of your night out in Bahrain.
            </p>
          </div>
        </section>

        {/* Neighborhoods */}
        {neighborhoods.map((neighborhood) => (
          <section 
            key={neighborhood.name} 
            id={neighborhood.name.toLowerCase().replace(/\s+/g, '-')}
            className="py-16 px-4"
          >
            <div className="max-w-6xl mx-auto">
              <div className="mb-8">
                <div className="flex items-center gap-4 mb-3">
                  <div className={`p-3 rounded-xl bg-gradient-to-r ${neighborhood.color}`}>
                    <neighborhood.icon className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <h2 className="text-3xl font-bold text-white">{neighborhood.name}</h2>
                    <p className="text-lg text-gray-400">{neighborhood.tagline}</p>
                  </div>
                </div>
                <p className="text-gray-300 max-w-3xl mt-4">{neighborhood.description}</p>
                <div className="flex flex-wrap gap-4 mt-4">
                  <div className="px-3 py-1 bg-gray-800 rounded-lg text-sm">
                    <span className="text-gray-400">Vibe:</span> <span className="text-white">{neighborhood.vibe}</span>
                  </div>
                  <div className="px-3 py-1 bg-gray-800 rounded-lg text-sm">
                    <span className="text-gray-400">Best for:</span> <span className="text-white">{neighborhood.bestFor}</span>
                  </div>
                </div>
              </div>
              
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {/*
                 * THE VENUE CARDS ARE GONE. See the note on
                 * `neighborhoods` above: twenty-one venues with
                 * descriptions and opening hours, none of it confirmed
                 * with the venue, and three of them that the February
                 * 2026 audit had already found to be closed, nonexistent
                 * or out of scope.
                 */}
                <div className="flex flex-wrap gap-3">
                  <Link
                    href="/places"
                    className="inline-flex items-center gap-2 px-5 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-lg text-white font-semibold hover:opacity-90 transition"
                  >
                    Venues we have verified
                  </Link>
                  <Link
                    href="/events"
                    className="inline-flex items-center gap-2 px-5 py-3 border border-gray-700 rounded-lg text-gray-200 font-semibold hover:border-purple-500 transition"
                  >
                    What&apos;s on
                  </Link>
                </div>
              </div>
            </div>
          </section>
        ))}

        {/* Ladies Nights */}
        <section id="ladies-nights" className="py-16 px-4 bg-gradient-to-r from-pink-900/30 to-purple-900/30">
          <div className="max-w-6xl mx-auto">
            <div className="text-center mb-10">
              <h2 className="text-3xl font-bold text-white mb-4 flex items-center justify-center gap-3">
                👠 Ladies Nights in Bahrain
              </h2>
              <p className="text-gray-300 max-w-2xl mx-auto">
                Ladies nights are a regular part of the scene in Bahrain, but
                the days, the venues and the offers change often, and some of
                the venues we used to list have closed.
              </p>
            </div>

            <div className="max-w-2xl mx-auto text-center">
              <p className="text-gray-300">
                We are not listing offers here that we have not confirmed
                directly with the venue. Our{' '}
                <Link
                  href="/ladies-night-bahrain"
                  className="text-purple-400 hover:text-purple-300 underline"
                >
                  ladies&rsquo; nights page
                </Link>{' '}
                explains what we are doing about it, and our{' '}
                <Link
                  href="/events"
                  className="text-purple-400 hover:text-purple-300 underline"
                >
                  events listing
                </Link>{' '}
                carries what organisers have published.
              </p>
            </div>
          </div>
        </section>

        {/* Live Music */}
        <section id="live-music" className="py-16 px-4">
          <div className="max-w-6xl mx-auto">
            <div className="text-center mb-10">
              <h2 className="text-3xl font-bold text-white mb-4 flex items-center justify-center gap-3">
                <Music className="w-8 h-8 text-amber-400" />
                Live Music Venues
              </h2>
              <p className="text-gray-300 max-w-2xl mx-auto">
                Bahrain has a thriving live music scene with resident bands, jazz nights, and visiting artists.
              </p>
            </div>
            
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              <div className="max-w-2xl mx-auto text-center">
                <p className="text-gray-300">
                  We used to list venues here with the exact days they play
                  live music. Those schedules had not been confirmed with the
                  venues, and some of the venues have closed, so we removed
                  them rather than publish a timetable we cannot stand behind.
                </p>
                <p className="text-gray-300 mt-4">
                  For what is actually happening, our{' '}
                  <Link
                    href="/events"
                    className="text-purple-400 hover:text-purple-300 underline"
                  >
                    events listing
                  </Link>{' '}
                  carries what organisers have published.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Upcoming Events */}
        {events.length > 0 && (
          <section className="py-16 px-4 bg-gray-800/30">
            <div className="max-w-6xl mx-auto">
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-3xl font-bold text-white flex items-center gap-3">
                  <PartyPopper className="w-8 h-8 text-purple-400" />
                  Upcoming Parties & Events
                </h2>
                <Link 
                  href="/events?category=nightlife" 
                  className="text-purple-400 hover:text-purple-300 flex items-center gap-2"
                >
                  View All <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
              
              <div className="grid md:grid-cols-3 gap-6">
                {events.map((event) => (
                  <Link
                    key={event.id}
                    href={`/events/${event.slug}`}
                    className="group bg-gray-800 rounded-xl overflow-hidden hover:ring-2 hover:ring-purple-500 transition"
                  >
                    {event.cover_url && (
                      <div className="aspect-video bg-gray-700 relative overflow-hidden">
                        <Image 
                          src={event.cover_url} 
                          alt={event.title}
                          fill
                          sizes="(max-width: 768px) 100vw, 25vw"
                          className="object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                    )}
                    <div className="p-4">
                      <div className="text-sm text-purple-400 mb-2">
                        {new Date(event.date).toLocaleDateString('en-US', { 
                          weekday: 'short', 
                          month: 'short', 
                          day: 'numeric' 
                        })}
                      </div>
                      <h3 className="font-semibold text-white group-hover:text-purple-300 transition line-clamp-2">
                        {event.title}
                      </h3>
                      {event.venue_name && (
                        <div className="text-sm text-gray-400 mt-2 flex items-center gap-1">
                          <MapPin className="w-3 h-3" /> {event.venue_name}
                        </div>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Tips Section */}
        <section className="py-16 px-4">
          <div className="max-w-6xl mx-auto">
            <h2 className="text-3xl font-bold text-white text-center mb-10">Insider Tips</h2>
            
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {tips.map((tip) => (
                <div key={tip.title} className="bg-gray-800/50 rounded-xl p-6">
                  <h3 className="text-lg font-semibold text-purple-400 mb-3">{tip.title}</h3>
                  <p className="text-gray-300 text-sm leading-relaxed">{tip.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section className="py-16 px-4 bg-gray-800/30">
          <div className="max-w-4xl mx-auto">
            <h2 className="text-3xl font-bold text-white text-center mb-10">Frequently Asked Questions</h2>
            
            <div className="space-y-6">
              <div className="bg-gray-800/50 rounded-xl p-6">
                <h3 className="text-xl font-semibold text-white mb-3">Is nightlife good in Bahrain?</h3>
                <p className="text-gray-300">
                  Yes! Bahrain has the most liberal nightlife in the Gulf region. You'll find everything from 
                  sophisticated rooftop lounges to pumping nightclubs, live music venues, and beach clubs. 
                  The scene is diverse and welcoming to all nationalities.
                </p>
              </div>
              
              <div className="bg-gray-800/50 rounded-xl p-6">
                <h3 className="text-xl font-semibold text-white mb-3">Where is the best nightlife area in Bahrain?</h3>
                <p className="text-gray-300">
                  Juffair is the main nightlife hub with numerous clubs and lounges. Adliya is more upscale with 
                  cocktail lounges and restaurants. Hotel lounges (Four Seasons, Ritz-Carlton, Gulf Hotel) offer 
                  sophisticated lounges. Each area has its own vibe.
                </p>
              </div>
              
              <div className="bg-gray-800/50 rounded-xl p-6">
                <h3 className="text-xl font-semibold text-white mb-3">What time do clubs close in Bahrain?</h3>
                <p className="text-gray-300">
                  Lounges typically close around 1-2am. Nightclubs stay open until 2am on weekends (Thursday/Friday). 
                  Some venues have after-hours on special occasions. The party peaks between midnight and 2am.
                </p>
              </div>
              
              <div className="bg-gray-800/50 rounded-xl p-6">
                <h3 className="text-xl font-semibold text-white mb-3">Are tourists allowed in Bahrain lounges?</h3>
                <p className="text-gray-300">
                  Absolutely! Bahrain's lounges and clubs welcome tourists. Bring your passport as ID. 
                  The drinking age is 21. Most venues are in hotels or licensed areas. 
                  Smart casual dress code applies at upscale venues.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Related Guides */}
        <section className="py-16 px-4">
          <div className="max-w-6xl mx-auto">
            <h2 className="text-3xl font-bold text-white text-center mb-10">Explore More</h2>
            
            <div className="grid md:grid-cols-4 gap-4">
              <Link href="/nightlife-bahrain" className="p-6 bg-gray-800/50 rounded-xl hover:bg-gray-800 transition text-center group">
                <PartyPopper className="w-8 h-8 text-pink-400 mx-auto mb-3" />
                <h3 className="font-semibold text-white group-hover:text-pink-300">Nightlife Guide</h3>
                <p className="text-sm text-gray-400 mt-2">Lounges & clubs in Bahrain</p>
              </Link>
              
              <Link href="/ladies-night-bahrain" className="p-6 bg-gray-800/50 rounded-xl hover:bg-gray-800 transition text-center group">
                <Heart className="w-8 h-8 text-purple-400 mx-auto mb-3" />
                <h3 className="font-semibold text-white group-hover:text-purple-300">Ladies Nights</h3>
                <p className="text-sm text-gray-400 mt-2">Free drinks & entry</p>
              </Link>
              
              <Link href="/beach-clubs" className="p-6 bg-gray-800/50 rounded-xl hover:bg-gray-800 transition text-center group">
                <Moon className="w-8 h-8 text-cyan-400 mx-auto mb-3" />
                <h3 className="font-semibold text-white group-hover:text-cyan-300">Beach Clubs</h3>
                <p className="text-sm text-gray-400 mt-2">Day-to-night parties</p>
              </Link>
              
              <Link href="/events" className="p-6 bg-gray-800/50 rounded-xl hover:bg-gray-800 transition text-center group">
                <Calendar className="w-8 h-8 text-amber-400 mx-auto mb-3" />
                <h3 className="font-semibold text-white group-hover:text-amber-300">Events</h3>
                <p className="text-sm text-gray-400 mt-2">What's happening tonight</p>
              </Link>
            </div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="py-20 px-4 bg-gradient-to-r from-purple-900/40 to-pink-900/40">
          <div className="max-w-4xl mx-auto text-center">
            <h2 className="text-3xl font-bold text-white mb-6">Ready for a Night Out?</h2>
            <p className="text-gray-300 text-lg mb-8">
              Check out tonight's events, upcoming parties, and exclusive offers.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link 
                href="/events?category=nightlife"
                className="px-8 py-4 bg-gradient-to-r from-purple-600 to-pink-600 rounded-full text-white font-semibold hover:opacity-90 transition"
              >
                Tonight's Events
              </Link>
              <Link 
                href="/places?category=lounge"
                className="px-8 py-4 bg-gray-800 rounded-full text-white font-semibold hover:bg-gray-700 transition"
              >
                Browse Venues
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
