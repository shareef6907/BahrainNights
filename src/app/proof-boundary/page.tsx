'use client';

import { useEffect, useState } from 'react';
import InternationalListErrorBoundary from '@/components/international/InternationalListErrorBoundary';

/**
 * A PROOF PAGE FOR THE ERROR BOUNDARY.
 *
 * It throws a real error INSIDE the boundary, so the boundary's
 * behaviour can be observed in a browser: does it catch it, does it
 * log it, does it report it, and does the page survive?
 *
 * THE THROW IS CLIENT-ONLY, ON PURPOSE.
 *
 * The point of this page is a CLIENT-SIDE exception, which is what the
 * crash on the iPhone was. If the throw happened during the server
 * render it would abort the whole build - which is a different
 * failure, and not the one being proven.
 *
 * So the list is only mounted after mount, on the client.
 *
 * THIS PAGE IS NOT LINKED FROM ANYWHERE AND IS NOT IN THE SITEMAP.
 */
export default function BoundaryProofPage() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 flex items-center justify-center p-8">
      <div className="max-w-2xl w-full">
        <h1 className="text-2xl font-bold text-white mb-4">
          The error boundary, proven
        </h1>
        <p className="text-gray-400 mb-6">
          The list below throws a real client-side error on every render.
          The boundary around it should catch it, log it, report it, and
          leave the rest of this page working.
        </p>

        <InternationalListErrorBoundary name="the boundary proof page">
          {mounted ? <ThrowingList /> : <div className="text-gray-500">Mounting…</div>}
        </InternationalListErrorBoundary>

        <div className="mt-8 pt-6 border-t border-white/10">
          <p className="text-sm text-green-400">
            THE REST OF THE PAGE IS STILL HERE - the boundary contained
            the error.
          </p>
        </div>
      </div>
    </main>
  );
}

/**
 * THE THROWING LIST.
 *
 * The throw is the exact shape of the class of bug the boundary is
 * for: a null read out of a nullable column, which is a TypeError in
 * Safari and often nothing visible in Chrome.
 */
function ThrowingList() {
  /*
   * The cast is deliberate: the point of this page is to reproduce a
   * runtime TypeError from a null column, which is exactly what the
   * real crash is. TypeScript would have caught it at compile time,
   * and the data comes from the database at runtime.
   */
  const rows = [{ category: null }] as unknown as { category: string }[];
  return (
    <div className="rounded-xl border border-white/10 p-4">
      {rows.map((row, i) => (
        <span key={i}>{row.category.toLowerCase()}</span>
      ))}
    </div>
  );
}
