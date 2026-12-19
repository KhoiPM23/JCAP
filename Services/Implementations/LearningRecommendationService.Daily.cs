using System.Text.Json;
using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearningRecommendationService
{
    public async Task<LearnerLearningRecommendations> GetDailyAsync(string userId, DateTimeOffset now, CancellationToken ct)
    {
        var day = RecommendationDay(now);
        var snapshots = db.DailyRecommendations.Where(s => s.UserId == userId);
        var saved = await snapshots.AsNoTracking().SingleOrDefaultAsync(s => s.Day == day, ct);
        if (saved == null)
        {
            var suggestions = await BuildRecommendationsAsync(userId, now, ct);
            saved = new() { UserId = userId, Day = day, SuggestionsJson = JsonSerializer.Serialize(suggestions) };
            db.DailyRecommendations.Add(saved);
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException ex) when (IsUniqueConflict(ex))
            {
                db.Entry(saved).State = EntityState.Detached;
                saved = await snapshots.AsNoTracking().SingleAsync(s => s.Day == day, ct);
            }
            if (db.Database.IsRelational())
                await snapshots.Where(s => s.Day < day).ExecuteDeleteAsync(ct);
        }
        var page = JsonSerializer.Deserialize<LearnerLearningRecommendations>(saved.SuggestionsJson)!;
        await FilterVisibleAsync(page, ct);
        var start = day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddHours(-7);
        var end = start.AddDays(1);
        var sessions = await db.RoleplayResults.AsNoTracking()
            .Where(r => r.UserId == userId && r.CompletedAt >= start && r.CompletedAt < end
                && r.RoleplaySession!.UserId == userId && r.RoleplaySession.Status == "Completed"
                && r.RoleplaySession.SessionType == "Standard" && r.RoleplaySession.ScenarioLevelConfigurationId != null)
            .Select(r => new { r.RoleplaySession!.ScenarioLevelConfiguration!.ScenarioId, r.RoleplaySession.ScenarioLevelConfiguration.JLPTLevel })
            .Distinct().ToListAsync(ct);
        var done = sessions.Select(s => $"scenario-{s.ScenarioId}-{s.JLPTLevel}").ToHashSet();
        var dialogues = await db.ShadowingPracticeSessions.Where(s => s.UserId == userId && s.IsActive
            && s.CompletedAt >= start && s.CompletedAt < end).Select(s => s.ShadowingDialogueId).Distinct().ToListAsync(ct);
        done.UnionWith(dialogues.Select(id => $"shadowing-{id}"));

        var studied = await db.ContentStudies.Where(s => s.UserId == userId && s.StudiedAt >= start && s.StudiedAt < end)
            .Select(s => new { s.Kind, s.ContentId }).ToListAsync(ct);
        done.UnionWith(studied.Select(s => $"{s.Kind}-{s.ContentId}"));
        var quiz = db.FlashcardQuizAttemptItems.Where(i => i.UserId == userId && i.IsCorrect && !i.IsSkipped
            && i.AnsweredAt >= start && i.AnsweredAt < end).Select(i => new { i.VocabularyId, i.GrammarId });
        var cards = db.FlashcardReviewLogs.Where(i => i.UserId == userId && (i.Rating == FlashcardRating.Good || i.Rating == FlashcardRating.Easy)
            && i.ReviewedAt >= start && i.ReviewedAt < end).Select(i => new { i.VocabularyId, i.GrammarId });
        foreach (var i in await quiz.Union(cards).ToListAsync(ct))
        {
            if (i.VocabularyId.HasValue) done.Add($"vocabulary-{i.VocabularyId}");
            if (i.GrammarId.HasValue) done.Add($"grammar-{i.GrammarId}");
        }
        // Quiz and flashcard links follow outstanding mistakes, independently of today's fixed cards.
        var pending = await GetRankedRecommendationsAsync(userId, ct);
        var resume = await db.FlashcardStudySessions.AnyAsync(i => i.UserId == userId && i.EndedAt == null
            && i.SourceType == FlashcardSessionSource.Recommendation && i.ReviewLogs.Any(), ct);
        return page with { ResumeFlashcards = resume, Day = day, CompletedKeys = done.ToArray(), PendingItemCount = pending.Count,
            RecallItemCount = pending.Count(i => i.Recommendation.NeedsRecall) };
    }

    private async Task FilterVisibleAsync(LearnerLearningRecommendations page, CancellationToken ct)
    {
        var wordIds = page.Vocabularies.Concat(page.ChallengeVocabularies).Select(i => i.Id).Distinct().ToArray();
        var visibleWords = (await LearnerLearningService.VisibleVocabulary(db).Where(w => wordIds.Contains(w.Id))
            .Select(w => w.Id).ToListAsync(ct)).ToHashSet();
        page.Vocabularies.RemoveAll(w => !visibleWords.Contains(w.Id));
        page.ChallengeVocabularies.RemoveAll(w => !visibleWords.Contains(w.Id));

        var grammarIds = page.Grammars.Concat(page.ChallengeGrammars).Select(i => i.Id).Distinct().ToArray();
        var visibleGrammars = (await LearnerLearningService.VisibleGrammar(db).Where(g => grammarIds.Contains(g.Id))
            .Select(g => g.Id).ToListAsync(ct)).ToHashSet();
        page.Grammars.RemoveAll(g => !visibleGrammars.Contains(g.Id));
        page.ChallengeGrammars.RemoveAll(g => !visibleGrammars.Contains(g.Id));

        var scenarioGroups = new[] { page.Scenarios.Consolidate.Items, page.Scenarios.Challenge.Items };
        var scenarioIds = scenarioGroups.SelectMany(group => group).Select(s => s.ScenarioId).Distinct().ToArray();
        var versions = await db.ScenarioLevelConfigurations.Where(s => scenarioIds.Contains(s.ScenarioId)
                && s.Status == "Published" && s.Scenario!.IsActive)
            .Select(s => new { s.ScenarioId, s.JLPTLevel }).ToListAsync(ct);
        var visibleVersions = versions.Select(s => (s.ScenarioId, s.JLPTLevel)).ToHashSet();
        foreach (var group in scenarioGroups) group.RemoveAll(s => !visibleVersions.Contains((s.ScenarioId, s.JlptLevel)));

        var dialogueGroups = new[] { page.Shadowing.Consolidate.Items, page.Shadowing.Challenge.Items };
        var dialogueIds = dialogueGroups.SelectMany(group => group).Select(s => s.DialogueId).Distinct().ToArray();
        var dialogues = await db.ShadowingDialogues.Where(d => dialogueIds.Contains(d.Id) && d.IsActive
                && (d.Scenario == null || d.Scenario.IsActive) && d.Sentences.Any(s => s.JapaneseText != ""))
            .Select(d => new { d.Id, d.JLPTLevel }).ToListAsync(ct);
        var visibleDialogues = dialogues.Select(d => (d.Id, d.JLPTLevel)).ToHashSet();
        foreach (var group in dialogueGroups) group.RemoveAll(d => !visibleDialogues.Contains((d.DialogueId, d.JlptLevel)));
    }

    private static bool IsUniqueConflict(DbUpdateException ex) =>
        ex.InnerException is SqlException { Number: 2601 or 2627 };

    public Task<bool> IsContentStudiedAsync(string userId, string kind, int id, Guid? taskId, bool daily, DateTimeOffset now, CancellationToken ct)
    {
        if (taskId.HasValue)
            return db.LearnerStudyTasks.AnyAsync(t => t.Id == taskId && t.Kind == kind && t.ContentId == id && t.CompletedAt != null
                && db.LearnerStudyWeeks.Any(w => w.Id == t.WeekId && db.LearnerStudyPlans.Any(p => p.Id == w.PlanId && p.UserId == userId)), ct);
        var start = RecommendationDay(now).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddHours(-7);
        return db.ContentStudies.AnyAsync(s => s.UserId == userId && s.Kind == kind && s.ContentId == id
            && (!daily || (s.StudiedAt >= start && s.StudiedAt < start.AddDays(1))), ct);
    }

    public async Task<bool> CompleteContentAsync(string userId, string kind, int id, DateTimeOffset now, CancellationToken ct, Guid? taskId = null)
    {
        var visible = kind switch
        {
            "vocabulary" => await LearnerLearningService.VisibleVocabulary(db).AnyAsync(w => w.Id == id, ct),
            "grammar" => await LearnerLearningService.VisibleGrammar(db).AnyAsync(g => g.Id == id, ct),
            _ => false
        };
        if (!visible) return false;
        var dayKey = RecommendationDay(now);
        if (taskId.HasValue)
        {
            var day = dayKey;
            var monday = day.AddDays(-(((int)day.DayOfWeek + 6) % 7));
            var task = await db.LearnerStudyTasks.SingleOrDefaultAsync(t => t.Id == taskId && t.Kind == kind
                && t.ContentId == id && t.SkippedAt == null && !t.Changes.Any(c => c.Action == "carried-out")
                && db.LearnerStudyWeeks.Any(w => w.Id == t.WeekId && w.StartsOn == monday &&
                    db.LearnerStudyPlans.Any(p => p.Id == w.PlanId && p.UserId == userId &&
                        (p.PausedThrough == null || p.PausedThrough < day))), ct);
            if (task == null) return false;
            task.CompletedAt ??= now.UtcDateTime;
            task.EvidenceKey ??= $"reading:{kind}:{id}:{now.UtcDateTime.Ticks}";
        }
        var reading = await db.StudyReadingDays.FindAsync([userId, dayKey, kind, id], ct);
        if (reading == null) db.StudyReadingDays.Add(new() { UserId = userId, Day = dayKey, Kind = kind, ContentId = id });
        var row = await db.ContentStudies.FindAsync([userId, kind, id], ct);
        if (row == null)
        {
            row = new() { UserId = userId, Kind = kind, ContentId = id, StudiedAt = now.UtcDateTime };
            db.ContentStudies.Add(row);
        }
        else if (row.StudiedAt < dayKey.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddHours(-7)) row.StudiedAt = now.UtcDateTime;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException ex) when (IsUniqueConflict(ex))
        {
            db.Entry(row).State = EntityState.Detached;
            await db.ContentStudies.Where(s => s.UserId == userId && s.Kind == kind && s.ContentId == id && s.StudiedAt < now.UtcDateTime)
                .ExecuteUpdateAsync(u => u.SetProperty(s => s.StudiedAt, now.UtcDateTime), ct);
            if (reading == null && await db.StudyReadingDays.AsNoTracking().AnyAsync(r => r.UserId == userId && r.Day == dayKey && r.Kind == kind && r.ContentId == id, ct))
                db.Entry(db.StudyReadingDays.Local.Single(r => r.UserId == userId && r.Day == dayKey && r.Kind == kind && r.ContentId == id)).State = EntityState.Detached;
            await db.SaveChangesAsync(ct);
        }
        return true;
    }
}
