/** Pure helpers for BriefReady's multi-phase project workflow. */

export const LANGUAGE_OPTIONS = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'Hindi (हिन्दी)' },
  { code: 'es', name: 'Spanish (Español)' },
  { code: 'fr', name: 'French (Français)' },
  { code: 'de', name: 'German (Deutsch)' },
  { code: 'gu', name: 'Gujarati (ગુજરાતી)' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ar', name: 'Arabic' },
  { code: 'ja', name: 'Japanese' },
];

export const LANG_NAME = Object.fromEntries(LANGUAGE_OPTIONS.map((l) => [l.code, l.name]));

export const STATUS_META = {
  requested: { label: 'New Request', tone: 'bg-warn-soft text-warn border-warn/30' },
  clarification: { label: 'Clarification', tone: 'bg-brand-soft text-brand border-brand/30' },
  brief_review: { label: 'Brief Review', tone: 'bg-brand-soft text-brand border-brand/30' },
  active: { label: 'In Progress', tone: 'bg-ok-soft text-ok border-ok/30' },
  completed: { label: 'Completed', tone: 'bg-ok text-white border-ok' },
  declined: { label: 'Declined', tone: 'bg-bad-soft text-bad border-bad/30' },
};

export const BRIEF_SECTIONS = [
  { key: 'project_overview', label: 'Project Overview' },
  { key: 'objectives', label: 'Objectives' },
  { key: 'functional_requirements', label: 'Functional Requirements' },
  { key: 'technical_requirements', label: 'Technical Requirements' },
  { key: 'ui_ux_requirements', label: 'UI/UX Requirements' },
  { key: 'deliverables', label: 'Deliverables' },
  { key: 'constraints', label: 'Constraints' },
  { key: 'pending_decisions', label: 'Pending Decisions' },
];

export function computePhaseStep(project) {
  if (!project) return 1;
  if (project.status === 'completed') return 6;
  if (project.status === 'active') {
    if ((project.previews || []).length > 0) return 5;
    return 4;
  }
  if (project.status === 'brief_review') return 3;
  if (project.status === 'clarification') return 2;
  return 1;
}

export function exportStructuredBriefMarkdown(project, brief) {
  if (!project || !brief) return '';
  const lines = [
    `# ${project.title} — Project Brief (v${brief.version})`,
    '',
    `- **Client:** ${project.client_name}`,
    `- **Freelancer:** ${project.freelancer_name || 'Unassigned'}`,
    `- **Status:** ${STATUS_META[project.status]?.label || project.status}`,
    `- **Freelancer Approved:** ${brief.freelancer_approved ? 'Yes' : 'Pending'}`,
    `- **Client Approved:** ${brief.client_approved ? 'Yes' : 'Pending'}`,
    '',
  ];
  for (const sec of BRIEF_SECTIONS) {
    lines.push(`## ${sec.label}`);
    lines.push((brief.sections?.[sec.key] || 'To be confirmed').trim());
    lines.push('');
  }
  return lines.join('\n');
}

export function filterProjectsByTab(projects, filter) {
  if (!Array.isArray(projects)) return [];
  if (filter === 'all') return projects;
  if (filter === 'requests') return projects.filter((p) => p.status === 'requested');
  if (filter === 'clarifications') return projects.filter((p) => p.status === 'clarification' || p.status === 'brief_review');
  if (filter === 'active') return projects.filter((p) => p.status === 'active');
  if (filter === 'completed') return projects.filter((p) => p.status === 'completed');
  return projects;
}

export function formatShortDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}
