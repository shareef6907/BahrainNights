'use client';

import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { Shuffle, Sparkles, MapPin, Clock, X, RefreshCw } from 'lucide-react';
import SafeImage from '@/components/common/SafeImage';

export interface SurpriseOption {
  type: 'event' | 'place' | 'attraction';
  id: string;
  title: string;
  slug: string;
  image: string;
  venue?: string;
  category: string;
  time?: string;
  href: string;
  /** The item's country, so the picker can honour a country selection. */
  country?: string | null;
}

interface SurpriseMeProps {
  events: SurpriseOption[];
  places: SurpriseOption[];
  attractions: SurpriseOption[];
  /**
   * SCOPE TO ONE SURFACE.
   *
   * When this is set, the picker draws ONLY from the options passed here —
   * the CURRENTLY FILTERED SET of the surface the visitor is on — and the
   * "all / events / places / attractions" tabs are hidden, because on a
   * Places page a place is the only sensible answer.
   */
  scope?: {
    options: SurpriseOption[];
    /** "events", "places" or "attractions" — used in the empty-state copy. */
    kind: 'events' | 'places' | 'attractions';
    /** The country the visitor has selected, if any. */
    country?: string | null;
  };
}

const funPhrases = [
  "Rolling the dice... 🎲",
  "Consulting the stars... ✨",
  "Spinning the wheel... 🎡",
  "Finding magic... 🔮",
  "Shuffling options... 🃏",
  "Asking the universe... 🌌",
];

