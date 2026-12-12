import { Metadata } from 'next';
import Link from 'next/link';
import LastVerified from '@/lib/seo/last-verified';
import { lastMaterialChange } from '@/lib/seo/last-material-change';
import { 
  Wine, Star, MapPin, Clock, Music, Sparkles, Users, 
  Heart, Martini, Moon, PartyPopper, Flame, Crown
} from 'lucide-react';

// SEO Optimized Metadata
export const metadata: Metadata = {
  // The rendered title is this string plus the root template's
  // " | Bahrain Nights", so it must fit 60 characters in TOTAL and must
  // carry the primary keyword this page owns - "nightlife in Bahrain"
  // (keyword-map.json, bucket A, 917 GSC impressions/90d).
  // Measured 2026-12-11: the previous title rendered at 64 characters.
  title: 'Nightlife in Bahrain: Clubs & Lounges',
  description: 'A complete guide to Bahrain nightlife in 2026: the best nightclubs and lounges in Adliya, Juffair and Seef, plus dress codes and practical tips.',
  keywords: [
    'Bahrain nightlife', 'lounges in Bahrain', 'clubs in Bahrain', 'nightclubs Bahrain',
    'Adliya nightlife', 'Juffair lounges', 'Seef nightlife', 'lounges Bahrain',
    'ladies night Bahrain', 'best lounges Manama', 'Bahrain clubs 2026',
    'where to party Bahrain', 'rooftop lounges Bahrain', 'live music Bahrain'
  ].join(', '),
  alternates: {
    canonical: 'https://www.bahrainnights.com/nightlife-bahrain',
  },
  openGraph: {
    title: 'Nightlife in Bahrain 2026 | Clubs & Lounges',
    description: 'Your ultimate guide to Bahrain\'s nightlife scene. Best clubs and lounges in every area.',
    url: 'https://www.bahrainnights.com/nightlife-bahrain',
    siteName: 'Bahrain Nights',
    images: [
      {
        url: 'https://www.bahrainnights.com/og-nightlife.jpg',
        width: 1200,
        height: 630,
        alt: 'Nightlife in Bahrain',
      },
    ],
    type: 'article',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Nightlife in Bahrain 2026',
    description: 'Best lounges, clubs & party spots - complete guide!',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const revalidate = 3600;

// JSON-LD Schema
function generateSchema() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': 'https://www.bahrainnights.com/nightlife-bahrain#article',
        headline: 'Nightlife in Bahrain — Best Lounges, Clubs & Party Spots 2026',
        description: 'Complete guide to Bahrain nightlife. Discover the best lounges, clubs, and party spots across the island.',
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
        // The REAL last material change of this page, not the render date.
        // `new Date()` here was rewritten to "now" on every deploy, which
        // is the fake-freshness signal brief Sec 7 Phase 4.6 forbids. The
        // date comes from the committed per-route map, so it moves only
        // when the file behind this route is committed.
        dateModified: lastMaterialChange('/nightlife-bahrain') ?? undefined,
      },
      /*
       * THERE IS NO ItemList HERE, AND THERE DELIBERATELY IS NOT ONE.
       *
       * It used to name five venues with descriptions - Coda Jazz Lounge,
       * The Meat Company, JJ's Irish Pub, Trader Vic's and Block 338 - as
       * the "Best Nightlife Venues in Bahrain". Coda Jazz Lounge was
       * confirmed shut down in the February 2026 audit and was removed
       * from the blog then, but it stayed here.
       *
       * An ItemList is a claim that these are the best, and that they
       * exist. We do not publish that without checking.
       */
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.bahrainnights.com' },
          { '@type': 'ListItem', position: 2, name: 'Nightlife Bahrain', item: 'https://www.bahrainnights.com/nightlife-bahrain' }
        ]
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Is alcohol legal in Bahrain?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes, alcohol is legal in Bahrain and available at licensed venues including hotels, restaurants, and lounges. You must be 21 or older to purchase alcohol. Non-Muslims can also buy alcohol from licensed stores with a permit.'
            }
          },
          {
            '@type': 'Question',
            name: 'What is the drinking age in Bahrain?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'The legal drinking age in Bahrain is 21 years old. You may be asked for ID at lounges and clubs, so always carry your passport or CPR card.'
            }
          },
          {
            '@type': 'Question',
            name: 'What is the dress code for Bahrain nightclubs?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Most upscale lounges and clubs in Bahrain require smart casual attire. No shorts, flip-flops, or sportswear. Collared shirts for men are often required at premium venues. Dress to impress, especially on weekends.'
            }
          },
          {
            '@type': 'Question',
            name: 'When is ladies night in Bahrain?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Ladies nights are a regular part of the nightlife scene in Bahrain, but the days, the venues and the offers change often, and some venues have closed. We do not publish a schedule of offers we have not confirmed with the venue. Check directly with the venue, and see our events listing for what has been published by organisers.'
            }
          },
          {
            '@type': 'Question',
            name: 'What time do lounges close in Bahrain?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Most lounges in Bahrain close between 1:00 AM and 2:00 AM on weeknights. On weekends (Thursday-Friday nights), many venues stay open until 3:00 AM. Some hotel lounges have 24-hour licenses.'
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
 * This array listed nineteen venues across five areas, each with a
 * description, an opening-hours string and a "vibe":
 *
 *   Block 338, The Meat Company, Gaucho, Segafredo, Coco's,
 *   JJ's Irish Pub, Diggers, Club Wahoo, Bangkok Garden, Wrangler's,
 *   Coda Jazz Lounge, Trader Vic's, CUT Lounge, re/Asian,
 *   Sheraton Lobby Lounge, Piano Piano, Typhoon, Mezzanine,
 *   Bushido Lounge
 *
 * None of it was confirmed with the venue. Coda Jazz Lounge was
 * confirmed SHUT DOWN in the February 2026 audit and was removed from the
 * blog then, and it stayed here. An opening-hours string and a vibe are
 * claims about how a business actually behaves, and venues close, move
 * and change their hours without telling us.
 *
 * What remains is the AREA and what it is - Adliya is the nightlife
 * quarter, Juffair is the expat side, the hotel lounges are the premium
 * end, and so on. That is geography, and it does not go out of date the
 * way a venue's trading status does.
 *
 * The pages that carry verified content are linked instead.
 */
const nightlifeAreas = [
  {
    name: 'Adliya',
    description: 'The heart of Bahrain\'s nightlife scene',
    icon: Flame,
    color: 'from-red-500 to-orange-600',
    overview: 'Adliya is the undisputed nightlife capital of Bahrain. This trendy neighborhood is packed with lounges, restaurants, and clubs, making it the go-to destination for a night out. The famous Block 338 and surrounding streets come alive after sunset with a mix of upscale lounges, casual pubs, and everything in between.',
    venues: [],
  },
  {
    name: 'Juffair',
    description: 'Expat-friendly area with diverse venues',
    icon: PartyPopper,
    color: 'from-purple-500 to-pink-600',
    overview: 'Juffair is home to many expats and offers a more casual, international nightlife scene. You\'ll find everything from American sports lounges to karaoke lounges and nightclubs. It\'s generally more affordable than hotel venues and has a relaxed, friendly atmosphere. Great for pub crawls with friends.',
    venues: [],
  },
  {
    name: 'Hotel Lounges',
    description: 'Premium venues in five-star properties',
    icon: Crown,
    color: 'from-amber-500 to-yellow-600',
    overview: 'Bahrain\'s luxury hotels house some of the most sophisticated lounges in the Gulf. From jazz clubs to rooftop terraces, these venues offer premium service, top-shelf spirits, and elegant atmospheres. Perfect for special occasions, business entertaining, or when you want a more refined experience.',
    venues: [],
  },
  {
    name: 'Seef & City Centre',
    description: 'Shopping district with hidden gems',
    icon: Sparkles,
    color: 'from-cyan-500 to-blue-600',
    overview: 'The Seef area is primarily known for shopping, but it hides some excellent lounges, particularly in hotel properties. The area tends to be more family-oriented during the day but offers sophisticated evening options. Great for combining shopping with dinner and drinks.',
    venues: [],
  },
];


/*
 * THE LADIES-NIGHT TABLE THAT WAS HERE HAS BEEN REMOVED.
 *
 * It listed five venues against specific days with specific offers:
 *
 *   Trader Vic's    Tuesday    'Free drinks for ladies 8PM-12AM'  Ritz-Carlton
 *   CUT Lounge      Wednesday  '3 complimentary drinks for ladies' Four Seasons
 *   Typhoon         Tuesday    'Free entry + 3 drinks'             Gulf Hotel Bahrain
 *   JJ's Irish Pub  Thursday   'Ladies drink free all night'       Block 338, Adliya
 *   Club Wahoo      Wednesday  'Free entry and drinks until 12AM'   Juffair
 *
 * None of it was verified with the venue. Some of those venues have
 * closed. It was the same false data as /ladies-night-bahrain, on a
 * second URL, and people were acting on it.
 *
 * The section now says plainly that we do not publish unverified offers,
 * and points at the pages that carry verified content. Nothing about a
 * venue, a night or an offer is asserted here.
 */

const nightlifeTips = [
  {
    icon: Users,
    title: 'Dress Code',
    tip: 'Smart casual is the minimum. Avoid shorts, flip-flops, and sportswear. Collared shirts for men at upscale venues.'
  },
  {
    icon: Clock,
    title: 'Timing',
    tip: 'Most places get busy after 10 PM. Weekends (Thursday/Friday) are busiest. Arrive early for good seating.'
  },
  {
    icon: Heart,
    title: 'Ladies Nights',
    tip: 'Ask a venue directly what it is running this week. Offers change often, and we only publish ones we have confirmed.'
  },
  {
    icon: Wine,
    title: 'Legal Age',
    tip: 'You must be 21+ to drink. Carry ID. Some venues check at the door, especially on busy nights.'
  }
];

export default function NightlifePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(generateSchema()) }}
      />
      
      <main className="min-h-screen bg-gradient-to-b from-gray-900 via-gray-900 to-black text-white">
        {/* Hero Section */}
        <section className="relative py-20 px-4 overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-purple-900/30 to-pink-900/30" />
          <div className="absolute top-20 left-10 w-72 h-72 bg-purple-500/20 rounded-full blur-3xl" />
          <div className="absolute bottom-20 right-10 w-96 h-96 bg-pink-500/20 rounded-full blur-3xl" />
          
          <div className="max-w-6xl mx-auto relative z-10">
            <nav className="mb-8">
              <ol className="flex items-center gap-2 text-sm text-gray-400">
                <li><Link href="/" className="hover:text-white transition">Home</Link></li>
                <li>/</li>
                <li className="text-white">Nightlife Bahrain</li>
              </ol>
            </nav>

            <div className="text-center">
              <span className="inline-block px-4 py-1.5 bg-gradient-to-r from-purple-500/20 to-pink-500/20 rounded-full text-purple-300 text-sm mb-4">
                🍸 Nightlife Guide 2026
              </span>
              <h1 className="text-4xl md:text-6xl font-bold mb-6 bg-gradient-to-r from-white via-purple-200 to-pink-200 bg-clip-text text-transparent">
                Nightlife in Bahrain
              </h1>
              <p className="text-xl text-gray-300 max-w-3xl mx-auto leading-relaxed">
                From sophisticated hotel lounges to buzzing nightclubs, Bahrain offers the most vibrant nightlife 
                in the Gulf. Discover the best lounges, clubs, and party spots across the island.
              </p>
              
              <div className="flex flex-wrap justify-center gap-8 mt-10">
                <div className="text-center">
                  <div className="text-3xl font-bold text-purple-400">4</div>
                  <div className="text-sm text-gray-400">Key Areas</div>
                </div>
                <div className="text-center">
                  <div className="text-3xl font-bold text-pink-400">50+</div>
                  <div className="text-sm text-gray-400">Venues</div>
                </div>
                <div className="text-center">
                  <div className="text-3xl font-bold text-fuchsia-400">3 AM</div>
                  <div className="text-sm text-gray-400">Weekend Hours</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Introduction */}
        <section className="py-12 px-4">
          <div className="max-w-4xl mx-auto prose prose-invert prose-lg">
            <h2 className="text-3xl font-bold text-white mb-6">Bahrain's Nightlife Scene</h2>
            <p className="text-gray-300 leading-relaxed">
              Bahrain has long been known as the most liberal country in the Gulf, and its nightlife scene reflects 
              this reputation. While neighboring countries have limited options, Bahrain offers everything from 
              world-class cocktail lounges to thumping nightclubs, all within a compact, easy-to-navigate island.
            </p>
            <p className="text-gray-300 leading-relaxed">
              Alcohol is legal and widely available at licensed venues, which are primarily concentrated in hotels 
              and the nightlife districts of <strong>Adliya</strong> and <strong>Juffair</strong>. The scene is 
              cosmopolitan, with a mix of locals, expats, and weekend visitors from Saudi Arabia creating a 
              diverse, energetic atmosphere.
            </p>
            <p className="text-gray-300 leading-relaxed">
              Whether you're looking for <strong>live jazz</strong> at a sophisticated lounge, <strong>craft 
              cocktails</strong> at a rooftop lounge, or a <strong>late-night dance floor</strong>, Bahrain has 
              you covered. The weekend here runs Thursday through Friday, with many venues open until 2 AM on 
              weeknights and 3 AM on weekends.
            </p>
          </div>
        </section>

        {/* Tips Section */}
        <section className="py-8 px-4 bg-gray-800/30">
          <div className="max-w-6xl mx-auto">
            <h2 className="text-2xl font-bold text-white text-center mb-8">Before You Go Out</h2>
            <div className="grid md:grid-cols-4 gap-4">
              {nightlifeTips.map((tip) => (
                <div key={tip.title} className="p-4 bg-gray-800/50 rounded-xl text-center">
                  <tip.icon className="w-8 h-8 text-purple-400 mx-auto mb-3" />
                  <h3 className="font-semibold text-white mb-2">{tip.title}</h3>
                  <p className="text-sm text-gray-400">{tip.tip}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Nightlife Areas */}
        {nightlifeAreas.map((area) => (
          <section 
            key={area.name} 
            id={area.name.toLowerCase().replace(/\s+/g, '-')}
            className="py-16 px-4"
          >
            <div className="max-w-6xl mx-auto">
              <div className="flex items-center gap-4 mb-4">
                <div className={`p-3 rounded-xl bg-gradient-to-r ${area.color}`}>
                  <area.icon className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h2 className="text-3xl font-bold text-white">{area.name}</h2>
                  <p className="text-gray-400">{area.description}</p>
                </div>
              </div>
              
              <p className="text-gray-300 leading-relaxed mb-8 max-w-4xl">{area.overview}</p>
              
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {/*
                 * THE VENUE CARDS ARE GONE. See the note on
                 * `nightlifeAreas` above: nineteen venues with
                 * descriptions, opening hours and vibes, none of it
                 * confirmed with the venue, and one of them confirmed
                 * shut down in February 2026 and still listed.
                 *
                 * What we can stand behind is the AREA, and the pages
                 * whose content comes from the database.
                 */}
                <div className="max-w-2xl">
                  <Link
                    href="/places"
                    className="inline-flex items-center gap-2 px-5 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-lg text-white font-semibold hover:opacity-90 transition"
                  >
                    Venues we have verified
                  </Link>
                  <Link
                    href="/events"
                    className="ml-3 inline-flex items-center gap-2 px-5 py-3 border border-gray-700 rounded-lg text-gray-200 font-semibold hover:border-purple-500 transition"
                  >
                    What&apos;s on
                  </Link>
                </div>
              </div>
            </div>
          </section>
        ))}

        {/* Ladies Night Section */}
        <section className="py-16 px-4 bg-gradient-to-r from-pink-900/20 to-purple-900/20">
          <div className="max-w-6xl mx-auto">
            <div className="text-center mb-10">
              <Heart className="w-12 h-12 text-pink-400 mx-auto mb-4" />
              <h2 className="text-3xl font-bold text-white mb-3">Ladies Night in Bahrain</h2>
              <p className="text-gray-400">Our <Link href="/ladies-night-bahrain" className="text-pink-400 hover:text-pink-300">Ladies Night page</Link> explains why we are not listing offers here yet.</p>
            </div>
            
            <div className="max-w-2xl mx-auto text-center">
              <p className="text-gray-300">
                We do not publish ladies-night offers we have not confirmed
                directly with the venue. The listings that used to be here
                had not been checked, and some of the venues have closed, so
                we removed them rather than leave them up.
              </p>
            </div>
            
            <div className="text-center mt-8">
              <Link
                href="/ladies-night-bahrain"
                className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-pink-600 to-purple-600 rounded-full text-white font-semibold hover:opacity-90 transition"
              >
                Read why we removed these listings
              </Link>
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section className="py-16 px-4">
          <div className="max-w-4xl mx-auto">
            <h2 className="text-3xl font-bold text-white text-center mb-10">Frequently Asked Questions</h2>
            
            <div className="space-y-6">
              <div className="bg-gray-800/50 rounded-xl p-6">
                <h3 className="text-xl font-semibold text-white mb-3">Is alcohol legal in Bahrain?</h3>
                <p className="text-gray-300">
                  Yes, alcohol is legal in Bahrain and readily available at licensed venues including hotels, 
                  restaurants, and standalone lounges. You must be 21 or older to purchase alcohol. Non-Muslims 
                  can also buy alcohol from licensed stores with a personal permit.
                </p>
              </div>
              
              <div className="bg-gray-800/50 rounded-xl p-6">
                <h3 className="text-xl font-semibold text-white mb-3">What is the dress code for nightclubs?</h3>
                <p className="text-gray-300">
                  Most upscale lounges and clubs require smart casual attire at minimum. Avoid shorts, flip-flops, 
                  athletic wear, and torn clothing. Collared shirts for men are often required at premium hotel 
                  venues. When in doubt, dress up rather than down.
                </p>
              </div>
              
              <div className="bg-gray-800/50 rounded-xl p-6">
                <h3 className="text-xl font-semibold text-white mb-3">When is the best time to go out in Bahrain?</h3>
                <p className="text-gray-300">
                  The weekend in Bahrain runs Thursday through Friday. Thursday night is the busiest. Most venues 
                  start getting lively after 10 PM and peak around midnight. For a more relaxed experience, visit 
                  on Tuesday or Wednesday when you can also take advantage of ladies' night deals.
                </p>
              </div>
              
              <div className="bg-gray-800/50 rounded-xl p-6">
                <h3 className="text-xl font-semibold text-white mb-3">What time do lounges close in Bahrain?</h3>
                <p className="text-gray-300">
                  Most lounges close between 1:00 AM and 2:00 AM on weeknights. On weekends (Thursday and Friday 
                  nights), many venues stay open until 3:00 AM. Some hotel lounges have extended or 24-hour licenses.
                </p>
              </div>
              
              <div className="bg-gray-800/50 rounded-xl p-6">
                <h3 className="text-xl font-semibold text-white mb-3">Are there cover charges at Bahrain clubs?</h3>
                <p className="text-gray-300">
                  Most lounges don't have cover charges. Nightclubs may charge 10-20 BHD on busy nights, often 
                  including a drink. Some venues run ladies' nights on particular days, and those offers change often. 
                  Hotel venues rarely charge covers.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="py-20 px-4 bg-gradient-to-r from-purple-900/30 to-pink-900/30">
          <div className="max-w-4xl mx-auto text-center">
            <h2 className="text-3xl font-bold text-white mb-6">Ready to Go Out?</h2>
            <p className="text-gray-300 text-lg mb-8">
              Check out this week's events, ladies' night deals, and more.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link 
                href="/events"
                className="px-8 py-4 bg-gradient-to-r from-purple-600 to-pink-600 rounded-full text-white font-semibold hover:opacity-90 transition"
              >
                This Week's Events
              </Link>
              <Link 
                href="/ladies-night-bahrain"
                className="px-8 py-4 bg-gray-800 rounded-full text-white font-semibold hover:bg-gray-700 transition"
              >
                Ladies Night Guide
              </Link>
            </div>
            
            <p className="mt-12 text-gray-500 text-sm">
              Powered by <Link href="/" className="text-gray-400 hover:text-white">BahrainNights.com</Link> — Bahrain's #1 Events & Lifestyle Platform
            </p>
            <LastVerified />
          </div>
        </section>
      </main>
    </>
  );
}
