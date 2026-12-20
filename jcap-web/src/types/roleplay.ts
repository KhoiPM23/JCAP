import type { ScenarioVocabulary, ScenarioGrammar } from './scenarioDetails';

export interface ActiveRoleplaySessionDto {
  hasActiveSession?: boolean;
  activeSessionId?: number;
  sessionId?: number;
  id?: number;
  scenarioId?: number;
  level?: string;
  jlptLevel?: string;
  scenarioTitle?: string;
  scenarioCode?: string;
  aiPersona?: string;
  startedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  messageCount?: number;
  completedMissionsCount?: number;
  totalMissionsCount?: number;
}

export interface LinguisticDetailItemDto {
  type: 'success' | 'warning' | 'error' | string;
  aspect: string;
  comment: string;
}

export interface SpeechDeliveryMetricsDto {
  speakingDurationSeconds?: number;
  responseLatencySeconds?: number;
  speechConfidence?: number;
  speechPace?: number;
  turnFluencyScore?: number;
  turnAutonomyScore?: number;
  autonomyAssessment?: string;
  pronunciationClarityScore?: number;
  moraRate?: number;
  jlptLevel?: string;
  paceAssessment?: string;
  latencyAssessment?: string;
  audioUrl?: string;
  isTextInput?: boolean;
  hintLevelUsed?: number;
  pronunciationIssues?: string[];
}

export interface GrammarErrorItemDto {
  type?: string;
  explanation: string;
  suggestedCorrection?: string;
}

export interface GrammarAccuracyDto {
  score?: number;
  errors?: GrammarErrorItemDto[];
}

export interface SumiInkFeedbackDto {
  hasStain: boolean;
  stainType: 'None' | 'TameguchiSlip' | 'OverKeigo' | 'UnnaturalWord' | 'Hesitation' | string;
  message?: string;
  suggestedAlternative?: string;
  registerDelta: number;
  isSurvivalPhrase: boolean;
}

export interface LinguisticFeedbackDto {
  evaluationSource?: 'AI' | 'Simulator' | string;
  status?: string;
  quickStatus?: string;
  summary: string;
  details?: LinguisticDetailItemDto[];
  grammarAssessment?: string;
  grammarAccuracy?: GrammarAccuracyDto;
  vocabularyAssessment?: string;
  politenessAssessment?: string;
  naturalAlternative?: string;
  culturalTip?: string;
  speechDelivery?: SpeechDeliveryMetricsDto;
  sumiInk?: SumiInkFeedbackDto;
  activeBranchingEventCode?: string;
}

export interface RoleplayMessageDto {
  id: number;
  sender: 'Ai' | 'User' | string;
  japaneseText: string;
  vietnameseMeaning?: string;
  furiganaHtml?: string;
  furiganaText?: string;
  audioUrl?: string;
  userAudioUrl?: string;
  createdAt: string;
  linguisticFeedback?: LinguisticFeedbackDto;
}

export interface RoleplayMissionDto {
  missionId?: number;
  id?: number;
  order: number;
  content: string;
  target?: string;
  isCompleted: boolean;
  completedAt?: string;
}

export interface RoleplaySessionDetailsDto {
  sessionId?: number;
  id?: number;
  revision?: string;
  userId?: number | string;
  scenarioId: number;
  scenarioTitle: string;
  scenarioCode: string;
  jlptLevel?: string;
  level?: string;
  aiPersona: string;
  scenarioContext?: string;
  status: 'Active' | 'InProgress' | 'Completed' | 'Abandoned' | string;
  creditDeducted?: number;
  creditCost?: number;
  creditBalance?: number;
  hasActiveSubscription?: boolean;
  allowAutoUseExtraCredits?: boolean;
  remainingSubscriptionQuota?: number | null;
  isSubscriptionQuotaExhausted?: boolean;
  creditWarningMessage?: string | null;
  resultId?: number | null;
  isNaturallyConcluded: boolean;
  createdAt?: string;
  startedAt?: string;
  endedAt?: string;
  missions: RoleplayMissionDto[];
  messages: RoleplayMessageDto[];
  targetVocabularies?: ScenarioVocabulary[];
  targetGrammars?: ScenarioGrammar[];
  recommendedAiVoiceId?: number;
  recommendedAiVoiceName?: string;
  recommendedLearnerVoiceId?: number;
  recommendedLearnerVoiceName?: string;
  roleVoiceMappings?: Record<string, number>;
  sceneType?: string;
  npcAffinityScore?: number;
  currentDayStreak?: number;
  npcRelationshipTitle?: string;
  npcMemories?: string[];
  totalHintTurnsUsed?: number;
  totalTranslationPeeksUsed?: number;
}

