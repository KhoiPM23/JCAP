using System.Text.Json;
using System.Text.RegularExpressions;
using JCAP.Data;
using JCAP.DTOs.Learning;
using JCAP.DTOs.Roleplay;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

/// <summary>Builds the learner's review list from recorded attempts, regardless of where the learner practised.</summary>
public sealed partial class LearningRecommendationService(AppDbContext db, TimeProvider? clock = null)
{
    private static DateOnly RecommendationDay(DateTimeOffset at) =>
        DateOnly.FromDateTime(at.ToOffset(TimeSpan.FromHours(7)).DateTime);

    private const int VocabularyLimit = 10;
    private const int GrammarLimit = 5;
    private static readonly JsonSerializerOptions FeedbackJson = new(JsonSerializerDefaults.Web);

    public async Task<List<LearnerVocabularyRecommendation>> GetVocabulariesAsync(
        string userId, CancellationToken cancellationToken = default)
    {
        var ranked = await GetRankedRecommendationsAsync(userId, cancellationToken);
        return ranked.Where(row => !row.IsGrammar).Take(VocabularyLimit).Select(row => row.Recommendation)
            .Select(item => new LearnerVocabularyRecommendation(
            item.Id, item.Text, item.Reading, item.Meaning, item.JlptLevel, item.Reason,
            item.LearnerSentence, item.SuggestedSentence, item.ConversationResultId)).ToList();
    }

    public Task<LearnerLearningRecommendations> GetRecommendationsAsync(
        string userId, CancellationToken cancellationToken = default) =>
        BuildRecommendationsAsync(userId, default, cancellationToken);

    private async Task<LearnerLearningRecommendations> BuildRecommendationsAsync(
        string userId, DateTimeOffset? pageTime, CancellationToken cancellationToken)
    {
        var ranked = await GetRankedRecommendationsAsync(userId, cancellationToken);
        var history = await GetPracticeHistoryAsync(userId, cancellationToken);
        var words = ranked.Where(row => !row.IsGrammar)
            .Select(row => row.Recommendation).ToList();
        var patterns = ranked.Where(row => row.IsGrammar)
            .Select(row => row.Recommendation).ToList();
        var result = new LearnerLearningRecommendations(
            words.Take(VocabularyLimit).ToList(),
            patterns.Take(GrammarLimit).ToList(),
            ranked.Count,
            await GetScenarioRecommendationsAsync(history, ranked, pageTime, cancellationToken),
            await GetShadowingRecommendationsAsync(userId, history, pageTime, cancellationToken))
        {
            RecallItemCount = ranked.Count(row => row.Recommendation.NeedsRecall),
            TopContentKey = ranked.Count == 0 ? null : $"{(ranked[0].IsGrammar ? "grammar" : "vocabulary")}-{ranked[0].Recommendation.Id}"
        };
        if (!pageTime.HasValue) return result;

        var challengeLevel = PracticeLevel(Math.Min(3, history.BaseRank + 1));
        result = result with
        {
            ChallengeVocabularies = words.Where(w => w.JlptLevel == challengeLevel && (history.BaseRank < 3 || !result.Vocabularies.Any(b => b.Id == w.Id))).Take(VocabularyLimit).ToList(),
            ChallengeGrammars = patterns.Where(g => g.JlptLevel == challengeLevel && (history.BaseRank < 3 || !result.Grammars.Any(b => b.Id == g.Id))).Take(GrammarLimit).ToList()
        };
        await FillCatalogSuggestionsAsync(userId, history, pageTime.Value, result, cancellationToken);
        return result;
    }

