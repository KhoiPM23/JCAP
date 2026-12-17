using JCAP.DTOs.Learning;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearningRecommendationService
{
    private async Task<LearnerPracticeRecommendations<LearnerScenarioRecommendation>> GetScenarioRecommendationsAsync(
        PracticeHistory history, IReadOnlyList<(bool IsGrammar, LearnerContentRecommendation Recommendation)> pending,
        RecommendationWindow window, CancellationToken cancellationToken)
    {
        var candidates = await db.ScenarioLevelConfigurations.AsNoTracking().AsSplitQuery()
            .Where(level => level.Status == "Published" && level.Scenario!.IsActive
                && (level.JLPTLevel == "N5" || level.JLPTLevel == "N4" || level.JLPTLevel == "N3"))
            .Select(level => new
            {
                level.Id, level.ScenarioId, level.JLPTLevel, level.Title, level.CreditCost, level.Scenario, MissionCount = level.Missions.Count(m => m.IsActive),
                Words = level.TargetVocabularies.Select(word => new { word.VocabularyId, word.Word }).ToList(),
                Patterns = level.TargetGrammars.Select(grammar => new { grammar.GrammarId, grammar.Pattern }).ToList()
            })
            .ToListAsync(cancellationToken);

        var eligible = candidates
            .Where(level => !history.RoleplayPasses.GetValueOrDefault(level.Id))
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

                var hasFailed = history.RoleplayPasses.ContainsKey(level.Id);
                var topicRank = history.RecentTopics.GetValueOrDefault(topic, int.MaxValue);
                bool hasRelatedTopic = topicRank != int.MaxValue;
                string kind = weaknessIndex >= 0 || hasFailed ? "review" : hasRelatedTopic ? "related" : "level";
                string reason = weaknessIndex >= 0
                    ? $"Luyện lại {(pending[weaknessIndex].IsGrammar ? "mẫu ngữ pháp" : "từ")} {pending[weaknessIndex].Recommendation.Text}."
                    : hasFailed ? "Bạn chưa đạt ở lần luyện gần nhất."
                    : hasRelatedTopic ? $"Chủ đề liên quan đến {ScenarioService.GetTopicMetadata(topic).Name.ToLowerInvariant()}."
                    : history.LevelReason;
                var title = string.IsNullOrWhiteSpace(level.Title) ? level.Scenario!.Title : level.Title;
                return new PracticeCandidate<LearnerScenarioRecommendation>(level.ScenarioId, LevelRank(level.JLPTLevel),
                    weaknessIndex < 0 ? int.MaxValue : weaknessIndex, hasFailed, topicRank, kind, 0,
                    new LearnerScenarioRecommendation(level.ScenarioId, title, level.JLPTLevel, kind, reason, level.CreditCost), level.MissionCount);
            })
            .ToList();

        return GroupPracticeSuggestions(history.BaseRank, eligible, window, "scenario");
    }
}
