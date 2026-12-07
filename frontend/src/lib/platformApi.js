/** HTTP client for BriefReady's Freelancer-Client Platform API (/api/*). */
import { API_BASE, ApiError } from './api.js';

const TOKEN_KEY = 'briefready_auth_token_v1';

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function apiFetch(path, { method = 'GET', body, token } = {}) {
  const auth = token ?? getStoredToken();
  const headers = { 'Content-Type': 'application/json' };
  if (auth) headers.Authorization = `Bearer ${auth}`;

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Could not reach the BriefReady server. Make sure the backend is running on ' + API_BASE, 'network');
  }

  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;

  const detail = typeof data.detail === 'string' ? data.detail : 'Request failed. Please check your input.';
  if (res.status === 401) throw new ApiError(detail, 'auth');
  if (res.status === 403) throw new ApiError(detail, 'forbidden');
  if (res.status === 404) throw new ApiError(detail, 'not_found');
  if (res.status === 409 || res.status === 422 || res.status === 400) throw new ApiError(detail, 'validation');
  throw new ApiError(detail, 'server');
}

// Auth & User
export const fetchDemoUsers = () => apiFetch('/api/auth/demo-users');
export const demoLogin = (email) => apiFetch('/api/auth/demo-login', { method: 'POST', body: { email } });
export const loginUser = (email, password) => apiFetch('/api/auth/login', { method: 'POST', body: { email, password } });
export const registerUser = (payload) => apiFetch('/api/auth/register', { method: 'POST', body: payload });
export const fetchMe = () => apiFetch('/api/auth/me');
export const updateMe = (payload) => apiFetch('/api/auth/me', { method: 'PATCH', body: payload });
export const verifyTwoFactorLogin = (challenge_token, code) =>
  apiFetch('/api/auth/2fa/verify-login', { method: 'POST', body: { challenge_token, code } });
export const setupTwoFactor = () => apiFetch('/api/auth/2fa/setup', { method: 'POST' });
export const enableTwoFactor = (code) => apiFetch('/api/auth/2fa/enable', { method: 'POST', body: { code } });
export const disableTwoFactor = (code) => apiFetch('/api/auth/2fa/disable', { method: 'POST', body: { code } });
export const fetchFreelancers = () => apiFetch('/api/freelancers');
export const fetchSavedFreelancers = () => apiFetch('/api/saved-freelancers');
export const fetchFreelancerProfile = (id) => apiFetch(`/api/freelancers/${id}/profile`);
export const saveFreelancer = (id) => apiFetch(`/api/freelancers/${id}/save`, { method: 'POST' });
export const unsaveFreelancer = (id) => apiFetch(`/api/freelancers/${id}/save`, { method: 'DELETE' });
export const createReview = (payload) => apiFetch('/api/reviews', { method: 'POST', body: payload });

// Notifications
export const fetchNotifications = () => apiFetch('/api/notifications');
export const markAllNotificationsRead = () => apiFetch('/api/notifications/read-all', { method: 'POST' });

// Projects & Phases 1-3
export const fetchProjects = () => apiFetch('/api/projects');
export const createProjectRequest = (payload) => apiFetch('/api/projects', { method: 'POST', body: payload });
export const updateProjectRequest = (id, payload) => apiFetch(`/api/projects/${id}`, { method: 'PATCH', body: payload });
export const fetchProjectDetail = (id, lang) => apiFetch(`/api/projects/${id}${lang ? `?lang=${encodeURIComponent(lang)}` : ''}`);
export const acceptProject = (id) => apiFetch(`/api/projects/${id}/accept`, { method: 'POST' });
export const declineProject = (id) => apiFetch(`/api/projects/${id}/decline`, { method: 'POST' });
export const reanalyzeProject = (id) => apiFetch(`/api/projects/${id}/analyze`, { method: 'POST' });
export const answerClarifications = (id, answers) =>
  apiFetch(`/api/projects/${id}/clarifications/answer`, { method: 'POST', body: { answers } });
export const generateBrief = (id) => apiFetch(`/api/projects/${id}/brief/generate`, { method: 'POST' });
export const updateBrief = (id, briefId, sections) =>
  apiFetch(`/api/projects/${id}/briefs/${briefId}`, { method: 'PATCH', body: { sections } });
export const approveBrief = (id, briefId) =>
  apiFetch(`/api/projects/${id}/briefs/${briefId}/approve`, { method: 'POST' });

// Phases 4 & 5: Execution, Milestones, Tasks, Progress Updates
export const startProject = (id) => apiFetch(`/api/projects/${id}/start`, { method: 'POST' });
export const createMilestone = (id, payload) => apiFetch(`/api/projects/${id}/milestones`, { method: 'POST', body: payload });
export const updateMilestone = (id, mid, payload) =>
  apiFetch(`/api/projects/${id}/milestones/${mid}`, { method: 'PATCH', body: payload });
export const deleteMilestone = (id, mid) => apiFetch(`/api/projects/${id}/milestones/${mid}`, { method: 'DELETE' });
export const createTask = (id, payload) => apiFetch(`/api/projects/${id}/tasks`, { method: 'POST', body: payload });
export const updateTask = (id, tid, payload) => apiFetch(`/api/projects/${id}/tasks/${tid}`, { method: 'PATCH', body: payload });
export const deleteTask = (id, tid) => apiFetch(`/api/projects/${id}/tasks/${tid}`, { method: 'DELETE' });
export const publishProgressUpdate = (id, summary) =>
  apiFetch(`/api/projects/${id}/updates`, { method: 'POST', body: { summary } });

// Phase 6: Live Previews & Feedback
export const publishPreview = (id, payload) => apiFetch(`/api/projects/${id}/previews`, { method: 'POST', body: payload });
export const addPreviewFeedback = (id, previewId, payload) =>
  apiFetch(`/api/projects/${id}/previews/${previewId}/feedback`, { method: 'POST', body: payload });

// Phase 7: Multilingual Messages
export const fetchMessages = (id, lang) =>
  apiFetch(`/api/projects/${id}/messages${lang ? `?lang=${encodeURIComponent(lang)}` : ''}`);
export const sendMessage = (id, text, sender_lang) =>
  apiFetch(`/api/projects/${id}/messages`, { method: 'POST', body: { text, sender_lang } });

// Phase 8: Scope Change Detector
export const submitChangeRequest = (id, request_text) =>
  apiFetch(`/api/projects/${id}/changes`, { method: 'POST', body: { request_text } });
export const respondChangeRequest = (id, changeId, decision) =>
  apiFetch(`/api/projects/${id}/changes/${changeId}/respond`, { method: 'POST', body: { decision } });

// Phase 9: Deliverables & Completion
export const submitDeliverable = (id, payload) =>
  apiFetch(`/api/projects/${id}/deliverables`, { method: 'POST', body: payload });
export const reviewDeliverable = (id, deliverableId, decision, feedback_note = '') =>
  apiFetch(`/api/projects/${id}/deliverables/${deliverableId}/review`, { method: 'POST', body: { decision, feedback_note } });
