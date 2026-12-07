import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import CategoryPageClient from './CategoryPageClient';
import BreadcrumbSchema from '@/components/SEO/BreadcrumbSchema';
import { getCategoryConfig, getAllCategorySlugs, CategoryConfig } from '@/lib/categories';

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
}

// Generate static paths for all categories
export async function generateStaticParams() {
  return getAllCategorySlugs().map((slug) => ({
    slug,
  }));
}

// Generate metadata for SEO
export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const config = getCategoryConfig(slug);

  if (!config) {
    return {
      title: 'Category Not Found',
    };
  }

  return {
    title: config.metaTitle,
    description: config.metaDescription,
    keywords: config.keywords.join(', '),
    openGraph: {
      // The page title gets " | Bahrain Nights" from the layout template.
      // Open Graph and Twitter titles do not, so the brand is added here.
      title: `${config.metaTitle} | Bahrain Nights`,
      description: config.metaDescription,
      url: `https://www.bahrainnights.com/${config.slug}`,
      siteName: 'Bahrain Nights',
      locale: 'en_US',
      type: 'website',
      images: [
        {
          url: 'https://www.bahrainnights.com/og-image.png',
          width: 1200,
          height: 630,
          alt: config.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${config.metaTitle} | Bahrain Nights`,
      description: config.metaDescription,
    },
    alternates: {
      canonical: `https://www.bahrainnights.com/${config.slug}`,
    },
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { slug } = await params;
  const config = getCategoryConfig(slug);

  if (!config) {
    notFound();
  }

  /*
   * THE BREADCRUMB SCHEMA.
   *
   * The page already renders a visible breadcrumb trail — Home / Places /
   * <category> — but it was the only one of the site's public landing pages
   * whose trail had no matching BreadcrumbList JSON-LD. Every other landing
   * page on the site (/places, /attractions, /tours, /events, /cinema, the
   * guides) emits one through the same shared component, and the search
   * engines read the schema rather than the rendered trail.
   *
   * The items below mirror the visible trail exactly, which is what the
   * structured data guidelines require: the same labels, the same order, the
   * same URLs.
   */
  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: 'https://www.bahrainnights.com' },
          { name: 'Places', url: 'https://www.bahrainnights.com/places' },
          {
            name: config.name,
            url: `https://www.bahrainnights.com/${config.slug}`,
          },
        ]}
      />
      <CategoryPageClient config={config} />
    </>
  );
}
