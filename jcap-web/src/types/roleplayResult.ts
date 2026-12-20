import type { RoleplayMessageDto } from './roleplay';

export interface CompleteRoleplaySessionResponse {
  resultId: number;
  isExistingResult: boolean;
  isMockEvaluation: boolean;
}

export interface CompletedMissionResult {
  missionId: number;
  title: string;
}

export interface RoleplayResultSummary {
  id: number;
  roleplaySessionId: number;
  scenarioId?: number;
  scenarioTitle: string;
  jlptLevel: string;
  overallScore: number;
  passStatus: boolean;
  /** Hạng theo điểm từ server: 極 ≥ 95, 優 ≥ 90, 良 ≥ 80, 可 ≥ 60, 研 < 60 */
  kanjiRank?: KanjiRank | string;
  completedAt: string;
}

export type KanjiRank = '極' | '優' | '良' | '可' | '研';

export interface TargetVocabulary {
  id: number;
  word: string;
  reading?: string;
  meaning: string;
}

export interface TargetGrammar {
  id: number;
  pattern: string;
  meaning: string;
  exampleSentence?: string;
}

export interface WeakVocabulary {
  id: number;
  word: string;
  reading?: string | null;
  meaning: string;
  masteryScore: number;
  status: 'NeedsPractice' | 'NotAttempted' | string;
  reason: string;
}

export type TargetEvaluationStatus = 'UsedWell' | 'UsedEquivalent' | 'NeedsPractice' | 'NotAttempted' | string;

export interface TargetVocabularyEvaluation {
  id: number;
  word: string;
  reading?: string | null;
  meaning: string;
  masteryScore: number;
  status: TargetEvaluationStatus;
  matchedExpression?: string | null;
  reason: string;
}

export interface TargetGrammarEvaluation {
  id: number;
  pattern: string;
  meaning: string;
  exampleSentence?: string | null;
  masteryScore: number;
  status: TargetEvaluationStatus;
  matchedExpression?: string | null;
  reason: string;
}

export interface WeakGrammar {
  id: number;
  pattern: string;
  meaning: string;
  exampleSentence?: string | null;
  masteryScore: number;
  status: 'NeedsPractice' | 'NotAttempted' | string;
  reason: string;
}

export interface RecommendedShadowingDialogue {
  id: number;
  title: string;
  jlptLevel: string;
  scenarioId?: number | null;
  matchReason: string;
  score: number;
  sentencesCount: number;
}

export interface RoleplayMissionProgress {
  missionId: number;
  content: string;
  target?: string;
  order: number;
  isCompleted: boolean;
  completedAt?: string;
}

export interface RoleplayAttemptComparison {
  attemptNumber: number;
  previousOverallScore?: number;
  scoreDelta: number;
  isPersonalBest?: boolean;
  overallScore: number;
  previousLatencySeconds?: number;
  latencyDeltaSeconds?: number;
  currentLatencySeconds: number;
  previousPace?: number;
  paceDelta?: number;
  currentPace: number;
  progressSummary: string;
}

export interface ScoreAdjustmentItem {
  category: string;
  description: string;
  deltaPoints: number;
  isPositive: boolean;
}

export interface ScoreBreakdown {
  missionCompletionPoints: number;
  missionCount: number;
  totalMissionCount: number;
  grammarPoints: number;
  grammarBaseScore: number;
  vocabularyPoints: number;
  vocabularyBaseScore: number;
  impressionPoints: number;
  impressionBaseScore: number;
  naturalConclusionBonus: boolean;
  autonomyScore: number;
  fluencyScore: number;
  averageLatencySeconds: number;
  averagePace: number;
  isCappedDueToIncomplete: boolean;
  /** Buổi gõ phím: không chấm Trôi chảy, ba phần còn lại tính lại 50 / 37,5 / 12,5 */
  isVoiceExempt?: boolean;
  finalOverallScore: number;
  adjustments: ScoreAdjustmentItem[];
}

export interface RoleplayResultDetail extends RoleplayResultSummary {
  grammarScore: number;
  vocabularyScore: number;
  impressionScore: number;
  fluencyScore?: number;
  speechConfidenceScore?: number;
  autonomyScore?: number;
  pronunciationScore?: number;
  averageResponseLatencySeconds?: number;
  averageSpeechPace?: number;
  generalFeedbackText: string;
  completedMissions: CompletedMissionResult[];
  allMissions?: RoleplayMissionProgress[];
  targetVocabularies?: TargetVocabulary[];
  targetGrammars?: TargetGrammar[];
  messages?: RoleplayMessageDto[];
  attemptComparison?: RoleplayAttemptComparison;
  awardedEkiStampName?: string;
  exploreSpotId?: number;
  explorePrefectureId?: number;
  scoreBreakdown?: ScoreBreakdown;
  aiPersona?: string;
  npcAffinityScore?: number;
  npcRelationshipTitle?: string;
  nextRecommendedScenarioId?: number;
  nextRecommendedScenarioTitle?: string;
  nextRecommendedReason?: string;
  predictedSuccessRateNextScenario?: number;
  hankoStampType?: 'Master' | 'Pass' | 'Improve' | string;
  hankoStampText?: string;
  /** Quẻ Omikuji của buổi này và số Credit thưởng (server tính) */
  omikujiRank?: string;
  omikujiRewardCredits?: number;
  /** Khác null: buổi này đã nhận thưởng quẻ */
  omikujiClaimedAt?: string | null;
  omikujiClaimAction?: 'tied' | 'saved' | string | null;
  competencyBadges?: string[];
  /** Chủ đề của tình huống (kho học liệu) */
  topicCode?: string;
  topicName?: string;
  topicId?: number;
  weakVocabularies?: WeakVocabulary[];
  weakGrammars?: WeakGrammar[];
  targetVocabularyEvaluations?: TargetVocabularyEvaluation[];
  targetGrammarEvaluations?: TargetGrammarEvaluation[];
  recommendedShadowingDialogues?: RecommendedShadowingDialogue[];
}

export interface ClaimOmikujiResponse {
  rank: string;
  credits: number;
  claimedAt: string;
  action: 'tied' | 'saved' | string;
  alreadyClaimed: boolean;
  creditBalance: number;
}

export interface RoleplayResultHistoryResponse {
  items: RoleplayResultSummary[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
