'use client';

import { motion } from 'framer-motion';
import { ArrowLeft, ShoppingBag, MapPin, Store, Sparkles, Shirt, Smartphone, Coffee, ArrowRight } from 'lucide-react';
import Link from 'next/link';

// Brand data organized by category
const brandCategories = [
  {
    title: 'Luxury Fashion',
    icon: Sparkles,
    color: 'from-amber-500 to-yellow-500',
    bgColor: 'bg-amber-500/10',
    textColor: 'text-amber-400',
    brands: [
      { name: 'Chanel', slug: 'chanel', emoji: '👜' },
      { name: 'Louis Vuitton', slug: 'louis-vuitton', emoji: '👝' },
      { name: 'Gucci', slug: 'gucci', emoji: '🎀' },
      { name: 'Dior', slug: 'dior', emoji: '💎' },
      { name: 'Hermès', slug: 'hermes', emoji: '🧣' },
    ],
  },
  {
    title: 'Popular Fashion',
    icon: Shirt,
    color: 'from-purple-500 to-pink-500',
    bgColor: 'bg-purple-500/10',
    textColor: 'text-purple-400',
    brands: [
      { name: 'Zara', slug: 'zara', emoji: '👗' },
      { name: 'H&M', slug: 'hm', emoji: '👕' },
      { name: 'Nike', slug: 'nike', emoji: '👟' },
      { name: 'Adidas', slug: 'adidas', emoji: '👟' },
      /*
       * UNIQLO IS QUARANTINED - 8 December 2026.
       *
       * There is no Uniqlo in Bahrain to list. The brand's own Bahrain
       * country site, uniqlo.com/bh/en/, answers HTTP 404, and
       * Google Maps places the three branches the guide page names
       * outside the country:
       *
       *     Uniqlo The Dubai Mall      25.197, 55.279   DUBAI
       *     Uniqlo Abu Dhabi Mall     24.495, 54.383   ABU DHABI
       *     Mall of the Emirates      25.205, 55.258   DUBAI
       *
       * Bahrain is 25.7-26.4 N, 50.3-50.8 E. A search for "UNIQLO
       * Bahrain" on Google Maps returns Jeans Corner, LC WAIKIKI,
       * Fashions campus, AR Fabric Fashion Trade and Kenzo - and no
       * Uniqlo.
       *
       * It is removed from this page rather than left up on a hunch.
       * It goes back on the day Uniqlo opens in Bahrain.
       */
    ],
  },
  {
    title: 'Lifestyle & Home',
    icon: Smartphone,
    color: 'from-blue-500 to-cyan-500',
    bgColor: 'bg-blue-500/10',
    textColor: 'text-blue-400',
    brands: [
      /*
       * APPLE - THE NAME IS THE RESELLERS.
       *
       * Apple does not run its own stores in Bahrain. Its Bahrain
       * country site, apple.com/bh, is live and its footer carries
       * "Find a retailer", but the store pages under it answer HTTP
       * 404. The two retailers the guide page names both resolve to
       * Bahrain places on Google Maps:
       *
       *     iMachines  City Centre Bahrain   26.2335, 50.5553
       *     iMachines  Seef Mall Bahrain     26.2327, 50.5354
       *     iWorld     The Avenues Bahrain   26.2451, 50.5845
       *     iWorld     City Centre Bahrain   26.2339, 50.5559
       *
       * So the brand is real here - through its authorised resellers -
       * and the card names them, so a visitor is not sent looking for an
       * Apple Store that does not exist.
       */
      { name: 'Apple (iMachines, iWorld)', slug: 'apple', emoji: '📱' },
      { name: 'IKEA', slug: 'ikea', emoji: '🛋️' },
      { name: 'Sephora', slug: 'sephora', emoji: '💄' },
      { name: 'Bath & Body Works', slug: 'bath-body-works', emoji: '🧴' },
      { name: 'Crocs', slug: 'crocs', emoji: '🩴' },
    ],
  },
  {
    title: 'Food & Coffee',
    icon: Coffee,
    color: 'from-orange-500 to-red-500',
    bgColor: 'bg-orange-500/10',
    textColor: 'text-orange-400',
    brands: [
      { name: 'Starbucks', slug: 'starbucks', emoji: '☕' },
      { name: 'Costa Coffee', slug: 'costa-coffee', emoji: '☕' },
      { name: 'Cheesecake Factory', slug: 'cheesecake-factory', emoji: '🍰' },
      { name: 'Shake Shack', slug: 'shake-shack', emoji: '🍔' },
      { name: 'Five Guys', slug: 'five-guys', emoji: '🍟' },
    ],
  },
];

// Mall data
const malls = [
  { name: 'City Centre Bahrain', slug: 'city-centre-bahrain', area: 'Seef District', stores: '350+', emoji: '🛍️' },
  { name: 'Marassi Galleria', slug: 'marassi-galleria', area: 'Diyar Al Muharraq', stores: '400+', emoji: '🏬' },
  { name: 'Seef Mall', slug: 'seef-mall', area: '3 Locations', stores: '250+', emoji: '🏪' },
  { name: 'The Avenues', slug: 'the-avenues', area: 'Bahrain Bay', stores: '130+', emoji: '✨' },
  { name: 'Moda Mall', slug: 'moda-mall', area: 'BWTC Manama', stores: '90+', emoji: '💎' },
  { name: 'Dana Mall', slug: 'dana-mall', area: 'Seef/Sanabis', stores: '100+', emoji: '🛒' },
];

