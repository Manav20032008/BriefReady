import React, { useEffect, useState } from 'react';
import { formatShortDate } from '../../lib/platformHelpers.js';
import { IconCheckCircle, IconEye, IconMonitor, IconPhone, IconPlus, IconTablet } from '../Icons.jsx';

const VIEWPORTS = [
  { id: 'desktop', label: 'Desktop', width: '100%', icon: IconMonitor },
  { id: 'tablet', label: 'Tablet', width: '768px', icon: IconTablet },
  { id: 'mobile', label: 'Mobile', width: '380px', icon: IconPhone },
];

const PREVIEW_STATUS_BADGE = {
  pending_review: 'bg-warn-soft text-warn',
  changes_requested: 'bg-bad-soft text-bad',
  approved: 'bg-ok-soft text-ok',
};

function BuiltinDemoSite({ url, versionNumber, viewport }) {
  const isV2 = url.includes('v2') || versionNumber >= 2;
  const [cartCount, setCartCount] = useState(2);
  const [activeFilter, setActiveFilter] = useState('All');
  const compact = viewport === 'mobile';

  return (
    <div className="min-h-[420px] bg-slate-50 text-ink">
      {/* Top Navbar */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F172A] px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded bg-brand text-xs font-bold">N</span>
          <span className="font-semibold tracking-tight">NovaShop</span>
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">Live v{versionNumber}</span>
        </div>
        {!compact && (
          <div className="flex gap-4 text-xs text-slate-300">
            <span>Home</span>
            <span className="font-semibold text-white">Shop</span>
            <span>Orders</span>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCartCount((c) => c + 1)}
          className="rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white"
        >
          Cart ({cartCount})
        </button>
      </div>

      {/* Hero */}
      <div className="bg-gradient-to-r from-[#1E3A8A] to-[#2B4FA8] px-5 py-6 text-white">
        <p className="text-[11px] uppercase tracking-wider text-blue-200">Interactive Staging Build</p>
        <h4 className="mt-1 text-xl font-bold">Everyday Essentials, Delivered Fast</h4>
        <p className="mt-1 text-xs text-blue-100">
          {isV2 ? 'v2 includes enlarged mobile filter pills & live order-tracking stepper.' : 'v1 initial storefront & product catalogue layout.'}
        </p>
      </div>

      {/* Filters */}
      <div className="px-4 pt-4 flex flex-wrap gap-2">
        {['All', 'Electronics', 'Apparel', 'Home'].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setActiveFilter(f)}
            className={`rounded-full border px-3 ${isV2 ? 'py-1.5 text-xs' : 'py-0.5 text-[11px]'} font-medium ${
              activeFilter === f ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Product Grid */}
      <div className={`grid gap-3 p-4 ${compact ? 'grid-cols-1' : 'grid-cols-3'}`}>
        {[
          { name: 'Minimal Desk Lamp', cat: 'Home', price: '$49' },
          { name: 'Studio Headphones', cat: 'Electronics', price: '$129' },
          { name: 'Organic Cotton Tee', cat: 'Apparel', price: '$32' },
        ]
          .filter((p) => activeFilter === 'All' || p.cat === activeFilter)
          .map((item) => (
            <div key={item.name} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
              <div className="h-20 rounded bg-gradient-to-br from-slate-100 to-slate-200" />
              <p className="mt-2 text-xs font-semibold">{item.name}</p>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-xs font-bold text-brand">{item.price}</span>
                <button
                  type="button"
                  onClick={() => setCartCount((c) => c + 1)}
                  className="rounded bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white"
                >
                  + Add
                </button>
              </div>
            </div>
          ))}
      </div>

      {/* v2 Order Tracking Stepper */}
      {isV2 && (
        <div className="mx-4 mb-4 rounded-lg border border-ok/30 bg-white p-3">
          <p className="text-xs font-bold text-ok">Live Order Tracker (#ORD-4821)</p>
          <div className="mt-2 flex items-center justify-between text-[11px] font-medium">
            <span className="text-ok">✓ Placed</span>
            <span className="h-0.5 flex-1 mx-1 bg-ok" />
            <span className="text-ok">✓ Packed</span>
            <span className="h-0.5 flex-1 mx-1 bg-brand" />
            <span className="text-brand font-bold">● Out for Delivery</span>
            <span className="h-0.5 flex-1 mx-1 bg-slate-200" />
            <span className="text-slate-400">Delivered</span>
          </div>
        </div>
      )}
    </div>
  );
}

function PreviewCanvas({ preview, viewport }) {
  if (!preview) return null;
  const isDemo = (preview.preview_url || '').startsWith('demo://');
  if (isDemo) {
    return <BuiltinDemoSite url={preview.preview_url} versionNumber={preview.version_number} viewport={viewport} />;
  }
  if (preview.screenshot_url) {
    return <img src={preview.screenshot_url} alt={preview.title} className="w-full object-cover" />;
  }
  return (
    <div className="flex flex-col">
      <iframe
        title={preview.title}
        src={preview.preview_url}
        className="h-[460px] w-full border-0 bg-white"
        sandbox="allow-scripts allow-same-origin allow-forms"
      />
      <div className="border-t border-line bg-canvas/60 px-3 py-2 text-xs text-muted flex items-center justify-between">
        <span>External staging URL: {preview.preview_url}</span>
        <a href={preview.preview_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand hover:underline">
          Open in New Tab ↗
        </a>
      </div>
    </div>
  );
}

export default function Phase6PreviewTab({
  project,
  user,
  onPublishPreview,
  onSubmitFeedback,
  busy,
}) {
  const previews = project.previews || [];
  const [selectedId, setSelectedId] = useState(previews[0]?.id || '');
  const [compareMode, setCompareMode] = useState(false);
  const [viewport, setViewport] = useState('desktop');
  const [showPublish, setShowPublish] = useState(false);

  // Publish form
  const [pubTitle, setPubTitle] = useState('');
  const [pubUrl, setPubUrl] = useState('demo://novashop-v2');
  const [pubNotes, setPubNotes] = useState('');

  // Feedback form
  const [sectionLabel, setSectionLabel] = useState('Hero & Navigation');
  const [comment, setComment] = useState('');
  const [decision, setDecision] = useState('comment');

  useEffect(() => {
    if (previews.length && !previews.some((p) => p.id === selectedId)) {
      setSelectedId(previews[0].id);
    } else if (previews.length && !selectedId) {
      setSelectedId(previews[0].id);
    }
  }, [previews, selectedId]);

  const activePreview = previews.find((p) => p.id === selectedId) || previews[0] || null;
  const previousPreview = previews.length > 1 ? previews.find((p) => p.id !== activePreview?.id) || previews[1] : null;
  const vpSpec = VIEWPORTS.find((v) => v.id === viewport) || VIEWPORTS[0];

  async function handlePublish(e) {
    e.preventDefault();
    if (!pubTitle.trim() || !pubUrl.trim()) return;
    await onPublishPreview({ title: pubTitle.trim(), preview_url: pubUrl.trim(), notes: pubNotes.trim() });
    setPubTitle('');
    setPubNotes('');
    setShowPublish(false);
  }

  async function handleFeedback(e) {
    e.preventDefault();
    if (!activePreview || !comment.trim()) return;
    await onSubmitFeedback(activePreview.id, {
      section_label: sectionLabel,
      viewport,
      comment: comment.trim(),
      decision,
    });
    setComment('');
  }

  return (
    <div className="space-y-5">
      {/* Duda-inspired Preview Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <IconEye className="h-4 w-4 text-brand" />
            <span className="text-sm font-bold">Live Preview</span>
          </div>

          {previews.length > 0 && (
            <select
              aria-label="Preview version"
              value={activePreview?.id || ''}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-md border border-line bg-white px-2.5 py-1.5 text-xs font-semibold"
            >
              {previews.map((p) => (
                <option key={p.id} value={p.id}>
                  v{p.version_number} — {p.title} ({p.status.replace('_', ' ')})
                </option>
              ))}
            </select>
          )}

          {previews.length > 1 && (
            <button
              type="button"
              onClick={() => setCompareMode((c) => !c)}
              className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${compareMode ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-white hover:bg-canvas'}`}
            >
              {compareMode ? 'Exit Compare' : 'Compare Previous vs Latest'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5" role="group" aria-label="Viewport size">
            {VIEWPORTS.map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewport(v.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${viewport === v.id ? 'bg-white text-brand shadow-sm' : 'text-muted hover:text-ink'}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {v.label}
                </button>
              );
            })}
          </div>

          {user.role === 'freelancer' && (
            <button
              type="button"
              onClick={() => setShowPublish((s) => !s)}
              className="inline-flex items-center gap-1 rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
            >
              <IconPlus className="h-3.5 w-3.5" />
              Publish New Version
            </button>
          )}
        </div>
      </div>

      {/* Publish Preview Form */}
      {showPublish && user.role === 'freelancer' && (
        <form onSubmit={handlePublish} className="rounded-xl border border-brand/30 bg-white p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold">Publish Live Staging Preview</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-muted">Version Title</label>
              <input
                required
                value={pubTitle}
                onChange={(e) => setPubTitle(e.target.value)}
                placeholder="e.g., Responsive Checkout & Order Tracker"
                className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted">Deployed Preview URL (or demo://novashop-v2)</label>
              <input
                required
                value={pubUrl}
                onChange={(e) => setPubUrl(e.target.value)}
                placeholder="https://staging.myproject.vercel.app"
                className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-muted">Release Notes</label>
            <input
              value={pubNotes}
              onChange={(e) => setPubNotes(e.target.value)}
              placeholder="What changed in this preview build..."
              className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowPublish(false)} className="rounded-md border border-line px-3 py-1.5 text-xs font-medium">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white">
              Publish Preview
            </button>
          </div>
        </form>
      )}

      {!activePreview ? (
        <div className="rounded-xl border border-dashed border-line bg-white p-10 text-center text-sm text-muted">
          No preview versions published yet. Freelancer can submit a deployed staging URL or demo preview above.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          {/* Preview Viewport Area */}
          <div className="space-y-3">
            {compareMode && previousPreview ? (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
                  <div className="border-b border-line bg-canvas px-3 py-2 text-xs font-semibold">
                    Previous: v{previousPreview.version_number} — {previousPreview.title}
                  </div>
                  <PreviewCanvas preview={previousPreview} viewport="mobile" />
                </div>
                <div className="overflow-hidden rounded-xl border-2 border-brand bg-white shadow-sm">
                  <div className="border-b border-line bg-brand-soft px-3 py-2 text-xs font-semibold text-brand">
                    Selected: v{activePreview.version_number} — {activePreview.title}
                  </div>
                  <PreviewCanvas preview={activePreview} viewport="mobile" />
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-line bg-slate-200/70 p-4 flex justify-center overflow-x-auto">
                <div
                  className="overflow-hidden rounded-xl border border-line bg-white shadow-lg transition-all"
                  style={{ width: vpSpec.width, maxWidth: '100%' }}
                >
                  <div className="flex items-center justify-between border-b border-line bg-canvas px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold">v{activePreview.version_number} · {activePreview.title}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${PREVIEW_STATUS_BADGE[activePreview.status]}`}>
                        {activePreview.status.replace('_', ' ')}
                      </span>
                    </div>
                    <span className="text-[11px] text-muted">{vpSpec.label}</span>
                  </div>
                  <PreviewCanvas preview={activePreview} viewport={viewport} />
                </div>
              </div>
            )}

            {activePreview.notes && (
              <div className="rounded-lg border border-line bg-white px-4 py-2.5 text-xs text-muted">
                <strong className="text-ink">Release Notes:</strong> {activePreview.notes} · Published {formatShortDate(activePreview.created_at)}
              </div>
            )}
          </div>

          {/* Section Feedback & Client Approval Sidebar */}
          <aside className="space-y-4">
            <form onSubmit={handleFeedback} className="rounded-xl border border-line bg-white p-4 shadow-sm space-y-3">
              <h3 className="text-sm font-bold">Section Feedback & Approval</h3>
              <div>
                <label className="block text-xs font-medium text-muted">Target Section</label>
                <select
                  value={sectionLabel}
                  onChange={(e) => setSectionLabel(e.target.value)}
                  className="mt-1 w-full rounded-md border border-line bg-white px-2.5 py-1.5 text-xs"
                >
                  <option>Hero & Navigation</option>
                  <option>Product Grid & Filters</option>
                  <option>Shopping Cart</option>
                  <option>Checkout & Order Stepper</option>
                  <option>Mobile Layout</option>
                  <option>General</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-muted">Feedback Comment</label>
                <textarea
                  rows={3}
                  required
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Write feedback on this section..."
                  className="mt-1 w-full rounded-md border border-line p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted">Review Action</label>
                <div className="mt-1 grid grid-cols-3 gap-1.5 text-[11px]">
                  {[
                    { id: 'comment', label: 'Comment' },
                    { id: 'request_changes', label: 'Request Fix' },
                    { id: 'approve', label: 'Approve v' + activePreview.version_number },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDecision(opt.id)}
                      className={`rounded-md border px-2 py-1.5 font-semibold ${
                        decision === opt.id ? 'border-brand bg-brand text-white' : 'border-line bg-white text-ink hover:bg-canvas'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                disabled={busy || !comment.trim()}
                className="w-full rounded-md bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                Submit Review
              </button>
            </form>

            <div className="rounded-xl border border-line bg-white p-4 shadow-sm">
              <h3 className="text-sm font-bold">Feedback History ({activePreview.feedback?.length || 0})</h3>
              <ul className="mt-3 space-y-2.5 max-h-80 overflow-y-auto">
                {(activePreview.feedback || []).map((fb) => (
                  <li key={fb.id} className="rounded-lg border border-line bg-canvas/40 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{fb.author_name}</span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        fb.decision === 'approve' ? 'bg-ok-soft text-ok' :
                        fb.decision === 'request_changes' ? 'bg-bad-soft text-bad' : 'bg-brand-soft text-brand'
                      }`}>
                        {fb.decision.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-medium text-brand">
                      {fb.section_label} · {fb.viewport}
                    </p>
                    <p className="mt-1 text-ink">{fb.comment}</p>
                    <p className="mt-1 text-[10px] text-muted">{formatShortDate(fb.created_at)}</p>
                  </li>
                ))}
                {(!activePreview.feedback || activePreview.feedback.length === 0) && (
                  <li className="text-xs text-muted">No comments on this preview version yet.</li>
                )}
              </ul>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
