export type Kind = 'plain' | 'match' | 'statements' | 'order' | 'pairs' | 'pairopts' | 'pairopts_raw' | 'assertion';
export interface Payload {
  m?: { h: string[]; hc?: string[]; l: [string, string][]; r: [string, string][] };
  s?: [string, string][];
  ar?: { a: string; r: string };
  hd?: string; tl?: string; pc?: string[]; op?: [string, string][];
}
export interface Source { board: string; stage: string; year: number | null; label: string }
export interface Question {
  id: number; subject: string; subjectName?: string; topicId: number | null; topic: string | null;
  stem: string; kind: Kind; payload: Payload; options: string[];
  answer: number | null; accepted: number[]; explanation: string | null; notes: string[];
  quality: 'ok' | 'corrupt' | 'needs_review'; bookmarked: boolean; sources: Source[];
}
export interface Subject { id: number; slug: string; name: string; count: number }
/** an exam questions appeared in; pre / mains are question counts per stage */
export interface ExamInfo { slug: string; name: string; count: number; pre: number; mains: number; group?: boolean; members?: string[] }
export interface Topic { id: number; group: string; name: string; count: number }
export interface SubjectDetail {
  subject: { id: number; slug: string; name: string };
  topics: Topic[]; kinds: { kind: Kind; count: number }[]; years: { min: number | null; max: number | null };
}
export interface Stats {
  attempted: number; correct: number; bookmarks: number;
  bySubject: { slug: string; name: string; attempted: number; correct: number }[];
  weakTopics: { topicId: number; name: string; subject: string; attempted: number; correct: number; accuracy: number }[];
}

export interface Profile {
  name: string; username: string; bio: string; avatarUrl: string; location: string; organization: string;
  github: string; linkedin: string; targetExam: string; targetDate: string; tags: string[]; memberSince: string;
}
export interface SkillRow { topicId: number; name: string; subject: string; solved: number; attempted: number; accuracy: number }
export interface Summary {
  totalQuestions: number; solved: number; attempting: number; attempts: number; accuracy: number | null; timeMinutes: number;
  level: { name: string; next: { name: string; at: number } | null };
  bySubject: { slug: string; name: string; total: number; solved: number; attempted: number }[];
  skills: { strong: SkillRow[]; developing: SkillRow[]; weak: SkillRow[] };
  counts: { notes: number; bookmarks: number; toRevise: number };
  streak: { current: number; max: number };
  badges: { id: string; name: string; description: string; earned: boolean }[];
}
export interface Activity {
  from: string; to: string; days: { date: string; count: number }[];
  total: number; activeDays: number; maxStreak: number; currentStreak: number;
}
export interface RecentItem {
  questionId: number; stem: string; subject: string; subjectName: string; at: string; isCorrect?: boolean; note?: string;
}

export type Bucket = 'strong' | 'average' | 'weak' | 'learning' | 'unseen';
export interface DailyPoint { date: string; label: string; count: number; correct: number; today: boolean }
export interface FocusTopic { topicId: number; name: string; subject: string; attempted: number; accuracy: number }
export interface RecentQuiz { id: number; kind: string; mode: string; title: string; correct: number; total: number; marks?: number; at: string }
export interface HomeData {
  name: string; subject: { id: number; name: string } | null; active: QuizSummary | null;
  take: { available: number }; smart: { queued: number }; notebook: { count: number }; bookmarks: { count: number };
  heatmap: { preview: Bucket[]; weak: number }; streak: number; daily: DailyPoint[];
  stats: { solved: number; total: number; accuracy: number | null; answeredToday: number };
  focus: FocusTopic[]; recent: RecentQuiz[];
}
export interface QuizSummary { id: number; kind: 'quiz' | 'smart' | 'challenge'; challengeId: number | null; mode: 'practice' | 'exam'; negative: boolean; endsAt: string | null; title: string; status: string; total: number; answered: number }
export interface QuizResult {
  total: number; correct: number; wrong: number; skipped: number; accuracy: number; mode: 'practice' | 'exam'; negative: boolean;
  marks?: number; maxMarks?: number; timeUsedSec?: number; timeLimitSec?: number;
}
export interface QuizFull extends QuizSummary {
  serverNow: string; answers: Record<string, [number, boolean | null]>; questions: (Question & { hidden: boolean })[]; result?: QuizResult;
}
export interface AnswerFeedback { pending?: boolean; isCorrect?: boolean; answer?: number | null; accepted?: number[]; explanation?: string | null; notes?: string[]; answered: number }
export interface NotebookItem { question: Question; reason: 'wrong' | 'skipped'; yourAnswer: number | null; at: string }
export interface HeatTopic { id: number; name: string; total: number; attempted: number; correct: number; accuracy: number; bucket: Bucket; stale: boolean; lastAt: string | null }
export interface HeatSubject { slug: string; name: string; topics: HeatTopic[]; unseen: number }
export interface Preview { available: number; unattempted: number; toFix: number }

