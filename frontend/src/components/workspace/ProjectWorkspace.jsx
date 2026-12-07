import React, { useEffect, useRef, useState } from 'react';
import * as api from '../../lib/platformApi.js';
import { STATUS_META, computePhaseStep } from '../../lib/platformHelpers.js';
import { shouldApplyRemoteProject } from '../../lib/sync.js';
import {
  IconCheckCircle,
  IconEye,
  IconFileText,
  IconMessage,
  IconPackage,
  IconSparkles,
} from '../Icons.jsx';
import Phase3AnalyzerTab from './Phase3AnalyzerTab.jsx';
import Phase3BriefTab from './Phase3BriefTab.jsx';
import Phase4And5PlanTab from './Phase4And5PlanTab.jsx';
import Phase6PreviewTab from './Phase6PreviewTab.jsx';
import Phase7MessagesTab from './Phase7MessagesTab.jsx';
import Phase9DeliverablesTab from './Phase9DeliverablesTab.jsx';
import ScopeRiskAlerts from './ScopeRiskAlerts.jsx';
import ClientRequestEditor from './ClientRequestEditor.jsx';

const WORKFLOW_PHASES = [
  { step: 1, label: 'Request' },
  { step: 2, label: 'AI Analysis' },
  { step: 3, label: 'Brief & Sign-Off' },
  { step: 4, label: 'Execution & Progress' },
  { step: 5, label: 'Live Preview' },
  { step: 6, label: 'Delivery' },
];

