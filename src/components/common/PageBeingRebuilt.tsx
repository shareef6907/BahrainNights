import Link from 'next/link';
import BreadcrumbSchema from '@/components/SEO/BreadcrumbSchema';

/**
 * THE "PAGE BEING REBUILT" LAYOUT.
 *
 * A shared, reusable shell for a page whose content we have deliberately
 * cleared because we could not stand behind it. Four pages use it:
 *
 *   /ladies-night-bahrain
 *   /best-cafes-bahrain
 *   /best-restaurants-bahrain
 *   /best-brunches-bahrain
 *
 * WHY IT EXISTS
 * --------------
 * The first version of /ladies-night-bahrain was hand-rolled and rendered
 * with no site chrome at all - no shell, no breadcrumb, no house
 * typography, and three bare <a> elements that the browser rendered in
 * default blue and visited-purple. It looked like a page that failed to
 * load, which is not what a page we chose to clear should look like.
 *
 * Four pages get the same treatment, so it is built once here rather than
 * four times.
 *
 * WHAT IT IS NOT
 * --------------
 * It does not invent anything. There is no venue, no price, no rating, no
 * opening time and no offer in this component or in anything it renders.
 * It states what happened, and it links to pages whose content comes from
 * the database.
 *
 * THE HOUSE CONVENTIONS IT USES, taken from the pages that already do
 * this properly:
 *
 *   - the shell: `min-h-screen bg-gradient-to-b from-gray-900 via-gray-900
 *     to-black text-white`, which is what every listing page uses
 *   - the breadcrumb: the `<nav><ol>` pattern with a Home link, and the
 *     matching BreadcrumbSchema JSON-LD
 *   - the H1: `text-4xl md:text-6xl font-bold` with the house gradient
 *   - the body: `text-gray-300` at `text-lg`, `leading-relaxed`
 *   - the onward links: the house pill button from
 *     src/components/SEO/InternalLinks, so they are the same component
 *     and the same styling as every other page's link set
 */

export interface RebuildLink {
  title: string;
  href: string;
}

export interface PageBeingRebuiltProps {
  /** The page title, used for the H1 and the breadcrumb. */
  heading: string;
  /** The body copy, one paragraph per entry. */
  paragraphs: string[];
  /** The onward links. Every href here must return 200. */
  links: RebuildLink[];
  /** The category word used in the sentence that introduces the links. */
  leadIn?: string;
  /** The site URL, for the breadcrumb schema. */
  siteUrl?: string;
  /** The path of this page, for the breadcrumb schema. */
  path: string;
  /** An optional short label above the H1. */
  eyebrow?: string;
}

export default function PageBeingRebuilt({
  heading,
  paragraphs,
  links,
  leadIn = 'In the meantime:',
  siteUrl = 'https://www.bahrainnights.com',
  path,
  eyebrow,
}: PageBeingRebuiltProps) {
  return (
    <main className="min-h-screen bg-gradient-to-b from-gray-900 via-gray-900 to-black text-white">
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: siteUrl },
          { name: heading, url: `${siteUrl}${path}` },
        ]}
      />

      <section className="relative py-20 px-4 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-purple-900/30 to-pink-900/30" />
        <div className="absolute top-20 left-10 w-72 h-72 bg-purple-500/20 rounded-full blur-3xl" />

        <div className="max-w-6xl mx-auto relative z-10">
          {/* Breadcrumb */}
          <nav className="mb-8">
            <ol className="flex items-center gap-2 text-sm text-gray-400">
              <li>
                <Link href="/" className="hover:text-white transition">
                  Home
                </Link>
              </li>
              <li>/</li>
              <li className="text-white">{heading}</li>
            </ol>
          </nav>

          <div className="text-center">
            {eyebrow ? (
              <span className="inline-block px-4 py-1.5 bg-gradient-to-r from-purple-500/20 to-pink-500/20 rounded-full text-purple-300 text-sm mb-4">
                {eyebrow}
              </span>
            ) : null}
            <h1 className="text-4xl md:text-6xl font-bold mb-6 bg-gradient-to-r from-white via-purple-200 to-pink-200 bg-clip-text text-transparent">
              {heading}
            </h1>
          </div>
        </div>
      </section>

      <section className="py-12 px-4">
        <div className="max-w-3xl mx-auto">
          {paragraphs.map((paragraph, i) => (
            <p
              key={i}
              className="text-lg text-gray-300 leading-relaxed mb-6 text-center"
            >
              {paragraph}
            </p>
          ))}

          {leadIn ? (
            <p className="text-lg text-gray-300 leading-relaxed mb-8 text-center">
              {leadIn}
            </p>
          ) : null}

          {/*
            THE ONWARD LINKS.
            The same house pill button that src/components/SEO/InternalLinks
            uses, so they look like every other page's link set rather than
            default browser links.
          */}
          <div className="flex flex-wrap gap-3 justify-center">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="inline-block px-5 py-2.5 bg-gray-800/60 hover:bg-orange-500/20 border border-gray-700 hover:border-orange-500/50 rounded-full text-base text-gray-200 hover:text-orange-400 transition-all"
              >
                {link.title}
              </Link>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