export default function ShoppingPage() {
  return (
    <div className="min-h-screen bg-slate-950">
      {/* Hero */}
      <section className="relative pt-24 pb-8 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-amber-500/10 via-transparent to-transparent" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <Link
            href="/explore"
            className="inline-flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Explore
          </Link>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-xl bg-amber-500/20 flex items-center justify-center">
                <span className="text-2xl">🛍️</span>
              </div>
              <div>
                <h1 className="text-3xl md:text-4xl font-bold text-white">
                  Shopping & Markets
                </h1>
                <p className="text-gray-400">
                  Find your favorite brands in Bahrain
                </p>
              </div>
            </div>
            <p className="text-gray-300 max-w-2xl mt-4">
              Your complete guide to shopping in Bahrain. Find store locations, mall directories, 
              and brand outlets across the Kingdom.
            </p>
          </motion.div>
        </div>
      </section>

      {/* Quick Links - Malls */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
            <Store className="w-5 h-5 text-amber-400" />
            Major Malls
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {malls.map((mall) => (
              <Link
                key={mall.name}
                href={`/guides/malls/${mall.slug}`}
                className="group bg-white/5 border border-white/10 rounded-xl p-4 hover:bg-white/10 hover:border-amber-500/30 transition-all"
              >
                <div className="text-2xl mb-2">{mall.emoji}</div>
                <h3 className="font-semibold text-white group-hover:text-amber-400 transition-colors text-sm">
                  {mall.name}
                </h3>
                <p className="text-xs text-gray-500 mt-1">{mall.area}</p>
                <p className="text-xs text-amber-400/80 mt-1">{mall.stores} stores</p>
              </Link>
            ))}
          </div>
          <div className="mt-4">
            <Link
              href="/guides/malls"
              className="inline-flex items-center gap-2 px-4 py-2 bg-amber-500/20 border border-amber-500/30 rounded-xl text-sm text-amber-400 hover:bg-amber-500/30 transition-colors"
            >
              View All Malls
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </motion.div>
      </section>

      {/* Brand Categories */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <h2 className="text-2xl font-bold text-white mb-8 flex items-center gap-2">
            <MapPin className="w-6 h-6 text-amber-400" />
            Find Brands in Bahrain
          </h2>

          <div className="space-y-10">
            {brandCategories.map((category, categoryIndex) => (
              <motion.div
                key={category.title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 * categoryIndex }}
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className={`w-10 h-10 rounded-lg ${category.bgColor} flex items-center justify-center`}>
                    <category.icon className={`w-5 h-5 ${category.textColor}`} />
                  </div>
                  <h3 className="text-xl font-bold text-white">{category.title}</h3>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
                  {category.brands.map((brand) => (
                    <Link
                      key={brand.slug}
                      href={`/guides/brands/${brand.slug}`}
                      className="group bg-white/5 border border-white/10 rounded-xl p-4 hover:bg-white/10 hover:border-white/20 transition-all"
                    >
                      <div className="text-3xl mb-2">{brand.emoji}</div>
                      <h4 className="font-semibold text-white group-hover:text-amber-400 transition-colors">
                        {brand.name}
                      </h4>
                      <p className="text-xs text-gray-500 mt-1">Store locations →</p>
                    </Link>
                  ))}
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* More Shopping Guides */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
        >
          <h2 className="text-xl font-bold text-white mb-6">More Shopping Guides</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <Link
              href="/guides/malls"
              className="group bg-gradient-to-br from-amber-500/10 to-orange-500/10 border border-amber-500/20 rounded-xl p-6 hover:border-amber-500/40 transition-all"
            >
              <span className="text-3xl mb-3 block">🏬</span>
              <h3 className="font-bold text-white group-hover:text-amber-400 transition-colors">
                Complete Mall Guide
              </h3>
              <p className="text-sm text-gray-400 mt-1">All malls with store directories</p>
            </Link>

            <Link
              href="/guides/souks"
              className="group bg-gradient-to-br from-amber-500/10 to-orange-500/10 border border-amber-500/20 rounded-xl p-6 hover:border-amber-500/40 transition-all"
            >
              <span className="text-3xl mb-3 block">🏺</span>
              <h3 className="font-bold text-white group-hover:text-amber-400 transition-colors">
                Traditional Souks
              </h3>
              <p className="text-sm text-gray-400 mt-1">Gold Souq, Bab Al Bahrain & local markets</p>
            </Link>

            <div className="bg-gradient-to-br from-green-500/10 to-emerald-500/10 border border-green-500/20 rounded-xl p-6">
              <span className="text-3xl mb-3 block">💰</span>
              <h3 className="font-bold text-white">Tax-Free Shopping</h3>
              <p className="text-sm text-gray-400 mt-1">Great value with regular sales & promotions</p>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Register CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-500/30 rounded-2xl p-8 text-center"
        >
          <ShoppingBag className="w-12 h-12 text-amber-400 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-white mb-2">
            Own a Store or Mall?
          </h2>
          <p className="text-gray-300 mb-6 max-w-md mx-auto">
            List your venue on BahrainNights and reach thousands of shoppers looking for the best places in Bahrain.
          </p>
          <Link
            href="/register-venue"
            className="inline-flex items-center justify-center gap-2 px-8 py-4 bg-gradient-to-r from-amber-500 to-orange-500 text-black font-bold rounded-xl hover:from-amber-400 hover:to-orange-400 transition-all shadow-lg shadow-amber-500/25"
          >
            Register Your Venue
            <ArrowRight className="w-5 h-5" />
          </Link>
        </motion.div>
      </section>
    </div>
  );
}
