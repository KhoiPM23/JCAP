using JCAP.DTOs.Learning;
using JCAP.Models;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService
{
    public async Task<StudyPlanDashboard> ApplyAdjustmentAsync(
        string userId, ApplyStudyPlanAdjustmentRequest request, CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var today = LocalDate(now);
        var current = Monday(today);
        var plan = await FindPlanAsync(userId, ct) ?? throw StudyPlanError.Invalid("Bạn cần tạo kế hoạch trước.");
        if (request.Revision != plan.Revision)
            throw StudyPlanError.Conflict();
        var week = await LoadWeekAsync(plan.Id, current, ct) ?? throw StudyPlanError.Invalid("Hãy tải lại lịch tuần.");
        await ReconcileAsync(userId, week, today, ct);

        var preview = GetAdjustments(plan, week, today).SingleOrDefault(item =>
            item.Code == request.Code && item.BasedOnTaskId == request.BasedOnTaskId
            && item.ScheduledOn == request.Date);
        if (preview == null)
            throw StudyPlanError.Conflict();

        var source = week.Tasks.Single(task => task.Id == preview.BasedOnTaskId);
        if (preview.Code == "catch-up")
        {
            source.ScheduledOn = preview.ScheduledOn;
            source.EditedAt = now;
            source.EligibleFrom = now;
            db.Set<LearnerStudyTaskChange>().Add(AdjustmentLog(source, preview, now));
        }
        else
        {
            var selected = await SelectAdjustmentActivityAsync(userId, source, preview, week, ct);
            if (preview.ReplacesTaskId is { } replaceId)
            {
                var replaced = week.Tasks.Single(task => task.Id == replaceId);
                AssignActivity(replaced, selected with { Reason = preview.Reason });
                replaced.EligibleFrom = now;
                replaced.EditedAt = now;
                db.Set<LearnerStudyTaskChange>().Add(AdjustmentLog(replaced, preview, now));
            }
            else
            {
                var added = new LearnerStudyTask
                {
                    Id = Guid.NewGuid(), WeekId = week.Id, ScheduledOn = preview.ScheduledOn,
                    OriginallyScheduledOn = preview.ScheduledOn, EligibleFrom = now, EditedAt = now
                };
                AssignActivity(added, selected with { Reason = preview.Reason });
                added.Changes.Add(AdjustmentLog(added, preview, now));
                db.LearnerStudyTasks.Add(added);
            }
        }

        await SavePlanMutationAsync(plan, now, ct);
        return await DashboardAsync(plan, today, current, ct, week);
    }

    private static List<StudyPlanAdjustment> GetAdjustments(LearnerStudyPlan plan, LearnerStudyWeek week, DateOnly today)
    {
        var result = new List<StudyPlanAdjustment>();
        if (plan.PausedThrough >= today) return result;
        var due = week.Tasks.Where(task => IsUnfinished(task) && task.ScheduledOn < today)
            .OrderBy(task => task.ScheduledOn).ThenBy(task => task.Id).FirstOrDefault();
        if (due != null && FindRoom(plan, week, today, due.EstimatedMinutes, due.Kind, due.ContentId) is { } catchUp)
            result.Add(new("catch-up", due.Id, catchUp, due.Kind, due.Level, $"Dời «{due.Title}» để luyện bù",
                "Việc này đã qua ngày dự kiến và lịch vẫn còn chỗ trong tuần."));

        var byMostRecentScore = week.Tasks.Where(task => task.Score != null && task.CompletedAt != null)
            .OrderByDescending(task => task.CompletedAt).ThenBy(task => task.Id).ToList();
        var latest = byMostRecentScore.FirstOrDefault();
        if (latest == null)
            return result;

        if (latest.Score < 60 && !WasAppliedSince(week, "reinforce", latest.CompletedAt!.Value))
        {
            var room = FindRoom(plan, week, today, latest.EstimatedMinutes, latest.Kind, latest.ContentId);
            var swap = room == null ? FindReplaceable(week, latest, today, requireDifferentContent: true) : null;
            if ((room ?? swap?.ScheduledOn) is { } reinforce)
                result.Add(new("reinforce", latest.Id, reinforce, latest.Kind, latest.Level, $"Luyện lại «{latest.Title}»",
                    $"Lần luyện vừa rồi đạt {latest.Score}/100. Ưu tiên củng cố hoạt động này.", swap?.Id, swap?.Title));
            return result;
        }

        if (latest.Kind is "conversation" or "shadowing" && (latest.Level is "N5" or "N4"))
        {
            var recent = byMostRecentScore.Where(task => task.Kind == latest.Kind && task.Level == latest.Level).Take(2).ToList();
            var next = latest.Level == "N5" ? "N4" : "N3";
            if (recent.Count == 2 && recent.All(task => task.Score > 80) && !WasAppliedSince(week, "stretch", latest.CompletedAt!.Value))
            {
                var room = FindRoom(plan, week, today, latest.EstimatedMinutes, latest.Kind, null);
                var swap = room == null ? FindReplaceable(week, latest, today, requireDifferentContent: false) : null;
                if ((room ?? swap?.ScheduledOn) is { } stretch)
                    result.Add(new("stretch", latest.Id, stretch, latest.Kind, next, $"Thử một bài {next}",
                        $"Hai lượt luyện {latest.Level} gần nhất của hoạt động này đều đạt trên 80/100.", swap?.Id, swap?.Title));
            }
        }
        return result;
    }

    private static DateOnly? FindRoom(
        LearnerStudyPlan plan, LearnerStudyWeek week, DateOnly today, decimal minutes, string kind, int? contentId)
    {
        foreach (var day in Enumerable.Range(0, 7).Select(week.StartsOn.AddDays)
            .Where(date => date >= today && !(plan.PausedThrough >= date) && Preferred(week.PreferredDayMask, date)))
        {
            var tasks = week.Tasks.Where(task => task.ScheduledOn == day && task.SkippedAt == null).ToList();
            bool repeats = contentId.HasValue && tasks.Any(task =>
                task.CompletedAt == null && task.Kind == kind && task.ContentId == contentId);
            int? readingLimit = kind switch { "vocabulary" => 10, "grammar" => 5, _ => null };
            if (readingLimit.HasValue && tasks.Count(task => task.Kind == kind) >= readingLimit.Value) continue;
            if (!repeats && tasks.Sum(task => task.EstimatedMinutes) + minutes <= plan.MinutesPerDay)
                return day;
        }
        return null;
    }

    private static LearnerStudyTask? FindReplaceable(
        LearnerStudyWeek week, LearnerStudyTask source, DateOnly today, bool requireDifferentContent) =>
        week.Tasks.Where(task => task.Kind == source.Kind && task.ScheduledOn > today && task.CompletedAt == null
                && task.SkippedAt == null && task.EditedAt == null && (!requireDifferentContent || task.ContentId != source.ContentId))
            .OrderBy(task => task.ScheduledOn).ThenBy(task => task.Id).FirstOrDefault();

    private async Task<PlannedActivity> SelectAdjustmentActivityAsync(
        string userId, LearnerStudyTask source, StudyPlanAdjustment preview, LearnerStudyWeek week, CancellationToken ct)
    {
        if (preview.Code == "reinforce")
        {
            var option = source.ContentId?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "library";
            return await ResolveOptionAsync(userId, source.Kind, option, source.Level, ct);
        }

        var pool = await BuildPoolAsync(userId, preview.Level, ct);
        var used = week.Tasks.Where(task => task.Kind == preview.Kind && task.SkippedAt == null)
            .Select(task => task.ContentId).ToHashSet();
        return pool[preview.Kind].FirstOrDefault(item => !used.Contains(item.ContentId))
            ?? throw StudyPlanError.Invalid("Hiện chưa có bài mới ở trình độ thử thách để đưa vào lịch.");
    }

    private static bool WasAppliedSince(LearnerStudyWeek week, string code, DateTime scoreAt) =>
        week.Tasks.SelectMany(task => task.Changes).Any(change => change.Action == code && change.ChangedAt >= scoreAt);

    private static LearnerStudyTaskChange AdjustmentLog(LearnerStudyTask task, StudyPlanAdjustment change, DateTime now) =>
        new()
        {
            Id = Guid.NewGuid(), TaskId = task.Id, Action = change.Code, ChangedAt = now,
            Detail = Limit(change.Reason, 300)
        };
}
