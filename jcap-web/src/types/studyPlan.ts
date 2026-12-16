export type StudyGoal = 'balanced' | 'conversation' | 'shadowing' | 'knowledge';
export type StudyLevel = 'N5' | 'N4' | 'N3';
export type StudyKind = 'vocabulary' | 'grammar' | 'flashcard' | 'quiz' | 'conversation' | 'shadowing';
export type StudyTaskStatus = 'completed' | 'skipped' | 'overdue' | 'planned';
export type StudyTaskAction = 'move' | 'replace' | 'skip' | 'restore' | 'reviewed';

export interface StudyPreferences {
  revision: string;
  goal: StudyGoal;
  targetLevel: StudyLevel;
  targetDate: string | null;
  minutesPerDay: number;
  days: number[];
}

export interface SaveStudyPreferences extends Omit<StudyPreferences, 'revision'> {
  revision: string | null;
  rebuildUpcomingDays: boolean;
}

export interface StudyTaskChange {
  action: StudyTaskAction | 'add' | StudyPlanAdjustment['code'];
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
  estimatedMinutes: number;
  scheduledOn: string;
  originallyScheduledOn: string;
  status: StudyTaskStatus;
  completedAt: string | null;
  completionSource: string | null;
  resultPath: string | null;
  score: number | null;
  changes: StudyTaskChange[];
}

export interface ChangeStudyTask {
  revision: string;
  action: StudyTaskAction;
  date?: string;
  kind?: StudyKind;
  option?: string;
}

export interface AddStudyTask {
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
  startsOn: string;
  editable: boolean;
  days: StudyDay[];
  summary: StudyWeekSummary;
  adjustments: StudyPlanAdjustment[];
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
  today: string;
  currentWeek: string;
  preferences: StudyPreferences | null;
  availableWeeks: string[];
  week: StudyWeek | null;
}
