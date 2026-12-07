import React, { useEffect, useMemo, useState } from 'react';
import { fetchFreelancers, fetchSavedFreelancers } from '../lib/platformApi.js';
import { StarRow } from './StarRating.jsx';

const AVAILABILITY = {
  available: 'Available',
  limited: 'Limited',
  booked: 'Booked',
};

export default function TalentDirectory({ onOpenProfile }) {
  const [people, setPeople] = useState([]);
  const [savedOnly, setSavedOnly] = useState(false);
  const [sort, setSort] = useState('rating');
  const [error, setError] = useState('');

  useEffect(() => {
    const load = savedOnly ? fetchSavedFreelancers : fetchFreelancers;
    load()
      .then((res) => setPeople(res.freelancers || []))
      .catch((err) => setError(err.message || 'Could not load freelancers.'));
  }, [savedOnly]);

  const visible = useMemo(() => {
    const list = [...people];
    list.sort((a, b) => {
      const ar = a.rating_summary?.average || 0;
      const br = b.rating_summary?.average || 0;
      if (sort === 'rating') return br - ar;
      return (b.rating_summary?.total_count || 0) - (a.rating_summary?.total_count || 0);
    });
    return list;
  }, [people, sort]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-ink">Talent</p>
          <h1 className="text-2xl font-bold tracking-tight">Find a freelancer</h1>
          <p className="mt-1 text-sm text-muted">Compare star ratings, save people to a shortlist, then hire them into a new project.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSavedOnly(false)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${!savedOnly ? 'border-brand bg-brand text-ink' : 'border-line bg-white text-muted hover:text-ink'}`}
          >
            Everyone
          </button>
          <button
            type="button"
            onClick={() => setSavedOnly(true)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${savedOnly ? 'border-brand bg-brand text-ink' : 'border-line bg-white text-muted hover:text-ink'}`}
          >
            Shortlist
          </button>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium">
            <option value="rating">Highest rated</option>
            <option value="count">Most reviewed</option>
          </select>
        </div>
      </div>

      {error && <p className="text-sm text-bad">{error}</p>}

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-white p-8 text-sm text-muted">
          {savedOnly ? 'Your shortlist is empty. Open a profile and save it.' : 'No freelancers yet.'}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((f) => {
            const summary = f.rating_summary || {};
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onOpenProfile(f.id)}
                className="rounded-2xl border border-line bg-white p-5 text-left shadow-card transition hover:-translate-y-0.5 hover:border-brand"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-semibold">{f.name}</p>
                    <p className="text-sm text-muted">{f.headline || f.company || 'Freelancer'}</p>
                  </div>
                  <span className="rounded-full bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink">
                    {AVAILABILITY[f.availability] || 'Available'}
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-2 text-sm">
                  <StarRow value={summary.average || 0} />
                  <span className="font-semibold">{summary.total_count ? summary.average.toFixed(1) : 'New'}</span>
                  <span className="text-muted">({summary.total_count || 0})</span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-muted">{f.bio || 'Open the profile for reviews and past projects.'}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(f.skills || []).slice(0, 4).map((skill) => (
                    <span key={skill} className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-ink">{skill}</span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
