using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService
{
    private const int CarryOverWeeks = 4;
    private const int CarryOverLimit = 6;
    private const int BacklogLimit = 24;
    private const string CarriedOutAction = "carried-out";
    private const string CarriedInAction = "carried-in";

    public async Task<StudyWeekOutlook> GetUpcomingAsync(string userId, CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var today = LocalDate(now);
        var next = Monday(today).AddDays(7);
        var plan = await FindPlanAsync(userId, ct) ?? throw StudyPlanError.Invalid("Bạn cần tạo kế hoạch trước.");
        var existing = await LoadWeekAsync(plan.Id, next, ct, readOnly: true);
        var previous = await LoadBacklogWeeksAsync(plan.Id, today, ct, readOnly: true);

        return await BuildUpcomingAsync(userId, plan, existing, previous, today, now,
            ids: [], rebuild: false, save: false, ct);
    }

    public async Task<StudyWeekOutlook> PrepareUpcomingAsync(
        string userId, PrepareStudyWeekRequest request, bool save, CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var today = LocalDate(now);
        var next = Monday(today).AddDays(7);
        if (request.StartsOn != next)
            throw StudyPlanError.Conflict();

        var ids = request.CarryOverTaskIds ?? [];
        if (ids.Length > CarryOverLimit || ids.Any(id => id == Guid.Empty) || ids.Distinct().Count() != ids.Length)
            throw StudyPlanError.Invalid("Chọn tối đa sáu việc khác nhau để chuyển sang tuần tới.");

        var plan = await FindPlanAsync(userId, ct) ?? throw StudyPlanError.Invalid("Bạn cần tạo kế hoạch trước.");
        if (request.Revision != plan.Revision)
            throw StudyPlanError.Conflict();

        var existing = await LoadWeekAsync(plan.Id, next, ct, readOnly: !save);
        var previous = await LoadBacklogWeeksAsync(plan.Id, today, ct, readOnly: !save);
        bool updatedProgress = save && await ReconcileWeeksAsync(userId, previous, today, ct);
        return await BuildUpcomingAsync(userId, plan, existing, previous, today, now,
            ids, request.Rebuild, save, ct, updatedProgress);
    }

    private async Task<StudyWeekOutlook> BuildUpcomingAsync(
        string userId, LearnerStudyPlan plan, LearnerStudyWeek? existing, List<LearnerStudyWeek> previous,
        DateOnly today, DateTime now, Guid[] ids, bool rebuild, bool save, CancellationToken ct, bool updatedProgress = false)
    {
        var current = Monday(today);
        var start = current.AddDays(7);
        var week = existing ?? NewWeek(plan, start);
        var oldTasks = previous.SelectMany(entry => entry.Tasks).ToList();
        var backlog = oldTasks.Where(task => task.ScheduledOn < today && IsUnfinished(task))
            .OrderByDescending(task => task.ScheduledOn).ThenBy(task => task.Id).Take(BacklogLimit).ToList();
        var selected = backlog.Where(task => ids.Contains(task.Id)).OrderBy(task => task.ScheduledOn).ToList();
        var placed = new List<Guid>();
        var unplaced = new List<StudyCarryOverRejection>();
        foreach (var id in ids.Where(id => selected.All(task => task.Id != id)))
            unplaced.Add(new(id, "Việc đã hoàn thành, đã chuyển hoặc không còn trong danh sách."));

        var removable = rebuild ? week.Tasks.Where(task => task.EditedAt == null && IsUnfinished(task)).ToList() : [];
        foreach (var task in removable)
            week.Tasks.Remove(task);
        if (rebuild)
            week.PreferredDayMask = plan.WeekdayMask;

        var retained = week.Tasks.Select(task => task.Id).ToHashSet();
        foreach (var task in selected)
        {
            var options = task.ContentId is { } id
                ? await CatalogOptionsAsync(task.Kind, task.Level, null, id, ct) : null;
            if (options?.Count == 0)
            {
                unplaced.Add(new(task.Id, "Bài học đã ẩn hoặc đã đổi trình độ."));
                continue;
            }

            var date = FindRoom(plan, week, start, task.EstimatedMinutes, task.Kind, task.ContentId);
            if (date == null)
            {
                unplaced.Add(new(task.Id, "Lịch tuần tới chưa còn chỗ phù hợp."));
                continue;
            }

            var copy = new LearnerStudyTask
            {
                Id = Guid.NewGuid(), WeekId = week.Id, ScheduledOn = date.Value, OriginallyScheduledOn = date.Value,
                EligibleFrom = StartUtc(date.Value), EditedAt = now
            };
            var activity = options?.Single() ?? new PlannedActivity(
                task.Kind, task.Title, task.Reason, task.Level, task.ContentId, task.UsesRecommendation);
            AssignActivity(copy, activity with { Reason = $"Luyện bù việc từng lên lịch ngày {task.ScheduledOn:dd/MM}." });
            copy.Changes.Add(new LearnerStudyTaskChange
            {
                Id = Guid.NewGuid(), TaskId = copy.Id, Action = CarriedInAction, Detail = copy.Reason, ChangedAt = now
            });
            week.Tasks.Add(copy);
            placed.Add(task.Id);

            if (save)
            {
                task.EditedAt = now;
                db.Set<LearnerStudyTaskChange>().Add(new LearnerStudyTaskChange
                {
                    Id = Guid.NewGuid(), TaskId = task.Id, Action = CarriedOutAction,
                    Detail = $"Đã chuyển sang ngày {date.Value:dd/MM/yyyy}.", ChangedAt = now
                });
            }
        }

        if (existing == null || rebuild)
        {
            var fromCurrent = previous.FirstOrDefault(entry => entry.StartsOn == current);
            var focus = fromCurrent == null ? null : Summarize(fromCurrent.Tasks, []).NextFocusKind;
            await GenerateDaysAsync(userId, plan, week, start, StartUtc(start), ct, focus);
        }

        if (save)
        {
            if (existing == null)
                db.LearnerStudyWeeks.Add(week);
            else
            {
                db.LearnerStudyTasks.RemoveRange(removable);
                db.LearnerStudyTasks.AddRange(week.Tasks.Where(task => !retained.Contains(task.Id)));
            }

            if (existing == null || rebuild || placed.Count > 0 || updatedProgress)
                await SavePlanMutationAsync(plan, now, ct);
        }

        var byDate = week.Tasks.ToLookup(task => task.ScheduledOn);
        var days = Enumerable.Range(0, 7).Select(start.AddDays)
            .Select(date => new StudyWeekOutlookDay(date, Preferred(week.PreferredDayMask, date), byDate[date]
                .OrderBy(task => task.Kind, StringComparer.Ordinal).ThenBy(task => task.Title, StringComparer.Ordinal)
                .Select(task => new StudyWeekOutlookTask(task.Id, task.Kind, task.Title, task.Reason, task.Level, task.EstimatedMinutes,
                    task.Changes.Any(change => change.Action == CarriedInAction))).ToList())).ToList();

        return new(start, plan.Revision, save || (existing != null && ids.Length == 0 && !rebuild), plan.MinutesPerDay, days,
            backlog.Where(task => !save || !placed.Contains(task.Id))
                .Select(task => new StudyCarryOverTask(task.Id, task.Kind, task.Title, task.Level, task.ScheduledOn, task.EstimatedMinutes)).ToList(),
            placed, unplaced);
    }

    private async Task<List<LearnerStudyWeek>> LoadBacklogWeeksAsync(Guid planId, DateOnly today, CancellationToken ct, bool readOnly)
    {
        var current = Monday(today);
        var since = current.AddDays(-7 * CarryOverWeeks);
        var query = db.LearnerStudyWeeks.AsSplitQuery().Where(week => week.PlanId == planId
            && week.StartsOn >= since && week.StartsOn <= current);
        if (readOnly)
            query = query.AsNoTracking();
        return await query.Include(week => week.Tasks).ThenInclude(task => task.Changes).ToListAsync(ct);
    }

    private static bool IsCarriedOver(LearnerStudyTask task) => task.Changes.Any(change => change.Action == CarriedOutAction);

    private static bool IsUnfinished(LearnerStudyTask task) =>
        task.CompletedAt == null && task.SkippedAt == null && !IsCarriedOver(task);
}
