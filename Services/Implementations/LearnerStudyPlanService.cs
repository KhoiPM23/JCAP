using JCAP.Data;
using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService(
    AppDbContext db, LearningRecommendationService recommendations, TimeProvider clock, JCAP.Services.Interfaces.IAdaptiveProfileService? profiles = null)
{

    private JCAP.DTOs.Roleplay.AdaptiveContextDto? adaptive;

    private async Task<bool> ApplyProfileAsync(LearnerStudyPlan plan, CancellationToken ct)
    {
        if (profiles == null) return false;
        adaptive = await profiles.GetAdaptiveContextAsync(plan.UserId, ct);
        var scores = adaptive.SkillScores;
        double? knowledgeScore = (scores.Vocabulary, scores.Grammar) switch
        {
            (double v, double g) => Math.Min(v, g),
            (double v, null) => v,
            (null, double g) => g,
            _ => null
        };
        var weights = new (string Goal, double? Score)[]
        {
            ("shadowing", scores.Pronunciation),
            ("conversation", scores.Fluency),
            ("knowledge", knowledgeScore),
            ("conversation", scores.Autonomy)
        }
        .Where(w => w.Score.HasValue)
        .Select(w => (w.Goal, Score: w.Score!.Value))
        .ToArray();
        var goal = adaptive.TotalCompletedSessions > 0 && weights.Length > 0 && weights.Max(w => w.Score) > weights.Min(w => w.Score)
            ? weights.MinBy(w => w.Score).Goal : "balanced";
        var level = adaptive.EstimatedJlptLevel;
        if (adaptive.TotalCompletedSessions == 0 || level is not ("N3" or "N4" or "N5")) level = await recommendations.SuggestedLevelAsync(plan.UserId, ct);
        var signature = System.Text.Json.JsonSerializer.Serialize(new { level, goal, scores, scenarios = adaptive.RecommendedScenarios.Select(r => new { r.ScenarioId, r.RecommendedLevel }), adaptive.RecommendedShadowingIds });
        bool changed = plan.ProfileSignature != signature || plan.Goal != goal || plan.TargetLevel != level || plan.PausedThrough.HasValue;
        plan.ProfileSignature = signature;
        plan.Goal = goal;
        plan.TargetLevel = level;
        plan.PausedThrough = null;
        plan.TargetDate = null;
        return changed;
    }

    public async Task<StudyPlanDashboard> GetDashboardAsync(string userId, DateOnly? weekStart, CancellationToken cancellationToken)
    {
        var today = LocalDate(clock.GetUtcNow().UtcDateTime);
        var currentWeek = Monday(today);
        var requested = weekStart ?? currentWeek;
        if (requested > currentWeek.AddDays(7) || requested.DayOfWeek != DayOfWeek.Monday || requested < new DateOnly(2020, 1, 6))
            throw StudyPlanError.Invalid("Chọn một tuần đã qua, tuần hiện tại hoặc tuần tới.");

        var plan = await db.LearnerStudyPlans.AsNoTracking().SingleOrDefaultAsync(entry => entry.UserId == userId, cancellationToken);
        if (plan == null) return new(today, currentWeek, null, [], null, await recommendations.SuggestedLevelAsync(userId, cancellationToken));
        return await DashboardAsync(plan, today, requested, cancellationToken);
    }

    public async Task<StudyPlanDashboard> SyncAsync(string userId, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var today = LocalDate(now);
        var current = Monday(today);
        var plan = await FindPlanAsync(userId, cancellationToken);
        if (plan == null)
            return new(today, current, null, [], null, await recommendations.SuggestedLevelAsync(userId, cancellationToken));

        var profileChanged = await ApplyProfileAsync(plan, cancellationToken);
        var week = await LoadWeekAsync(plan.Id, current, cancellationToken);
        var pastWeeks = await db.LearnerStudyWeeks.AsSplitQuery().Include(entry => entry.Tasks).ThenInclude(task => task.Changes)
            .Where(entry => entry.PlanId == plan.Id && entry.StartsOn < current && !entry.IsClosed)
            .ToListAsync(cancellationToken);
        bool changed = await ReconcileWeeksAsync(userId, week == null ? pastWeeks : [week, .. pastWeeks], today, cancellationToken);
        foreach (var past in pastWeeks)
            past.IsClosed = true;
        changed |= pastWeeks.Count > 0;

        if (profileChanged && week != null)
        {
            var replace = week.Tasks.Where(t => t.ScheduledOn >= today && IsUnfinished(t)).ToList();
            db.LearnerStudyTasks.RemoveRange(replace);
            foreach (var t in replace) week.Tasks.Remove(t);
            int retained = week.Tasks.Count;
            await GenerateDaysAsync(userId, plan, week, today, now, cancellationToken);
            db.LearnerStudyTasks.AddRange(week.Tasks.Skip(retained));
            changed = true;
        }
        if (week == null && !(plan.PausedThrough >= today))
        {
            var previous = pastWeeks.FirstOrDefault(entry => entry.StartsOn == current.AddDays(-7))
                ?? await LoadWeekAsync(plan.Id, current.AddDays(-7), cancellationToken);
            var previousFocus = previous != null ? Summarize(previous.Tasks, []).NextFocusKind : null;
            week = NewWeek(plan, current);
            await CarryOverAsync(plan, week, previous, today, now, cancellationToken);
            await GenerateDaysAsync(userId, plan, week, today, now, cancellationToken, previousFocus);
            db.LearnerStudyWeeks.Add(week);
            changed = true;
        }

        else if (week != null && !(plan.PausedThrough >= today))
        {
            changed |= await CarryOverAsync(plan, week, pastWeeks.FirstOrDefault(entry => entry.StartsOn == current.AddDays(-7)), today, now, cancellationToken);
        }

        if (week != null && !(plan.PausedThrough >= today))
        {
            changed |= await RefreshCatalogAsync(week, now, cancellationToken);
            changed |= RescheduleOverdue(plan, week, today, now);
        }

        if (changed)
            await SavePlanMutationAsync(plan, now, cancellationToken);

        return await DashboardAsync(plan, today, current, cancellationToken, week);
    }

    public async Task<StudyPlanDashboard> SetPauseAsync(string userId, StudyPlanPauseRequest request, CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var today = LocalDate(now);
        var plan = await FindPlanAsync(userId, ct) ?? throw StudyPlanError.Missing();
        if (request.Revision != plan.Revision)
            throw StudyPlanError.Conflict();
        if (request.Through > today.AddDays(29))
            throw StudyPlanError.Invalid("Mỗi lần tạm nghỉ tối đa 30 ngày, tính cả hôm nay.");
        if (request.Through < today)
            throw StudyPlanError.Invalid("Ngày kết thúc tạm nghỉ phải từ hôm nay trở đi.");
        var currentWeekStart = Monday(today);
        var weeks = await db.LearnerStudyWeeks.AsSplitQuery().Include(w => w.Tasks).ThenInclude(t => t.Changes)
            .Where(w => w.PlanId == plan.Id && w.StartsOn >= currentWeekStart).ToListAsync(ct);
        await ReconcileWeeksAsync(userId, weeks, today, ct);
        var wasPaused = plan.PausedThrough >= today;
        plan.PausedThrough = request.Through;
        foreach (var week in weeks)
        {
            if (request.Through is { } through)
            {
                foreach (var task in week.Tasks.Where(t => IsUnfinished(t) && t.ScheduledOn <= through))
                {
                    task.SkippedAt = now;
                    db.Set<LearnerStudyTaskChange>().Add(new() { Id = Guid.NewGuid(), TaskId = task.Id, Action = "pause",
                        Detail = "Miễn bài trong thời gian tạm nghỉ.", ChangedAt = now });
                }
            }
            else if (wasPaused)
            {
                var retained = week.Tasks.Count;
                await GenerateDaysAsync(userId, plan, week, today, now, ct);
                db.LearnerStudyTasks.AddRange(week.Tasks.Skip(retained));
            }
        }
        await SavePlanMutationAsync(plan, now, ct);
        return await SyncAsync(userId, ct);
    }

    private const string CatalogUnavailableReason = "Bài đã ẩn hoặc đổi trình độ. Bạn có thể chọn bài khác.";

    private async Task<bool> RefreshCatalogAsync(LearnerStudyWeek week, DateTime now, CancellationToken ct)
    {
        var changed = false;
        var open = week.Tasks.Where(task => task.ContentId.HasValue && IsUnfinished(task));
        foreach (var group in open.GroupBy(task => (task.Kind, task.Level)).ToList())
        {
            var ids = group.Select(task => task.ContentId!.Value).Distinct().ToArray();
            var visible = await CatalogQuery(group.Key.Kind, group.Key.Level, null, null)
                .Where(item => ids.Contains(item.Id)).Select(item => item.Id).ToListAsync(ct);
            foreach (var restored in group.Where(task => visible.Contains(task.ContentId!.Value) && task.Reason == CatalogUnavailableReason))
            {
                restored.Reason = "Bài đã có lại trong thư viện.";
                changed = true;
            }
            var missing = group.Where(task => !visible.Contains(task.ContentId!.Value)).ToList();
            if (missing.Count == 0) continue;
            var options = await CatalogOptionsAsync(group.Key.Kind, group.Key.Level, null, null, ct);
            foreach (var task in missing)
            {
                var replacement = task.EditedAt == null ? options.FirstOrDefault(item =>
                    !week.Tasks.Any(other => other.ScheduledOn == task.ScheduledOn && other.Kind == task.Kind
                        && other.ContentId == item.ContentId && IsUnfinished(other))) : null;
                string reason = CatalogUnavailableReason;
                if (replacement != null)
                {
                    reason = Limit($"Thay «{task.Title}» vì bài cũ đã ẩn hoặc đổi trình độ.", 400);
                    AssignActivity(task, replacement with { Reason = reason });
                    task.EligibleFrom = now;
                }
                else if (task.Reason == reason) continue;
                else task.Reason = reason;
                db.Set<LearnerStudyTaskChange>().Add(new() { Id = Guid.NewGuid(), TaskId = task.Id,
                    Action = "catalog", Detail = Limit(reason, 300), ChangedAt = now });
                changed = true;
            }
        }
        return changed;
    }

    private static int MissedDays(LearnerStudyWeek week, DateOnly today) =>
        week.Tasks.Where(t => IsUnfinished(t) && t.OriginallyScheduledOn < today)
            .Select(t => t.OriginallyScheduledOn).Distinct().Count();

    private const int ReminderLeadMinutes = 30;

    public async Task<StudyReminder?> GetReminderAsync(string userId, CancellationToken ct)
    {
        var local = clock.GetUtcNow().UtcDateTime.AddHours(7);
        var day = DateOnly.FromDateTime(local.AddMinutes(ReminderLeadMinutes));
        var plan = await db.LearnerStudyPlans.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == userId, ct);
        if (plan == null) return null;
        var start = day.ToDateTime(TimeOnly.MinValue).AddMinutes(plan.StartMinute);
        if (local < start.AddMinutes(-ReminderLeadMinutes) && day > DateOnly.FromDateTime(local))
        {
            day = DateOnly.FromDateTime(local);
            start = start.AddDays(-1);
        }
        if (plan.PausedThrough >= day || local < start.AddMinutes(-ReminderLeadMinutes) || local >= start.AddMinutes(plan.MinutesPerDay))
            return null;
        var monday = Monday(day);
        var week = await db.LearnerStudyWeeks.Where(w => w.PlanId == plan.Id && w.StartsOn == monday)
            .Select(w => new { Pending = w.Tasks.Count(t => t.ScheduledOn == day && t.CompletedAt == null && t.SkippedAt == null
                && !t.Changes.Any(c => c.Action == CarriedOutAction)) }).SingleOrDefaultAsync(ct);
        return (week == null ? Preferred(plan.WeekdayMask, day) : week.Pending > 0) ? new(day, plan.StartMinute) : null;
    }

    private bool RescheduleOverdue(LearnerStudyPlan plan, LearnerStudyWeek week, DateOnly today, DateTime now)
    {
        if (MissedDays(week, today) >= 2) return false;
        bool changed = false;
        foreach (var task in week.Tasks.Where(task => task.ScheduledOn < today && task.EditedAt == null && IsUnfinished(task))
            .OrderBy(task => task.ScheduledOn).ThenBy(task => task.Id).ToList())
        {
            var day = FindRoom(plan, week, today, task.EstimatedMinutes, task.Kind, task.ContentId);
            if (day == null) continue;
            task.AutoMovedFrom = task.ScheduledOn;
            task.ScheduledOn = day.Value;
            db.Set<LearnerStudyTaskChange>().Add(new LearnerStudyTaskChange
            {
                Id = Guid.NewGuid(), TaskId = task.Id, Action = "auto-move", ChangedAt = now,
                Detail = $"Tự dời từ {task.AutoMovedFrom:dd/MM} sang {day:dd/MM}."
            });
            changed = true;
        }
        return changed;
    }

    public async Task<StudyPlanDashboard> SavePreferencesAsync(
        string userId, SaveStudyPlanRequest request, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var today = LocalDate(now);
        var current = Monday(today);
        var plan = await FindPlanAsync(userId, cancellationToken);
        ValidatePreferences(request, today, plan?.TargetDate);
        var isNew = plan == null;
        if ((isNew && request.Revision != null) || (!isNew && request.Revision != plan!.Revision))
            throw StudyPlanError.Conflict();

        plan ??= new LearnerStudyPlan { Id = Guid.NewGuid(), UserId = userId, CreatedAt = now };
        int mask = request.Days.Aggregate(0, (bits, day) => bits | (1 << day));
        bool rebuild = request.RebuildUpcomingDays || plan.Goal != request.Goal || plan.TargetLevel != request.TargetLevel
            || plan.TargetDate != request.TargetDate || plan.MinutesPerDay != request.MinutesPerDay || plan.WeekdayMask != mask
            || plan.StartMinute != request.StartMinute;
        var effectiveDay = today;
        var rule = await db.StudyScheduleRules.FindAsync([plan.Id, effectiveDay], cancellationToken);
        if (rule == null)
        {
            rule = new StudyScheduleRule { Plan = plan, EffectiveOn = today };
            db.StudyScheduleRules.Add(rule);
        }
        rule.Minutes = request.MinutesPerDay;
        rule.DayMask = mask;
        plan.StartMinute = request.StartMinute;
        plan.Goal = request.Goal;
        plan.TargetLevel = request.TargetLevel;
        plan.TargetDate = request.TargetDate;
        plan.MinutesPerDay = request.MinutesPerDay;
        plan.WeekdayMask = mask;
        rebuild |= await ApplyProfileAsync(plan, cancellationToken);
        if (isNew)
            db.LearnerStudyPlans.Add(plan);

        var week = isNew ? null : await LoadWeekAsync(plan.Id, current, cancellationToken);
        if (week == null && !(plan.PausedThrough >= today))
        {
            week = NewWeek(plan, current);
            var previous = isNew ? null : await LoadWeekAsync(plan.Id, current.AddDays(-7), cancellationToken);
            if (previous != null) await ReconcileAsync(userId, previous, today, cancellationToken);
            await CarryOverAsync(plan, week, previous, today, now, cancellationToken);
            await GenerateDaysAsync(userId, plan, week, today, now, cancellationToken);
            db.LearnerStudyWeeks.Add(week);
        }
        else if (week != null)
        {
            await ReconcileAsync(userId, week, today, cancellationToken);
            if (rebuild && !(plan.PausedThrough >= today))
            {
                var from = today;
                var replaceable = week.Tasks.Where(task => task.ScheduledOn >= from
                    && task.CompletedAt == null && task.SkippedAt == null && task.EditedAt == null).ToList();
                db.LearnerStudyTasks.RemoveRange(replaceable);
                foreach (var task in replaceable)
                    week.Tasks.Remove(task);
                week.PreferredDayMask = plan.WeekdayMask;
                int retainedTasks = week.Tasks.Count;
                await GenerateDaysAsync(userId, plan, week, from, now, cancellationToken);
                db.LearnerStudyTasks.AddRange(week.Tasks.Skip(retainedTasks));
            }
        }

        await SavePlanMutationAsync(plan, now, cancellationToken);
        return await DashboardAsync(plan, today, current, cancellationToken, week);
    }

    public async Task<StudyPlanDashboard> ChangeTaskAsync(
        string userId, Guid taskId, ChangeStudyTaskRequest request, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var today = LocalDate(now);
        var current = Monday(today);
        var plan = await FindPlanAsync(userId, cancellationToken);
        if (plan == null)
            throw StudyPlanError.Missing();

        var week = await LoadWeekAsync(plan.Id, current, cancellationToken);
        var task = week?.Tasks.SingleOrDefault(entry => entry.Id == taskId);
        if (week == null || task == null)
            throw StudyPlanError.Missing();
        if (plan.Revision != request.Revision)
            throw StudyPlanError.Conflict();

        bool reconciled = await ReconcileAsync(userId, week, today, cancellationToken);
        if (task.CompletedAt.HasValue)
        {
            if (reconciled)
                await SavePlanMutationAsync(plan, now, cancellationToken);
            throw StudyPlanError.Invalid("Việc này đã hoàn thành.");
        }

        var action = request.Action;
        if (plan.PausedThrough >= today) throw StudyPlanError.Invalid("Hãy tiếp tục kế hoạch trước khi chỉnh bài.");
        string detail;
        switch (action)
        {
            case "undo-move":
                EnsureOpen(task);
                if (task.AutoMovedFrom is not { } prior) throw StudyPlanError.Conflict();
                detail = $"Hoàn tác dời tự động, trở lại ngày {prior:dd/MM}.";
                CheckRoom(plan, week, prior, task.EstimatedMinutes, task.Id, request.ConfirmOverBudget);
                task.ScheduledOn = prior;
                break;
            case "move":
                EnsureOpen(task);
                if (request.Date is not { } date || date < today || date >= current.AddDays(7) || date == task.ScheduledOn)
                    throw StudyPlanError.Invalid("Hãy chọn một ngày khác trong phần còn lại của tuần.");
                detail = $"Dời từ {task.ScheduledOn:dd/MM} sang {date:dd/MM}.";
                CheckRoom(plan, week, date, task.EstimatedMinutes, task.Id, request.ConfirmOverBudget);
                task.ScheduledOn = date;
                task.EligibleFrom = now;
                break;
            case "replace":
                EnsureOpen(task);
                ValidateKind(request.Kind);
                if (request.Option == null)
                    throw StudyPlanError.Invalid("Hãy chọn một bài thay thế.");
                var replacement = await ResolveOptionAsync(userId, request.Kind!, request.Option, plan.TargetLevel, cancellationToken);
                if (replacement.Kind == task.Kind && replacement.ContentId == task.ContentId
                    && replacement.UsesRecommendation == task.UsesRecommendation)
                    throw StudyPlanError.Invalid("Hiện chưa có bài khác cho hoạt động này.");
                if (week.Tasks.Any(entry => entry.Id != task.Id && entry.ScheduledOn == task.ScheduledOn
                    && entry.Kind == replacement.Kind && entry.ContentId == replacement.ContentId
                    && entry.UsesRecommendation == replacement.UsesRecommendation && entry.SkippedAt == null))
                    throw StudyPlanError.Invalid("Bài này đã nằm trong lịch của ngày đã chọn.");
                detail = $"Đổi từ {task.Title} sang {replacement.Title}.";
                CheckRoom(plan, week, task.ScheduledOn, Activities[replacement.Kind].Minutes, task.Id, request.ConfirmOverBudget);
                AssignActivity(task, replacement);
                task.EligibleFrom = now;
                break;
            case "skip":
                EnsureOpen(task);
                task.SkippedAt = now;
                detail = "Bỏ qua việc này trong tuần.";
                break;
            case "restore":
                if (!task.SkippedAt.HasValue)
                    throw StudyPlanError.Invalid("Việc này chưa bị bỏ qua.");
                CheckRoom(plan, week, task.ScheduledOn, task.EstimatedMinutes, task.Id, request.ConfirmOverBudget);
                task.SkippedAt = null;
                task.EligibleFrom = now;
                detail = "Khôi phục việc đã bỏ qua.";
                break;
            case "reviewed":
                EnsureOpen(task);
                if (task.Kind is not ("vocabulary" or "grammar"))
                    throw StudyPlanError.Invalid("Bạn có thể xác nhận đã đọc học liệu từ vựng hoặc ngữ pháp.");
                task.CompletedAt = now;
                task.EvidenceKey = $"manual:{task.Id:N}";
                // An unlinked self-reported reading has no score and does not clear the recommendation engine's mistakes.
                detail = "Bạn xác nhận đã đọc học liệu.";
                break;
            default:
                throw StudyPlanError.Invalid("Thao tác lịch học không hợp lệ.");
        }

        task.AutoMovedFrom = null;
        task.EditedAt = now;
        var change = new LearnerStudyTaskChange
        {
            Id = Guid.NewGuid(), TaskId = task.Id, Action = action, Detail = Limit(detail, 300), ChangedAt = now
        };
        db.Set<LearnerStudyTaskChange>().Add(change);
        await SavePlanMutationAsync(plan, now, cancellationToken);
        return await DashboardAsync(plan, today, current, cancellationToken, week);
    }

    private static void CheckRoom(LearnerStudyPlan plan, LearnerStudyWeek week, DateOnly date, decimal minutes, Guid? exclude, bool confirmed)
    {
        if (plan.PausedThrough >= date)
            throw StudyPlanError.Invalid("Ngày này nằm trong thời gian tạm nghỉ.");
        var total = week.Tasks.Where(t => t.Id != exclude && t.ScheduledOn == date && t.SkippedAt == null && !IsCarriedOver(t))
            .Sum(t => t.EstimatedMinutes) + minutes;
        if (total > plan.MinutesPerDay && !confirmed)
            throw StudyPlanError.Invalid($"Ngày {date:dd/MM} sẽ có {total:0.#} phút học, vượt mức {plan.MinutesPerDay} phút. Hãy chọn ngày khác hoặc chỉnh thời lượng.");
    }

    private static void EnsureOpen(LearnerStudyTask task)
    {
        if (task.SkippedAt.HasValue)
            throw StudyPlanError.Invalid("Hãy khôi phục việc này trước khi chỉnh sửa.");
        if (IsCarriedOver(task))
            throw StudyPlanError.Invalid("Việc này đã được chuyển sang tuần khác.");
    }

    private static string Limit(string value, int length) => value.Length <= length ? value : value[..(length - 1)] + "…";

    private static void ValidatePreferences(SaveStudyPlanRequest request, DateOnly today, DateOnly? currentTarget)
    {
        if (request.Goal is not ("balanced" or "conversation" or "shadowing" or "knowledge")
            || request.TargetLevel is not ("N5" or "N4" or "N3"))
            throw StudyPlanError.Invalid("Mục tiêu hoặc trình độ chưa hợp lệ.");
        if (request.StartMinute is < 0 or >= 1440) throw StudyPlanError.Invalid("Giờ học không hợp lệ.");
        if (request.MinutesPerDay is not (15 or 30 or 60))
            throw StudyPlanError.Invalid("Thời lượng mỗi ngày phải là 15, 30 hoặc 60 phút.");
        if (request.Days == null || request.Days.Length is < 1 or > 7
            || request.Days.Any(day => day is < 1 or > 7) || request.Days.Distinct().Count() != request.Days.Length)
            throw StudyPlanError.Invalid("Hãy chọn ít nhất một ngày học trong tuần.");
        if (request.TargetDate is { } target && target != currentTarget && (target < today || target > today.AddYears(2)))
            throw StudyPlanError.Invalid("Ngày mục tiêu phải nằm trong hai năm tới.");
    }

    private static LearnerStudyWeek NewWeek(LearnerStudyPlan plan, DateOnly start) =>
        new() { Id = Guid.NewGuid(), PlanId = plan.Id, StartsOn = start, PreferredDayMask = plan.WeekdayMask };

    private Task<LearnerStudyPlan?> FindPlanAsync(string userId, CancellationToken cancellationToken) =>
        db.LearnerStudyPlans.SingleOrDefaultAsync(entry => entry.UserId == userId, cancellationToken);

    private Task<LearnerStudyWeek?> LoadWeekAsync(Guid planId, DateOnly start, CancellationToken cancellationToken, bool readOnly = false)
    {
        var query = db.LearnerStudyWeeks.AsSplitQuery();
        if (readOnly)
            query = query.AsNoTracking();
        return query.Include(week => week.Tasks).ThenInclude(task => task.Changes)
            .SingleOrDefaultAsync(week => week.PlanId == planId && week.StartsOn == start, cancellationToken);
    }

    private async Task SavePlanMutationAsync(LearnerStudyPlan plan, DateTime now, CancellationToken cancellationToken)
    {
        plan.UpdatedAt = now;
        plan.Revision = Guid.NewGuid();
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw StudyPlanError.Conflict();
        }
        catch (DbUpdateException error) when (error.InnerException is SqlException { Number: 2601 or 2627 })
        {
            throw StudyPlanError.Conflict();
        }
    }

    private static DateOnly LocalDate(DateTime utc) => DateOnly.FromDateTime(utc.AddHours(7));
    private static DateTime StartUtc(DateOnly date) => date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddHours(-7);
    private static int DayNumber(DateOnly date) => ((int)date.DayOfWeek + 6) % 7 + 1;
    private static DateOnly Monday(DateOnly date) => date.AddDays(1 - DayNumber(date));
    private static bool Preferred(int mask, DateOnly date) => (mask & (1 << DayNumber(date))) != 0;
}

public sealed class StudyPlanError(int status, string message) : Exception(message)
{
    public int Status { get; } = status;

    internal static StudyPlanError Invalid(string message) => new(400, message);
    internal static StudyPlanError Missing() => new(404, "Không tìm thấy việc học trong kế hoạch tuần này.");
    internal static StudyPlanError Conflict() => new(409, "Kế hoạch vừa thay đổi. Hãy tải lại dữ liệu và thử lại.");
}