export interface AuthUser {
  id: number; name: string; username: string; email: string | null; mobile: string | null;
  emailVerified: boolean; mobileVerified: boolean; hasPassword: boolean; google: boolean;
  avatarUrl: string; role: Role;
}

export interface PaperQuestion {
  id: number; subject: string; subjectName: string; topic: string | null;
  stem: string; kind: Kind; payload: Payload; options: string[];
}
export interface Paper {
  title: string; generatedAt: string; subjects: string[]; topics: string[];
  requested: number; total: number; questions: PaperQuestion[];
}
export interface PaperRequest {
  subjects: string[]; topics: number[]; kind?: string; size: number; pick: 'random' | 'unattempted' | 'mistakes';
}

// ---------------------------------------------------------------- forum
export type Role = 'user' | 'moderator' | 'admin';
export interface ForumAuthor { id: number; username: string; name: string; avatarUrl: string; role: Role }
export interface ForumCategory { slug: string; name: string; count: number }
export interface ForumThread {
  id: number; category: string; title: string; questionId: number | null;
  pinned: boolean; locked: boolean; hidden: boolean; postCount: number; score: number;
  lastPostAt: string; createdAt: string; author: ForumAuthor; excerpt?: string; tags: string[];
}
export interface ForumPost {
  id: number; threadId: number; kind: 'post' | 'dispute'; score: number; voted: boolean;
  hidden: boolean; deleted: boolean; resolved: boolean; body: string; mine: boolean;
  author: ForumAuthor | null; createdAt: string; editedAt: string | null;
  reactions: ForumReaction[]; comments: ForumComment[];
}
export interface ForumReaction { emoji: string; count: number; mine: boolean }
export interface ForumComment { id: number; postId: number; body: string; author: ForumAuthor; createdAt: string; mine: boolean }
export interface PublicProfile extends ForumAuthor {
  bio: string; location: string; targetExam: string; joinedAt: string; me: boolean;
  stats: { threads: number; posts: number; likes: number };
}
export interface ForumThreadFull {
  thread: ForumThread; posts: ForumPost[];
  question: { id: number; stem: string; attempted: boolean } | null;
  viewer: { role: Role };
}
export interface ForumModQueue {
  reports: { postId: number; threadId: number; threadTitle: string; body: string; hidden: boolean; author: ForumAuthor; reports: number; reasons: string[]; createdAt: string }[];
  disputes: { postId: number; threadId: number; questionId: number; title: string; body: string; author: ForumAuthor; createdAt: string }[];
  moderators: ForumAuthor[];
  viewer: { role: Role };
}

// ---------------------------------------------------------------- friends
export interface Person { id: number; username: string; name: string; avatarUrl: string }
export interface PracticeStats {
  answered: number; correct: number; accuracy: number | null; solved: number;
  streak: number; bestStreak: number; activeDays: number; level: string;
}
export type Period = 'week' | 'month' | 'all';
export interface LeaderRow extends Person, PracticeStats { me: boolean }
export interface FriendLists { following: (Person & { followsYou: boolean })[]; followers: (Person & { following: boolean })[] }
export interface SubjectCompare { slug: string; name: string; them: { attempted: number; solved: number; accuracy: number | null }; me: { attempted: number; solved: number; accuracy: number | null } | null }
export interface Compare {
  user: Person; self: boolean; period: Period; following: boolean; followsYou: boolean; followers: number; followingCount: number;
  them: PracticeStats; me: PracticeStats | null; subjects: SubjectCompare[];
}
export interface ChallengePlayer {
  user: Person; me: boolean; sender: boolean; status: 'waiting' | 'playing' | 'finished' | 'declined';
  correct?: number; wrong?: number; marks?: number; timeSec?: number | null; rank?: number; finishedAt?: string;
}
export interface Challenge {
  id: number; title: string; total: number; negative: boolean; createdAt: string; from: Person; mine: boolean;
  myStatus: ChallengePlayer['status']; myQuizId: number | null; declined: boolean; revealed: boolean; players: ChallengePlayer[];
}

/* ---------- public (logged-out) pages ---------- */
export interface PublicLink { id: number; stem: string; path: string }
export interface PublicQuestion {
  question: Question & { subjectName: string };
  path: string; subjectCount: number; topicPath: string | null;
  prev: PublicLink | null; next: PublicLink | null; related: PublicLink[];
}
export interface PublicSubject { slug: string; name: string; count: number }
export interface PublicSubjectDetail {
  subject: PublicSubject;
  topics: { id: number; group: string; name: string; count: number; path: string }[];
}
export interface PublicTopic {
  subject: { slug: string; name: string }; topic: { id: number; name: string };
  path: string; page: number; pages: number; total: number;
  questions: (PublicLink & { source: string })[];
}
