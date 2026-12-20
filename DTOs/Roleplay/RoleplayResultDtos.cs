using JCAP.DTOs.Scenario;

namespace JCAP.DTOs.Roleplay
{
    public class CompleteRoleplaySessionResponseDto
    {
        public int ResultId { get; set; }
        public bool IsExistingResult { get; set; }
        public bool IsMockEvaluation { get; set; }
    }

    public class CompletedMissionResultDto
    {
        public int MissionId { get; set; }
        public string Title { get; set; } = string.Empty;
    }

    public class RoleplayResultSummaryDto
    {
        public int Id { get; set; }
        public int RoleplaySessionId { get; set; }
        public int ScenarioId { get; set; }
        public string ScenarioTitle { get; set; } = string.Empty;
        public string JLPTLevel { get; set; } = string.Empty;
        public int OverallScore { get; set; }
        public bool PassStatus { get; set; }
        /// <summary>Hạng theo điểm (極 優 良 可 研), cùng một thang cho danh sách và trang chi tiết.</summary>
        public string? KanjiRank { get; set; }
        public DateTime CompletedAt { get; set; }
    }

    public class RoleplayMissionProgressDto
    {
        public int MissionId { get; set; }
        public string Content { get; set; } = string.Empty;
        public string? Target { get; set; }
        public int Order { get; set; }
        public bool IsCompleted { get; set; }
        public DateTime? CompletedAt { get; set; }
    }

    public class RoleplayResultDetailDto : RoleplayResultSummaryDto
    {
        public int GrammarScore { get; set; }
        public int VocabularyScore { get; set; }
        public int ImpressionScore { get; set; }
        public int FluencyScore { get; set; }
        public int SpeechConfidenceScore { get; set; }
        public int AutonomyScore { get; set; } = 100;
        public int PronunciationScore { get; set; } = 85;
        public double AverageResponseLatencySeconds { get; set; }
        public double AverageSpeechPace { get; set; }
        public string GeneralFeedbackText { get; set; } = string.Empty;
        public List<CompletedMissionResultDto> CompletedMissions { get; set; } = [];
        public List<RoleplayMissionProgressDto> AllMissions { get; set; } = [];
        public List<TargetVocabularyDto> TargetVocabularies { get; set; } = [];
        public List<TargetGrammarDto> TargetGrammars { get; set; } = [];
        public List<WeakVocabularyDto> WeakVocabularies { get; set; } = [];
        public List<WeakGrammarDto> WeakGrammars { get; set; } = [];
        public List<TargetVocabularyEvaluationDto> TargetVocabularyEvaluations { get; set; } = [];
        public List<TargetGrammarEvaluationDto> TargetGrammarEvaluations { get; set; } = [];
        public List<RecommendedShadowingDialogueDto> RecommendedShadowingDialogues { get; set; } = [];
        public List<RoleplayMessageDto> Messages { get; set; } = [];
        public RoleplayAttemptComparisonDto? AttemptComparison { get; set; }
        public string? AwardedEkiStampName { get; set; }
        public int? ExploreSpotId { get; set; }
        public int? ExplorePrefectureId { get; set; }
        public ScoreBreakdownDto? ScoreBreakdown { get; set; }
        public string? AiPersona { get; set; }
        public int NpcAffinityScore { get; set; } = 20;
        public string? NpcRelationshipTitle { get; set; }
        public int? NextRecommendedScenarioId { get; set; }
        public string? NextRecommendedScenarioTitle { get; set; }
        public string? NextRecommendedReason { get; set; }
        public double? PredictedSuccessRateNextScenario { get; set; }
        public string? HankoStampType { get; set; }
        public string? HankoStampText { get; set; }
        /// <summary>Quẻ Omikuji của buổi này và số Credit thưởng (server quyết định, không nhận số từ giao diện).</summary>
        public string OmikujiRank { get; set; } = string.Empty;
        public int OmikujiRewardCredits { get; set; }
        /// <summary>Thời điểm đã nhận thưởng quẻ; null nếu chưa nhận. Mỗi buổi chỉ nhận một lần.</summary>
        public DateTime? OmikujiClaimedAt { get; set; }
        /// <summary>"tied" (buộc sớ) hoặc "saved" (giữ bùa).</summary>
        public string? OmikujiClaimAction { get; set; }
        public List<string> CompetencyBadges { get; set; } = [];
        public string? TopicCode { get; set; }
        public string? TopicName { get; set; }
        public int? TopicId { get; set; }
        public List<WeakVocabularyDto> TopicRecommendedVocabularies { get; set; } = [];
        public List<WeakGrammarDto> TopicRecommendedGrammars { get; set; } = [];
    }

