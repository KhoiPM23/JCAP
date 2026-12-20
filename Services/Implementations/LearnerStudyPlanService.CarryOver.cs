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
        DateOnly today, DateTime now, CancellationToken ct, HashSet<DateOnly>? metBudget = null)
    {
        if (previous == null) return false;
        metBudget ??= (await HabitActivityAsync(plan, previous.StartsOn, today, ct)).MetBudget;
        if (MissedDays(previous, today, metBudget) >= 2) return false;
        var changed = false;
        foreach (var task in previous.Tasks.Where(task => IsUnfinished(task) && !metBudget.Contains(task.OriginallyScheduledOn) && task.OriginallyScheduledOn >= previous.StartsOn)
            .OrderBy(task => task.ScheduledOn).ThenBy(task => task.Id))
        {
            var date = FindRoom(plan, week, today, Activities[task.Kind].Minutes, task.Kind, task.ContentId, task.CardKeys);
            if (date == null) continue;
            var activity = new PlannedActivity(task.Kind, task.Title, task.Reason, task.Level, task.ContentId, task.UsesRecommendation, task.CardKeys);
            if (profilePool != null)
            {
                var current = profilePool[task.Kind].FirstOrDefault(a => a.ContentId == task.ContentId && a.CardKeys == task.CardKeys && a.Level == task.Level && !(a.AvailableOn > date));
                if (current == null) continue;
                activity = current;
            }
            else if (task.ContentId is int id)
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