export interface DetectedGrammarIssue {
  code: string;
  title: string;
  severity: 'info' | 'warning' | 'error' | string;
  matchedSnippet: string;
  suggestedFix: string;
  explanationVi: string;
}

export interface RoleplayTurnResponseDto {
  userMessage: RoleplayMessageDto;
  aiMessage: RoleplayMessageDto;
  newlyCompletedMissionIds?: number[];
  updatedMissions: RoleplayMissionDto[];
  allMissionsCompleted?: boolean;
  isNaturallyConcluded: boolean;
  creditBalance?: number;
  creditsSpentThisTurn?: number;
  hasActiveSubscription?: boolean;
  allowAutoUseExtraCredits?: boolean;
  remainingSubscriptionQuota?: number | null;
  isSubscriptionQuotaExhausted?: boolean;
  creditWarningMessage?: string | null;
  sessionStatus?: string;
  detectedIssues?: DetectedGrammarIssue[];
  speedScale?: number;
  shouldOfferEncouragement?: boolean;
  activeBranchingEventCode?: string;
  sumiInkFeedback?: SumiInkFeedbackDto;
}

export interface RoleplayHintDto {
  japaneseSuggestion?: string;
  suggestedJapaneseText?: string;
  vietnameseMeaning?: string;
  suggestedVietnameseMeaning?: string;
  contextExplanation?: string;
  explanation?: string;
  keywords?: string[];
  clozeSentence?: string;
  furiganaHtml?: string;
  suggestedFuriganaHtml?: string;
}

export interface StartRoleplaySessionRequestDto {
  forceRestart?: boolean;
}

export interface SendRoleplayMessageRequestDto {
  message: string;
  speakingDurationSeconds?: number;
  responseLatencySeconds?: number;
  speechConfidence?: number;
  audioUrl?: string;
  hintLevelUsed?: number;
  translationPeekCount?: number;
  retryCount?: number;
  fallbackToTextInput?: boolean;
  bargeInInterrupted?: boolean;
  moraRate?: number;
  pauseRatio?: number;
}

export interface LearnerSkillMasteryItemDto {
  skillCode: string;
  skillName: string;
  category: string;
  stability: number;
  difficulty: number;
  repetitions: number;
  lapses: number;
  nextRecommendedReviewUtc: string;
  isDueForReview: boolean;
}

export interface LearnerIntelligenceProfileDto {
  userId: string;
  thetaEstimate: number;
  speakingReflexIndex: number | null;
  keigoCommandScore: number | null;
  particleAccuracyRate: number | null;
  vocabularyScore: number | null;
  pronunciationClarityScore: number | null;
  averageMoraRate: number | null;
  hintDependencyRate: number | null;
  communicativeProficiencyIndex: number;
  totalSessionsCompleted: number;
  totalPracticeTurns: number;
  voicePracticeTurns?: number;
  hasVoiceData?: boolean;
  seededFrom?: string | null;
  unobservedAxes?: string[];
  strengths: string[];
  targetFocusAreas: string[];
  omikujiRank: string;
  kotowazaProverb: string;
  lastPracticedAtUtc?: string;
  hesitationRate?: number;
  averageHesitationSeconds?: number;
  scaffoldTierPreference?: string;
  preferredTone?: string;
  toneConsistencyScore?: number;
  dominantWeaknessCategory?: string;
  nextRecommendedScenarioId?: number;
  nextRecommendedScenarioCode?: string;
  nextRecommendedScenarioTitle?: string;
  nextRecommendedReason?: string;
  predictedSuccessRateNextScenario?: number;
  adaptiveLearningPathStatus?: string;
  dueReviewItems?: LearnerSkillMasteryItemDto[];
  estimatedJlptLevel?: string;
  estimatedJlptLabel?: string;
  proficiencyTrend?: 'Improving' | 'Stable' | 'Declining' | string;
  consecutiveFailCount?: number;
  recurringMistakes?: { skillCode: string; skillName: string; lapses: number }[];
  coachingAlerts?: {
    severity: 'danger' | 'warning' | 'positive' | string;
    title: string;
    message: string;
    suggestedAction?: string;
  }[];
}
