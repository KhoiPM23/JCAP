export type StudyGoal = 'balanced' | 'conversation' | 'shadowing' | 'knowledge';
export type StudyLevel = 'N5' | 'N4' | 'N3';
export type StudyKind = 'vocabulary' | 'grammar' | 'flashcard' | 'quiz' | 'conversation' | 'shadowing';
export type StudyTaskStatus = 'completed' | 'skipped' | 'overdue' | 'planned' | 'carried';
export type StudyTaskAction = 'move' | 'replace' | 'skip' | 'restore' | 'reviewed' | 'undo-move';

export interface StudyPreferences {
  revision: string;
  pausedThrough?: string | null;
  goal: StudyGoal;
  targetLevel: StudyLevel;
  targetDate: string | null;
  startMinute?: number;
  minutesPerDay: number;
  days: number[];
}

export interface SaveStudyPreferences extends Omit<StudyPreferences, 'revision'> {
  revision: string | null;
  rebuildUpcomingDays: boolean;
}

export interface StudyTaskChange {
  action: StudyTaskAction | 'catalog' | 'auto-move' | 'add' | 'carried-in' | 'carried-out' | StudyPlanAdjustment['code'];
  detail: string;
  changedAt: string;
}

export interface StudyTask {
  id: string;
  kind: StudyKind;
  title: string;
  reason: string;
  level: StudyLevel;
  contentId: number | null;
  usesRecommendation: boolean;
  hasAssignedDeck?: boolean;
  estimatedMinutes: number;
  scheduledOn: string;
  originallyScheduledOn: string;
  contentUnavailable?: boolean;
  autoMovedFrom?: string | null;
  status: StudyTaskStatus;
  completedAt: string | null;
  completionSource: string | null;
  resultPath: string | null;
  score: number | null;
  changes: StudyTaskChange[];
}

export interface ChangeStudyTask {
  confirmOverBudget?: boolean;
  revision: string;
  action: StudyTaskAction;
  date?: string;
  kind?: StudyKind;
  option?: string;
}

export interface AddStudyTask {
  confirmOverBudget?: boolean;
  revision: string;
  date: string;
  kind: StudyKind;
  option: string;
}

export interface StudyActivityOption {
  key: string;
  title: string;
  reason: string;
  level: StudyLevel;
  estimatedMinutes: number;
}

export interface StudyDay {
  date: string;
  isPreferredDay: boolean;
  tasks: StudyTask[];
}

export interface StudySkillSummary {
  kind: StudyKind;
  planned: number;
  completed: number;
  averageScore: number | null;
  scoredAttempts: number;
  previousAverageScore: number | null;
}

export interface StudyWeekSummary {
  completedTasks: number;
  plannedTasks: number;
  skippedTasks: number;
  completedMinutes: number;
  plannedMinutes: number;
  activeDays: number;
  skills: StudySkillSummary[];
  nextFocusKind: StudyKind | null;
}

export interface StudyWeek {
  previousMissedDays?: number;
  startsOn: string;
  editable: boolean;
  days: StudyDay[];
  summary: StudyWeekSummary;
  adjustments: StudyPlanAdjustment[];
}

export interface StudyPlanTrajectoryData {
  from: string;
  through: string;
  weeks: number;
  activeDays: number;
  currentWeekStreak: number;
  bestWeekStreak: number;
  completed: number;
  planned: number;
  totalPracticeSessions: number;
  targetDate: string | null;
  timeline: StudyTrajectoryWeek[];
  calendar: StudyTrajectoryDay[];
  skills: StudyTrajectorySkill[];
  focus: { kind: StudyKind; reason: string } | null;
}

export interface StudyTrajectoryWeek {
  startsOn: string;
  isCurrent: boolean;
  planned: number;
  completed: number;
  skipped: number;
  carried: number;
  activeDays: number;
  practiceSessions: number;
}

export interface StudyTrajectoryDay {
  date: string;
  completed: number;
  practiceSessions: number;
}

export interface StudyTrajectorySkill {
  kind: StudyKind;
  planned: number;
  completed: number;
  practiceSessions: number;
  scoreSamples: number;
  averageScore: number | null;
  scores: { week: string; count: number; average: number | null }[];
}

export interface StudyPlanAdjustment {
  code: 'catch-up' | 'reinforce' | 'stretch';
  basedOnTaskId: string;
  replacesTaskId: string | null;
  replacesTitle: string | null;
  scheduledOn: string;
  kind: StudyKind;
  level: StudyLevel;
  title: string;
  reason: string;
}

export interface StudyPlanDashboard {
  streak?: number;
  weeklyActivities?: { kind: StudyKind; units: number; seconds: number }[];
  activitySeconds?: Record<string, number>;
  suggestedLevel?: StudyLevel;
  today: string;
  currentWeek: string;
  preferences: StudyPreferences | null;
  availableWeeks: string[];
  week: StudyWeek | null;
}
