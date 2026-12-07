import { BRIEF_SECTIONS, STATUS_META } from './platformHelpers.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Printable HTML document for the approved project brief (Save as PDF from the print dialog). */
export function buildBriefPrintHtml(project, brief) {
  if (!project || !brief) return '';
  const status = STATUS_META[project.status]?.label || project.status || '';
  const sections = BRIEF_SECTIONS.map((sec) => {
    const body = (brief.sections?.[sec.key] || 'To be confirmed').trim();
    return `<section><h2>${escapeHtml(sec.label)}</h2><p>${escapeHtml(body).replace(/\n/g, '<br>')}</p></section>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(project.title)} — Brief v${brief.version}</title>
  <style>
    body { font-family: "Plus Jakarta Sans", "Segoe UI", sans-serif; color: #20233F; margin: 32px; }
    h1 { font-size: 26px; margin: 0 0 8px; }
    h2 { font-size: 15px; margin: 22px 0 6px; color: #4C36A3; }
    p { margin: 0; line-height: 1.5; white-space: normal; }
    .meta { color: #5D617D; font-size: 13px; margin: 0 0 4px; }
    .banner { background: #EDE9FE; border-radius: 8px; padding: 10px 12px; font-size: 12px; margin-top: 12px; }
    @media print { body { margin: 0.6in; } }
  </style>
</head>
<body>
  <p class="meta">BriefReady · Project brief</p>
  <h1>${escapeHtml(project.title)} <span style="font-weight:500;color:#5D617D">v${brief.version}</span></h1>
  <p class="meta">Client: ${escapeHtml(project.client_name || '—')} · Freelancer: ${escapeHtml(project.freelancer_name || 'Unassigned')}</p>
  <p class="meta">Status: ${escapeHtml(status)} · Freelancer approved: ${brief.freelancer_approved ? 'Yes' : 'Pending'} · Client approved: ${brief.client_approved ? 'Yes' : 'Pending'}</p>
  <p class="banner">Save this page as a PDF from your browser print dialog.</p>
  ${sections}
</body>
</html>`;
}

export function openBriefPrint(project, brief) {
  const html = buildBriefPrintHtml(project, brief);
  if (!html || typeof document === 'undefined') return false;
  const frame = document.createElement('iframe');
  frame.setAttribute('title', 'Brief PDF print');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.style.right = '0';
  frame.style.bottom = '0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();
  const win = frame.contentWindow;
  win.focus();
  win.print();
  setTimeout(() => frame.remove(), 1500);
  return true;
}
