/** Decide whether a polled project snapshot should replace the one on screen. */

export function projectSignature(project) {
  if (!project) return '';
  const latestBrief = project.briefs?.[0];
  return [
    project.updated_at || '',
    project.status || '',
    project.messages?.length || 0,
    project.change_requests?.length || 0,
    project.previews?.length || 0,
    project.deliverables?.length || 0,
    latestBrief ? `${latestBrief.version}:${latestBrief.freelancer_approved}:${latestBrief.client_approved}` : '',
    project.progress?.percent ?? '',
    (project.clarifications || []).filter((q) => String(q.answer || '').trim()).length,
  ].join('|');
}

export function shouldApplyRemoteProject(current, incoming) {
  if (!incoming?.id) return false;
  if (!current) return true;
  if (incoming.id !== current.id) return false;
  return projectSignature(current) !== projectSignature(incoming);
}
