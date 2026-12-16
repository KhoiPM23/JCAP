using System.Text.Json;
using System.Text.RegularExpressions;
using JCAP.Data;
using JCAP.DTOs.Learning;
using JCAP.DTOs.Roleplay;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

/// <summary>Builds the learner's review list from recorded attempts, regardless of where the learner practised.</summary>
public sealed partial class LearningRecommendationService(AppDbContext db)
{
    private const int VocabularyLimit = 10;
    private static readonly JsonSerializerOptions FeedbackJson = new(JsonSerializerDefaults.Web);

    public async Task<List<LearnerVocabularyRecommendation>> GetVocabulariesAsync(
        string userId, CancellationToken cancellationToken = default)
    {
        var quiz = db.FlashcardQuizAttemptItems.AsNoTracking()
            .Where(item => item.UserId == userId && item.VocabularyId.HasValue && !item.IsSkipped);
        var flashcard = db.FlashcardReviewLogs.AsNoTracking()
            .Where(review => review.UserId == userId && review.VocabularyId.HasValue && !review.Session.IsExtraPractice);

        var quizSuccesses = await quiz.Where(item => item.IsCorrect)
            .GroupBy(item => item.VocabularyId!.Value)
            .Select(group => new { Id = group.Key, At = group.Max(item => item.AnsweredAt) })
            .ToListAsync(cancellationToken);
        var flashcardSuccesses = await flashcard
            .Where(review => review.Rating == FlashcardRating.Good || review.Rating == FlashcardRating.Easy)
            .GroupBy(review => review.VocabularyId!.Value)
            .Select(group => new { Id = group.Key, At = group.Max(review => review.ReviewedAt) })
            .ToListAsync(cancellationToken);
        var resolvedAt = quizSuccesses.Concat(flashcardSuccesses)
            .GroupBy(success => success.Id)
            .ToDictionary(group => group.Key, group => group.Max(success => success.At));

        var outstanding = new Dictionary<int, VocabularyMistakes>();
        void AddMistake(int id, Mistake mistake)
        {
            if (resolvedAt.TryGetValue(id, out var successAt) && mistake.At <= successAt)
                return;

            if (outstanding.TryGetValue(id, out var history))
                history.Add(mistake);
            else
                outstanding.Add(id, new VocabularyMistakes(mistake));
        }

        await foreach (var item in quiz.Where(item => !item.IsCorrect)
            .Select(item => new { Id = item.VocabularyId!.Value, item.AnsweredAt })
            .AsAsyncEnumerable().WithCancellation(cancellationToken))
        {
            AddMistake(item.Id, new Mistake(item.AnsweredAt, 1, "Bạn từng trả lời sai mục này trong quiz."));
        }

        await foreach (var review in flashcard.Where(review => review.Rating == FlashcardRating.Again)
            .Select(review => new { Id = review.VocabularyId!.Value, review.ReviewedAt })
            .AsAsyncEnumerable().WithCancellation(cancellationToken))
        {
            AddMistake(review.Id, new Mistake(review.ReviewedAt, 1, "Bạn đã chọn Học lại khi ôn thẻ này."));
        }

        foreach (var (id, mistake) in await ReadConversationMistakesAsync(userId, cancellationToken))
            AddMistake(id, mistake);

        if (outstanding.Count == 0)
            return [];

        var ids = outstanding.Keys.ToArray();
        var vocabulary = await LearnerLearningService.VisibleVocabulary(db)
            .Where(item => ids.Contains(item.Id))
            .Select(item => new { item.Id, item.Word, item.Reading, item.Meaning, item.JLPTLevel })
            .ToListAsync(cancellationToken);

        return vocabulary
            .OrderByDescending(item => outstanding[item.Id].Severity)
            .ThenByDescending(item => outstanding[item.Id].Count)
            .ThenByDescending(item => outstanding[item.Id].LatestAt)
            .ThenBy(item => item.Id)
            .Take(VocabularyLimit)
            .Select(item =>
            {
                var history = outstanding[item.Id];
                var evidence = history.Feedback ?? history.Latest;
                return new LearnerVocabularyRecommendation(
                    item.Id, item.Word, item.Reading, item.Meaning, item.JLPTLevel ?? "N5",
                    history.Latest.Reason, evidence.LearnerSentence, evidence.SuggestedSentence, evidence.ConversationResultId);
            })
            .ToList();
    }

