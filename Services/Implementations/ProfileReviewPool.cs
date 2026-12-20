using JCAP.Data;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

internal static class ProfileReviewPool
{
    internal static async Task<(List<LearnerSkillMastery> Review, List<LearnerSkillMastery> Recurring)> ReadAsync(
        AppDbContext db, string userId, string estimatedJlptLevel, DateTime nowUtc, CancellationToken cancellationToken)
    {
        var dueItemsQuery = await db.LearnerSkillMasteries
            .AsNoTracking()
            .Where(m => m.UserId == userId && m.NextRecommendedReviewUtc <= nowUtc)
            .OrderBy(m => m.NextRecommendedReviewUtc)
            .ThenBy(m => m.SkillCode).Take(40)
            .ToListAsync(cancellationToken);

        var masteredItemsQuery = await db.LearnerSkillMasteries
            .AsNoTracking()
            .Where(m => m.UserId == userId && m.NextRecommendedReviewUtc > nowUtc)
            .OrderByDescending(m => m.Stability)
            .ThenByDescending(m => m.LastPracticedUtc)
            .ThenBy(m => m.SkillCode).Take(32)
            .ToListAsync(cancellationToken);

        var recurringRaw = await db.LearnerSkillMasteries
            .AsNoTracking()
            .Where(m => m.UserId == userId && m.Lapses >= 2)
            .OrderByDescending(m => m.Lapses)
            .ThenByDescending(m => m.LastPracticedUtc)
            .Take(12)
            .ToListAsync(cancellationToken);

        // Một lần tra level chung cho toàn bộ mastery hiển thị trên hồ sơ
        var allProfileMasteries = dueItemsQuery.Concat(masteredItemsQuery).Concat(recurringRaw).ToList();
        var levelRankMap = await MasteryLevelFilter.ResolveLowestLevelRanksAsync(db, allProfileMasteries, cancellationToken);
        int maxJlptRank = MasteryLevelFilter.GetJlptRank(estimatedJlptLevel);
        bool IsWithinEstimatedLevel(LearnerSkillMastery m) =>
            maxJlptRank <= 0 || !levelRankMap.TryGetValue(m.SkillCode, out int rank) || rank <= maxJlptRank;

        return (dueItemsQuery.Where(IsWithinEstimatedLevel).Take(20)
            .Concat(masteredItemsQuery.Where(IsWithinEstimatedLevel).Take(16)).ToList(),
            recurringRaw.Where(IsWithinEstimatedLevel).Take(3).ToList());
    }
}
