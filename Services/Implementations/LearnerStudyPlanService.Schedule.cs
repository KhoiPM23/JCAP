using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService
{
    private static readonly Dictionary<string, (string Title, decimal Minutes, int Max15, int Max30, int Max60)> Activities = new(StringComparer.Ordinal)
    {
        ["vocabulary"] = ("Ôn từ vựng", 0.5m, 10, 20, 20),
        ["grammar"] = ("Ôn mẫu ngữ pháp", 1, 5, 10, 10),
        ["flashcard"] = ("Ôn bằng flashcard", 10, 1, 2, 3),
        ["quiz"] = ("Tự kiểm tra bằng quiz", 10, 1, 2, 3),
        ["conversation"] = ("Luyện hội thoại AI", 15, 1, 2, 3),
        ["shadowing"] = ("Luyện Shadowing", 5, 1, 2, 3)
    };

    internal static int DailyActivityLimit(string kind, int minutesPerDay)
    {
        var activity = Activities[kind];
        return minutesPerDay switch
        {
            15 => activity.Max15,
            30 => activity.Max30,
            60 => activity.Max60,
            _ => throw new ArgumentOutOfRangeException(nameof(minutesPerDay))
        };
    }

    private async Task RebuildDaysAsync(LearnerStudyPlan plan, LearnerStudyWeek week, List<LearnerStudyTask> replace,
        DateOnly from, DateTime now, CancellationToken ct)
    {
        foreach (var old in replace) week.Tasks.Remove(old);
        var retained = week.Tasks.Count;
        await GenerateDaysAsync(plan.UserId, plan, week, from, now, ct);
        foreach (var generated in week.Tasks.Skip(retained).ToArray())
        {
            // Preserve open links and completion eligibility for assignments that survived the rebuild.
            var existing = generated.CardKeys == null ? null : replace.FirstOrDefault(t => t.ScheduledOn == generated.ScheduledOn && t.Kind == generated.Kind &&
                t.ContentId == generated.ContentId && t.Level == generated.Level && t.CardKeys == generated.CardKeys);
            if (existing == null)
            {
                db.LearnerStudyTasks.Add(generated);
                continue;
            }
            existing.Title = generated.Title;
            existing.Reason = generated.Reason;
            existing.EstimatedMinutes = generated.EstimatedMinutes;
            existing.UsesRecommendation = generated.UsesRecommendation;
            week.Tasks.Remove(generated);
            week.Tasks.Add(existing);
            replace.Remove(existing);
        }
        db.LearnerStudyTasks.RemoveRange(replace);
    }

    private async Task GenerateDaysAsync(
        string userId, LearnerStudyPlan plan, LearnerStudyWeek week, DateOnly from, DateTime now, CancellationToken ct,
        string? previousFocus = null)
    {
        if (plan.PausedThrough >= LocalDate(now)) return;
        var days = Enumerable.Range(0, 7).Select(week.StartsOn.AddDays)
            .Where(date => date >= from && Preferred(plan.WeekdayMask, date)).ToList();
        if (days.Count == 0)
            return;

        var pool = await BuildPoolAsync(userId, plan.TargetLevel, ct);
        var order = ActivityOrder(plan.Goal);
        if (plan.TargetDate is { } target && target >= from && target <= from.AddDays(14))
            previousFocus ??= plan.Goal switch { "conversation" => "conversation", "shadowing" => "shadowing", _ => "quiz" };
        var (priority, priorityAction) = adaptive != null ? (null, "") : await ChooseScorePriorityAsync(userId, clock.GetUtcNow().UtcDateTime, ct);
        var preferredSkill = adaptive == null ? previousFocus ?? order[0] : order[0];
        // Activities already carried out or explicitly kept shape which new activities will be scheduled.
        var weeklyCount = Activities.Keys.ToDictionary(kind => kind,
            kind => week.Tasks.Count(task => task.Kind == kind && task.SkippedAt == null && !IsCarriedOver(task)));
        var used = week.Tasks.Where(task => task.ContentId.HasValue && task.SkippedAt == null)
            .Select(task => (task.Kind, task.ContentId)).ToHashSet();

        bool MatchesFocus(string kind, string? keys)
        {
            if (!focusKinds.Contains(kind)) return false;
            if (kind is not ("quiz" or "flashcard")) return true;
            return keys?.Split(',').Any(key => focusKinds.Contains(key.StartsWith("g_", StringComparison.Ordinal)
                ? "grammar" : "vocabulary")) == true;
        }
        decimal focusedMinutes = week.Tasks.Where(t => t.SkippedAt == null && !IsCarriedOver(t) && MatchesFocus(t.Kind, t.CardKeys))
            .Sum(t => t.EstimatedMinutes);
        var studyDays = Enumerable.Range(0, 7).Select(week.StartsOn.AddDays)
            .Where(day => Preferred(plan.WeekdayMask, day)).ToArray();
        foreach (var day in days)
        {
            var sameDay = week.Tasks.Where(task => task.ScheduledOn == day && task.SkippedAt == null).ToList();
            // The first study day gets the full budget. Later days leave room for missed work.
            var reserved = adaptive != null || day == studyDays[0] ? 0 : plan.MinutesPerDay / (day == studyDays[^1] ? 3 : 5);
            decimal budget = plan.MinutesPerDay - reserved - sameDay.Sum(task => task.EstimatedMinutes);
            var dailyCounts = sameDay.GroupBy(task => task.Kind).ToDictionary(group => group.Key, group => group.Count());
            var dailyItems = sameDay.Select(task => (task.Kind, task.ContentId)).ToHashSet();

            // Both study modes start from the same slice on each day.
            foreach (var kind in new[] { "quiz", "flashcard" })
            {
                if (adaptive == null || pool[kind].Count == 0) continue;
                var offset = Array.IndexOf(studyDays, day) * DailyActivityLimit(kind, plan.MinutesPerDay) % pool[kind].Count;
                var batches = profilePool![kind];
                pool = new(pool) { [kind] = batches.Skip(offset).Concat(batches.Take(offset)).ToList() };
            }
            bool Eligible(PlannedActivity item) => (item.AvailableOn == null || item.AvailableOn <= day)
                && (item.CardKeys != null ? !sameDay.Any(t => t.Kind == item.Kind && t.CardKeys == item.CardKeys)
                    : !dailyItems.Contains((item.Kind, item.ContentId)));

            bool Focused(string kind) => MatchesFocus(kind, pool[kind].FirstOrDefault(Eligible)?.CardKeys);
            while (budget > 0)
            {
                decimal allocated = weeklyCount.Sum(p => p.Value * Activities[p.Key].Minutes);
                bool prioritizeFocus = adaptive != null && plan.Goal != "balanced" && focusedMinutes * 3 <= allocated * 2;
                var kind = order.Where(item => Activities[item].Minutes <= budget
                        && dailyCounts.GetValueOrDefault(item) < DailyActivityLimit(item, plan.MinutesPerDay)
                        && ((adaptive == null && dailyCounts.GetValueOrDefault(item) == 0) || pool[item].Any(Eligible)))
                    .OrderByDescending(item => adaptive != null && focusKinds.Count > 0 && Focused(item) == prioritizeFocus)
                    .ThenBy(item => adaptive != null && plan.Goal != "balanced"
                        ? weeklyCount[item] * Activities[item].Minutes
                        : 0m)
                    .ThenByDescending(item => priority?.Kind == item && !dailyItems.Contains((item, priority.ContentId)))
                    .ThenBy(item => weeklyCount[item] - (item == preferredSkill ? 1 : 0))
                    .ThenByDescending(item => pool[item].Any(candidate => candidate.UsesRecommendation))
                    .FirstOrDefault();
                if (kind == null)
                    break;

                bool applyPriority = priority?.Kind == kind && !dailyItems.Contains((kind, priority.ContentId));
                var candidate = adaptive != null ? pool[kind].Where(Eligible)
                    .OrderBy(item => item.Priority)
                    .ThenBy(item => item.CardKeys == null && used.Contains((kind, item.ContentId))).First()
                    : applyPriority ? priority! : pool[kind].FirstOrDefault(item => !used.Contains((kind, item.ContentId)))
                    ?? pool[kind].FirstOrDefault(item => !dailyItems.Contains((kind, item.ContentId)))
                    ?? ChooseCandidate(kind, pool, used, plan.TargetLevel);
                var task = new LearnerStudyTask
                {
                    Id = Guid.NewGuid(),
                    WeekId = week.Id,
                    ScheduledOn = day,
                    OriginallyScheduledOn = day,
                    EligibleFrom = now
                };
                AssignActivity(task, candidate);
                if (applyPriority)
                {
                    task.Changes.Add(new() { Id = Guid.NewGuid(), TaskId = task.Id,
                        Action = priorityAction, Detail = candidate.Reason, ChangedAt = clock.GetUtcNow().UtcDateTime });
                    priority = null;
                }
                week.Tasks.Add(task);
                sameDay.Add(task);
                if (MatchesFocus(kind, task.CardKeys)) focusedMinutes += task.EstimatedMinutes;
                weeklyCount[kind]++;
                dailyCounts[kind] = dailyCounts.GetValueOrDefault(kind) + 1;
                dailyItems.Add((kind, candidate.ContentId));
                budget -= task.EstimatedMinutes;
                used.Add((kind, candidate.ContentId));
            }
        }
    }

    private async Task<(PlannedActivity? Activity, string Action)> ChooseScorePriorityAsync(string userId, DateTime now, CancellationToken ct)
    {
        var tasks = db.LearnerStudyTasks.AsNoTracking().Where(task =>
            db.LearnerStudyWeeks.Any(week => week.Id == task.WeekId &&
                db.LearnerStudyPlans.Any(plan => plan.Id == week.PlanId && plan.UserId == userId)));
        var latest = await tasks.Where(task => task.CompletedAt <= now && task.Score != null)
            .OrderByDescending(task => task.CompletedAt).ThenBy(task => task.Id).FirstOrDefaultAsync(ct);
        if (latest == null) return (null, "");
        string level = latest.Level;
        bool stretch = latest.Score > 80 && latest.Kind is ("conversation" or "shadowing") && level is ("N5" or "N4");
        if (!stretch && latest.Score >= 60) return (null, "");
        string action = stretch ? "stretch" : "reinforce";
        if (await tasks.AnyAsync(task => task.Changes.Any(change => change.Action == action &&
                change.ChangedAt >= latest.CompletedAt), ct)) return (null, "");
        if (stretch)
        {
            var scores = await tasks.Where(task => task.Kind == latest.Kind && task.Level == level &&
                    task.CompletedAt <= now && task.Score != null)
                .OrderByDescending(task => task.CompletedAt).ThenBy(task => task.Id)
                .Select(task => task.Score).Take(2).ToListAsync(ct);
            if (scores.Count < 2 || scores.Any(score => score <= 80)) return (null, "");
            level = level == "N5" ? "N4" : "N3";
        }
        var options = await CatalogOptionsAsync(latest.Kind, level, null, stretch ? null : latest.ContentId, ct);
        if (options.Count == 0 && !stretch && latest.ContentId.HasValue)
            options = await CatalogOptionsAsync(latest.Kind, level, null, null, ct);
        var candidate = options.FirstOrDefault();
        return (candidate == null ? null : candidate with { Reason = stretch
            ? $"Hai lần luyện {latest.Level} gần nhất đều trên 80 điểm. Thử bài {level}."
            : $"Ôn lại sau lần luyện đạt {latest.Score}/100." }, action);
    }

    private async Task<Dictionary<string, List<PlannedActivity>>> BuildPoolAsync(string userId, string level, CancellationToken ct)
    {
        if (adaptive != null) return profilePool ??= await BuildProfilePoolAsync(userId, level, ct);
        var suggested = await recommendations.GetRecommendationsAsync(userId, ct);
        var pool = Activities.Keys.ToDictionary(kind => kind, _ => new List<PlannedActivity>());
        pool["vocabulary"].AddRange(suggested.Vocabularies.Where(item => item.JlptLevel == level)
            .Select(item => new PlannedActivity("vocabulary", $"Ôn từ {item.Text}", item.Reason, item.JlptLevel, item.Id, true)));
        pool["grammar"].AddRange(suggested.Grammars.Where(item => item.JlptLevel == level)
            .Select(item => new PlannedActivity("grammar", $"Ôn mẫu {item.Text}", item.Reason, item.JlptLevel, item.Id, true)));

        // Learners can plan before the first mistake is recorded. Offer actual visible catalog items as a fallback.
        var keepWords = pool["vocabulary"].Select(item => item.ContentId!.Value).ToArray();
        var words = await LearnerLearningService.VisibleVocabulary(db)
            .Where(item => (item.JLPTLevel ?? "N5") == level && !keepWords.Contains(item.Id))
            .OrderBy(item => item.Id).Take(Activities["vocabulary"].Max60)
            .Select(item => new { item.Id, item.Word }).ToListAsync(ct);
        pool["vocabulary"].AddRange(words.Select(item =>
            new PlannedActivity("vocabulary", $"Ôn từ {item.Word}", "Từ vựng theo trình độ trong kế hoạch.", level, item.Id, false)));

        var keepPatterns = pool["grammar"].Select(item => item.ContentId!.Value).ToArray();
        var patterns = await LearnerLearningService.VisibleGrammar(db)
            .Where(item => (item.JLPTLevel ?? "N5") == level && !keepPatterns.Contains(item.Id))
            .OrderBy(item => item.Id).Take(Activities["grammar"].Max60)
            .Select(item => new { item.Id, item.Pattern }).ToListAsync(ct);
        pool["grammar"].AddRange(patterns.Select(item =>
            new PlannedActivity("grammar", $"Ôn mẫu {item.Pattern}", "Mẫu ngữ pháp theo trình độ trong kế hoạch.", level, item.Id, false)));

        pool["conversation"].AddRange(ForLevel(suggested.Scenarios, level)
            .Select(item => new PlannedActivity("conversation", item.Title, $"{item.Reason} · {item.CreditCost} credit", level, item.ScenarioId, true))
            .DistinctBy(item => item.ContentId));
        pool["shadowing"].AddRange(ForLevel(suggested.Shadowing, level)
            .Select(item => new PlannedActivity("shadowing", item.Title, item.Reason, level, item.DialogueId, true))
            .DistinctBy(item => item.ContentId));

        var conversationIds = pool["conversation"].Select(item => item.ContentId!.Value).ToArray();
        var scenarios = await db.ScenarioLevelConfigurations.AsNoTracking()
            .Where(item => item.Status == "Published" && item.JLPTLevel == level && item.Scenario!.IsActive
                && !conversationIds.Contains(item.ScenarioId))
            .OrderBy(item => item.ScenarioId).Take(6)
            .Select(item => new { item.ScenarioId, item.CreditCost, Title = item.Title == "" ? item.Scenario!.Title : item.Title }).ToListAsync(ct);
        pool["conversation"].AddRange(scenarios.Select(item =>
            new PlannedActivity("conversation", item.Title, $"Kịch bản trong thư viện · {item.CreditCost} credit.", level, item.ScenarioId, false)));

        var dialogueIds = pool["shadowing"].Select(item => item.ContentId!.Value).ToArray();
        var dialogues = await db.ShadowingDialogues.AsNoTracking()
            .Where(item => item.IsActive && item.JLPTLevel == level && (item.Scenario == null || item.Scenario.IsActive)
                && !dialogueIds.Contains(item.Id) && item.Sentences.Any())
            .OrderBy(item => item.Id).Take(6)
            .Select(item => new { item.Id, item.Title }).ToListAsync(ct);
        pool["shadowing"].AddRange(dialogues.Select(item =>
            new PlannedActivity("shadowing", item.Title, "Bài Shadowing trong thư viện ở trình độ mục tiêu.", level, item.Id, false)));

        var topics = await db.LearningTopics.AsNoTracking()
            .Where(item => item.IsActive && item.JLPTLevel == level
                && item.TopicVocabularies.Any(link => link.Vocabulary.IsActive))
            .OrderBy(item => item.Id).Take(6).Select(item => new { item.Id, item.Name }).ToListAsync(ct);
        foreach (var topic in topics)
        {
            pool["flashcard"].Add(new("flashcard", $"Flashcard · {topic.Name}",
                "Luyện thẻ của chủ đề ở trình độ mục tiêu.", level, topic.Id, false));
            pool["quiz"].Add(new("quiz", $"Quiz · {topic.Name}",
                "Kiểm tra vốn từ của một chủ đề trong kế hoạch.", level, topic.Id, false));
        }

        return pool;
    }

    private static IEnumerable<T> ForLevel<T>(LearnerPracticeRecommendations<T> recommendations, string level) =>
        new[] { recommendations.Standard, recommendations.Consolidate, recommendations.Challenge }
            .Where(list => list.Level == level).SelectMany(list => list.Items);

    private static PlannedActivity ChooseCandidate(
        string kind, Dictionary<string, List<PlannedActivity>> pool, HashSet<(string Kind, int? Id)> used, string level)
    {
        var options = pool[kind];
        return options.FirstOrDefault(item => !used.Contains((item.Kind, item.ContentId)))
            ?? options.FirstOrDefault()
            ?? new(kind, Activities[kind].Title, "Tự chọn bài phù hợp trong thư viện.", level, null, false);
    }

    private static void AssignActivity(LearnerStudyTask task, PlannedActivity activity)
    {
        task.CardKeys = activity.CardKeys;
        task.Kind = activity.Kind;
        task.Title = Limit(activity.Title, 240);
        task.Reason = Limit(activity.Reason, 400);
        task.Level = activity.Level;
        task.ContentId = activity.ContentId;
        task.UsesRecommendation = activity.UsesRecommendation;
        task.EstimatedMinutes = Activities[activity.Kind].Minutes;
    }

    private static string[] ActivityOrder(string goal) => goal switch
    {
        "conversation" => ["conversation", "vocabulary", "grammar", "shadowing", "quiz", "flashcard"],
        "shadowing" => ["shadowing", "vocabulary", "flashcard", "conversation", "grammar", "quiz"],
        "knowledge" => ["vocabulary", "grammar", "quiz", "flashcard", "conversation", "shadowing"],
        _ => ["vocabulary", "conversation", "grammar", "shadowing", "flashcard", "quiz"]
    };

    private sealed record PlannedActivity(string Kind, string Title, string Reason, string Level, int? ContentId, bool UsesRecommendation, string? CardKeys = null, DateOnly? AvailableOn = null, int Priority = 0);
}
