using System.Text.Json;
using JCAP.DTOs.Learning;
using JCAP.DTOs.Shadowing;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearningRecommendationService
{
    private const int RequiredShadowingSentences = 2;

    private async Task<LearnerPracticeRecommendations<LearnerShadowingRecommendation>> GetShadowingRecommendationsAsync(
        string userId, PracticeHistory history, DateTimeOffset? pageTime, CancellationToken cancellationToken)
    {
        var dialogues = await db.ShadowingDialogues.AsNoTracking()
            .Where(dialogue => dialogue.IsActive && (dialogue.Scenario == null || dialogue.Scenario.IsActive)
                && dialogue.Sentences.Any(sentence => sentence.JapaneseText != "")
                && (dialogue.JLPTLevel == "N5" || dialogue.JLPTLevel == "N4" || dialogue.JLPTLevel == "N3"))
            .Select(dialogue => new { dialogue.Id, dialogue.JLPTLevel, dialogue.Title, dialogue.Scenario, SentenceCount = dialogue.Sentences.Count })
            .ToListAsync(cancellationToken);

        if (dialogues.Count == 0)
            return GroupPracticeSuggestions<LearnerShadowingRecommendation>(history.BaseRank, [], pageTime);

        var dialogueIds = dialogues.Select(dialogue => dialogue.Id).ToArray();
        var (soundEvidence, matchingSentences, focus) = await ShadowingEvidenceAsync(userId, dialogueIds, false, cancellationToken);

        var candidates = new List<PracticeCandidate<LearnerShadowingRecommendation>>();
        foreach (var dialogue in dialogues)
        {
            history.ShadowingResults.TryGetValue(dialogue.Id, out var outcome);
            var topic = ShadowingTopic(dialogue.Scenario);
            int topicRank = history.RecentTopics.GetValueOrDefault(topic, int.MaxValue);
            int focusRank = focus.FindIndex(type => matchingSentences.ContainsKey((dialogue.Id, type))
                && (outcome?.Passed != true || soundEvidence[type].LatestMistake > outcome.CompletedAt));
            if (outcome?.Passed == true && focusRank < 0)
                continue;
            bool needsReview = outcome?.NeedsReview == true;
            int soundCount = 0;
            string reasonKind;
            string reason;
            if (focusRank >= 0)
            {
                var type = focus[focusRank];
                soundCount = matchingSentences[(dialogue.Id, type)];
                reasonKind = "review";
                reason = $"Luyện {ShadowingSessionInsightsService.FocusLabel(type)} sau khi kết quả chấm ghi nhận lỗi ở {soundEvidence[type].Count} câu khác nhau.";
            }
            else if (needsReview)
            {
                reasonKind = "review";
                reason = outcome!.FullyPractised ? "Lần luyện gần nhất còn nhiều chỗ đọc chưa khớp câu mẫu."
                    : "Bài này còn câu bạn chưa hoàn thành.";
            }
            else if (topicRank != int.MaxValue)
            {
                reasonKind = "related";
                var topicName = topic == StandaloneShadowingTopic ? "giao tiếp tình huống"
                    : ScenarioService.GetTopicMetadata(topic).Name.ToLowerInvariant();
                reason = $"Chủ đề liên quan đến {topicName}.";
            }
            else
            {
                reasonKind = "level";
                reason = history.LevelReason;
            }

            candidates.Add(new(dialogue.Id, LevelRank(dialogue.JLPTLevel), focusRank < 0 ? int.MaxValue : focusRank,
                needsReview, topicRank, reasonKind, soundCount,
                new(dialogue.Id, dialogue.Title, dialogue.JLPTLevel, reasonKind, reason), dialogue.SentenceCount));
        }

        return GroupPracticeSuggestions(history.BaseRank, candidates, pageTime);
    }

    internal async Task<(Dictionary<string, ShadowingFocusEvidence> Evidence, Dictionary<(int DialogueId, string Type), int> Matches, List<string> Focus)> ShadowingEvidenceAsync(
        string userId, int[] dialogueIds, bool submittedOnly, CancellationToken cancellationToken)
    {
        var evaluations = db.ShadowingSentenceEvaluations.AsNoTracking()
            .Where(item => item.UserId == userId && item.OverallScore != null && item.DiffTokensJson != "[]"
                && item.EvaluationStatus != "unavailable" && item.EvaluationStatus != "failed"
                && ((!submittedOnly && item.ShadowingPracticeSessionId == null) || (item.ShadowingPracticeSessionId != null && item.ShadowingPracticeSession!.IsActive && item.ShadowingPracticeSession.UserId == userId))
                && dialogueIds.Contains(item.ShadowingSentence!.ShadowingDialogueId));

        var soundEvidence = ShadowingSessionInsightsService.FocusTypes.ToDictionary(type => type, _ => new ShadowingFocusEvidence());
        var matchingSentences = new Dictionary<(int DialogueId, string Type), int>();
        if (await evaluations.AnyAsync(cancellationToken))
        {
            var readings = await db.ShadowingSentenceAssets.AsNoTracking()
                .Where(asset => asset.IsActive && asset.VoiceId == null
                    && asset.SourceText == asset.ShadowingSentence!.JapaneseText
                    && dialogueIds.Contains(asset.ShadowingSentence.ShadowingDialogueId))
                .Select(asset => new { asset.ShadowingSentenceId, asset.ShadowingSentence!.ShadowingDialogueId, asset.MoraSequence })
                .ToListAsync(cancellationToken);

            var soundBySentence = new HashSet<(int SentenceId, string Type)>();
            foreach (var reading in readings)
            {
                foreach (var type in soundEvidence.Keys)
                {
                    if (ShadowingSessionInsightsService.HasFeature(reading.MoraSequence, type)
                        && soundBySentence.Add((reading.ShadowingSentenceId, type)))
                    {
                        var key = (reading.ShadowingDialogueId, type);
                        matchingSentences[key] = matchingSentences.GetValueOrDefault(key) + 1;
                    }
                }
            }

            await foreach (var evaluation in evaluations
                .OrderBy(item => item.CreatedAt).ThenBy(item => item.Id)
                .Select(item => new { item.ShadowingSentenceId, item.ShadowingSentence!.JapaneseText,
                    item.DiffTokensJson, Score = item.OverallScore!.Value, item.CreatedAt })
                .AsAsyncEnumerable().WithCancellation(cancellationToken))
            {
                var text = JapaneseMora.Normalize(evaluation.JapaneseText);
                if (text.Length == 0 || !TryReadShadowingComparison(evaluation.DiffTokensJson, out var tokens))
                    continue;

                bool isClean = evaluation.Score >= ShadowingScoring.GreenMinScore
                    && tokens.All(token => token.Status == "correct");
                var errors = tokens.Where(token => token.Status is "mismatched" or "missing")
                    .SelectMany(token => (token.Issues ?? []).Select(issue => issue?.ErrorType).Append(token.ErrorType))
                    .OfType<string>().ToHashSet(StringComparer.Ordinal);

                foreach (var (type, evidence) in soundEvidence)
                {
                    if (errors.Contains(type))
                    {
                        evidence.AddMistake(text, evaluation.CreatedAt);
                    }
                    else if (isClean && (evidence.HasMistake(text) || soundBySentence.Contains((evaluation.ShadowingSentenceId, type))))
                    {
                        evidence.AddCleanSentence(text, submittedOnly);
                    }
                }
            }
        }

        var focus = soundEvidence.Where(entry => entry.Value.Count >= RequiredShadowingSentences)
            .OrderByDescending(entry => entry.Value.Count).ThenByDescending(entry => entry.Value.LatestMistake)
            .Select(entry => entry.Key).ToList();

        return (soundEvidence, matchingSentences, focus);
    }

    private static bool TryReadShadowingComparison(string value, out List<ShadowingDiffTokenDto> tokens)
    {
        try
        {
            tokens = JsonSerializer.Deserialize<List<ShadowingDiffTokenDto>>(value, FeedbackJson) ?? [];
            return tokens.Count > 0 && tokens.All(token => token != null);
        }
        catch (JsonException)
        {
            tokens = [];
            return false;
        }
    }

    internal sealed class ShadowingFocusEvidence
    {
        private readonly HashSet<string> mistakes = new(StringComparer.Ordinal);
        private readonly HashSet<string> cleanSentences = new(StringComparer.Ordinal);

        public int Count => mistakes.Count;
        public DateTime LatestMistake { get; private set; }
        public bool HasMistake(string sentence) => mistakes.Contains(sentence);

        public void AddMistake(string sentence, DateTime when)
        {
            mistakes.Add(sentence);
            cleanSentences.Clear();
            LatestMistake = when;
        }

        public void AddCleanSentence(string sentence, bool requireTwoClean)
        {
            if (mistakes.Count == 0)
                return;

            // A clean retry resolves that sentence. Two clean examples also resolve the same sound in other sentences.
            if (!requireTwoClean) mistakes.Remove(sentence);
            cleanSentences.Add(sentence);
            if (mistakes.Count == 0 || cleanSentences.Count >= RequiredShadowingSentences)
            {
                mistakes.Clear();
                cleanSentences.Clear();
            }
        }
    }
}
