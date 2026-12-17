using System.Globalization;
using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService
{
    private const int NotebookPageSize = 10;
    private const int NotebookHistoryLimit = 12;
    private const int ReviewedWindowDays = 90;

    public async Task<StudyNotebookPage> GetNotebookAsync(string userId, string? status, string? kind,
        string? query, int page, CancellationToken ct, string? source = null, string? level = null)
    {
        if (status is not (null or "pending" or "reviewed") || kind is not (null or "vocabulary" or "grammar")
            || source is not (null or "quiz" or "flashcard" or "conversation")
            || level is not (null or "N5" or "N4" or "N3" or "N2" or "N1")
            || page < 1 || query?.Length > 120)
            throw StudyPlanError.Invalid("Bộ lọc sổ tra lỗi chưa hợp lệ.");

        var ranked = await recommendations.GetRankedRecommendationsAsync(userId, ct);
        var available = status == "reviewed"
            ? await ReviewedNotebookItemsAsync(userId, ranked, ct)
            : ranked.Select(entry => new StudyNotebookItem(
                entry.IsGrammar ? "grammar" : "vocabulary", entry.Recommendation.Id, entry.Recommendation.Text,
                entry.Recommendation.Reading, entry.Recommendation.Meaning, entry.Recommendation.JlptLevel,
                entry.Recommendation.Reason, entry.Recommendation.LearnerSentence, entry.Recommendation.SuggestedSentence,
                entry.Recommendation.ConversationResultId, null,
                entry.Recommendation.MistakeSources, entry.Recommendation.OutstandingMistakes)).ToList();

        var keyword = query?.Trim();
        var results = available.Where(item => (kind == null || item.Kind == kind)
                && (level == null || item.Level == level) && (source == null || item.Sources.Contains(source)))
            .Where(item => string.IsNullOrEmpty(keyword)
                || MatchesNotebookKeyword(item.Text, keyword) || MatchesNotebookKeyword(item.Meaning, keyword)
                || (item.Reading != null && MatchesNotebookKeyword(item.Reading, keyword))).ToList();
        int lastPage = Math.Max(1, (results.Count + NotebookPageSize - 1) / NotebookPageSize);
        page = Math.Min(page, lastPage);
        return new(results.Skip((page - 1) * NotebookPageSize).Take(NotebookPageSize).ToList(),
            page, lastPage, results.Count, ReviewedWindowDays);
    }

    public async Task<List<StudyNotebookEvent>> GetNotebookHistoryAsync(
        string userId, string kind, int id, CancellationToken ct)
    {
        if (kind is not ("vocabulary" or "grammar") || id <= 0)
            throw StudyPlanError.Invalid("Mục học liệu không hợp lệ.");

        bool grammar = kind == "grammar";
        bool visible = grammar
            ? await LearnerLearningService.VisibleGrammar(db).AnyAsync(item => item.Id == id, ct)
            : await LearnerLearningService.VisibleVocabulary(db).AnyAsync(item => item.Id == id, ct);
        if (!visible)
            throw new StudyPlanError(404, "Nội dung học liệu không còn hiển thị.");

        var answers = await db.FlashcardQuizAttemptItems.AsNoTracking()
            .Where(item => item.UserId == userId && !item.IsSkipped
                && (grammar ? item.GrammarId == id : item.VocabularyId == id))
            .OrderByDescending(item => item.AnsweredAt).ThenByDescending(item => item.Id).Take(NotebookHistoryLimit)
            .Select(item => new { item.Id, item.AnsweredAt, item.IsCorrect, item.PromptText, item.UserAnswer, item.CorrectAnswer })
            .ToListAsync(ct);
        var reviews = await db.FlashcardReviewLogs.AsNoTracking()
            .Where(item => item.UserId == userId && !item.Session.IsExtraPractice
                && (grammar ? item.GrammarId == id : item.VocabularyId == id))
            .OrderByDescending(item => item.ReviewedAt).ThenByDescending(item => item.Id).Take(NotebookHistoryLimit)
            .Select(item => new { item.Id, item.ReviewedAt, item.Rating }).ToListAsync(ct);

        var corrections = await recommendations.GetNotebookConversationMistakesAsync(userId, ct);
        return answers.Select(item => new StudyNotebookEvent($"quiz:{item.Id}", "quiz",
                item.IsCorrect ? "correct" : "incorrect", Utc(item.AnsweredAt), item.PromptText, item.UserAnswer, item.CorrectAnswer))
            .Concat(reviews.Select(item => new StudyNotebookEvent($"flashcard:{item.Id}", "flashcard",
                item.Rating == FlashcardRating.Again ? "incorrect" : "correct", Utc(item.ReviewedAt), null, null, null)))
            .Concat(corrections.Where(item => item.IsGrammar == grammar && item.ContentId == id)
                .Select((item, index) => new StudyNotebookEvent($"conversation:{item.ConversationResultId}:{index}", "conversation",
                    "incorrect", Utc(item.At), null, item.LearnerSentence, item.SuggestedSentence)))
            .OrderByDescending(item => item.At).ThenBy(item => item.Key, StringComparer.Ordinal).Take(NotebookHistoryLimit).ToList();
    }

    private async Task<List<StudyNotebookItem>> ReviewedNotebookItemsAsync(
        string userId, List<(bool IsGrammar, LearnerContentRecommendation Recommendation)> pending, CancellationToken ct)
    {
        var since = clock.GetUtcNow().UtcDateTime.AddDays(-ReviewedWindowDays);
        var quiz = await db.FlashcardQuizAttemptItems.AsNoTracking()
            .Where(item => item.UserId == userId && !item.IsSkipped && item.AnsweredAt >= since)
            .GroupBy(item => new { item.VocabularyId, item.GrammarId, item.IsCorrect })
            .Select(group => new { group.Key.VocabularyId, group.Key.GrammarId,
                IsSuccess = group.Key.IsCorrect, At = group.Max(item => item.AnsweredAt), Source = "quiz" }).ToListAsync(ct);
        var review = await db.FlashcardReviewLogs.AsNoTracking()
            .Where(item => item.UserId == userId && !item.Session.IsExtraPractice && item.ReviewedAt >= since
                && (item.Rating == FlashcardRating.Again || item.Rating == FlashcardRating.Good || item.Rating == FlashcardRating.Easy))
            .GroupBy(item => new { item.VocabularyId, item.GrammarId, item.Rating })
            .Select(group => new { group.Key.VocabularyId, group.Key.GrammarId,
                IsSuccess = group.Key.Rating != FlashcardRating.Again, At = group.Max(item => item.ReviewedAt), Source = "flashcard" }).ToListAsync(ct);

        var corrections = await recommendations.GetNotebookConversationMistakesAsync(userId, ct);
        var conversation = corrections.Where(item => item.At >= since).Select(item => new
        {
            VocabularyId = item.IsGrammar ? (int?)null : item.ContentId,
            GrammarId = item.IsGrammar ? item.ContentId : (int?)null,
            IsSuccess = false,
            item.At,
            Source = "conversation"
        });
        var excluded = pending.Select(entry => (entry.IsGrammar, entry.Recommendation.Id)).ToHashSet();
        var repaired = quiz.Concat(review).Concat(conversation)
            .Where(item => item.VocabularyId.HasValue != item.GrammarId.HasValue)
            .GroupBy(item => (IsGrammar: item.GrammarId.HasValue, Id: (item.GrammarId ?? item.VocabularyId)!.Value))
            .Where(group => !excluded.Contains(group.Key) && group.Any(entry => !entry.IsSuccess)
                && group.Any(entry => entry.IsSuccess && entry.At == group.Max(candidate => candidate.At)))
            .ToDictionary(group => group.Key, group => (
                At: Utc(group.Max(entry => entry.At)),
                Sources: group.Where(entry => !entry.IsSuccess).Select(entry => entry.Source).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList()));
        var vocabulary = repaired.Keys.Where(key => !key.IsGrammar).Select(key => key.Id).ToArray();
        var grammar = repaired.Keys.Where(key => key.IsGrammar).Select(key => key.Id).ToArray();

        var words = await LearnerLearningService.VisibleVocabulary(db).Where(item => vocabulary.Contains(item.Id))
            .Select(item => new { item.Id, Text = item.Word, item.Reading, item.Meaning, item.JLPTLevel }).ToListAsync(ct);
        var patterns = await LearnerLearningService.VisibleGrammar(db).Where(item => grammar.Contains(item.Id))
            .Select(item => new { item.Id, Text = item.Pattern, item.Reading, item.Meaning, item.JLPTLevel }).ToListAsync(ct);

        return words.Select(item => new StudyNotebookItem("vocabulary", item.Id, item.Text, item.Reading,
                item.Meaning, item.JLPTLevel ?? "N5", "Đã trả lời đúng hoặc ôn thẻ thành công sau lần sai.", null, null, null, repaired[(false, item.Id)].At, repaired[(false, item.Id)].Sources, null))
            .Concat(patterns.Select(item => new StudyNotebookItem("grammar", item.Id, item.Text, item.Reading,
                item.Meaning, item.JLPTLevel ?? "N5", "Đã trả lời đúng hoặc ôn thẻ thành công sau lần sai.", null, null, null, repaired[(true, item.Id)].At, repaired[(true, item.Id)].Sources, null)))
            .OrderByDescending(item => item.ReviewedAt).ThenBy(item => item.Kind).ThenBy(item => item.Id).ToList();
    }

    private static bool MatchesNotebookKeyword(string value, string keyword) =>
        CultureInfo.GetCultureInfo("vi-VN").CompareInfo.IndexOf(value, keyword,
            CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace) >= 0;
}