    internal async Task<List<(bool IsGrammar, LearnerContentRecommendation Recommendation)>> GetRankedRecommendationsAsync(
        string userId, CancellationToken cancellationToken = default)
    {
        var quiz = db.FlashcardQuizAttemptItems.AsNoTracking()
            .Where(item => item.UserId == userId && !item.IsSkipped);
        var flashcard = db.FlashcardReviewLogs.AsNoTracking()
            .Where(review => review.UserId == userId && !review.Session.IsExtraPractice);

        var quizSuccesses = await quiz.Where(item => item.IsCorrect)
            .GroupBy(item => new { item.VocabularyId, item.GrammarId })
            .Select(group => new { group.Key.VocabularyId, group.Key.GrammarId, At = group.Max(item => item.AnsweredAt) })
            .ToListAsync(cancellationToken);
        var flashcardSuccesses = await flashcard
            .Where(review => review.Rating == FlashcardRating.Good || review.Rating == FlashcardRating.Easy)
            .GroupBy(review => new { review.VocabularyId, review.GrammarId })
            .Select(group => new { group.Key.VocabularyId, group.Key.GrammarId, At = group.Max(review => review.ReviewedAt) })
            .ToListAsync(cancellationToken);
        var quizResolvedAt = quizSuccesses.ToDictionary(item => new ContentKey(item.VocabularyId, item.GrammarId), item => item.At);
        var reviewedAt = quizSuccesses.Concat(flashcardSuccesses)
            .GroupBy(success => new ContentKey(success.VocabularyId, success.GrammarId))
            .ToDictionary(group => group.Key, group => group.Max(success => success.At));

        var outstanding = new Dictionary<ContentKey, MistakeHistory>();
        var earliest = new Dictionary<ContentKey, DateTime>();
        void AddMistake(ContentKey key, Mistake mistake)
        {
            if (key.VocabularyId.HasValue == key.GrammarId.HasValue) return;
            if (!earliest.TryGetValue(key, out var first) || mistake.At < first) earliest[key] = mistake.At;
            var cutoff = mistake.Source == "flashcard" ? reviewedAt : quizResolvedAt;
            if (cutoff.TryGetValue(key, out var successAt) && mistake.At <= successAt)
                return;

            if (outstanding.TryGetValue(key, out var history))
                history.Add(mistake);
            else
                outstanding.Add(key, new MistakeHistory(mistake));
        }

        await foreach (var item in quiz.Where(item => !item.IsCorrect)
            .Select(item => new { item.VocabularyId, item.GrammarId, item.AnsweredAt, item.AttemptId })
            .AsAsyncEnumerable().WithCancellation(cancellationToken))
        {
            AddMistake(new ContentKey(item.VocabularyId, item.GrammarId),
                new Mistake(item.AnsweredAt, 1, "Bạn từng trả lời sai mục này trong quiz.", "quiz", Session: item.AttemptId.ToString()));
        }

        await foreach (var review in flashcard.Where(review => review.Rating == FlashcardRating.Again)
            .Select(review => new { review.VocabularyId, review.GrammarId, review.ReviewedAt, review.SessionId })
            .AsAsyncEnumerable().WithCancellation(cancellationToken))
        {
            AddMistake(new ContentKey(review.VocabularyId, review.GrammarId),
                new Mistake(review.ReviewedAt, 1, "Bạn đã chọn Học lại khi ôn thẻ này.", "flashcard", Session: review.SessionId.ToString()));
        }

        foreach (var (key, mistake) in await ReadConversationMistakesAsync(userId, cancellationToken))
            AddMistake(key, mistake);

        bool IsRecurrence(int id, bool grammar, MistakeHistory history)
        {
            var key = grammar ? new ContentKey(null, id) : new ContentKey(id, null);
            return reviewedAt.TryGetValue(key, out var at) && earliest[key] < at && at < history.Latest.At;
        }

        var vocabularyIds = outstanding.Keys.Where(key => key.VocabularyId.HasValue).Select(key => key.VocabularyId!.Value).ToArray();
        var grammarIds = outstanding.Keys.Where(key => key.GrammarId.HasValue).Select(key => key.GrammarId!.Value).ToArray();
        List<CatalogItem> vocabulary = vocabularyIds.Length == 0 ? []
            : await LearnerLearningService.VisibleVocabulary(db)
                .Where(item => vocabularyIds.Contains(item.Id))
                .Select(item => new CatalogItem(item.Id, item.Word, item.Reading, item.Meaning, item.JLPTLevel, null))
                .ToListAsync(cancellationToken);

        List<CatalogItem> grammar = grammarIds.Length == 0 ? []
            : await LearnerLearningService.VisibleGrammar(db)
                .Where(item => grammarIds.Contains(item.Id))
                .Select(item => new CatalogItem(item.Id, item.Pattern, item.Reading, item.Meaning, item.JLPTLevel, item.Formation))
                .ToListAsync(cancellationToken);

        return vocabulary
            .Select(item => (Item: item, History: outstanding[new ContentKey(item.Id, null)], IsGrammar: false))
            .Concat(grammar.Select(item => (Item: item, History: outstanding[new ContentKey(null, item.Id)], IsGrammar: true)))
            .OrderByDescending(row => IsRecurrence(row.Item.Id, row.IsGrammar, row.History))
            .ThenByDescending(row => row.History.Severity)
            .ThenByDescending(row => row.History.Sessions.Count)
            .ThenByDescending(row => row.History.Count)
            .ThenByDescending(row => row.History.Latest.At)
            .ThenBy(row => row.Item.Id)
            .Select(row =>
            {
                var (item, history, isGrammar) = row;
                var evidence = history.Feedback ?? history.Latest;
                var key = isGrammar ? new ContentKey(null, item.Id) : new ContentKey(item.Id, null);
                return (IsGrammar: isGrammar, Recommendation: new LearnerContentRecommendation(
                    item.Id, item.Text, item.Reading, item.Meaning, item.JlptLevel ?? "N5",
                    item.Formation, history.Latest.Reason, evidence.LearnerSentence,
                    evidence.SuggestedSentence, evidence.ConversationResultId,
                    history.Sources.Order(StringComparer.Ordinal).ToList(), history.Count)
                {
                    NeedsRecall = !reviewedAt.TryGetValue(key, out var lastReview) || history.Latest.At > lastReview
                });
            })
            .ToList();
    }

