using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearningRecommendationService
{
    private const int PracticeSuggestionLimit = 3;
    private const string StandaloneShadowingTopic = "SHADOWING_GENERAL";

    private async Task<PracticeHistory> GetPracticeHistoryAsync(string userId, CancellationToken cancellationToken)
    {
        var roleplayHistory = await db.RoleplayResults.AsNoTracking()
            .Where(result => result.UserId == userId && result.RoleplaySession!.UserId == userId
                && result.RoleplaySession.SessionType == "Standard" && result.RoleplaySession.Status == "Completed"
                && result.RoleplaySession.ScenarioLevelConfigurationId != null)
            .GroupBy(result => result.RoleplaySession!.ScenarioLevelConfigurationId!.Value)
            .Select(group => new
            {
                ConfigurationId = group.Key,
                Latest = group.OrderByDescending(result => result.CompletedAt).ThenByDescending(result => result.Id)
                    .Select(result => new
                    {
                        result.PassStatus,
                        result.CompletedAt,
                        Scenario = result.RoleplaySession!.ScenarioLevelConfiguration!.Scenario!
                    }).First()
            })
            .ToListAsync(cancellationToken);

        var shadowing = await db.ShadowingPracticeSessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.IsActive)
            .GroupBy(session => session.ShadowingDialogueId)
            .Select(group => new
            {
                DialogueId = group.Key,
                Latest = group.OrderByDescending(session => session.CompletedAt).ThenByDescending(session => session.Id)
                    .Select(session => new
                    {
                        session.CompletedAt, session.WeightedOverallScore, session.ScoredSentenceCount,
                        session.LearnerSentenceCount, Scenario = session.ShadowingDialogue!.Scenario
                    }).First()
            })
            .ToListAsync(cancellationToken);

        var recentTopics = roleplayHistory.Select(entry =>
                (entry.Latest.CompletedAt, Topic: ScenarioService.ResolveScenarioTopicCode(entry.Latest.Scenario)))
            .Concat(shadowing.Select(entry => (entry.Latest.CompletedAt, Topic: ShadowingTopic(entry.Latest.Scenario))))
            .OrderByDescending(entry => entry.CompletedAt).Take(6)
            .Select(entry => entry.Topic)
            .Distinct(StringComparer.Ordinal)
            .Select((topic, index) => (topic, index))
            .ToDictionary(entry => entry.topic, entry => entry.index, StringComparer.Ordinal);

        var (baseRank, levelReason) = await GetPracticeLevelAsync(userId, cancellationToken);
        return new(baseRank, levelReason, recentTopics,
            roleplayHistory.ToDictionary(entry => entry.ConfigurationId, entry => entry.Latest.PassStatus),
            shadowing.ToDictionary(entry => entry.DialogueId, entry => new ShadowingOutcome(
                entry.Latest.WeightedOverallScore, entry.Latest.ScoredSentenceCount, entry.Latest.LearnerSentenceCount,
                entry.Latest.CompletedAt)));
    }

    internal async Task<string> SuggestedLevelAsync(string userId, CancellationToken ct) =>
        PracticeLevel((await GetPracticeLevelAsync(userId, ct)).Rank);

    private async Task<(int Rank, string LevelReason)> GetPracticeLevelAsync(
        string userId, CancellationToken cancellationToken)
    {
        var profile = await db.LearnerIntelligenceProfiles.AsNoTracking()
            .SingleOrDefaultAsync(entry => entry.UserId == userId, cancellationToken);
        if (profile != null)
        {
            int completed = await TelemetryEvaluatorService.CountCompletedStandardSessionsAsync(db, userId, cancellationToken);
            if (completed > 0)
            {
                var recent = await TelemetryEvaluatorService.GetRecentStandardResultsAsync(db, userId, 6, cancellationToken);
                int failed = recent.TakeWhile(result => !result.PassStatus).Count();
                bool hasVoice = await TelemetryEvaluatorService.CountVoiceStandardTurnsAsync(db, userId, cancellationToken) > 0;
                double proficiency = TelemetryEvaluatorService.ComputeEffectiveAlignedProficiency(profile, completed, hasVoice);
                var level = TelemetryEvaluatorService.DeriveDynamicJlptLevel(profile.ThetaEstimate, proficiency, failed);
                return (LevelRank(level), "Phù hợp với mức luyện từ hồ sơ năng lực của bạn.");
            }
        }

        var placementLevel = await db.Users.AsNoTracking()
            .Where(user => user.Id == userId && user.PlacementTestStatus == "Completed")
            .Select(user => user.InitialEstimatedLevel)
            .SingleOrDefaultAsync(cancellationToken);
        return placementLevel?.Trim().ToUpperInvariant().Split('-')[0] switch
        {
            "N4" => (2, "Gợi ý dựa trên kết quả xếp lớp của bạn."),
            "N3" => (3, "Gợi ý dựa trên kết quả xếp lớp của bạn."),
            "N5" => (1, "Gợi ý dựa trên kết quả xếp lớp của bạn."),
            _ => (1, "Gợi ý theo mức luyện cho người mới bắt đầu.")
        };
    }

    private LearnerPracticeRecommendations<T> GroupPracticeSuggestions<T>(int baseRank, List<PracticeCandidate<T>> eligible,
        RecommendationWindow window, string kind)
    {
        return new(
            PracticeLevel(baseRank),
            PickPracticeSuggestions(eligible, window, kind, Math.Max(1, baseRank - 1), maxRank: baseRank),
            PickPracticeSuggestions(eligible, window, kind, baseRank),
            PickPracticeSuggestions(eligible, window, kind, Math.Min(3, baseRank + 1), minRank: baseRank));
    }

    private LearnerPracticeSuggestionList<T> PickPracticeSuggestions<T>(
        List<PracticeCandidate<T>> eligible, RecommendationWindow window, string kind, int desiredRank, int minRank = 1, int maxRank = 3)
    {
        var matching = eligible.Where(item => item.Rank == desiredRank).ToList();
        if (matching.Count == 0)
        {
            var fallbackRank = eligible.Select(item => item.Rank).Distinct()
                .Where(rank => rank >= minRank && rank <= maxRank)
                .OrderBy(rank => Math.Abs(rank - desiredRank)).ThenBy(rank => rank)
                .FirstOrDefault();
            matching = eligible.Where(item => item.Rank == fallbackRank).ToList();
        }

        var day = DateOnly.FromDateTime((clock ?? TimeProvider.System).GetUtcNow().UtcDateTime.AddHours(7)).DayNumber;
        var ids = matching.Select(item => item.Id).Distinct().Order().ToArray();
        var dailyOrder = ids.Select((id, index) => (id, index))
            .ToDictionary(pair => pair.id, pair => (pair.index + day) % ids.Length);
        var ordered = matching.Where(item => window.IsVisible(kind, item.Id))
            .OrderBy(item => item.FocusPriority)
            .ThenByDescending(item => item.NeedsReview)
            .ThenByDescending(item => item.MatchingSentences)
            .ThenBy(item => item.TopicRank)
            .ThenBy(item => item.ReasonKind == "level" ? dailyOrder[item.Id] : item.Id)
            .DistinctBy(item => item.Id)
            .ToList();

        // Keep the related item in the first batch without losing the displaced review on refresh.
        if (ordered.Count > PracticeSuggestionLimit && ordered.Take(PracticeSuggestionLimit).All(item => item.ReasonKind == "review")
            && ordered.FirstOrDefault(item => item.ReasonKind == "related") is { } related)
        {
            ordered.Remove(related);
            ordered.Insert(PracticeSuggestionLimit - 1, related);
        }

        var selected = window.SelectPage(ordered, PracticeSuggestionLimit);
        return new(PracticeLevel(matching.Count == 0 ? desiredRank : matching[0].Rank),
            selected.Select(item => item.Suggestion).ToList());
    }

    private static int LevelRank(string level) => level switch { "N4" => 2, "N3" => 3, _ => 1 };
    private static string PracticeLevel(int rank) => rank switch { 2 => "N4", 3 => "N3", _ => "N5" };

    private sealed record PracticeHistory(int BaseRank, string LevelReason, Dictionary<string, int> RecentTopics,
        Dictionary<int, bool> RoleplayPasses, Dictionary<int, ShadowingOutcome> ShadowingResults);

    private static string ShadowingTopic(Scenario? scenario) =>
        scenario == null ? StandaloneShadowingTopic : ScenarioService.ResolveScenarioTopicCode(scenario);

    private sealed record ShadowingOutcome(int Score, int ScoredSentences, int LearnerSentences, DateTime CompletedAt)
    {
        public bool FullyPractised => LearnerSentences > 0 && ScoredSentences >= LearnerSentences;
        public bool NeedsReview => ScoredSentences > 0 && (!FullyPractised || Score < ShadowingScoring.YellowMinScore);
        public bool Passed => FullyPractised && Score >= ShadowingScoring.YellowMinScore;
    }

    private sealed record PracticeCandidate<T>(int Id, int Rank, int FocusPriority, bool NeedsReview, int TopicRank,
        string ReasonKind, int MatchingSentences, T Suggestion);
}