    public class ScoreBreakdownDto
    {
        public int MissionCompletionPoints { get; set; }
        public int MissionCount { get; set; }
        public int TotalMissionCount { get; set; }
        public int LinguisticPoints { get; set; }
        public int FluencyReflexPoints { get; set; }
        public int AutonomyPoints { get; set; }
        public int GrammarPoints { get; set; }
        public int GrammarBaseScore { get; set; }
        public int VocabularyPoints { get; set; }
        public int VocabularyBaseScore { get; set; }
        public int ImpressionPoints { get; set; }
        public int ImpressionBaseScore { get; set; }
        public bool NaturalConclusionBonus { get; set; }
        public int AutonomyScore { get; set; } = 100;
        public int FluencyScore { get; set; } = 85;
        public double AverageLatencySeconds { get; set; }
        public double AveragePace { get; set; }
        public bool IsCappedDueToIncomplete { get; set; }
        /// <summary>Buổi gõ phím: không chấm Trôi chảy, ba phần còn lại tính lại 50 / 37,5 / 12,5.</summary>
        public bool IsVoiceExempt { get; set; }
        public int FinalOverallScore { get; set; }
        public List<ScoreAdjustmentItemDto> Adjustments { get; set; } = [];
    }

    public class ScoreAdjustmentItemDto
    {
        public string Category { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public int DeltaPoints { get; set; }
        public bool IsPositive => DeltaPoints >= 0;
    }

    public class ClaimOmikujiRequestDto
    {
        /// <summary>"tied" (buộc sớ giải hạn) hoặc "saved" (thỉnh bùa bình an).</summary>
        public string? Action { get; set; }
    }

    public class ClaimOmikujiResponseDto
    {
        public string Rank { get; set; } = string.Empty;
        public int Credits { get; set; }
        public DateTime ClaimedAt { get; set; }
        public string Action { get; set; } = string.Empty;
        /// <summary>True nếu buổi này đã nhận trước đó: không cộng thêm Credit.</summary>
        public bool AlreadyClaimed { get; set; }
        public int CreditBalance { get; set; }
    }

    public class RoleplayAttemptComparisonDto
    {
        public int AttemptNumber { get; set; }
        public bool IsPersonalBest { get; set; }
        public int? PreviousOverallScore { get; set; }
        public int ScoreDelta => PreviousOverallScore.HasValue ? OverallScore - PreviousOverallScore.Value : 0;
        public int OverallScore { get; set; }
        public double? PreviousLatencySeconds { get; set; }
        public double? LatencyDeltaSeconds => PreviousLatencySeconds.HasValue ? Math.Round(CurrentLatencySeconds - PreviousLatencySeconds.Value, 1) : null;
        public double CurrentLatencySeconds { get; set; }
        public double? PreviousPace { get; set; }
        public double? PaceDelta => PreviousPace.HasValue ? Math.Round(CurrentPace - PreviousPace.Value, 1) : null;
        public double CurrentPace { get; set; }
        public string ProgressSummary { get; set; } = string.Empty;
    }

    public class RoleplayResultHistoryResponseDto
    {
        public List<RoleplayResultSummaryDto> Items { get; set; } = [];
        public int TotalCount { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
        public int TotalPages { get; set; }
    }

    public class WeakVocabularyDto
    {
        public int Id { get; set; }
        public string Word { get; set; } = string.Empty;
        public string? Reading { get; set; }
        public string Meaning { get; set; } = string.Empty;
        public int MasteryScore { get; set; }
        public string Status { get; set; } = string.Empty; // "NeedsPractice" | "NotAttempted"
        public string Reason { get; set; } = string.Empty;
    }

    public class WeakGrammarDto
    {
        public int Id { get; set; }
        public string Pattern { get; set; } = string.Empty;
        public string Meaning { get; set; } = string.Empty;
        public string? ExampleSentence { get; set; }
        public int MasteryScore { get; set; }
        public string Status { get; set; } = string.Empty; // "NeedsPractice" | "NotAttempted"
        public string Reason { get; set; } = string.Empty;
    }

    public class TargetVocabularyEvaluationDto
    {
        public int Id { get; set; }
        public string Word { get; set; } = string.Empty;
        public string? Reading { get; set; }
        public string Meaning { get; set; } = string.Empty;
        public int MasteryScore { get; set; }
        /// <summary>"UsedWell" | "UsedEquivalent" | "NeedsPractice" | "NotAttempted"</summary>
        public string Status { get; set; } = "NotAttempted";
        public string? MatchedExpression { get; set; }
        public string Reason { get; set; } = string.Empty;
    }

    public class TargetGrammarEvaluationDto
    {
        public int Id { get; set; }
        public string Pattern { get; set; } = string.Empty;
        public string Meaning { get; set; } = string.Empty;
        public string? ExampleSentence { get; set; }
        public int MasteryScore { get; set; }
        /// <summary>"UsedWell" | "UsedEquivalent" | "NeedsPractice" | "NotAttempted"</summary>
        public string Status { get; set; } = "NotAttempted";
        public string? MatchedExpression { get; set; }
        public string Reason { get; set; } = string.Empty;
    }

    public class RecommendedShadowingDialogueDto
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public string JLPTLevel { get; set; } = "N5";
        public int? ScenarioId { get; set; }
        public string MatchReason { get; set; } = string.Empty;
        public int Score { get; set; }
        public int SentencesCount { get; set; }
    }
}