    private async Task<List<(ContentKey Key, Mistake Mistake)>> ReadConversationMistakesAsync(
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

            var vocabulary = new Dictionary<string, int>(StringComparer.Ordinal);
            var grammar = new Dictionary<string, int>(StringComparer.Ordinal);
            foreach (var detail in feedback.Details ?? [])
            {
                int severity = detail?.Type?.ToLowerInvariant() switch { "error" => 2, "warning" => 1, _ => 0 };
                if (severity == 0 || string.IsNullOrWhiteSpace(detail?.Aspect) || string.IsNullOrWhiteSpace(detail.Comment))
                    continue;

                var aspect = detail.Aspect;
                if (aspect.Contains("kính ngữ", StringComparison.OrdinalIgnoreCase)
                    || aspect.Contains("văn phong", StringComparison.OrdinalIgnoreCase))
                    continue;

                bool isVocabulary = aspect.Contains("từ vựng", StringComparison.OrdinalIgnoreCase);
                bool isParticle = aspect.Contains("trợ từ", StringComparison.OrdinalIgnoreCase);
                bool isGrammar = isParticle || aspect.Contains("ngữ pháp", StringComparison.OrdinalIgnoreCase)
                    || aspect.Contains("cấu trúc", StringComparison.OrdinalIgnoreCase);

                if (isVocabulary)
                    FindCorrectedTerms(vocabulary, detail.Comment, turn.JapaneseText, feedback.NaturalAlternative, severity, false, true);

                if (isGrammar)
                    FindCorrectedTerms(grammar, detail.Comment, turn.JapaneseText, feedback.NaturalAlternative, severity, true, isParticle);
            }

            if (vocabulary.Count > 0 || grammar.Count > 0)
                candidates.Add(new ConversationMistake(vocabulary, grammar, turn.At, turn.JapaneseText, feedback.NaturalAlternative, turn.ResultId));
        }

        var words = candidates.SelectMany(candidate => candidate.Vocabulary.Keys).ToHashSet(StringComparer.Ordinal);
        var patterns = candidates.SelectMany(candidate => candidate.Grammar.Keys).ToHashSet(StringComparer.Ordinal);
        var vocabularyMatches = new Dictionary<string, int>(StringComparer.Ordinal);
        if (words.Count > 0)
        {
            var entries = await LearnerLearningService.VisibleVocabulary(db)
                .Where(item => words.Contains(item.Word))
                .Select(item => new { item.Id, item.Word })
                .ToListAsync(cancellationToken);
            vocabularyMatches = UniqueCatalogMatches(entries.Select(item => (item.Word, item.Id)));
        }

        var grammarMatches = new Dictionary<string, int>(StringComparer.Ordinal);
        if (patterns.Count > 0)
        {
            var entries = await LearnerLearningService.VisibleGrammar(db)
                .Select(item => new { item.Id, item.Pattern })
                .ToListAsync(cancellationToken);
            grammarMatches = UniqueCatalogMatches(entries
                .Select(item => (Text: NormalizePattern(item.Pattern), item.Id))
                .Where(item => patterns.Contains(item.Text)));
        }

