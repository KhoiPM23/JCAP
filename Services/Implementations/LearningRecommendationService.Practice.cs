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
            roleplayHistory.OrderByDescending(entry => entry.Latest.CompletedAt).Take(6).Select(entry => entry.ConfigurationId).ToArray(),
            shadowing.OrderByDescending(entry => entry.Latest.CompletedAt).Take(6).Select(entry => entry.DialogueId).ToArray(),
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
        int MatchRank(int desired, int min = 1, int max = 3) =>
            eligible.Select(item => item.Rank).Distinct()
                .Where(rank => rank >= min && rank <= max)
                .OrderBy(rank => Math.Abs(rank - desired)).ThenBy(rank => rank)
                .FirstOrDefault(desired);

        var standard = MatchRank(baseRank);
        // The planner still needs lower-level alternatives for its own target level.
        var consolidate = window.IsPage ? standard : MatchRank(Math.Max(1, baseRank - 1), max: baseRank);
        var challenge = MatchRank(Math.Min(3, baseRank + 1), min: baseRank);

        // Reopen only a fully deferred group at the requested difficulty, before building the suggestions.
        if (window.RefreshMode != null && window.Deferred is { Count: > 0 } deferred)
        {
            var selectedRank = window.RefreshMode switch
            {
                "challenge" => challenge,
                "consolidate" => consolidate,
                _ => standard
            };
            var group = eligible.Where(item => item.Rank == selectedRank).ToList();
            if (group.Count > 0 && group.All(item => !window.IsVisible(kind, item.Id)))
                foreach (var item in group) deferred.Remove($"{kind}-{item.Id}");
        }

        var split = window.IsPage && baseRank == 3 && standard == challenge;
        var current = PickPracticeSuggestions(eligible, window, kind, standard, reserveChallenge: split);
        return new(
            PracticeLevel(baseRank),
            consolidate == standard ? current : PickPracticeSuggestions(eligible, window, kind, consolidate),
            current,
            PickPracticeSuggestions(eligible, window, kind, challenge, split));
    }

    private LearnerPracticeSuggestionList<T> PickPracticeSuggestions<T>(
        List<PracticeCandidate<T>> eligible, RecommendationWindow window, string kind, int desiredRank, bool challengeAtSameLevel = false, bool reserveChallenge = false)
    {
        var matching = eligible.Where(item => item.Rank == desiredRank).ToList();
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

        if (reserveChallenge || challengeAtSameLevel)
        {
            var basicCount = Math.Min(PracticeSuggestionLimit, (ordered.Count + 1) / 2);
            ordered = challengeAtSameLevel
                ? ordered.Skip(basicCount).OrderBy(item => item.NeedsReview).ThenByDescending(item => item.Workload).ToList()
                : ordered.Take(basicCount).ToList();
        }

        var selected = window.SelectPage(ordered, PracticeSuggestionLimit, rotateShortList: true);
        return new(PracticeLevel(desiredRank),
            selected.Select(item => item.Suggestion).ToList());
    }

    private static int LevelRank(string level) => level switch { "N4" => 2, "N3" => 3, _ => 1 };
    private static string PracticeLevel(int rank) => rank switch { 2 => "N4", 3 => "N3", _ => "N5" };

    private sealed record PracticeHistory(int BaseRank, string LevelReason, Dictionary<string, int> RecentTopics,
        int[] RecentConfigurations, int[] RecentDialogues,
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
        string ReasonKind, int MatchingSentences, T Suggestion, int Workload = 0);
}
