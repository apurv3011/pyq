import type { AuthUser, AnswerFeedback, ExamInfo, HeatSubject, HomeData, NotebookItem, Paper, PaperRequest, Preview, QuizFull, QuizResult, QuizSummary, Activity, Profile, Question, RecentItem, Stats, Subject, SubjectDetail, Summary } from './types';

const tz = () => -new Date().getTimezoneOffset(); // minutes east of UTC, so streaks follow your local day

/** carries the server's JSON body so forms can show its friendly `message` */
export class ApiError extends Error {
  constructor(public status: number, public data: { error?: string; message?: string; [k: string]: unknown }, text: string) { super(text); }
  get friendly() { return this.data.message ?? this.message.replace(/^\d+\s*/, ''); }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch('/api' + path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!r.ok) {
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && data.error === 'not_logged_in') window.dispatchEvent(new Event('auth-expired'));
    throw new ApiError(r.status, data, `${r.status} ${data.error ?? r.statusText}`);
  }
  return r.json();
}

export const api = {
  subjects: () => req<Subject[]>('/subjects'),
  subject: (slug: string) => req<SubjectDetail>(`/subjects/${slug}/topics`),
  examYears: (p: { exam?: string; stage?: string; subject?: string }) =>
    req<{ year: number; count: number }[]>('/exams/years?' + new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][])),
  exams: (subject?: string) => req<ExamInfo[]>('/exams' + (subject ? '?' + new URLSearchParams({ subject }) : '')),
  questions: (params: Record<string, string>) =>
    req<{ total: number; items: Question[] }>('/questions?' + new URLSearchParams(params)),
  attempt: (questionId: number, selected: number, timeMs: number) =>
    req<{ isCorrect: boolean; answer: number | null; accepted: number[] }>('/attempts', {
      method: 'POST', body: JSON.stringify({ questionId, selected, timeMs }),
    }),
  stats: () => req<Stats>('/stats'),
  note: (id: number) => req<{ body: string }>(`/notes/${id}`),
  saveNote: (id: number, body: string) => req<{ ok: boolean }>(`/notes/${id}`, { method: 'PUT', body: JSON.stringify({ body }) }),
  profile: () => req<Profile>('/profile'),
  saveProfile: (p: Omit<Profile, 'memberSince'>) => req<Profile>('/profile', { method: 'PUT', body: JSON.stringify(p) }),
  summary: () => req<Summary>(`/profile/summary?tz=${tz()}`),
  activity: () => req<Activity>(`/profile/activity?tz=${tz()}`),
  recent: (tab: string) => req<RecentItem[]>(`/profile/recent?tab=${tab}`),
  authConfig: () => req<{ googleClientId: string | null; emailConfigured: boolean; smsConfigured: boolean }>('/auth/config'),
  me: () => req<{ user: AuthUser }>('/auth/me'),
  login: (b: { identifier: string; password: string; remember: boolean }) => req<{ user: AuthUser }>('/auth/login', { method: 'POST', body: JSON.stringify(b) }),
  signup: (b: { name: string; identifier: string; password: string; acceptTerms: boolean }) =>
    req<{ user: AuthUser; isNew: boolean; verify: { sent: boolean; channel?: string; reason?: string; devCode?: string } }>('/auth/signup', { method: 'POST', body: JSON.stringify(b) }),
  google: (credential: string) => req<{ user: AuthUser; isNew: boolean }>('/auth/google', { method: 'POST', body: JSON.stringify({ credential }) }),
  logout: () => req<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  verifyEmail: (code: string) => req<{ ok: boolean }>('/auth/verify', { method: 'POST', body: JSON.stringify({ code }) }),
  resendCode: () => req<{ sent?: boolean; already?: boolean; devCode?: string }>('/auth/resend', { method: 'POST' }),
  forgot: (identifier: string) => req<{ ok: boolean; channel: string; message: string; devCode?: string }>('/auth/forgot', { method: 'POST', body: JSON.stringify({ identifier }) }),
  reset: (b: { identifier: string; code: string; password: string }) => req<{ ok: boolean }>('/auth/reset', { method: 'POST', body: JSON.stringify(b) }),
  home: (subject = '') => req<HomeData>(`/home?tz=${tz()}${subject ? `&subject=${subject}` : ''}`),
  preview: (p: Record<string, string>) => req<Preview>('/quizzes/preview?' + new URLSearchParams(p)),
  paperPreview: (p: Record<string, string>) => req<{ available: number }>('/papers/preview?' + new URLSearchParams(p)),
  createPaper: (b: PaperRequest) => req<Paper>('/papers', { method: 'POST', body: JSON.stringify(b) }),
  createQuiz: (b: { subjects: string[]; topics: number[]; kind?: string; exam?: string; stage?: string; year?: string; size: number; mode?: 'practice' | 'exam'; negative?: boolean; replace?: boolean }) =>
    req<{ id: number; total: number }>('/quizzes', { method: 'POST', body: JSON.stringify(b) }),
  smartQuiz: (replace = false, o: { size?: number; mode?: 'practice' | 'exam'; negative?: boolean } = {}) =>
    req<{ id: number; total: number }>('/quizzes/smart', { method: 'POST', body: JSON.stringify({ replace, ...o }) }),
  quiz: (id: number) => req<QuizFull>(`/quizzes/${id}`),
  answerQuiz: (id: number, questionId: number, selected: number, timeMs: number) =>
    req<AnswerFeedback>(`/quizzes/${id}/answer`, { method: 'PUT', body: JSON.stringify({ questionId, selected, timeMs }) }),
  finishQuiz: (id: number) => req<QuizResult>(`/quizzes/${id}/finish`, { method: 'POST' }),
  discardQuiz: (id: number) => req<{ ok: boolean }>(`/quizzes/${id}`, { method: 'DELETE' }),
  activeQuiz: () => req<QuizSummary | null>('/quizzes/active'),
  notebook: (p: Record<string, string>) => req<{ total: number; items: NotebookItem[] }>('/notebook?' + new URLSearchParams(p)),
  heatmap: () => req<{ subjects: HeatSubject[] }>('/heatmap'),
  bookmark: (id: number, on: boolean) => req<{ bookmarked: boolean }>(`/bookmarks/${id}`, { method: on ? 'PUT' : 'DELETE' }),
};
