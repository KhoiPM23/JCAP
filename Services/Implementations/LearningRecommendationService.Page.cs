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
    private readonly record struct RecommendationWindow(uint Round, HashSet<string>? Deferred, string? RefreshMode, DateTimeOffset Now)
    {
        public bool IsPage => Deferred != null;
        public bool IsVisible(string kind, int id) => Deferred?.Contains($"{kind}-{id}") != true;

        public List<T> SelectPage<T>(IEnumerable<T> ranked, int limit, bool rotateShortList = false)
        {
            if (Round == 0) return ranked.Take(limit).ToList();

            var items = ranked.ToList();
            if (items.Count == 0 || (items.Count <= limit && !rotateShortList)) return items;
            var step = items.Count <= limit ? 1 : limit;
            var start = (int)((long)Round * step % items.Count);
            return items.Skip(start).Concat(items.Take(start)).Take(limit).ToList();
        }
    }

    public Task<LearnerLearningRecommendations> GetPageAsync(
        string userId, DateTimeOffset now, CancellationToken ct, uint round = 0) =>
        LoadPageAsync(userId, now, round, null, ct);

    public Task<LearnerLearningRecommendations> RefreshPageAsync(
        string userId, DateTimeOffset now, string mode, uint round, CancellationToken ct) =>
        LoadPageAsync(userId, now, round, mode, ct);

    private async Task<LearnerLearningRecommendations> LoadPageAsync(
        string userId, DateTimeOffset now, uint round, string? refreshMode, CancellationToken ct)
    {
        var today = RecommendationDay(now);
        var todayRows = db.DeferredRecommendations.Where(item => item.UserId == userId && item.Day == today);
        var deferred = await todayRows.AsNoTracking().Select(item => item.ItemKey).ToArrayAsync(ct);
        var remaining = deferred.ToHashSet();
        var recommendations = await BuildRecommendationsAsync(userId, new(round, remaining, refreshMode, now), ct);

        // Automatic reloads are read-only. Only the explicit refresh can undo today's exhausted groups.
        if (refreshMode != null && remaining.Count < deferred.Length)
        {
            var restored = deferred.Except(remaining).ToArray();
            var rows = todayRows.Where(item => restored.Contains(item.ItemKey));
            if (db.Database.IsRelational())
                await rows.ExecuteDeleteAsync(ct);
            else
            {
                db.DeferredRecommendations.RemoveRange(await rows.ToListAsync(ct));
                await db.SaveChangesAsync(ct);
            }
        }

        return recommendations with
        {
            DeferredKeys = remaining.ToArray(),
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
