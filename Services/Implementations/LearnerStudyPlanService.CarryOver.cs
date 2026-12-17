using JCAP.Models;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService
{
    private const string CarriedOutAction = "carried-out";
    private const string CarriedInAction = "carried-in";

    private static void AddCarryOver(LearnerStudyWeek week, LearnerStudyTask task, DateOnly date, DateTime now, PlannedActivity activity)
    {
        var copy = new LearnerStudyTask
        {
            Id = Guid.NewGuid(), WeekId = week.Id, ScheduledOn = date, OriginallyScheduledOn = task.OriginallyScheduledOn,
            EligibleFrom = now, EditedAt = now
        };
        AssignActivity(copy, activity with { Reason = $"Luyện bù việc từng lên lịch ngày {task.ScheduledOn:dd/MM}." });
        copy.Changes.Add(new LearnerStudyTaskChange
        {
            Id = Guid.NewGuid(), TaskId = copy.Id, Action = CarriedInAction, Detail = copy.Reason, ChangedAt = now
        });
        week.Tasks.Add(copy);
    }

    private async Task<bool> CarryOverAsync(LearnerStudyPlan plan, LearnerStudyWeek week, LearnerStudyWeek? previous,
        DateOnly today, DateTime now, CancellationToken ct)
    {
        if (previous == null || MissedDays(previous, today) >= 2) return false;
        var changed = false;
        foreach (var task in previous.Tasks.Where(task => IsUnfinished(task) && task.OriginallyScheduledOn >= previous.StartsOn)
            .OrderBy(task => task.ScheduledOn).ThenBy(task => task.Id))
        {
            var date = FindRoom(plan, week, today, task.EstimatedMinutes, task.Kind, task.ContentId);
            if (date == null) continue;
            var activity = new PlannedActivity(task.Kind, task.Title, task.Reason, task.Level, task.ContentId, task.UsesRecommendation);
            if (task.ContentId is int id)
            {
                var options = await CatalogOptionsAsync(task.Kind, task.Level, null, id, ct);
                if (options.Count == 0) continue;
                activity = options[0];
            }
            AddCarryOver(week, task, date.Value, now, activity);
            db.LearnerStudyTasks.Add(week.Tasks[^1]);
            db.Set<LearnerStudyTaskChange>().Add(new LearnerStudyTaskChange
            {
                Id = Guid.NewGuid(), TaskId = task.Id, Action = CarriedOutAction, ChangedAt = now,
                Detail = $"Tự chuyển sang ngày {date.Value:dd/MM/yyyy}."
            });
            changed = true;
        }
        return changed;
    }

    private static bool IsCarriedOver(LearnerStudyTask task) => task.Changes.Any(change => change.Action == CarriedOutAction);

    private static bool IsUnfinished(LearnerStudyTask task) =>
        task.CompletedAt == null && task.SkippedAt == null && !IsCarriedOver(task);
}
