import React from 'react';

export default function Header({ draftCount, onOpenDrafts, onReset, hasAnalysis, onOpenPlatform }) {
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-md bg-brand text-sm font-semibold text-white">
            B
          </span>
          <div>
            <h1 className="text-lg font-semibold leading-tight">BriefReady</h1>
            <p className="text-xs text-muted">Confirm scope in writing before you quote</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden rounded-full bg-ok-soft px-3 py-1 text-xs font-medium text-ok sm:inline">
            Quick Paste Mode · Drafts stay in browser
          </span>
          {onOpenPlatform && (
            <button type="button" onClick={onOpenPlatform} className="rounded-md bg-brand px-3 py-2 text-sm font-medium text-white hover:bg-brand-dark">
              Full Platform
            </button>
          )}
          {hasAnalysis && (
            <button type="button" onClick={onReset} className="rounded-md border border-line bg-white px-3 py-2 text-sm font-medium hover:bg-canvas">
              New message
            </button>
          )}
          <button type="button" onClick={onOpenDrafts} className="rounded-md border border-line bg-white px-3 py-2 text-sm font-medium hover:bg-canvas">
            Saved drafts{draftCount ? ` (${draftCount})` : ''}
          </button>
        </div>
      </div>
    </header>
  );
}
