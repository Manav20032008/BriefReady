import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analyze, ApiError } from './lib/api.js';
import { buildBrief, setFieldValue, suggestTitle } from './lib/brief.js';
import { createStore, newId } from './lib/storage.js';
import * as api from './lib/platformApi.js';
import Header from './components/Header.jsx';
import PasteWorkspace from './components/PasteWorkspace.jsx';
import OriginalPane from './components/OriginalPane.jsx';
import AuditPanel from './components/AuditPanel.jsx';
import BriefEditor from './components/BriefEditor.jsx';
import QuestionsPanel from './components/QuestionsPanel.jsx';
import DraftsDrawer from './components/DraftsDrawer.jsx';
import AnswerPage from './components/AnswerPage.jsx';
import AuthGate from './components/AuthGate.jsx';
import AppShell from './components/AppShell.jsx';
import FreelancerDashboard from './components/FreelancerDashboard.jsx';
import ClientDashboard from './components/ClientDashboard.jsx';
import ProjectWorkspace from './components/workspace/ProjectWorkspace.jsx';
import SecuritySettings from './components/SecuritySettings.jsx';
import FreelancerProfileView from './components/FreelancerProfileView.jsx';
import TalentDirectory from './components/TalentDirectory.jsx';
import { Tabs } from './components/ui.jsx';

