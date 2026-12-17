using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearningRecommendationService
{
    private static DateOnly RecommendationDay(DateTimeOffset at) =>
        DateOnly.FromDateTime(at.ToOffset(TimeSpan.FromHours(7)).DateTime);

    // Only the recommendation page rotates. Plans and practice sessions keep the original ranking.
    private readonly record struct RecommendationWindow(uint Round, HashSet<string>? Deferred)
    {
        public bool IsVisible(string kind, int id) => Deferred?.Contains($"{kind}-{id}") != true;

        public List<T> SelectPage<T>(IEnumerable<T> ranked, int limit)
        {
            if (Round == 0) return ranked.Take(limit).ToList();

            var items = ranked.ToList();
            if (items.Count <= limit) return items;
            var start = (int)((long)Round * limit % items.Count);
            return items.Skip(start).Concat(items.Take(start)).Take(limit).ToList();
        }
    }

    public async Task<LearnerLearningRecommendations> GetPageAsync(
        string userId, DateTimeOffset now, CancellationToken ct, uint round = 0)
    {
        var today = RecommendationDay(now);
        var deferred = await db.DeferredRecommendations.AsNoTracking()
            .Where(item => item.UserId == userId && item.Day == today)
            .Select(item => item.ItemKey).ToArrayAsync(ct);
        var recommendations = await BuildRecommendationsAsync(userId, new(round, deferred.ToHashSet()), ct);
        return recommendations with
        {
            DeferredKeys = deferred,
            ResumeFlashcards = await db.FlashcardStudySessions.AnyAsync(item => item.UserId == userId
                && item.SourceType == FlashcardSessionSource.Recommendation && item.EndedAt == null
                && item.ReviewLogs.Any(), ct)
        };
    }

    public async Task<bool> DeferAsync(string userId, string key, DateTimeOffset now, CancellationToken ct)
    {
        var day = RecommendationDay(now);
        var existing = db.DeferredRecommendations.Where(item => item.UserId == userId);
        if (await existing.AnyAsync(item => item.Day == day && item.ItemKey == key, ct))
            return true;

        if (db.Database.IsRelational())
            await existing.Where(item => item.Day < day).ExecuteDeleteAsync(ct);
        var entry = db.DeferredRecommendations.Add(new() { UserId = userId, Day = day, ItemKey = key });
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            entry.State = EntityState.Detached;
            if (!await existing.AnyAsync(item => item.Day == day && item.ItemKey == key, ct))
                throw;
        }
        return true;
    }
}
