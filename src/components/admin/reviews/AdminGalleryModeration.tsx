'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { GallerySubmissionItem, GallerySubmissionStatus } from '@/types/gallery';
import { toast } from 'sonner';

export function AdminGalleryModeration() {
  const [submissions, setSubmissions] = useState<GallerySubmissionItem[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [statusFilter, setStatusFilter] = useState<'all' | GallerySubmissionStatus>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);

  const loadSubmissions = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await fetch(`/api/admin/reviews/gallery?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load gallery submissions');
      }
      setSubmissions(json.data.submissions || []);
      setSummary(json.data.summary);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to load gallery');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  const handleModerate = async (id: string, action: 'approve' | 'reject') => {
    try {
      setActionId(id);
      const res = await fetch(`/api/admin/reviews/gallery/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Moderation failed');
      }
      toast.success(action === 'approve' ? 'Approved for gallery' : 'Rejected');
      loadSubmissions();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Moderation failed');
    } finally {
      setActionId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      setActionId(id);
      const res = await fetch(`/api/admin/reviews/gallery/${id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Delete failed');
      }
      toast.success('Submission deleted');
      loadSubmissions();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setActionId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total', value: summary.total, tone: 'text-slate-800' },
          { label: 'Pending', value: summary.pending, tone: 'text-amber-600' },
          { label: 'Approved', value: summary.approved, tone: 'text-emerald-600' },
          { label: 'Rejected', value: summary.rejected, tone: 'text-rose-600' },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {card.label}
            </div>
            <div className={`text-2xl font-bold font-heading mt-1 ${card.tone}`}>
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                statusFilter === st
                  ? 'bg-rose-50 text-rose-600'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <input
            type="text"
            placeholder="Search by name, caption, product..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 sm:w-64 px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-hidden focus:border-rose-400 bg-slate-50/50"
          />
          <Link
            href="/gallery"
            target="_blank"
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap"
          >
            View Gallery ↗
          </Link>
        </div>
      </div>

      {/* Submissions Grid */}
      {loading ? (
        <div className="p-12 text-center text-slate-400 bg-white rounded-2xl border border-slate-200/80">
          <div className="w-7 h-7 rounded-full border-2 border-slate-300 border-t-rose-500 animate-spin mx-auto mb-2" />
          <p className="text-xs font-semibold">Loading submissions...</p>
        </div>
      ) : submissions.length === 0 ? (
        <div className="p-12 text-center text-slate-400 bg-white rounded-2xl border border-slate-200/80">
          <span className="text-3xl block mb-2">🎨</span>
          <p className="text-xs font-semibold text-slate-600">No gallery submissions found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {submissions.map((item) => {
            const busy = actionId === item.id;
            const statusClass =
              item.status === 'approved'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : item.status === 'rejected'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200';

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-xs flex flex-col"
              >
                <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                  <img
                    src={item.imageUrl}
                    alt={item.caption || `Colored by ${item.firstName}`}
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${statusClass}`}
                  >
                    {item.status}
                  </span>
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-900/70 text-white">
                    {item.source === 'review' ? 'From Review' : 'Gallery Form'}
                  </span>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">{item.firstName}</span>
                      <span className="text-[11px] text-slate-400">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    {item.productName && (
                      <div className="text-[11px] text-rose-600 font-semibold">
                        {item.productName}
                      </div>
                    )}
                    {item.caption && (
                      <p className="text-slate-600 line-clamp-3">&ldquo;{item.caption}&rdquo;</p>
                    )}
                    <div className="text-[10px] text-emerald-700 font-semibold">
                      ✓ Permission granted
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                    {item.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleModerate(item.id, 'approve')}
                        className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                      >
                        Approve
                      </button>
                    )}
                    {item.status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleModerate(item.id, 'reject')}
                        className="flex-1 py-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                      >
                        Reject
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(item.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-red-100 text-red-600 hover:bg-red-50 font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