export default function SurpriseMe({ events, places, attractions, scope }: SurpriseMeProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [result, setResult] = useState<SurpriseOption | null>(null);
  const [funPhrase, setFunPhrase] = useState('');
  const [filter, setFilter] = useState<'all' | 'event' | 'place' | 'attraction'>('all');
  /** True when the filtered set was empty — the visitor gets a message. */
  const [emptyMessage, setEmptyMessage] = useState(false);

  const allOptions = scope ? scope.options : [...events, ...places, ...attractions];

  /**
   * THE COUNTRY SCOPE.
   *
   * Shareef's rule: unless the visitor has chosen a different location,
   * Surprise Me returns Bahrain results only — on EVERY surface, including
   * Events.
   *
   * An option with no country is treated as Bahrain: every place and
   * attraction on this site is a Bahrain one, because neither table has a
   * country column.
   */
  const countryScope = (scope?.country || 'bahrain').toLowerCase();

  /**
   * HAS THE VISITOR CHOSEN A COUNTRY?
   *
   * The Bahrain default is "Bahrain unless the visitor picked otherwise",
   * so the default is NOT a choice. Only an explicit choice is allowed to
   * narrow the set — and then an empty set is an honest answer, shown as
   * a message.
   */
  const countryChosen = !!scope?.country && scope.country.toLowerCase() !== 'bahrain';

  /**
   * THE COUNTRY SCOPE — the corrected rule.
   *
   * The country filter applies ONLY to datasets that actually carry
   * country data. A row with no country is treated as Bahrain: this is a
   * Bahrain site, and untagged content is local content. A row is NEVER
   * excluded for lacking a country tag.
   */
  const getFilteredOptions = () => {
    const scoped = scope
      ? allOptions
      : (filter === 'all' ? allOptions : allOptions.filter(o => o.type === filter));

    const inCountry = scoped.filter((o) => {
      const c = (o.country || 'bahrain').toLowerCase();
      return c === countryScope;
    });

    /*
     * THE BAHRAIN DEFAULT MUST NEVER RESOLVE TO AN EMPTY SET ON A DATASET
     * THAT HAS ROWS.
     *
     * Attractions carries no country column at all, so every row is
     * untagged — and untagged means Bahrain. If the country filter would
     * leave nothing while the dataset plainly has rows, the dataset is
     * untagged and the whole set stands.
     */
    if (!countryChosen && inCountry.length === 0 && scoped.length > 0) return scoped;

    return inCountry;
  };

  /** The last thing we showed, so the same item never comes up twice. */
  const lastIdRef = useRef<string | null>(null);

  const spin = () => {
    setIsSpinning(true);
    setResult(null);
    setFunPhrase(funPhrases[Math.floor(Math.random() * funPhrases.length)]);

    // Simulate spinning animation
    setTimeout(() => {
      let options = getFilteredOptions();

      /*
       * NEVER THE SAME ITEM TWICE IN A ROW.
       *
       * With only one candidate there is nothing else to pick, so it is
       * allowed — but with two or more, the previous result is excluded.
       */
      if (options.length > 1 && lastIdRef.current) {
        const withoutLast = options.filter((o) => o.id !== lastIdRef.current);
        if (withoutLast.length > 0) options = withoutLast;
      }

      if (options.length === 0) {
        // NEVER FAIL SILENTLY. An empty set is a fact the visitor needs.
        setResult(null);
        setEmptyMessage(true);
        setIsSpinning(false);
        return;
      }

      const random = options[Math.floor(Math.random() * options.length)];
      lastIdRef.current = random.id;
      setResult(random);
      setEmptyMessage(false);
      setIsSpinning(false);
    }, 1500);
  };

  const handleOpen = () => {
    setIsOpen(true);
    setResult(null);
  };

  // Don't render if no options available
  if (allOptions.length === 0) {
    return null;
  }

  return (
    <>
      {/* Floating Button */}
      <motion.button
        onClick={handleOpen}
        data-testid="surprise-me-trigger"
        aria-label="Surprise me"
        className="fixed bottom-24 right-6 z-40 bg-gradient-to-r from-purple-600 to-pink-600 text-white p-4 rounded-full shadow-lg shadow-purple-500/30 hover:shadow-xl hover:shadow-purple-500/40 transition-all duration-300 group"
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        /*
         * THE CONTROL IS NEVER INVISIBLE.
         *
         * It used to start at `opacity: 0` and animate in after a ONE
         * SECOND DELAY. That put `style="opacity:0"` in the SERVER HTML,
         * so the button was not visible to a visitor until that animation
         * had run — and if it never ran, it stayed invisible forever.
         *
         * That is the whole reason a DOM-level audit could pass while the
         * feature did nothing for a person: `element.click()` fires the
         * handler whatever the opacity. A control whose visibility depends
         * on an animation is a control that does nothing.
         *
         * The entrance is now a SLIDE only, and a SHORT one. Opacity starts
         * at 1, so the button is visible in the first paint, in the server
         * HTML, and to a screen reader.
         *
         * The slide is 12px, not 100px, because the button sits 96px from
         * the bottom edge on a 390x844 phone: a 100px offset puts its
         * bottom edge 4px BELOW the fold, so for the length of the
         * animation the control was partly off-screen — and on a touch
         * device a partly off-screen control is a control that misses.
         */
        initial={{ opacity: 1, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
      >
        <Shuffle className="w-6 h-6 group-hover:rotate-180 transition-transform duration-500" />
        <span className="absolute -top-2 -left-2 bg-yellow-500 text-black text-[10px] font-bold px-2 py-0.5 rounded-full">
          NEW
        </span>
      </motion.button>

      {/* Modal */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {/* Backdrop */}
            <motion.div
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
            />

            {/* Content */}
            <motion.div
              className="relative bg-gradient-to-br from-slate-900 via-purple-900/30 to-slate-900 rounded-3xl p-8 max-w-md w-full border border-purple-500/30 shadow-2xl shadow-purple-500/20"
              initial={{ scale: 0.8, opacity: 0, y: 50 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.8, opacity: 0, y: 50 }}
              transition={{ type: 'spring', damping: 20 }}
            >
              {/* Close button */}
              <button
                onClick={() => setIsOpen(false)}
                className="absolute top-4 right-4 p-2 text-gray-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Header */}
              <div className="text-center mb-8">
                <motion.div
                  className="inline-block mb-4"
                  animate={{ rotate: isSpinning ? 360 : 0 }}
                  transition={{ duration: 0.5, repeat: isSpinning ? Infinity : 0, ease: 'linear' }}
                >
                  <Sparkles className="w-12 h-12 text-yellow-500" />
                </motion.div>
                <h2 className="text-3xl font-bold mb-2">Surprise Me! 🎉</h2>
                <p className="text-gray-400">Can&apos;t decide? Let fate choose for you!</p>
              </div>

              {/* Filter Buttons */}
              <div className="flex gap-2 mb-6 justify-center flex-wrap">
                {(!scope || !scope.options.length) && [
                  { value: 'all', label: 'Anything', icon: '🎲' },
                  { value: 'event', label: 'Events', icon: '🎭' },
                  { value: 'place', label: 'Places', icon: '📍' },
                  { value: 'attraction', label: 'Attractions', icon: '🎢' },
                ].map(opt => (
                  <button
                    key={opt.value}
                    onClick={() => setFilter(opt.value as typeof filter)}
                    className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                      filter === opt.value
                        ? 'bg-purple-600 text-white'
                        : 'bg-white/10 text-gray-300 hover:bg-white/20'
                    }`}
                  >
                    {opt.icon} {opt.label}
                  </button>
                ))}
              </div>

              {/* Result Area */}
              <div className="min-h-[200px] flex items-center justify-center">
                <AnimatePresence mode="wait">
                  {emptyMessage ? (
                    /*
                     * NEVER FAIL SILENTLY.
                     *
                     * If the filtered set is empty — every event in the
                     * selected country has ended, every place is hidden — the
                     * visitor is told so, and told what to do about it.
                     * Silently doing nothing is the bug this fixes.
                     */
                    <motion.div
                      key="empty"
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      className="text-center max-w-sm px-4"
                    >
                      <div className="text-5xl mb-4">🧭</div>
                      <h3 className="text-xl font-bold mb-2 text-white">Nothing to surprise you with</h3>
                      <p className="text-gray-400 text-sm mb-5">
                        {scope
                          ? `There are no ${scope.kind} to pick from with the filters you have chosen.`
                          : 'There is nothing to pick from with the filters you have chosen.'}
                        {' '}Try widening your filters — clear the category, pick another country, or choose a different date.
                      </p>
                      <button
                        onClick={() => { setEmptyMessage(false); setResult(null); setFilter('all'); }}
                        className="px-4 py-2 rounded-full text-sm font-medium bg-white/10 text-gray-200 hover:bg-white/20 transition-all"
                      >
                        Clear the filters and try again
                      </button>
                    </motion.div>
                  ) : isSpinning ? (
                    <motion.div
                      key="spinning"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="text-center"
                    >
                      <motion.div
                        className="text-6xl mb-4"
                        animate={{ rotate: 360 }}
                        transition={{ duration: 0.5, repeat: Infinity, ease: 'linear' }}
                      >
                        🎰
                      </motion.div>
                      <p className="text-lg text-purple-300">{funPhrase}</p>
                    </motion.div>
                  ) : result ? (
                    <motion.div
                      key="result"
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      className="w-full"
                    >
                      <Link
                        href={result.href}
                        onClick={() => setIsOpen(false)}
                        className="block group"
                      >
                        <div className="relative rounded-2xl overflow-hidden h-48">
                          <SafeImage
                            src={result.image}
                            alt={result.title}
                            title={result.title}
                            fill
                            sizes="(max-width: 448px) 100vw, 400px"
                            imageClassName="object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 to-transparent" />
                          <div className="absolute top-3 right-3 px-3 py-1 bg-yellow-500 text-black text-xs font-bold rounded-full uppercase">
                            {result.type}
                          </div>
                          <div className="absolute bottom-0 left-0 right-0 p-4">
                            <span className="text-sm text-purple-300 mb-1 block">{result.category}</span>
                            <h3 className="text-xl font-bold group-hover:text-yellow-500 transition-colors">
                              {result.title}
                            </h3>
                            <div className="flex items-center gap-4 mt-2 text-sm text-gray-300">
                              {result.venue && (
                                <span className="flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5" />
                                  {result.venue}
                                </span>
                              )}
                              {result.time && (
                                <span className="flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5" />
                                  {result.time}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </Link>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="empty"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="text-center text-gray-400"
                    >
                      <p className="text-6xl mb-4">🎰</p>
                      <p>Press the button to discover something amazing!</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-3 mt-6">
                <motion.button
                  onClick={spin}
                  disabled={isSpinning}
                  className="flex-1 bg-gradient-to-r from-purple-600 to-pink-600 text-white py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 hover:shadow-lg hover:shadow-purple-500/30 transition-all disabled:opacity-50"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  {isSpinning ? (
                    <>
                      <RefreshCw className="w-5 h-5 animate-spin" />
                      Spinning...
                    </>
                  ) : result ? (
                    <>
                      <RefreshCw className="w-5 h-5" />
                      Try Again
                    </>
                  ) : (
                    <>
                      <Shuffle className="w-5 h-5" />
                      Surprise Me!
                    </>
                  )}
                </motion.button>
              </div>

              <p className="text-center text-xs text-gray-500 mt-4">
                {getFilteredOptions().length} options available
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