export default function ProjectWorkspace({
  project,
  user,
  initialTab = 'analyzer',
  viewerLang,
  onChangeViewerLang,
  onProjectUpdated,
  onBack,
}) {
  const [tab, setTab] = useState(initialTab);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [syncLabel, setSyncLabel] = useState('Live sync on');
  const projectRef = useRef(project);
  const onUpdatedRef = useRef(onProjectUpdated);
  projectRef.current = project;
  onUpdatedRef.current = onProjectUpdated;

  useEffect(() => {
    let cancelled = false;
    async function pull() {
      const current = projectRef.current;
      try {
        const res = await api.fetchProjectDetail(current.id, viewerLang);
        if (cancelled || !res?.project) return;
        if (shouldApplyRemoteProject(current, res.project)) {
          onUpdatedRef.current(res.project);
          setSyncLabel('Synced just now');
        } else {
          setSyncLabel('In sync');
        }
      } catch {
        if (!cancelled) setSyncLabel('Sync paused');
      }
    }
    const timer = setInterval(pull, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [project.id, viewerLang]);

  const phaseStep = computePhaseStep(project);
  const st = STATUS_META[project.status] || { label: project.status, tone: 'bg-canvas text-ink' };

  async function run(fn) {
    setError('');
    setBusy(true);
    try {
      const res = await fn();
      if (res?.project) onProjectUpdated(res.project);
      return res;
    } catch (err) {
      setError(err.message || 'Operation failed.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  const tabs = [
    { id: 'analyzer', label: 'AI Analyzer & Q&A', icon: IconSparkles, badge: project.clarifications?.filter((q) => !q.answer?.trim()).length || null },
    { id: 'brief', label: 'Brief & Scope Guard', icon: IconFileText, badge: project.briefs?.length ? `v${project.briefs[0].version}` : null },
    { id: 'plan', label: 'Plan & Progress', icon: IconCheckCircle, badge: `${project.progress?.percent ?? 0}%` },
    { id: 'preview', label: 'Live Preview', icon: IconEye, badge: project.previews?.length ? `v${project.previews[0].version_number}` : null },
    { id: 'messages', label: 'Multilingual Chat', icon: IconMessage, badge: project.messages?.length || null },
    { id: 'deliverables', label: 'Deliverables', icon: IconPackage, badge: project.deliverables?.length || null },
  ];

  return (
    <div className="space-y-5">
      {/* Project Header & 6-Phase Stepper */}
      <div className="rounded-xl border border-line bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <button type="button" onClick={onBack} className="text-xs font-semibold text-brand hover:underline">
              ← Back to Dashboard
            </button>
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{project.title}</h1>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${st.tone}`}>{st.label}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              <span>Client: <strong className="text-ink">{project.client_name}</strong></span>
              <span>Freelancer: <strong className="text-ink">{project.freelancer_name || 'Pending'}</strong></span>
              {project.budget && <span>Budget: <strong className="text-ink">{project.budget}</strong></span>}
              {project.expected_deadline && <span>Target Deadline: <strong className="text-ink">{project.expected_deadline}</strong></span>}
              <span className="rounded-full bg-sky-soft px-2 py-0.5 font-medium text-sky-ink">{syncLabel}</span>
            </div>
          </div>

          {user.role === 'freelancer' && project.status === 'requested' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => run(() => api.acceptProject(project.id))}
                className="rounded-md bg-ok px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                Accept Request
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => run(() => api.declineProject(project.id))}
                className="rounded-md border border-bad/40 px-3 py-2 text-xs font-semibold text-bad hover:bg-bad-soft disabled:opacity-50"
              >
                Decline
              </button>
            </div>
          )}
        </div>

        {/* Reference links & attachments strip */}
        {((project.reference_links || []).length > 0 || (project.attachments || []).length > 0) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
            {(project.reference_links || []).map((link, i) => (
              <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="rounded bg-canvas px-2.5 py-1 text-brand hover:underline">
                Ref: {link}
              </a>
            ))}
            {(project.attachments || []).map((att, i) => (
              <span key={i} className="rounded bg-canvas px-2.5 py-1 text-muted">
                File: {att.name} ({att.size})
              </span>
            ))}
          </div>
        )}

        {/* 6-Phase End-to-End Stepper */}
        <ol className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-3 lg:grid-cols-6">
          {WORKFLOW_PHASES.map((ph) => {
            const done = phaseStep > ph.step || project.status === 'completed';
            const current = phaseStep === ph.step && project.status !== 'completed';
            return (
              <li
                key={ph.step}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                  done
                    ? 'border-ok/30 bg-ok-soft/50 text-ok'
                    : current
                    ? 'border-brand bg-brand-soft text-brand font-semibold'
                    : 'border-line bg-canvas/40 text-muted'
                }`}
              >
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                  done ? 'bg-ok text-white' : current ? 'bg-brand text-white' : 'bg-white border border-line text-muted'
                }`}>
                  {done ? '✓' : ph.step}
                </span>
                <span className="truncate">{ph.label}</span>
              </li>
            );
          })}
        </ol>
      </div>

      {user.role === 'client' && (
        <ClientRequestEditor
          project={project}
          busy={busy}
          onSave={(payload) => run(() => api.updateProjectRequest(project.id, payload))}
        />
      )}

      <ScopeRiskAlerts project={project} />

      {error && (
        <div role="alert" className="rounded-lg border border-bad/40 bg-bad-soft px-4 py-3 text-sm text-bad">
          {error}
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-line bg-white p-1.5 shadow-sm" role="tablist">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                active ? 'bg-brand text-white shadow-sm' : 'text-muted hover:bg-canvas hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
              {t.badge != null && (
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${active ? 'bg-white/20 text-white' : 'bg-canvas text-ink'}`}>
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Phase Content */}
      <div>
        {tab === 'analyzer' && (
          <Phase3AnalyzerTab
            project={project}
            user={user}
            busy={busy}
            onReanalyze={() => run(() => api.reanalyzeProject(project.id))}
            onSubmitAnswers={(answers) => run(async () => {
              const res = await api.answerClarifications(project.id, answers);
              setTab('brief');
              return res;
            })}
            onGenerateBrief={() => run(async () => {
              const res = await api.generateBrief(project.id);
              setTab('brief');
              return res;
            })}
          />
        )}

        {tab === 'brief' && (
          <Phase3BriefTab
            project={project}
            user={user}
            busy={busy}
            onGenerateBrief={() => run(() => api.generateBrief(project.id))}
            onUpdateBrief={(bid, sections) => run(() => api.updateBrief(project.id, bid, sections))}
            onApproveBrief={(bid) => run(() => api.approveBrief(project.id, bid))}
            onStartProject={() => run(async () => {
              const res = await api.startProject(project.id);
              setTab('plan');
              return res;
            })}
            onSubmitChange={(text) => run(() => api.submitChangeRequest(project.id, text))}
            onRespondChange={(cid, dec) => run(() => api.respondChangeRequest(project.id, cid, dec))}
          />
        )}

        {tab === 'plan' && (
          <Phase4And5PlanTab
            project={project}
            user={user}
            busy={busy}
            onStartProject={() => run(() => api.startProject(project.id))}
            onCreateMilestone={(data) => run(() => api.createMilestone(project.id, data))}
            onDeleteMilestone={(mid) => run(() => api.deleteMilestone(project.id, mid))}
            onCreateTask={(data) => run(() => api.createTask(project.id, data))}
            onUpdateTask={(tid, data) => run(() => api.updateTask(project.id, tid, data))}
            onDeleteTask={(tid) => run(() => api.deleteTask(project.id, tid))}
            onPublishUpdate={(summary) => run(() => api.publishProgressUpdate(project.id, summary))}
          />
        )}

        {tab === 'preview' && (
          <Phase6PreviewTab
            project={project}
            user={user}
            busy={busy}
            onPublishPreview={(data) => run(() => api.publishPreview(project.id, data))}
            onSubmitFeedback={(pid, data) => run(() => api.addPreviewFeedback(project.id, pid, data))}
          />
        )}

        {tab === 'messages' && (
          <Phase7MessagesTab
            project={project}
            user={user}
            viewerLang={viewerLang}
            busy={busy}
            onChangeViewerLang={onChangeViewerLang}
            onSendMessage={(text, lang) => run(() => api.sendMessage(project.id, text, lang))}
          />
        )}

        {tab === 'deliverables' && (
          <Phase9DeliverablesTab
            project={project}
            user={user}
            busy={busy}
            onSubmitDeliverable={(data) => run(() => api.submitDeliverable(project.id, data))}
            onReviewDeliverable={(did, dec, note) => run(() => api.reviewDeliverable(project.id, did, dec, note))}
          />
        )}
      </div>
    </div>
  );
}
