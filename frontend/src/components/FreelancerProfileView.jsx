import React, { useEffect, useState } from 'react';
import { createReview, fetchFreelancerProfile, saveFreelancer, unsaveFreelancer, updateMe } from '../lib/platformApi.js';
import { formatShortDate } from '../lib/platformHelpers.js';
import { IconBookmark } from './Icons.jsx';
import { RatingSummary, StarPicker, StarRow } from './StarRating.jsx';

const AVAILABILITY = {
  available: { label: 'Available for work', tone: 'bg-ok text-ok-ink' },
  limited: { label: 'Limited availability', tone: 'bg-warn-soft text-warn' },
  booked: { label: 'Fully booked', tone: 'bg-brand-soft text-brand-ink' },
};

export default function FreelancerProfileView({ freelancerId, viewer, onUserUpdated, onHire }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reviewType, setReviewType] = useState('project');
  const [projectId, setProjectId] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchFreelancerProfile(freelancerId)
      .then((res) => {
        if (!cancelled) {
          setProfile(res);
          setDraft({
            headline: res.freelancer.headline || '',
            bio: res.freelancer.bio || '',
            skills: (res.freelancer.skills || []).join(', '),
            hourly_rate: res.freelancer.hourly_rate || '',
            portfolio_url: res.freelancer.portfolio_url || '',
            availability: res.freelancer.availability || 'available',
            company: res.freelancer.company || '',
          });
          const first = res.viewer?.reviewable_projects?.[0];
          if (first) setProjectId(first.id);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load profile.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [freelancerId]);

  async function toggleSave() {
    if (!profile) return;
    setBusy(true);
    setError('');
    try {
      const next = profile.viewer?.saved
        ? await unsaveFreelancer(freelancerId)
        : await saveFreelancer(freelancerId);
      setProfile(next);
    } catch (err) {
      setError(err.message || 'Could not update your shortlist.');
    } finally {
      setBusy(false);
    }
  }

  async function submitReview(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const next = await createReview({
        freelancer_id: freelancerId,
        review_type: reviewType,
        project_id: reviewType === 'project' ? projectId : undefined,
        rating,
        comment,
      });
      setProfile(next);
      setComment('');
    } catch (err) {
      setError(err.message || 'Could not publish the review.');
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const skills = draft.skills.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await updateMe({ ...draft, skills });
      if (res.user) onUserUpdated?.(res.user);
      const fresh = await fetchFreelancerProfile(freelancerId);
      setProfile(fresh);
    } catch (err) {
      setError(err.message || 'Could not save profile.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="text-sm text-muted">Loading profile…</p>;
  if (!profile) return <p className="text-sm text-bad">{error || 'Profile unavailable.'}</p>;

  const fl = profile.freelancer;
  const summary = profile.rating_summary;
  const viewerCtx = profile.viewer || {};
  const avail = AVAILABILITY[fl.availability] || AVAILABILITY.available;
  const projectReviews = (profile.reviews || []).filter((r) => r.review_type === 'project');
  const personReviews = (profile.reviews || []).filter((r) => r.review_type === 'freelancer');

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
        <div className="h-36 bg-gradient-to-r from-brand via-sky to-ok-soft" />
        <div className="px-5 pb-5">
          <div className="-mt-20 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <span className="grid h-16 w-16 place-items-center rounded-2xl border-4 border-white bg-ink text-xl font-bold text-white">
                {fl.name.slice(0, 1)}
              </span>
              <div>
                <h1 className="text-2xl font-bold tracking-tight">{fl.name}</h1>
                <p className="text-sm text-muted">{fl.headline || fl.company || 'Freelance collaborator'}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${avail.tone}`}>{avail.label}</span>
              {!viewerCtx.is_self && (
                <button
                  type="button"
                  onClick={toggleSave}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-canvas"
                >
                  <IconBookmark className="h-4 w-4" />
                  {viewerCtx.saved ? 'Saved' : 'Save to shortlist'}
                </button>
              )}
              {!viewerCtx.is_self && onHire && fl.availability !== 'booked' && (
                <button type="button" onClick={() => onHire(fl.id)} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-ink hover:bg-brand-dark">
                  Hire for a project
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
            <span className="inline-flex items-center gap-2 font-semibold">
              <StarRow value={summary.average} />
              {summary.total_count ? summary.average.toFixed(1) : 'New'}
              <span className="font-normal text-muted">({summary.total_count})</span>
            </span>
            {fl.hourly_rate && <span className="text-muted">{fl.hourly_rate}</span>}
            {fl.company && <span className="text-muted">{fl.company}</span>}
            <span className="text-muted">{profile.stats.completed_projects} completed · {profile.stats.active_projects} active</span>
          </div>

          {fl.bio && <p className="mt-4 max-w-3xl text-sm leading-relaxed text-ink">{fl.bio}</p>}

          {(fl.skills || []).length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {fl.skills.map((skill) => (
                <span key={skill} className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-ink">{skill}</span>
              ))}
            </div>
          )}
          {fl.portfolio_url && (
            <a href={fl.portfolio_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-brand-ink hover:underline">
              Portfolio
            </a>
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <section className="rounded-2xl border border-line bg-white p-5 shadow-card">
          <h2 className="text-base font-semibold">Ratings</h2>
          <div className="mt-4">
            <RatingSummary summary={summary} />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-canvas p-3">
              <p className="text-xs text-muted">Freelancer reviews</p>
              <p className="mt-1 text-lg font-bold">{summary.freelancer_count ? summary.freelancer_avg.toFixed(1) : '—'}</p>
              <p className="text-xs text-muted">{summary.freelancer_count} about the person</p>
            </div>
            <div className="rounded-xl bg-canvas p-3">
              <p className="text-xs text-muted">Project reviews</p>
              <p className="mt-1 text-lg font-bold">{summary.project_count ? summary.project_avg.toFixed(1) : '—'}</p>
              <p className="text-xs text-muted">{summary.project_count} about specific work</p>
            </div>
          </div>
        </section>

        {viewerCtx.is_self && draft ? (
          <form onSubmit={saveProfile} className="rounded-2xl border border-line bg-white p-5 shadow-card space-y-3">
            <h2 className="text-base font-semibold">Edit public profile</h2>
            <label className="block text-xs font-semibold text-muted">Headline
              <input value={draft.headline} onChange={(e) => setDraft({ ...draft, headline: e.target.value })} className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal" />
            </label>
            <label className="block text-xs font-semibold text-muted">Bio
              <textarea rows={4} value={draft.bio} onChange={(e) => setDraft({ ...draft, bio: e.target.value })} className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal" />
            </label>
            <label className="block text-xs font-semibold text-muted">Skills, comma separated
              <input value={draft.skills} onChange={(e) => setDraft({ ...draft, skills: e.target.value })} className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-muted">Rate
                <input value={draft.hourly_rate} onChange={(e) => setDraft({ ...draft, hourly_rate: e.target.value })} className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal" />
              </label>
              <label className="block text-xs font-semibold text-muted">Availability
                <select value={draft.availability} onChange={(e) => setDraft({ ...draft, availability: e.target.value })} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm font-normal">
                  <option value="available">Available for work</option>
                  <option value="limited">Limited availability</option>
                  <option value="booked">Fully booked</option>
                </select>
              </label>
            </div>
            <label className="block text-xs font-semibold text-muted">Portfolio URL
              <input value={draft.portfolio_url} onChange={(e) => setDraft({ ...draft, portfolio_url: e.target.value })} className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal" />
            </label>
            <button type="submit" disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-ink hover:bg-brand-dark disabled:opacity-50">
              Save profile
            </button>
          </form>
        ) : (
          <section className="rounded-2xl border border-line bg-white p-5 shadow-card">
            <h2 className="text-base font-semibold">Leave a review</h2>
            <p className="mt-1 text-xs text-muted">
              Stars are out of 5, with a written note. Review the freelancer overall, or review one project you worked on together. Each can be submitted once.
            </p>
            {viewerCtx.can_review_freelancer || (viewerCtx.reviewable_projects || []).length > 0 ? (
              <form onSubmit={submitReview} className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'project', label: 'This project' },
                    { id: 'freelancer', label: 'The freelancer' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setReviewType(opt.id)}
                      className={`rounded-lg border px-3 py-2 text-sm font-medium ${reviewType === opt.id ? 'border-brand bg-brand-soft text-brand-ink' : 'border-line hover:bg-canvas'}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {reviewType === 'project' && (
                  <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" required>
                    {(viewerCtx.reviewable_projects || []).map((p) => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </select>
                )}
                {reviewType === 'project' && (viewerCtx.reviewable_projects || []).length === 0 && (
                  <p className="text-xs text-muted">Project reviews open after work starts, and only for projects you have not reviewed yet.</p>
                )}
                <StarPicker value={rating} onChange={setRating} />
                <textarea
                  required
                  minLength={5}
                  rows={4}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="What should the next client know?"
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || (reviewType === 'project' && !projectId)}
                  className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-ink hover:bg-brand-dark disabled:opacity-50"
                >
                  Publish review
                </button>
              </form>
            ) : (
              <p className="mt-3 text-sm text-muted">
                {viewerCtx.already_reviewed_freelancer
                  ? 'You already left a freelancer review. Project reviews appear here once a shared project is in progress and still unreviewed.'
                  : 'Start a project with this freelancer before leaving a review. That keeps ratings tied to real work.'}
              </p>
            )}
          </section>
        )}
      </div>

      <ReviewList title="Project reviews" reviews={projectReviews} empty="No project-specific reviews yet." />
      <ReviewList title="Freelancer reviews" reviews={personReviews} empty="No overall freelancer reviews yet." />
      {error && <p role="alert" className="rounded-lg border border-bad/30 bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
    </div>
  );
}

function ReviewList({ title, reviews, empty }) {
  return (
    <section className="rounded-2xl border border-line bg-white p-5 shadow-card">
      <h2 className="text-base font-semibold">{title}</h2>
      {reviews.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {reviews.map((r) => (
            <li key={r.id} className="border-t border-line pt-4 first:border-0 first:pt-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{r.client_name}</p>
                  <p className="text-xs text-muted">
                    {r.client_company ? `${r.client_company} · ` : ''}
                    {r.review_type === 'project' && r.project_title ? r.project_title : 'Overall freelancer'}
                    {' · '}
                    {formatShortDate(r.created_at)}
                  </p>
                </div>
                <StarRow value={r.rating} />
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink">{r.comment}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