export default function App() {
  const [isAnswer, setIsAnswer] = useState(() => window.location.hash.startsWith('#/answer/'));
  const [quickPasteMode, setQuickPasteMode] = useState(false);

  useEffect(() => {
    const on = () => setIsAnswer(window.location.hash.startsWith('#/answer/'));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  if (isAnswer) return <AnswerPage />;
  if (quickPasteMode) return <QuickPasteWorkspace onOpenPlatform={() => setQuickPasteMode(false)} />;
  return <PlatformApp onOpenQuickPaste={() => setQuickPasteMode(true)} />;
}

function PlatformApp({ onOpenQuickPaste }) {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(() => !!api.getStoredToken());
  const [projects, setProjects] = useState([]);
  const [selectedProject, setSelectedProject] = useState(null);
  const [initialTab, setInitialTab] = useState('analyzer');
  const [activeNav, setActiveNav] = useState('dashboard');
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [viewerLang, setViewerLang] = useState('en');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [presetFreelancerId, setPresetFreelancerId] = useState('');
  const [profileId, setProfileId] = useState('');
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [prjRes, ntfRes] = await Promise.all([api.fetchProjects(), api.fetchNotifications()]);
      setProjects(prjRes.projects || []);
      setNotifications(ntfRes.notifications || []);
      setUnreadCount(ntfRes.unread_count || 0);
    } catch (err) {
      setError(err.message || 'Could not refresh workspace.');
    }
  }, []);

  useEffect(() => {
    if (!user?.id) return undefined;
    const timer = setInterval(() => {
      api.fetchNotifications()
        .then((ntfRes) => {
          setNotifications(ntfRes.notifications || []);
          setUnreadCount(ntfRes.unread_count || 0);
        })
        .catch(() => {});
    }, 12000);
    return () => clearInterval(timer);
  }, [user?.id]);

  useEffect(() => {
    const tok = api.getStoredToken();
    if (!tok) {
      setBooting(false);
      return;
    }
    api
      .fetchMe()
      .then((res) => {
        setUser(res.user);
        setViewerLang(res.user.preferred_lang || 'en');
        return loadWorkspaceData();
      })
      .catch(() => {
        api.setStoredToken('');
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, [loadWorkspaceData]);

  function handleAuthenticated(token, authedUser) {
    api.setStoredToken(token);
    setUser(authedUser);
    setViewerLang(authedUser.preferred_lang || 'en');
    setSelectedProject(null);
    setActiveNav('dashboard');
    loadWorkspaceData();
  }

  function handleLogout() {
    api.setStoredToken('');
    setUser(null);
    setProjects([]);
    setSelectedProject(null);
  }

  async function handleSwitchDemoRole() {
    const targetEmail = user?.role === 'freelancer' ? 'sarah@acmeretail.com' : 'aarav@briefready.dev';
    try {
      const res = await api.demoLogin(targetEmail);
      handleAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err.message || 'Could not switch role.');
    }
  }

  async function handleOpenProject(projectId, tab = 'analyzer', langOverride) {
    setError('');
    try {
      const res = await api.fetchProjectDetail(projectId, langOverride || viewerLang);
      setSelectedProject(res.project);
      setInitialTab(tab);
      setActiveNav('projects');
    } catch (err) {
      setError(err.message || 'Could not load project.');
    }
  }

  async function handleChangeLanguage(newLang) {
    setViewerLang(newLang);
    try {
      const res = await api.updateMe({ preferred_lang: newLang });
      if (res.user) setUser(res.user);
      if (selectedProject) {
        const prj = await api.fetchProjectDetail(selectedProject.id, newLang);
        setSelectedProject(prj.project);
      }
    } catch {
      // ignore non-critical
    }
  }

  async function handleAccept(projectId) {
    setBusyId(projectId);
    try {
      await api.acceptProject(projectId);
      await loadWorkspaceData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  }

  async function handleDecline(projectId) {
    setBusyId(projectId);
    try {
      await api.declineProject(projectId);
      await loadWorkspaceData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  }

  async function handleCreateProject(payload) {
    const res = await api.createProjectRequest(payload);
    await loadWorkspaceData();
    return res.project;
  }

  if (booting) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas text-sm text-muted">
        Loading BriefReady workspace...
      </div>
    );
  }

  if (!user) {
    return <AuthGate onAuthenticated={handleAuthenticated} onOpenQuickPaste={onOpenQuickPaste} />;
  }

  return (
    <AppShell
      user={user}
      notifications={notifications}
      unreadCount={unreadCount}
      onMarkAllRead={async () => {
        await api.markAllNotificationsRead();
        setUnreadCount(0);
        setNotifications((list) => list.map((n) => ({ ...n, read: true })));
      }}
      onChangeLanguage={handleChangeLanguage}
      onSwitchDemoRole={handleSwitchDemoRole}
      onLogout={handleLogout}
      activeNav={activeNav}
      onNavigate={(nav) => {
        setActiveNav(nav);
        setSelectedProject(null);
        if (nav === 'profile' && user.role === 'freelancer') setProfileId(user.id);
        if (nav === 'talent') setProfileId('');
        if (nav === 'dashboard' || nav === 'projects') loadWorkspaceData();
      }}
      onOpenNewRequest={() => {
        setSelectedProject(null);
        setProfileId('');
        setActiveNav('dashboard');
        setCreateModalOpen(true);
      }}
      onOpenQuickPaste={onOpenQuickPaste}
    >
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-bad/40 bg-bad-soft px-4 py-3 text-sm text-bad">
          {error}
        </div>
      )}

      {activeNav === 'security' && !selectedProject ? (
        <SecuritySettings user={user} onUserUpdated={setUser} />
      ) : activeNav === 'profile' && user.role === 'freelancer' && !selectedProject ? (
        <FreelancerProfileView freelancerId={user.id} viewer={user} onUserUpdated={setUser} />
      ) : activeNav === 'talent' && !selectedProject ? (
        profileId ? (
          <div className="space-y-4">
            <button type="button" onClick={() => setProfileId('')} className="text-sm font-medium text-brand">
              ← All freelancers
            </button>
            <FreelancerProfileView
              freelancerId={profileId}
              viewer={user}
              onHire={(id) => {
                setPresetFreelancerId(id);
                setProfileId('');
                setActiveNav('dashboard');
                setCreateModalOpen(true);
              }}
            />
          </div>
        ) : (
          <TalentDirectory onOpenProfile={(id) => setProfileId(id)} />
        )
      ) : selectedProject ? (
        <ProjectWorkspace
          key={selectedProject.id + '-' + initialTab}
          project={selectedProject}
          user={user}
          initialTab={initialTab}
          viewerLang={viewerLang}
          onChangeViewerLang={handleChangeLanguage}
          onProjectUpdated={(updated) => {
            setSelectedProject(updated);
            loadWorkspaceData();
          }}
          onBack={() => {
            setSelectedProject(null);
            setActiveNav('dashboard');
            loadWorkspaceData();
          }}
        />
      ) : user.role === 'freelancer' ? (
        <FreelancerDashboard
          user={user}
          projects={projects}
          busyId={busyId}
          onAcceptRequest={handleAccept}
          onDeclineRequest={handleDecline}
          onOpenProject={handleOpenProject}
        />
      ) : (
        <ClientDashboard
          user={user}
          projects={projects}
          createModalOpen={createModalOpen}
          setCreateModalOpen={setCreateModalOpen}
          presetFreelancerId={presetFreelancerId}
          onCreateProject={handleCreateProject}
          onOpenProject={handleOpenProject}
          onOpenTalent={() => {
            setSelectedProject(null);
            setProfileId('');
            setActiveNav('talent');
          }}
        />
      )}
    </AppShell>
  );
}

