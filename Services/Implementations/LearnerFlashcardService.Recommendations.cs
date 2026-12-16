using System.Text.Json;
using JCAP.DTOs.Common;
using JCAP.DTOs.Flashcard;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public partial class LearnerFlashcardService
{
    private const int RecommendationSessionLimit = 10;
    private const string RecommendationSessionTitle = "Ôn thẻ đề xuất";

    private async Task<ApiResponse<FlashcardSessionDto>> StartRecommendedSessionAsync(string userId)
    {
        var nowUtc = DateTime.UtcNow;
        var quota = await BuildQuotaDtoAsync(userId, nowUtc);
        if (quota == null)
            return ApiResponse<FlashcardSessionDto>.Fail("Không tìm thấy thông tin người dùng.");

        var session = await PickOpenSessionAsync(userId, FlashcardSessionSource.Recommendation, null, FlashcardContentType.Mixed);
        string[] keys;
        if (session == null)
        {
            keys = await GetRecommendedCardKeysAsync(userId, recallOnly: true);
        }
        else
        {
            keys = ReadRecommendationCardKeys(session);
        }

        var reviewed = session?.ReviewLogs
            .Select(review => review.VocabularyId.HasValue ? $"v_{review.VocabularyId}" : $"g_{review.GrammarId}")
            .ToHashSet() ?? [];
        var candidates = await LoadRecommendationCardsAsync(userId, keys.Where(key => !reviewed.Contains(key)).ToArray(), nowUtc);
        var selected = new List<FlashcardCardItemDto>(RecommendationSessionLimit);
        var remainingNew = quota.RemainingNewCardsToday;
        foreach (var card in candidates)
        {
            if (card.SrsState == "New")
            {
                if (remainingNew == 0)
                    continue;
                remainingNew--;
            }

            selected.Add(card);
            if (selected.Count == RecommendationSessionLimit)
                break;
        }

        if (selected.Count > 0)
        {
            if (session == null)
            {
                session = new FlashcardStudySession
                {
                    UserId = userId,
                    SourceType = FlashcardSessionSource.Recommendation,
                    SetTitleSnapshot = RecommendationSessionTitle,
                    ContentType = FlashcardContentType.Mixed,
                    StartedAt = nowUtc,
                };
                _db.FlashcardStudySessions.Add(session);
            }

            // A reopened session keeps its original choices and never expands past the cap.
            session.RecommendationCardKeysJson = JsonSerializer.Serialize(reviewed.Concat(selected.Select(RecommendationCardKey)));
            session.TotalCards = reviewed.Count + selected.Count;
            await _db.SaveChangesAsync();
        }
        else if (session != null && candidates.Count == 0)
        {
            // An administrator can hide content while a learner's session is open.
            session.EndedAt = nowUtc;
            session.TotalCards = reviewed.Count;
            await _db.SaveChangesAsync();
        }

        return ApiResponse<FlashcardSessionDto>.Ok(new FlashcardSessionDto
        {
            SessionId = selected.Count > 0 ? session!.Id : 0,
            SourceType = FlashcardSessionSource.Recommendation,
            SetTitle = RecommendationSessionTitle,
            ContentType = FlashcardContentType.Mixed,
            StartedAt = DateTime.SpecifyKind(session?.StartedAt ?? nowUtc, DateTimeKind.Utc),
            IsResumedSession = reviewed.Count > 0 && selected.Count > 0,
            PreviouslyReviewedCount = reviewed.Count,
            TotalCardsInSession = reviewed.Count + selected.Count,
            Cards = selected,
            Quota = quota,
            TotalEligibleInSource = candidates.Count,
            RemainingNewCardsInSource = candidates.Count(card => card.SrsState == "New"),
            LearnedCardsInSource = candidates.Count(card => card.SrsState != "New"),
            EmptyReason = selected.Count > 0 ? null : candidates.Count == 0 ? "NoCards" : "QuotaExhausted",
        });
    }

    public async Task<List<FlashcardCardItemDto>> GetRecommendedQuizCardsAsync(
        string userId, CancellationToken cancellationToken, string? focusKey = null, IReadOnlyCollection<string>? selectedKeys = null)
    {
        var keys = await GetRecommendedCardKeysAsync(userId, cancellationToken);
        if (focusKey != null)
            keys = keys.Where(key => key == focusKey).ToArray();
        else if (selectedKeys is { Count: > 0 })
        {
            var eligible = keys.ToHashSet(StringComparer.Ordinal);
            keys = selectedKeys.Where(eligible.Contains).Distinct(StringComparer.Ordinal).ToArray();
        }
        return await LoadRecommendationCardsAsync(userId, keys.Take(FlashcardQuizService.RecommendationQuestionLimit).ToArray(),
            DateTime.UtcNow, cancellationToken);
    }

    private async Task<string[]> GetRecommendedCardKeysAsync(string userId, CancellationToken cancellationToken = default, bool recallOnly = false)
    {
        var recommendations = await _recommendations.GetRankedRecommendationsAsync(userId, cancellationToken);
        return recommendations.Where(item => !recallOnly || item.Recommendation.NeedsRecall).Select(item => item.IsGrammar
            ? $"g_{item.Recommendation.Id}"
            : $"v_{item.Recommendation.Id}").ToArray();
    }

    private async Task<List<FlashcardCardItemDto>> LoadRecommendationCardsAsync(
        string userId, string[] keys, DateTime nowUtc, CancellationToken cancellationToken = default)
    {
        if (keys.Length == 0)
            return [];

        var vocabularyIds = keys.Where(key => key.StartsWith("v_", StringComparison.Ordinal))
            .Select(key => int.Parse(key[2..], System.Globalization.CultureInfo.InvariantCulture)).ToArray();
        var grammarIds = keys.Where(key => key.StartsWith("g_", StringComparison.Ordinal))
            .Select(key => int.Parse(key[2..], System.Globalization.CultureInfo.InvariantCulture)).ToArray();

        var progresses = await _db.LearnerFlashcardProgresses.AsNoTracking()
            .Where(item => item.UserId == userId && (
                (item.VocabularyId.HasValue && vocabularyIds.Contains(item.VocabularyId.Value)) ||
                (item.GrammarId.HasValue && grammarIds.Contains(item.GrammarId.Value))))
            .ToDictionaryAsync(item => item.VocabularyId.HasValue ? $"v_{item.VocabularyId}" : $"g_{item.GrammarId}", cancellationToken);

        var bookmarks = await _db.LearnerBookmarks.AsNoTracking()
            .Where(item => item.UserId == userId && (
                (item.VocabularyId.HasValue && vocabularyIds.Contains(item.VocabularyId.Value)) ||
                (item.GrammarId.HasValue && grammarIds.Contains(item.GrammarId.Value))))
            .Select(item => new { item.VocabularyId, item.GrammarId })
            .ToListAsync(cancellationToken);
        var saved = bookmarks.Select(item => item.VocabularyId.HasValue ? $"v_{item.VocabularyId}" : $"g_{item.GrammarId}").ToHashSet();

        var vocabularies = await LearnerLearningService.VisibleVocabulary(_db)
            .Where(item => vocabularyIds.Contains(item.Id)).ToListAsync(cancellationToken);
        var grammars = await LearnerLearningService.VisibleGrammar(_db)
            .Where(item => grammarIds.Contains(item.Id)).ToListAsync(cancellationToken);
        var cards = vocabularies.Select(item => MapVocabularyCard(
                item, progresses.GetValueOrDefault($"v_{item.Id}"), saved.Contains($"v_{item.Id}"), nowUtc))
            .Concat(grammars.Select(item => MapGrammarCard(
                item, progresses.GetValueOrDefault($"g_{item.Id}"), saved.Contains($"g_{item.Id}"), nowUtc)))
            .ToDictionary(RecommendationCardKey);

        return keys.Where(cards.ContainsKey).Select(key => cards[key]).ToList();
    }

    private static string RecommendationCardKey(FlashcardCardItemDto card) =>
        card.ItemType == FlashcardContentType.Vocabulary ? $"v_{card.ItemId}" : $"g_{card.ItemId}";

    private static string[] ReadRecommendationCardKeys(FlashcardStudySession session) =>
        session.RecommendationCardKeysJson is { } json ? JsonSerializer.Deserialize<string[]>(json) ?? [] : [];

    private async Task<(int ExtraUnlocked, int TotalAllowed, int Studied)> GetNewCardUsageAsync(string userId, DateTime nowUtc)
    {
        var (dateVn, startUtc, endUtc) = GetVietnamDayWindow(nowUtc);
        int studied = await _db.FlashcardReviewLogs.AsNoTracking()
            .CountAsync(log => log.UserId == userId && log.IsNewCard && log.ReviewedAt >= startUtc && log.ReviewedAt < endUtc);
        int extra = await _db.LearnerDailyFlashcardQuotas.AsNoTracking()
            .Where(quota => quota.UserId == userId && quota.DateVn == dateVn)
            .Select(quota => quota.ExtraUnlockedCards)
            .SingleOrDefaultAsync();
        return (extra, _options.FreeNewCardsPerDay + extra, studied);
    }

    private async Task<T> WithReviewLockAsync<T>(string userId, Func<Task<T>> action)
    {
        if (!_db.Database.IsSqlServer())
            return await action();

        // Serialize the quota check, review log and SRS update across both study flows for this learner.
        await using var transaction = await _db.Database.BeginTransactionAsync();
        var resource = $"JCAP:FlashcardReview:{userId}";
        await _db.Database.ExecuteSqlInterpolatedAsync($"""
            DECLARE @result int;
            EXEC @result = sys.sp_getapplock
                @Resource = {resource}, @LockMode = 'Exclusive',
                @LockOwner = 'Transaction', @LockTimeout = 10000;
            IF @result < 0 THROW 51000, 'The flashcard review is busy.', 1;
            """);

        var result = await action();
        await transaction.CommitAsync();
        return result;
    }
}
