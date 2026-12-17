using JCAP.DTOs.Learning;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService
{
    private static readonly string[] ScoredActivities = ["quiz", "conversation", "shadowing"];

    public async Task<StudyActivityHistory> GetActivityHistoryAsync(string userId, string range, CancellationToken ct)
    {
        var today = LocalDate(clock.GetUtcNow().UtcDateTime);
        var from = range switch
        {
            "all" => LocalDate(await db.Users.Where(user => user.Id == userId)
                .Select(user => user.CreatedAt).SingleAsync(ct)),
            "year" => today.AddYears(-1).AddDays(1),
            "six-months" => today.AddMonths(-6).AddDays(1),
            "three-months" => today.AddMonths(-3).AddDays(1),
            "month" => today.AddMonths(-1).AddDays(1),
            _ => throw StudyPlanError.Invalid("Khoảng thời gian không hợp lệ.")
        };
        if (from > today) from = today;
        var unit = range switch { "month" => "day", "three-months" => "week", _ => "month" };
        DateOnly BucketStart(DateOnly date) => unit switch
        {
            "day" => date,
            "week" => Monday(date),
            _ => new DateOnly(date.Year, date.Month, 1)
        };

        var kinds = new HashSet<string>(ScoredActivities, StringComparer.Ordinal) { "flashcard" };
        var queryFrom = range == "all" ? new DateTime(1900, 1, 1, 0, 0, 0, DateTimeKind.Utc) : StartUtc(from);
        var practice = await ReadActivityAsync(userId, queryFrom, StartUtc(today.AddDays(1)), kinds, ct);
        if (range == "all" && practice.Count > 0)
        {
            var firstPractice = LocalDate(practice.Min(entry => entry.At));
            if (firstPractice < from) from = firstPractice;
        }
        var counts = practice.ToLookup(entry => BucketStart(LocalDate(entry.At)));
        var buckets = new List<StudyActivityBucket>();
        for (var date = BucketStart(from); date <= today;)
        {
            buckets.Add(new(date, counts[date].Count()));
            date = unit switch { "day" => date.AddDays(1), "week" => date.AddDays(7), _ => date.AddMonths(1) };
        }
        return new(from, today, unit, buckets);
    }

    public async Task<StudyPlanTrajectory> GetTrajectoryAsync(string userId, int period, CancellationToken ct)
    {
        if (period is not (4 or 8 or 12))
            throw StudyPlanError.Invalid("Chọn giai đoạn 4, 8 hoặc 12 tuần.");

        var plan = await FindPlanAsync(userId, ct) ?? throw StudyPlanError.Invalid("Bạn cần tạo kế hoạch trước.");
        var today = LocalDate(clock.GetUtcNow().UtcDateTime);
        var current = Monday(today);
        var first = current.AddDays(-7 * (period - 1));
        var through = today;
        var weeks = await db.LearnerStudyWeeks.AsNoTracking().AsSplitQuery()
            .Include(week => week.Tasks).ThenInclude(task => task.Changes)
            .Where(week => week.PlanId == plan.Id && week.StartsOn >= first && week.StartsOn <= current)
            .ToListAsync(ct);
        var tasks = weeks.SelectMany(week => week.Tasks.Select(task => (Week: week.StartsOn, Task: task))).ToList();
        var completed = tasks.Where(entry => entry.Task.CompletedAt.HasValue).ToList();
        var activityTypes = new HashSet<string>(ScoredActivities, StringComparer.Ordinal) { "flashcard" };
        var practice = await ReadActivityAsync(userId, StartUtc(first), StartUtc(through.AddDays(1)), activityTypes, ct);
        var practiceDays = practice.ToLookup(entry => LocalDate(entry.At));
        var taskDays = completed.ToLookup(entry => LocalDate(entry.Task.CompletedAt!.Value));

        var calendar = Enumerable.Range(0, through.DayNumber - first.DayNumber + 1)
            .Select(first.AddDays)
            .Select(date => new StudyTrajectoryDay(date, taskDays[date].Count(), practiceDays[date].Count())).ToList();
        var daysByWeek = calendar.ToLookup(day => Monday(day.Date));
        var tasksByWeek = tasks.ToLookup(entry => entry.Week);
        var timeline = Enumerable.Range(0, period).Select(index => first.AddDays(index * 7))
            .Select(start =>
            {
                var plannedHere = tasksByWeek[start].Select(entry => entry.Task).ToList();
                var days = daysByWeek[start];
                return new StudyTrajectoryWeek(start, start == current,
                    plannedHere.Count(task => !task.SkippedAt.HasValue),
                    plannedHere.Count(task => task.CompletedAt.HasValue),
                    plannedHere.Count(task => task.SkippedAt.HasValue),
                    plannedHere.Count(IsCarriedOver),
                    days.Count(day => day.Completed + day.PracticeSessions > 0),
                    days.Sum(day => day.PracticeSessions));
            }).ToList();

        int longest = 0;
        int consecutive = 0;
        foreach (var week in timeline)
        {
            consecutive = week.ActiveDays > 0 ? consecutive + 1 : 0;
            longest = Math.Max(longest, consecutive);
        }
        var streakWeeks = timeline[^1].ActiveDays == 0 ? timeline.SkipLast(1) : timeline;
        var activeStreak = streakWeeks.Reverse().TakeWhile(week => week.ActiveDays > 0).Count();
        var skills = Activities.Keys.Select(kind =>
        {
            var evidence = practice.Where(entry => entry.Kind == kind).ToList();
            var scoreValues = evidence.Select(entry => entry.Score).OfType<int>().ToList();
            var scoresByWeek = evidence.Where(entry => entry.Score.HasValue).ToLookup(entry => Monday(LocalDate(entry.At)));
            return new StudyTrajectorySkill(kind,
                tasks.Count(entry => entry.Task.Kind == kind && entry.Task.SkippedAt == null),
                completed.Count(entry => entry.Task.Kind == kind), evidence.Count, scoreValues.Count,
                scoreValues.Count > 0 ? Math.Round(scoreValues.Average(), 1) : null,
                timeline.Select(week =>
                {
                    var scores = scoresByWeek[week.StartsOn].Select(entry => entry.Score!.Value).ToList();
                    return new StudyTrajectoryScore(week.StartsOn, scores.Count,
                        scores.Count > 0 ? Math.Round(scores.Average(), 1) : null);
                }).ToList());
        }).ToList();

        var recentStart = current.AddDays(-7);
        var overdueKind = tasks.Where(entry => entry.Task.ScheduledOn >= recentStart && entry.Task.ScheduledOn < today
                && IsUnfinished(entry.Task))
            .GroupBy(entry => entry.Task.Kind)
            .OrderByDescending(group => group.Count()).ThenBy(group => group.Key, StringComparer.Ordinal)
            .Select(group => new StudyTrajectoryFocus(group.Key, $"Còn {group.Count()} việc quá lịch trong hai tuần gần nhất."))
            .FirstOrDefault();
        var recentScores = practice.Where(entry => LocalDate(entry.At) >= recentStart && entry.Score.HasValue)
            .GroupBy(entry => entry.Kind)
            .Select(group => new { Kind = group.Key, Count = group.Count(), Average = Math.Round(group.Average(entry => entry.Score!.Value), 1) })
            .Where(entry => entry.Count >= 2 && entry.Average < 70)
            .OrderBy(entry => entry.Average).ThenBy(entry => entry.Kind, StringComparer.Ordinal)
            .FirstOrDefault();
        var focus = overdueKind ?? (recentScores != null
            ? new StudyTrajectoryFocus(recentScores.Kind, $"Điểm trung bình của {recentScores.Count} lượt luyện gần nhất còn dưới 70/100.")
            : null);

        return new(first, through, period, calendar.Count(day => day.Completed + day.PracticeSessions > 0),
            activeStreak, longest, completed.Count, timeline.Sum(week => week.Planned), practice.Count,
            plan.TargetDate, timeline, calendar, skills, focus);
    }
}
