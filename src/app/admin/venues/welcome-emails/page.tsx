'use client';

/**
 * THE WELCOME EMAIL BACKFILL.
 *
 * Which venues have received their welcome email, and which have not.
 *
 * THERE IS NO "SEND TO ALL" HERE, AND THERE WILL NOT BE.
 *
 * A welcome email goes to a real business. Sending it to the wrong one, or
 * sending it twice, is worse than not sending it at all - so the only
 * action on this page is "send to THIS venue", and to do that you must
 * type the venue's exact address into the confirmation box first. The
 * server refuses anything that does not match exactly.
 *
 * Shareef decides who gets one and when.
 */

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle,
  XCircle,
  Mail,
  Send,
  Loader2,
  AlertCircle,
  Search,
  RefreshCw,
} from 'lucide-react';

type WelcomeStatus = 'sent' | 'failed' | 'not_sent';

interface VenueWelcome {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  status: string;
  welcomeStatus: WelcomeStatus;
  welcomeSentAt: string | null;
  welcomeError: string | null;
  welcomeTrigger: string | null;
  welcomeMessageId: string | null;
  canSend: boolean;
}

interface Summary {
  total: number;
  sent: number;
  failed: number;
  notSent: number;
  noEmailAddress: number;
}

export default function AdminVenueWelcomeEmailsPage() {
  const [venues, setVenues] = useState<VenueWelcome[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | WelcomeStatus>('all');

  // The venue being sent to, and the confirmation.
  const [target, setTarget] = useState<VenueWelcome | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ success: boolean; error?: string } | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setNeedsMigration(false);
    try {
      const response = await fetch('/api/admin/venues/welcome-email');
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Failed to load');
        if (data.needsMigration) setNeedsMigration(true);
        setVenues([]);
        return;
      }
      setVenues(data.venues || []);
      setSummary(data.summary || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const send = async () => {
    if (!target) return;
    setSending(true);
    setSendResult(null);
    try {
      const response = await fetch('/api/admin/venues/welcome-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: target.id,
          confirmRecipient: confirmation,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setSendResult({ success: false, error: data.error || 'Failed to send' });
        return;
      }
      setSendResult({ success: !!data.success, error: data.error });
      if (data.success) {
        setTarget(null);
        setConfirmation('');
        load();
      }
    } catch (e) {
      setSendResult({ success: false, error: e instanceof Error ? e.message : 'Failed to send' });
    } finally {
      setSending(false);
    }
  };

  const filtered = venues.filter((v) => {
    if (filter !== 'all' && v.welcomeStatus !== filter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      v.name.toLowerCase().includes(q) ||
      v.slug.toLowerCase().includes(q) ||
      (v.email || '').toLowerCase().includes(q)
    );
  });

  const confirmationMatches = target ? confirmation.trim() === (target.email || '').trim() : false;

  return (
    <div className="p-6">
      <div className="flex flex-col gap-4 mb-6">
        <Link
          href="/admin/venues"
          className="inline-flex items-center gap-2 text-gray-400 hover:text-white transition-colors w-fit"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Venues
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center gap-3">
              <Mail className="w-6 h-6 text-cyan-400" />
              Venue welcome emails
            </h1>
            <p className="text-gray-400 mt-1 max-w-3xl">
              Which venues have received their welcome email, and which have not. Send to one venue at a
              time - there is no bulk send here, and one is not needed: a welcome email is a one-to-one act,
              so you type the venue&apos;s exact address to confirm who it is going to.
            </p>
          </div>
          <button
            onClick={load}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 text-white border border-white/10 rounded-lg font-medium transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {needsMigration && (
        <div className="mb-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="text-amber-300 font-semibold">The email_log table does not exist yet.</p>
            <p className="text-gray-300 mt-1">
              Until it is created there is no record of which venues have been emailed, so this list cannot
              be shown. Run <code className="text-amber-200">docs/sql/2026-12-12-add-email-log-table.sql</code>{' '}
              and refresh.
            </p>
          </div>
        </div>
      )}

      {error && !needsMigration && (
        <div className="mb-6 rounded-xl border border-red-500/40 bg-red-500/10 p-4 flex items-start gap-3">
          <XCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <p className="text-sm text-red-300">{error}</p>
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
          {[
            { label: 'Venues', value: summary.total, cls: 'text-white' },
            { label: 'Welcome sent', value: summary.sent, cls: 'text-green-400' },
            { label: 'Failed', value: summary.failed, cls: 'text-red-400' },
            { label: 'Never sent', value: summary.notSent, cls: 'text-amber-400' },
            { label: 'No email address', value: summary.noEmailAddress, cls: 'text-gray-400' },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="text-xs text-gray-400 uppercase tracking-wide">{s.label}</p>
              <p className={`text-2xl font-bold mt-1 ${s.cls}`}>{s.value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-3 mb-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, slug or email"
            className="w-full pl-10 pr-4 py-2 bg-white/5 border border-white/10 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500"
          />
        </div>
        <div className="flex gap-2">
          {(['all', 'sent', 'failed', 'not_sent'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                filter === f
                  ? 'bg-cyan-500 text-white'
                  : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10'
              }`}
            >
              {f === 'all' ? 'All' : f === 'not_sent' ? 'Never sent' : f === 'sent' ? 'Sent' : 'Failed'}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-3 text-gray-400 py-10 justify-center">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading...
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 overflow-hidden">
          <table className="w-full">
            <thead className="bg-white/5 border-b border-white/10">
              <tr className="text-left text-xs text-gray-400 uppercase tracking-wide">
                <th className="px-4 py-3 font-medium">Venue</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Welcome email</th>
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((v) => (
                <tr key={v.id} className="border-b border-white/5 hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <Link href={`/admin/venues/${v.id}`} className="text-white hover:text-cyan-400 font-medium">
                      {v.name}
                    </Link>
                    <p className="text-xs text-gray-500">/{v.slug}</p>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-300">
                    {v.email || <span className="text-gray-500">none on file</span>}
                  </td>
                  <td className="px-4 py-3">
                    {v.welcomeStatus === 'sent' && (
                      <span className="inline-flex items-center gap-1.5 text-sm text-green-400">
                        <CheckCircle className="w-4 h-4" /> sent
                      </span>
                    )}
                    {v.welcomeStatus === 'failed' && (
                      <span className="inline-flex items-center gap-1.5 text-sm text-red-400" title={v.welcomeError || ''}>
                        <XCircle className="w-4 h-4" /> failed
                        {v.welcomeError && (
                          <span className="text-xs text-gray-500 truncate max-w-[220px]">{v.welcomeError}</span>
                        )}
                      </span>
                    )}
                    {v.welcomeStatus === 'not_sent' && (
                      <span className="inline-flex items-center gap-1.5 text-sm text-amber-400">
                        <AlertCircle className="w-4 h-4" /> never sent
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-400">
                    {v.welcomeSentAt ? (
                      <>
                        {new Date(v.welcomeSentAt).toLocaleString()}
                        {v.welcomeTrigger && (
                          <span className="ml-2 text-gray-600">({v.welcomeTrigger})</span>
                        )}
                      </>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {v.canSend ? (
                      <button
                        onClick={() => {
                          setTarget(v);
                          setConfirmation('');
                          setSendResult(null);
                        }}
                        className="inline-flex items-center gap-2 px-3 py-1.5 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 rounded-lg text-sm font-medium transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send
                      </button>
                    ) : (
                      <span className="text-xs text-gray-500">no address</span>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-gray-500 text-sm">
                    Nothing to show.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* THE CONFIRMATION. One venue, one address, typed by hand. */}
      {target && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-xl bg-slate-900 border border-white/10 p-6">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Send className="w-5 h-5 text-cyan-400" />
              Send the welcome email
            </h2>

            <p className="text-sm text-gray-400 mt-2">
              One email, to one venue. Type the address below to confirm where it is going.
            </p>

            <div className="mt-4 rounded-lg bg-white/5 border border-white/10 p-4">
              <p className="text-white font-medium">{target.name}</p>
              <p className="text-sm text-gray-300 mt-1">{target.email}</p>
            </div>

            <label className="block mt-4 text-sm text-gray-300" htmlFor="confirm-recipient">
              Type the address to confirm
            </label>
            <input
              id="confirm-recipient"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder={target.email || ''}
              autoComplete="off"
              className="w-full mt-2 px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-white placeholder-gray-600 focus:outline-none focus:border-cyan-500"
            />
            <p className="text-xs text-gray-500 mt-2">
              It must match exactly: <span className="text-gray-400">{target.email}</span>
            </p>

            {sendResult && (
              <div
                className={`mt-4 rounded-lg border p-3 text-sm flex items-start gap-2 ${
                  sendResult.success
                    ? 'border-green-500/40 bg-green-500/10 text-green-300'
                    : 'border-red-500/40 bg-red-500/10 text-red-300'
                }`}
              >
                {sendResult.success ? (
                  <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{sendResult.success ? 'The welcome email was sent.' : sendResult.error}</span>
              </div>
            )}

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setTarget(null);
                  setConfirmation('');
                  setSendResult(null);
                }}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 text-white border border-white/10 rounded-lg font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={send}
                disabled={sending || !confirmationMatches}
                className="inline-flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-600 text-white rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Send the welcome email
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