        var mistakes = new List<(ContentKey, Mistake)>();
        foreach (var candidate in candidates)
        {
            var vocabulary = ResolveMistake(candidate.Vocabulary, vocabularyMatches);
            if (vocabulary is { } word)
                mistakes.Add((new ContentKey(word.Id, null),
                    candidate.ToMistake(word.Severity, "Từ này xuất hiện trong câu sửa ở buổi hội thoại.")));

            var grammar = ResolveMistake(candidate.Grammar, grammarMatches);
            if (grammar is { } pattern)
                mistakes.Add((new ContentKey(null, pattern.Id),
                    candidate.ToMistake(pattern.Severity, "Mẫu này xuất hiện trong câu sửa ở buổi hội thoại.")));
        }
        return mistakes;
    }

    private static void FindCorrectedTerms(
        Dictionary<string, int> matches, string comment, string original, string correction,
        int severity, bool grammar, bool allowSingleCharacter)
    {
        var terms = grammar ? JapaneseGrammarTerms() : JapaneseTerms();
        foreach (Match match in terms.Matches(comment))
        {
            var term = grammar ? NormalizePattern(match.Value) : match.Value;
            if (term.Length == 0 || (!allowSingleCharacter && term.Length == 1)
                || !correction.Contains(term, StringComparison.Ordinal) || original.Contains(term, StringComparison.Ordinal))
                continue;

            matches[term] = Math.Max(matches.GetValueOrDefault(term), severity);
        }
    }

    // Leading and trailing placeholders are notation. Internal ones carry meaning and remain significant.
    private static string NormalizePattern(string value) => value.Trim().Trim('〜', '～', '~');

    private static Dictionary<string, int> UniqueCatalogMatches(IEnumerable<(string Text, int Id)> entries) =>
        entries.GroupBy(item => item.Text, StringComparer.Ordinal)
            .Where(group => group.Count() == 1)
            .ToDictionary(group => group.Key, group => group.Single().Id, StringComparer.Ordinal);

    private static (int Id, int Severity)? ResolveMistake(
        Dictionary<string, int> candidates, Dictionary<string, int> catalog)
    {
        // A free-text correction can support a recommendation only if it identifies one catalog entry.
        var match = candidates.Where(item => catalog.ContainsKey(item.Key)).Take(2).ToArray();
        return match.Length == 1 ? (catalog[match[0].Key], match[0].Value) : null;
    }

    [GeneratedRegex(@"[\p{IsCJKUnifiedIdeographs}\p{IsHiragana}\p{IsKatakana}々]+", RegexOptions.CultureInvariant)]
    private static partial Regex JapaneseTerms();

    [GeneratedRegex(@"[\p{IsCJKUnifiedIdeographs}\p{IsHiragana}\p{IsKatakana}々〜～~…]+", RegexOptions.CultureInvariant)]
    private static partial Regex JapaneseGrammarTerms();

    private readonly record struct ContentKey(int? VocabularyId, int? GrammarId);

    private sealed record CatalogItem(int Id, string Text, string? Reading, string Meaning, string? JlptLevel, string? Formation);

    private sealed record ConversationMistake(
        Dictionary<string, int> Vocabulary, Dictionary<string, int> Grammar,
        DateTime At, string LearnerSentence, string SuggestedSentence, int ResultId)
    {
        public Mistake ToMistake(int severity, string reason) =>
            new(At, severity, reason, "conversation", LearnerSentence, SuggestedSentence, ResultId);
    }

    private sealed record Mistake(
        DateTime At, int Severity, string Reason, string Source, string? LearnerSentence = null,
        string? SuggestedSentence = null, int? ConversationResultId = null, string? Session = null)
    {
        public string SessionKey => $"{Source}:{Session ?? ConversationResultId?.ToString()}";
    }

    private sealed class MistakeHistory(Mistake first)
    {
        public Mistake Latest { get; private set; } = first;
        public Mistake? Feedback { get; private set; } = first.ConversationResultId.HasValue ? first : null;
        public int Severity { get; private set; } = first.Severity;
        public HashSet<string> Sessions { get; } = [first.SessionKey];
        public int Count { get; private set; } = 1;
        public HashSet<string> Sources { get; } = new(StringComparer.Ordinal) { first.Source };

        public void Add(Mistake mistake)
        {
            Sessions.Add(mistake.SessionKey);
            Count++;
            Sources.Add(mistake.Source);
            Severity = Math.Max(Severity, mistake.Severity);
            if (mistake.At > Latest.At)
                Latest = mistake;
            if (mistake.ConversationResultId.HasValue && (Feedback is null || mistake.At > Feedback.At))
                Feedback = mistake;
        }
    }
}
