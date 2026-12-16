using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearningRecommendationService
{
    private const int ScenarioLimit = 3;

    private async Task<LearnerScenarioRecommendations> GetScenarioRecommendationsAsync(
        string userId, IReadOnlyList<(bool IsGrammar, LearnerContentRecommendation Recommendation)> pending,
        CancellationToken cancellationToken)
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

        var shadowingHistory = await db.ShadowingPracticeSessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.IsActive)
            .OrderByDescending(session => session.CompletedAt).ThenBy(session => session.Id)
            .Take(6)
            .Select(session => new { session.CompletedAt, Scenario = session.ShadowingDialogue!.Scenario })
            .ToListAsync(cancellationToken);

        var recentTopics = roleplayHistory.Select(entry => (entry.Latest.CompletedAt, Scenario: (Scenario?)entry.Latest.Scenario))
            .Concat(shadowingHistory.Select(entry => (entry.CompletedAt, entry.Scenario)))
            .OrderByDescending(entry => entry.CompletedAt).Take(6)
            .Where(entry => entry.Scenario != null)
            .Select(entry => ScenarioService.ResolveScenarioTopicCode(entry.Scenario!))
            .Distinct(StringComparer.Ordinal)
            .Select((topic, index) => (topic, index))
            .ToDictionary(entry => entry.topic, entry => entry.index, StringComparer.Ordinal);

        var (baseRank, levelReason) = await GetPracticeLevelAsync(userId, cancellationToken);
        var latestPass = roleplayHistory.ToDictionary(entry => entry.ConfigurationId, entry => entry.Latest.PassStatus);
        var candidates = await db.ScenarioLevelConfigurations.AsNoTracking().AsSplitQuery()
            .Where(level => level.Status == "Published" && level.Scenario!.IsActive
                && (level.JLPTLevel == "N5" || level.JLPTLevel == "N4" || level.JLPTLevel == "N3"))
            .Select(level => new
            {
                level.Id, level.ScenarioId, level.JLPTLevel, level.Title, level.Scenario,
                Words = level.TargetVocabularies.Select(word => new { word.VocabularyId, word.Word }).ToList(),
                Patterns = level.TargetGrammars.Select(grammar => new { grammar.GrammarId, grammar.Pattern }).ToList()
            })
            .ToListAsync(cancellationToken);

        var eligible = candidates
            .Where(level => !latestPass.GetValueOrDefault(level.Id))
            .Select(level =>
            {
                var topic = ScenarioService.ResolveScenarioTopicCode(level.Scenario!);
                int weaknessIndex = -1;
                for (int index = 0; index < pending.Count; index++)
                {
                    var (grammar, item) = pending[index];
                    var matches = grammar
                        ? level.Patterns.Any(target => target.GrammarId.HasValue ? target.GrammarId == item.Id
                            : NormalizePattern(target.Pattern) == NormalizePattern(item.Text))
                        : level.Words.Any(target => target.VocabularyId.HasValue ? target.VocabularyId == item.Id
                            : target.Word.Trim() == item.Text);
                    if (matches)
                    {
                        weaknessIndex = index;
                        break;
                    }
                }

                var hasFailed = latestPass.ContainsKey(level.Id);
                var topicRank = recentTopics.GetValueOrDefault(topic, int.MaxValue);
                bool hasRelatedTopic = topicRank != int.MaxValue;
                string kind = weaknessIndex >= 0 || hasFailed ? "review" : hasRelatedTopic ? "related" : "level";
                string reason = weaknessIndex >= 0
                    ? $"Luyện lại {(pending[weaknessIndex].IsGrammar ? "mẫu ngữ pháp" : "từ")} {pending[weaknessIndex].Recommendation.Text}."
                    : hasFailed ? "Bạn chưa đạt ở lần luyện gần nhất."
                    : hasRelatedTopic ? $"Chủ đề liên quan đến {ScenarioService.GetTopicMetadata(topic).Name.ToLowerInvariant()}."
                    : levelReason;
                var title = string.IsNullOrWhiteSpace(level.Title) ? level.Scenario!.Title : level.Title;
                return new ScenarioPracticeCandidate(LevelRank(level.JLPTLevel), weaknessIndex, hasFailed, topicRank,
                    new LearnerScenarioRecommendation(level.ScenarioId, title, level.JLPTLevel, kind, reason));
            })
            .ToList();

        return new(
            PracticeLevel(baseRank),
            PickScenarios(eligible, Math.Max(1, baseRank - 1), baseRank, "consolidate"),
            PickScenarios(eligible, baseRank, baseRank, "standard"),
            PickScenarios(eligible, Math.Min(3, baseRank + 1), baseRank, "challenge"));
    }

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

    private static LearnerScenarioSuggestionList PickScenarios(
        List<ScenarioPracticeCandidate> eligible, int desiredRank, int baseRank, string mode)
    {
        var matching = eligible.Where(item => item.Rank == desiredRank).ToList();
        if (matching.Count == 0)
        {
            var fallbackRank = eligible.Select(item => item.Rank).Distinct()
                .Where(rank => mode == "consolidate" ? rank <= baseRank : mode != "challenge" || rank >= baseRank)
                .OrderBy(rank => Math.Abs(rank - desiredRank)).ThenBy(rank => rank)
                .FirstOrDefault();
            matching = eligible.Where(item => item.Rank == fallbackRank).ToList();
        }

        var ordered = matching
            .OrderBy(item => item.WeaknessIndex < 0 ? int.MaxValue : item.WeaknessIndex)
            .ThenByDescending(item => item.HasFailed)
            .ThenBy(item => item.TopicRank)
            .ThenBy(item => item.Suggestion.ScenarioId)
            .DistinctBy(item => item.Suggestion.ScenarioId)
            .Select(item => item.Suggestion)
            .ToList();

        var selected = ordered.Take(ScenarioLimit).ToList();
        if (selected.Count == ScenarioLimit && selected.All(item => item.ReasonKind == "review")
            && ordered.FirstOrDefault(item => item.ReasonKind == "related") is { } related)
            selected[^1] = related;

        return new(PracticeLevel(matching.Count == 0 ? desiredRank : matching[0].Rank), selected);
    }

    private static int LevelRank(string level) => level switch { "N4" => 2, "N3" => 3, _ => 1 };
    private static string PracticeLevel(int rank) => rank switch { 2 => "N4", 3 => "N3", _ => "N5" };

    private sealed record ScenarioPracticeCandidate(int Rank, int WeaknessIndex, bool HasFailed, int TopicRank,
        LearnerScenarioRecommendation Suggestion);
}
