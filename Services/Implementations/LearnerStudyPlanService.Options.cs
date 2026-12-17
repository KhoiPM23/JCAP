using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService
{
    private const int ActivitySearchLimit = 12;

    public async Task<List<StudyActivityOption>> GetActivityOptionsAsync(string userId, string kind, string? query,
        CancellationToken ct)
    {
        ValidateKind(kind);
        if (query?.Length > 120)
            throw StudyPlanError.Invalid("Từ khóa có tối đa 120 ký tự.");

        var plan = await db.LearnerStudyPlans.AsNoTracking().SingleOrDefaultAsync(entry => entry.UserId == userId, ct)
            ?? throw StudyPlanError.Invalid("Bạn cần tạo kế hoạch trước.");
        var level = plan.TargetLevel;
        var keyword = query?.Trim();
        if (!string.IsNullOrEmpty(keyword))
            return (await CatalogOptionsAsync(kind, level, keyword, null, ct)).Select(ToOption).ToList();

        var suggestions = (await BuildPoolAsync(userId, level, ct))[kind];
        return suggestions.Take(ActivitySearchLimit)
            .Append(FreeChoice(kind, level))
            .Select(ToOption)
            .ToList();
    }

    public async Task<StudyPlanDashboard> AddTaskAsync(string userId, AddStudyTaskRequest request, CancellationToken ct)
    {
        ValidateKind(request.Kind);
        var now = clock.GetUtcNow().UtcDateTime;
        var today = LocalDate(now);
        var current = Monday(today);
        if (request.Date < today || request.Date >= current.AddDays(7))
            throw StudyPlanError.Invalid("Hãy chọn một ngày còn lại của tuần này.");

        var plan = await FindPlanAsync(userId, ct) ?? throw StudyPlanError.Invalid("Bạn cần tạo kế hoạch trước.");
        if (plan.Revision != request.Revision)
            throw StudyPlanError.Conflict();
        if (plan.PausedThrough >= today) throw StudyPlanError.Invalid("Hãy tiếp tục kế hoạch trước khi thêm bài.");
        var week = await LoadWeekAsync(plan.Id, current, ct) ?? throw StudyPlanError.Invalid("Hãy tải lại tuần hiện tại.");


        var activity = await ResolveOptionAsync(userId, request.Kind, request.Option, plan.TargetLevel, ct);
        CheckRoom(plan, week, request.Date, Activities[activity.Kind].Minutes, null, request.ConfirmOverBudget);
        if (week.Tasks.Any(task => task.ScheduledOn == request.Date && task.Kind == activity.Kind
            && task.ContentId == activity.ContentId && task.UsesRecommendation == activity.UsesRecommendation && task.SkippedAt == null))
            throw StudyPlanError.Invalid("Hoạt động này đã nằm trong lịch của ngày đã chọn.");

        var added = new LearnerStudyTask
        {
            Id = Guid.NewGuid(), WeekId = week.Id, ScheduledOn = request.Date, OriginallyScheduledOn = request.Date,
            EligibleFrom = now, EditedAt = now,
        };
        AssignActivity(added, activity);
        added.Changes.Add(new LearnerStudyTaskChange
        {
            Id = Guid.NewGuid(), TaskId = added.Id, Action = "add", Detail = "Bạn thêm việc này vào lịch.", ChangedAt = now
        });
        db.LearnerStudyTasks.Add(added);
        await SavePlanMutationAsync(plan, now, ct);
        return await DashboardAsync(plan, today, current, ct, week);
    }

    private async Task<PlannedActivity> ResolveOptionAsync(
        string userId, string kind, string option, string level, CancellationToken ct)
    {
        if (option == "library")
            return FreeChoice(kind, level);
        if (option == "recommendations" && (kind is "quiz" or "flashcard"))
        {
            var pool = await BuildPoolAsync(userId, level, ct);
            return pool[kind].FirstOrDefault(item => item.ContentId == null && item.UsesRecommendation)
                ?? throw StudyPlanError.Invalid("Hiện không còn mục cần ôn. Hãy chọn một bài khác.");
        }
        if (!int.TryParse(option, out var id) || id <= 0)
            throw StudyPlanError.Invalid("Hãy chọn bài học muốn thêm vào lịch.");

        return (await CatalogOptionsAsync(kind, level, null, id, ct)).SingleOrDefault()
            ?? throw StudyPlanError.Invalid("Bài này đã ẩn hoặc không còn ở trình độ của kế hoạch.");
    }

    private async Task<List<PlannedActivity>> CatalogOptionsAsync(
        string kind, string level, string? keyword, int? id, CancellationToken ct)
    {
        var items = CatalogQuery(kind, level, keyword, id);
        var catalogue = await items.OrderBy(item => item.Title).ThenBy(item => item.Id).Take(ActivitySearchLimit).ToListAsync(ct);
        return catalogue.Select(item => new PlannedActivity(kind, kind switch
        {
            "vocabulary" => $"Ôn từ {item.Title}",
            "grammar" => $"Ôn mẫu {item.Title}",
            "flashcard" => $"Flashcard · {item.Title}",
            "quiz" => $"Quiz · {item.Title}",
            _ => item.Title
        }, "Bài được bạn chọn từ thư viện.", level, item.Id, false)).ToList();
    }

    private IQueryable<ActivityTitle> CatalogQuery(string kind, string level, string? keyword, int? id) =>
        kind switch
        {
            "vocabulary" => LearnerLearningService.VisibleVocabulary(db)
                .Where(item => (item.JLPTLevel ?? "N5") == level && (!id.HasValue || item.Id == id)
                    && (keyword == null || item.Word.Contains(keyword) || item.Meaning.Contains(keyword)
                        || (item.Reading != null && item.Reading.Contains(keyword))))
                .Select(item => new ActivityTitle { Id = item.Id, Title = item.Word }),
            "grammar" => LearnerLearningService.VisibleGrammar(db)
                .Where(item => (item.JLPTLevel ?? "N5") == level && (!id.HasValue || item.Id == id)
                    && (keyword == null || item.Pattern.Contains(keyword) || item.Meaning.Contains(keyword)
                        || (item.Reading != null && item.Reading.Contains(keyword))))
                .Select(item => new ActivityTitle { Id = item.Id, Title = item.Pattern }),
            "conversation" => db.ScenarioLevelConfigurations.AsNoTracking()
                .Where(item => item.Status == "Published" && item.JLPTLevel == level && item.Scenario!.IsActive
                    && (!id.HasValue || item.ScenarioId == id)
                    && (keyword == null || item.Title.Contains(keyword) || item.Scenario.Title.Contains(keyword)))
                .Select(item => new ActivityTitle { Id = item.ScenarioId, Title = item.Title == "" ? item.Scenario!.Title : item.Title }),
            "shadowing" => db.ShadowingDialogues.AsNoTracking()
                .Where(item => item.IsActive && item.JLPTLevel == level && item.Sentences.Any()
                    && (item.Scenario == null || item.Scenario.IsActive) && (!id.HasValue || item.Id == id)
                    && (keyword == null || item.Title.Contains(keyword)))
                .Select(item => new ActivityTitle { Id = item.Id, Title = item.Title }),
            _ => db.LearningTopics.AsNoTracking()
                .Where(item => item.IsActive && item.JLPTLevel == level && (!id.HasValue || item.Id == id)
                    && item.TopicVocabularies.Any(link => link.Vocabulary.IsActive)
                    && (keyword == null || item.Name.Contains(keyword)))
                .Select(item => new ActivityTitle { Id = item.Id, Title = item.Name })
        };

    private static void ValidateKind(string? kind)
    {
        if (kind == null || !Activities.ContainsKey(kind))
            throw StudyPlanError.Invalid("Hãy chọn hoạt động học hợp lệ.");
    }

    private static PlannedActivity FreeChoice(string kind, string level) =>
        new(kind, Activities[kind].Title, "Tự chọn bài phù hợp trong thư viện.", level, null, false);

    private static StudyActivityOption ToOption(PlannedActivity activity) =>
        new(activity.ContentId?.ToString(System.Globalization.CultureInfo.InvariantCulture)
            ?? (activity.UsesRecommendation ? "recommendations" : "library"),
            activity.Title, activity.Reason, activity.Level, Activities[activity.Kind].Minutes);

    private sealed class ActivityTitle
    {
        public int Id { get; init; }
        public string Title { get; init; } = string.Empty;
    }
}
