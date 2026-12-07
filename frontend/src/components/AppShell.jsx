import React, { useEffect, useRef, useState } from 'react';
import { LANGUAGE_OPTIONS, formatShortDate } from '../lib/platformHelpers.js';
import {
  IconBell,
  IconDashboard,
  IconFolder,
  IconGlobe,
  IconLogOut,
  IconPlus,
  IconShield,
  IconSparkles,
  IconUser,
  IconUsers,
} from './Icons.jsx';

function DarkLanguageSelect({ id, value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const selected = options.find((opt) => opt.code === value) || options[0];

  return (
    <div ref={wrapRef} className="relative mt-1">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between rounded-md border border-white/15 bg-[#252A4A] px-2.5 py-1.5 text-left text-xs font-medium text-white transition hover:border-white/30 hover:bg-[#2E345B]"
      >
        <span className="truncate">{selected ? selected.name : value}</span>
        <span className="ml-2 text-[10px] text-white/70">{open ? '▴' : '▾'}</span>
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute bottom-full left-0 z-30 mb-1 max-h-48 w-full overflow-y-auto rounded-md border border-white/15 bg-[#181B32] py-1 text-xs text-white shadow-xl"
        >
          {options.map((opt) => {
            const isSelected = opt.code === value;
            return (
              <li key={opt.code} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt.code);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between px-2.5 py-1.5 text-left transition ${
                    isSelected
                      ? 'bg-brand font-semibold text-ink'
                      : 'text-white/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="truncate">{opt.name}</span>
                  {isSelected && <span className="text-[11px]">✓</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function AppShell({
  user,
  notifications = [],
  unreadCount = 0,
  onMarkAllRead,
  onChangeLanguage,
  onSwitchDemoRole,
  onLogout,
  activeNav,
  onNavigate,
  onOpenNewRequest,
  onOpenQuickPaste,
  children,
}) {
  const [notifOpen, setNotifOpen] = useState(false);

  const navItems =
    user.role === 'freelancer'
      ? [
          { id: 'dashboard', label: 'Dashboard', icon: IconDashboard },
          { id: 'projects', label: 'All Projects', icon: IconFolder },
          { id: 'profile', label: 'My Profile', icon: IconUser },
          { id: 'security', label: 'Security', icon: IconShield },
        ]
      : [
          { id: 'dashboard', label: 'Client Portal', icon: IconDashboard },
          { id: 'projects', label: 'My Projects', icon: IconFolder },
          { id: 'talent', label: 'Find Talent', icon: IconUsers },
          { id: 'security', label: 'Security', icon: IconShield },
        ];

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Dark Navy Sidebar (AppDeck / Eyris style) */}
      <aside className="hidden w-64 shrink-0 flex-col bg-ink text-white/80 md:flex">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <span className="grid h-8 w-8 place-items-center rounded-md bg-brand text-sm font-bold text-ink">B</span>
          <div>
            <p className="text-base font-semibold leading-tight text-white">BriefReady</p>
            <p className="text-[11px] text-white/60">
              {user.role === 'freelancer' ? 'Freelancer Studio' : 'Client Portal'}
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active ? 'bg-brand font-semibold text-ink shadow-sm' : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}

          {user.role === 'client' && onOpenNewRequest && (
            <button
              type="button"
              onClick={onOpenNewRequest}
              className="mt-2 flex w-full items-center gap-3 rounded-lg border border-brand/40 bg-brand/20 px-3 py-2.5 text-sm font-medium text-white hover:bg-brand/30"
            >
              <IconPlus className="h-4 w-4" />
              Create Project
            </button>
          )}

          <button
            type="button"
            onClick={onOpenQuickPaste}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-white/75 hover:bg-white/10 hover:text-white"
          >
            <IconSparkles className="h-4 w-4" />
            Quick Paste Analyzer
          </button>
        </nav>

        <div className="border-t border-white/10 p-4 space-y-3">
          <div>
            <label htmlFor="sidebar-lang" className="flex items-center gap-1.5 text-[11px] font-medium text-white/50">
              <IconGlobe className="h-3.5 w-3.5" />
              Preferred Language
            </label>
            <DarkLanguageSelect
              id="sidebar-lang"
              value={user.preferred_lang}
              options={LANGUAGE_OPTIONS}
              onChange={onChangeLanguage}
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-white/10 p-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{user.name}</p>
              <p className="truncate text-[11px] capitalize text-white/50">
                {user.role}{user.company ? ` · ${user.company}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="rounded-md p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
            >
              <IconLogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white/90 px-4 py-3 shadow-card backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="text-sm font-semibold text-ink hover:text-brand md:hidden"
            >
              BriefReady
            </button>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${user.role === 'freelancer' ? 'bg-brand-soft text-brand-ink' : 'bg-ok text-ok-ink'}`}>
              {user.role} view
            </span>
            {user.totp_enabled && (
              <span className="hidden rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-semibold text-ok-ink sm:inline">
                2FA On
              </span>
            )}
            <span className="hidden text-xs text-muted sm:inline">
              Signed in as <strong className="text-ink">{user.name}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onSwitchDemoRole && (
              <button
                type="button"
                onClick={onSwitchDemoRole}
                className="rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-brand-soft"
              >
                Switch to {user.role === 'freelancer' ? 'Client (Sarah)' : 'Freelancer (Aarav)'}
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative rounded-md border border-line bg-white p-2 text-ink hover:bg-canvas"
              >
                <IconBell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-bad px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-line bg-white p-3 shadow-xl z-30">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">Notifications</p>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => { onMarkAllRead(); }}
                        className="text-xs font-medium text-brand-ink hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <li className="py-4 text-center text-xs text-muted">No notifications yet.</li>
                    ) : (
                      notifications.map((n) => (
                        <li
                          key={n.id}
                          className={`rounded-lg p-2.5 text-xs ${n.read ? 'bg-canvas/40' : 'border border-brand/20 bg-brand-soft/40'}`}
                        >
                          <p className="font-semibold text-ink">{n.title}</p>
                          <p className="mt-0.5 text-muted">{n.body}</p>
                          <p className="mt-1 text-[10px] text-muted">{formatShortDate(n.created_at)}</p>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}