function QuickPasteWorkspace({ onOpenPlatform }) {
  const store = useMemo(() => createStore(), []);
  const [text, setText] = useState('');
  const [session, setSession] = useState(null);
  const [tab, setTab] = useState('audit');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [focusedId, setFocusedId] = useState(null);
  const [drafts, setDrafts] = useState(() => store.list());
  const [drawer, setDrawer] = useState(false);
  const abortRef = useRef(null);

  const refreshDrafts = useCallback(() => setDrafts(store.list()), [store]);

  async function runAnalysis() {
    setError('');
    setLoading(true);
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    try {
      const analysis = await analyze(text, { signal: abortRef.current.signal });
      setSession({ id: newId(), text: text.trim(), analysis, brief: buildBrief(analysis), title: suggestTitle(analysis, text) });
      setTab('audit');
      setFocusedId(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!session) return undefined;
    const t = setTimeout(() => {
      store.save({ id: session.id, title: session.title, text: session.text, analysis: session.analysis, brief: session.brief });
      refreshDrafts();
    }, 400);
    return () => clearTimeout(t);
  }, [session, store, refreshDrafts]);

  useEffect(() => {
    if (!focusedId) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    for (const prefix of ['mark-', 'row-']) {
      document.getElementById(prefix + focusedId)?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [focusedId]);

  function openDraft(d) {
    setSession({ id: d.id, text: d.text, analysis: d.analysis, brief: d.brief, title: d.title });
    setText(d.text);
    setTab('audit');
    setFocusedId(null);
    setDrawer(false);
  }

  const patch = (p) => setSession((s) => ({ ...s, ...p }));
  const onField = (id, value) => setSession((s) => ({ ...s, brief: setFieldValue(s.brief, id, value) }));

  function reset() {
    abortRef.current?.abort();
    setSession(null);
    setText('');
    setError('');
    setFocusedId(null);
  }

  const a = session?.analysis;
  const tabs = a
    ? [
        { id: 'audit', label: 'Audit', count: a.confirmed.length + a.unclear.length + a.dimensions.filter((d) => d.status !== 'covered').length },
        { id: 'brief', label: 'Brief' },
        { id: 'questions', label: 'Questions', count: a.questions.length },
      ]
    : [];

  return (
    <div className="min-h-screen">
      <Header
        draftCount={drafts.length}
        onOpenDrafts={() => setDrawer(true)}
        onReset={reset}
        hasAnalysis={!!session}
        onOpenPlatform={onOpenPlatform}
      />

      <main className="mx-auto max-w-7xl px-4 py-8">
        {!session ? (
          <PasteWorkspace text={text} onText={setText} onAnalyze={runAnalysis} loading={loading} error={error} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="lg:sticky lg:top-4 lg:self-start">
              <OriginalPane text={session.text} analysis={a} focusedId={focusedId} onFocus={setFocusedId} />
            </div>
            <div className="rounded-lg border border-line bg-white px-5">
              <Tabs tabs={tabs} active={tab} onChange={setTab} />
              <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
                {tab === 'audit' && <AuditPanel analysis={a} focusedId={focusedId} onFocus={setFocusedId} />}
                {tab === 'brief' && <BriefEditor brief={session.brief} title={session.title} onTitle={(title) => patch({ title })} onField={onField} />}
                {tab === 'questions' && <QuestionsPanel questions={a.questions} analysis={a} title={session.title} brief={session.brief} onBrief={(brief) => patch({ brief })} />}
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs text-muted">
        AI classifications need your review before you copy or send anything.
      </footer>

      <DraftsDrawer
        open={drawer}
        drafts={drafts}
        onOpenDraft={openDraft}
        onDelete={(id) => {
          store.remove(id);
          refreshDrafts();
        }}
        onClear={() => {
          store.clear();
          refreshDrafts();
        }}
        onClose={() => setDrawer(false)}
      />
    </div>
  );
}