    private async Task<List<(int Id, Mistake Mistake)>> ReadConversationMistakesAsync(
        string userId, CancellationToken cancellationToken)
    {
        var candidates = new List<ConversationMistake>();
        var turns = db.RoleplayMessages.AsNoTracking()
            .Where(message => message.Sender == "User" && message.LinguisticFeedbackJson != null
                && message.RoleplaySession!.UserId == userId && message.RoleplaySession.SessionType == "Standard"
                && message.RoleplaySession.Status == "Completed" && message.RoleplaySession.Result != null)
            .Select(message => new
            {
                message.JapaneseText,
                message.LinguisticFeedbackJson,
                ResultId = message.RoleplaySession!.Result!.Id,
                At = message.RoleplaySession.Result.CompletedAt,
            })
            .AsAsyncEnumerable();

        await foreach (var turn in turns.WithCancellation(cancellationToken))
        {
            LinguisticFeedbackDto? feedback;
            try
            {
                feedback = JsonSerializer.Deserialize<LinguisticFeedbackDto>(turn.LinguisticFeedbackJson!, FeedbackJson);
            }
            catch (JsonException)
            {
                continue;
            }

            if (feedback == null || feedback.EvaluationSource != "AI" || string.IsNullOrWhiteSpace(turn.JapaneseText)
                || string.IsNullOrWhiteSpace(feedback.NaturalAlternative) || feedback.NaturalAlternative == turn.JapaneseText)
                continue;

            var details = feedback.Details ?? [];
            var matches = new Dictionary<string, int>(StringComparer.Ordinal);
            foreach (var detail in details)
            {
                int severity = detail?.Type?.ToLowerInvariant() switch { "error" => 2, "warning" => 1, _ => 0 };
                if (severity == 0 || detail?.Aspect?.Contains("từ vựng", StringComparison.OrdinalIgnoreCase) != true
                    || string.IsNullOrWhiteSpace(detail.Comment))
                    continue;

                foreach (Match match in JapaneseWords().Matches(detail.Comment))
                {
                    var word = match.Value;
                    if (feedback.NaturalAlternative.Contains(word, StringComparison.Ordinal)
                        && !turn.JapaneseText.Contains(word, StringComparison.Ordinal))
                        matches[word] = Math.Max(matches.GetValueOrDefault(word), severity);
                }
            }

            if (matches.Count > 0)
                candidates.Add(new ConversationMistake(matches, turn.At, turn.JapaneseText, feedback.NaturalAlternative, turn.ResultId));
        }

        var words = candidates.SelectMany(candidate => candidate.Words.Keys).Distinct().ToArray();
        if (words.Length == 0)
            return [];

        // Resolve against the full catalog so hiding a homonym cannot make an ambiguous match look unique.
        var entries = await db.Vocabularies.AsNoTracking()
            .Where(item => words.Contains(item.Word))
            .Select(item => new { item.Id, item.Word })
            .ToListAsync(cancellationToken);
        var exactMatches = entries.GroupBy(item => item.Word, StringComparer.Ordinal)
            .Where(group => group.Count() == 1)
            .ToDictionary(group => group.Key, group => group.Single().Id, StringComparer.Ordinal);

        var mistakes = new List<(int, Mistake)>();
        foreach (var candidate in candidates)
        {
            // A free-text correction mentioning several catalog words does not identify which one to practise.
            var matchingWords = candidate.Words.Where(item => exactMatches.ContainsKey(item.Key)).ToList();
            if (matchingWords.Count != 1)
                continue;

            var matched = matchingWords[0];
            mistakes.Add((exactMatches[matched.Key], new Mistake(
                candidate.At, matched.Value, "Từ này xuất hiện trong câu sửa ở buổi hội thoại.",
                candidate.LearnerSentence, candidate.SuggestedSentence, candidate.ResultId)));
        }
        return mistakes;
    }

    [GeneratedRegex(@"[\p{IsCJKUnifiedIdeographs}\p{IsHiragana}\p{IsKatakana}々]+", RegexOptions.CultureInvariant)]
    private static partial Regex JapaneseWords();

    private sealed record ConversationMistake(
        Dictionary<string, int> Words, DateTime At, string LearnerSentence, string SuggestedSentence, int ResultId);

    private sealed record Mistake(
        DateTime At, int Severity, string Reason, string? LearnerSentence = null,
        string? SuggestedSentence = null, int? ConversationResultId = null);

    private sealed class VocabularyMistakes(Mistake first)
    {
        public Mistake Latest { get; private set; } = first;
        public Mistake? Feedback { get; private set; } = first.ConversationResultId.HasValue ? first : null;
        public DateTime LatestAt => Latest.At;
        public int Severity { get; private set; } = first.Severity;
        public int Count { get; private set; } = 1;

        public void Add(Mistake mistake)
        {
            Count++;
            Severity = Math.Max(Severity, mistake.Severity);
            if (mistake.At > Latest.At)
                Latest = mistake;
            if (mistake.ConversationResultId.HasValue && (Feedback is null || mistake.At > Feedback.At))
                Feedback = mistake;
        }
    }
}
