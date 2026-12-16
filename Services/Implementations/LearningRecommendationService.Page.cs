using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearningRecommendationService
{
    private static DateOnly RecommendationDay(DateTimeOffset at) =>
        DateOnly.FromDateTime(at.ToOffset(TimeSpan.FromHours(7)).DateTime);

    public async Task<LearnerLearningRecommendations> GetPageAsync(string userId, DateTimeOffset now, CancellationToken ct)
    {
        var recommendations = await GetRecommendationsAsync(userId, ct);
        var today = RecommendationDay(now);
        return recommendations with
        {
            DeferredKeys = await db.DeferredRecommendations.AsNoTracking()
                .Where(item => item.UserId == userId && item.Day == today)
                .Select(item => item.ItemKey).ToArrayAsync(ct),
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
