using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService
{
    private Task<bool> ReconcileAsync(string userId, LearnerStudyWeek week, DateOnly today, CancellationToken ct) =>
        ReconcileWeeksAsync(userId, [week], today, ct);

    private async Task<bool> ReconcileWeeksAsync(string userId, List<LearnerStudyWeek> weeks, DateOnly today, CancellationToken ct)
    {
        var open = weeks.SelectMany(week => week.Tasks
                .Where(task => week.StartsOn <= today && IsUnfinished(task))
                .Select(task => (Week: week, Task: task)))
            .ToList();
        if (open.Count == 0)
            return false;

        var from = open.Min(entry => StartUtc(entry.Week.StartsOn));
        var until = StartUtc(today.AddDays(1));
        var kinds = open.Select(entry => entry.Task.Kind).ToHashSet(StringComparer.Ordinal);
        var events = await ReadActivityAsync(userId, from, until, kinds, ct);
        var used = weeks.SelectMany(week => week.Tasks).Select(task => task.EvidenceKey).OfType<string>()
            .ToHashSet(StringComparer.Ordinal);
        bool changed = false;

        foreach (var activity in events.OrderBy(entry => entry.At).ThenBy(entry => entry.Key, StringComparer.Ordinal))
        {
            if (used.Contains(activity.Key))
                continue;

            var activityDate = LocalDate(activity.At);
            var task = open.Where(entry => entry.Task.CompletedAt == null
                    && activityDate >= entry.Week.StartsOn && activityDate < entry.Week.StartsOn.AddDays(7)
                    && activity.At >= entry.Task.EligibleFrom && Matches(entry.Task, activity))
                .OrderByDescending(entry => entry.Task.ContentId.HasValue)
                .ThenBy(entry => entry.Task.ScheduledOn)
                .ThenBy(entry => entry.Task.Id)
                .Select(entry => entry.Task)
                .FirstOrDefault();
            if (task == null)
                continue;

            task.CompletedAt = activity.At;
            task.EvidenceKey = activity.Key;
            task.Score = activity.Score;
            used.Add(activity.Key);
            changed = true;
        }

        return changed;
    }

    private static bool Matches(LearnerStudyTask task, ActivityEvidence activity)
    {
        if ((task.CardKeys != null || activity.StudyTaskId != null) && task.Id != activity.StudyTaskId) return false;
        if (task.Kind != activity.Kind)
            return false;
        if (task.ContentId.HasValue && task.ContentId != activity.ContentId)
            return false;

        return task.Kind is not ("conversation" or "shadowing") || task.Level == activity.Level;
    }

    private async Task<List<ActivityEvidence>> ReadActivityAsync(
        string userId, DateTime from, DateTime until, HashSet<string> kinds, CancellationToken ct)
    {
        var evidence = new List<ActivityEvidence>();
        if (kinds.Contains("quiz"))
        {
            var attempts = await db.FlashcardQuizAttempts.AsNoTracking()
                .Where(item => item.UserId == userId && item.CompletedAt >= from && item.CompletedAt < until
                    && (item.CorrectCount > 0 || item.WrongCount > 0))
                .Select(item => new { item.Id, item.TopicId, item.StudyTaskId, item.ScorePercent, item.CompletedAt }).ToListAsync(ct);
            evidence.AddRange(attempts.Select(item =>
                new ActivityEvidence($"quiz:{item.Id}", "quiz", item.TopicId, null, item.ScorePercent, Utc(item.CompletedAt), item.StudyTaskId)));
        }

        if (kinds.Contains("flashcard"))
        {
            var sessions = await db.FlashcardStudySessions.AsNoTracking()
                .Where(item => item.UserId == userId && !item.IsExtraPractice && item.EndedAt >= from && item.EndedAt < until
                    && (item.GoodCount > 0 || item.EasyCount > 0 || item.AgainCount > 0))
                .Select(item => new { item.Id, item.TopicId, item.StudyTaskId, item.EndedAt }).ToListAsync(ct);
            evidence.AddRange(sessions.Select(item =>
                new ActivityEvidence($"flashcard:{item.Id}", "flashcard", item.TopicId, null, null, Utc(item.EndedAt!.Value), item.StudyTaskId)));
        }

        if (kinds.Contains("vocabulary") || kinds.Contains("grammar"))
        {
            bool words = kinds.Contains("vocabulary");
            bool patterns = kinds.Contains("grammar");
            var readings = await db.ContentStudies.AsNoTracking()
                .Where(item => item.UserId == userId && item.StudiedAt >= from && item.StudiedAt < until
                    && ((words && item.Kind == "vocabulary") || (patterns && item.Kind == "grammar")))
                .ToListAsync(ct);
            evidence.AddRange(readings.Select(item => new ActivityEvidence(
                $"reading:{item.Kind}:{item.ContentId}:{item.StudiedAt.Ticks}", item.Kind, item.ContentId,
                null, null, Utc(item.StudiedAt))));
            var quizItems = await db.FlashcardQuizAttemptItems.AsNoTracking()
                .Where(item => item.UserId == userId && item.AnsweredAt >= from && item.AnsweredAt < until
                    && item.IsCorrect && !item.IsSkipped
                    && ((words && item.VocabularyId.HasValue) || (patterns && item.GrammarId.HasValue)))
                .Select(item => new { item.Id, item.VocabularyId, item.GrammarId, item.AnsweredAt }).ToListAsync(ct);
            evidence.AddRange(quizItems.Select(item => new ActivityEvidence($"quiz-item:{item.Id}",
                item.VocabularyId.HasValue ? "vocabulary" : "grammar", item.VocabularyId ?? item.GrammarId,
                null, null, Utc(item.AnsweredAt))));

            var reviews = await db.FlashcardReviewLogs.AsNoTracking()
                .Where(item => item.UserId == userId && item.ReviewedAt >= from && item.ReviewedAt < until
                    && !item.Session.IsExtraPractice && (item.Rating == FlashcardRating.Good || item.Rating == FlashcardRating.Easy)
                    && ((words && item.VocabularyId.HasValue) || (patterns && item.GrammarId.HasValue)))
                .Select(item => new { item.Id, item.VocabularyId, item.GrammarId, item.ReviewedAt }).ToListAsync(ct);
            evidence.AddRange(reviews.Select(item => new ActivityEvidence($"flashcard-item:{item.Id}",
                item.VocabularyId.HasValue ? "vocabulary" : "grammar", item.VocabularyId ?? item.GrammarId,
                null, null, Utc(item.ReviewedAt))));
        }

        if (kinds.Contains("conversation"))
        {
            var conversations = await db.RoleplayResults.AsNoTracking()
                .Where(item => item.UserId == userId && item.CompletedAt >= from && item.CompletedAt < until
                    && item.RoleplaySession!.Status == "Completed" && item.RoleplaySession.SessionType == "Standard"
                    && item.RoleplaySession.ScenarioLevelConfigurationId != null)
                .Select(item => new
                {
                    item.Id, item.CompletedAt, item.OverallScore,
                    item.RoleplaySession!.ScenarioLevelConfiguration!.ScenarioId,
                    item.RoleplaySession.ScenarioLevelConfiguration.JLPTLevel
                }).ToListAsync(ct);
            evidence.AddRange(conversations.Select(item => new ActivityEvidence($"conversation:{item.Id}",
                "conversation", item.ScenarioId, item.JLPTLevel, item.OverallScore, Utc(item.CompletedAt))));
        }

        if (kinds.Contains("shadowing"))
        {
            var sessions = await db.ShadowingPracticeSessions.AsNoTracking()
                .Where(item => item.UserId == userId && item.IsActive && item.CompletedAt >= from && item.CompletedAt < until
                    && item.ScoredSentenceCount > 0)
                .Select(item => new { item.Id, item.ShadowingDialogueId, item.CompletedAt,
                    item.WeightedOverallScore, item.ShadowingDialogue!.JLPTLevel }).ToListAsync(ct);
            evidence.AddRange(sessions.Select(item => new ActivityEvidence($"shadowing:{item.Id:N}",
                "shadowing", item.ShadowingDialogueId, item.JLPTLevel, item.WeightedOverallScore, Utc(item.CompletedAt))));
        }

        return evidence;
    }

    private async Task<StudyPlanDashboard> DashboardAsync(LearnerStudyPlan? plan, DateOnly today,
        DateOnly requested, CancellationToken ct, LearnerStudyWeek? loadedWeek = null)
    {
        var currentWeek = Monday(today);
        if (plan == null)
            return new(today, currentWeek, null, [], null);

        var preferred = Enumerable.Range(1, 7).Where(day => (plan.WeekdayMask & (1 << day)) != 0).ToArray();
        var preferences = new StudyPlanPreferences(plan.Revision, plan.Goal, plan.TargetLevel,
            plan.TargetDate, plan.MinutesPerDay, preferred, plan.PausedThrough >= today ? plan.PausedThrough : null, plan.StartMinute);
        var available = await db.LearnerStudyWeeks.AsNoTracking().Where(week => week.PlanId == plan.Id)
            .OrderByDescending(week => week.StartsOn).Select(week => week.StartsOn).ToListAsync(ct);
        var week = loadedWeek ?? await LoadWeekAsync(plan.Id, requested, ct, readOnly: true);
        if (week == null)
            return new(today, currentWeek, preferences, available, null);

        var previous = await db.LearnerStudyTasks.AsNoTracking()
            .Where(task => db.LearnerStudyWeeks.Any(entry => entry.Id == task.WeekId && entry.PlanId == plan.Id
                && entry.StartsOn == requested.AddDays(-7)) && task.CompletedAt != null && task.Score != null)
            .Select(task => new { task.Kind, Score = task.Score!.Value }).ToListAsync(ct);
        var previousMissedDates = requested == currentWeek ? await db.LearnerStudyTasks.AsNoTracking()
            .Where(t => t.CompletedAt == null && t.SkippedAt == null && !t.Changes.Any(c => c.Action == CarriedOutAction)
                && db.LearnerStudyWeeks.Any(w => w.Id == t.WeekId && w.PlanId == plan.Id && w.StartsOn == requested.AddDays(-7)))
            .Select(t => t.OriginallyScheduledOn).Distinct().ToListAsync(ct) : [];
        var (seconds, streak, activities, metBudget) = await HabitActivityAsync(plan, requested, today, ct);
        int previousMissed = previousMissedDates.Count(d => !metBudget.Contains(d));
        var previousScores = previous.GroupBy(task => task.Kind)
            .ToDictionary(group => group.Key, group => Math.Round(group.Average(task => task.Score), 1));
        var byDate = week.Tasks.ToLookup(task => task.ScheduledOn);
        var days = Enumerable.Range(0, 7).Select(requested.AddDays)
            .Select(date => new StudyPlanDayDto(date, Preferred(week.PreferredDayMask, date),
                byDate[date].OrderBy(task => task.Kind, StringComparer.Ordinal).ThenBy(task => task.Id)
                    .Select(task => ToTaskDto(task, today)).ToList()))
            .ToList();

        return new(today, currentWeek, preferences, available,
            new(requested, requested == currentWeek, days, Summarize(week.Tasks, previousScores),
                requested == currentWeek ? GetAdjustments(plan, week, today) : [], previousMissed), plan.TargetLevel, streak, seconds, activities);
    }

    private static StudyPlanTaskDto ToTaskDto(LearnerStudyTask task, DateOnly today)
    {
        var source = task.EvidenceKey?.Split(':', 2);
        string? resultPath = source switch
        {
            ["conversation", var id] => $"/roleplay/results/{id}",
            ["shadowing", _] => "/roleplay/results?tab=shadowing",
            ["quiz", _] or ["quiz-item", _] => "/flashcards/test/history",
            ["flashcard", _] or ["flashcard-item", _] => "/flashcards/history",
            _ => null
        };
        return new(task.Id, task.Kind, task.Title, task.Reason, task.Level, task.ContentId,
            task.UsesRecommendation, task.EstimatedMinutes, task.ScheduledOn, task.OriginallyScheduledOn,
            task.CompletedAt.HasValue ? "completed" : task.SkippedAt.HasValue ? "skipped"
                : IsCarriedOver(task) ? "carried" : task.ScheduledOn < today ? "overdue" : "planned",
            task.CompletedAt is { } completed ? Utc(completed) : null, source?[0], resultPath, task.Score,
            task.Changes.OrderByDescending(change => change.ChangedAt).ThenBy(change => change.Id)
                .Select(change => new StudyTaskChangeDto(change.Action, change.Detail, Utc(change.ChangedAt))).ToList(), task.AutoMovedFrom, task.Reason == CatalogUnavailableReason, task.CardKeys != null);
    }

    private static StudyPlanWeekSummary Summarize(List<LearnerStudyTask> tasks, Dictionary<string, double> previousScores)
    {
        var planned = tasks.Where(task => task.SkippedAt == null).ToList();
        var done = planned.Where(task => task.CompletedAt != null).ToList();
        var skills = planned.GroupBy(task => task.Kind).OrderBy(group => group.Key, StringComparer.Ordinal).Select(group =>
        {
            var completed = group.Where(task => task.CompletedAt != null).ToList();
            var scores = completed.Select(task => task.Score).OfType<int>().ToList();
            return new StudyPlanSkillSummary(group.Key, group.Count(), completed.Count,
                scores.Count > 0 ? Math.Round(scores.Average(), 1) : null, scores.Count,
                previousScores.TryGetValue(group.Key, out var old) ? old : null);
        }).ToList();
        var focus = skills.Where(skill => skill.Completed < skill.Planned)
            .OrderByDescending(skill => skill.Planned - skill.Completed).ThenBy(skill => skill.AverageScore ?? 101)
            .FirstOrDefault()?.Kind
            ?? skills.Where(skill => skill.AverageScore < 70).OrderBy(skill => skill.AverageScore).FirstOrDefault()?.Kind;
        return new(done.Count, planned.Count, tasks.Count - planned.Count,
            done.Sum(task => task.EstimatedMinutes), planned.Sum(task => task.EstimatedMinutes),
            done.Select(task => LocalDate(task.CompletedAt!.Value)).Distinct().Count(), skills, focus);
    }

    private static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);

    private sealed record ActivityEvidence(string Key, string Kind, int? ContentId, string? Level, int? Score, DateTime At, Guid? StudyTaskId = null);
}
