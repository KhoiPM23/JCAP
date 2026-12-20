namespace JCAP.DTOs.Learning;

public sealed record SaveStudyPlanRequest(
    Guid? Revision,
    string Goal,
    string TargetLevel,
    DateOnly? TargetDate,
    int MinutesPerDay,
    int[] Days,
    bool RebuildUpcomingDays, int StartMinute = 1200);

public sealed record StudyReminder(DateOnly Day, int StartMinute);

public sealed record StudyPlanPauseRequest(Guid Revision, DateOnly? Through);

public sealed record ChangeStudyTaskRequest(Guid Revision, string Action, DateOnly? Date, string? Kind, string? Option = null, bool ConfirmOverBudget = false);

public sealed record AddStudyTaskRequest(Guid Revision, DateOnly Date, string Kind, string Option, bool ConfirmOverBudget = false);

public sealed record StudyActivityOption(string Key, string Title, string Reason, string Level, decimal EstimatedMinutes);

public sealed record StudyPlanDashboard(
    DateOnly Today,
    DateOnly CurrentWeek,
    StudyPlanPreferences? Preferences,
    List<DateOnly> AvailableWeeks,
    StudyPlanWeekDto? Week, string SuggestedLevel = "N5", int Streak = 0, Dictionary<DateOnly, int>? ActivitySeconds = null, List<StudyActivityTotal>? WeeklyActivities = null);

public sealed record StudyActivityTotal(string Kind, int Units, int Seconds);

public sealed record StudyPlanPreferences(
    Guid Revision,
    string Goal,
    string TargetLevel,
    DateOnly? TargetDate,
    int MinutesPerDay,
    int[] Days, DateOnly? PausedThrough = null, int StartMinute = 1200);

public sealed record StudyPlanWeekDto(
    DateOnly StartsOn,
    bool Editable,
    List<StudyPlanDayDto> Days,
    StudyPlanWeekSummary Summary,
    List<StudyPlanAdjustment> Adjustments, int PreviousMissedDays = 0);

public sealed record StudyPlanAdjustment(
    string Code, Guid BasedOnTaskId, DateOnly ScheduledOn, string Kind, string Level, string Title, string Reason,
    Guid? ReplacesTaskId = null, string? ReplacesTitle = null);

public sealed record ApplyStudyPlanAdjustmentRequest(Guid Revision, string Code, Guid BasedOnTaskId, DateOnly Date);

public sealed record StudyPlanDayDto(
    DateOnly Date,
    bool IsPreferredDay,
    List<StudyPlanTaskDto> Tasks);

public sealed record StudyPlanTaskDto(
    Guid Id,
    string Kind,
    string Title,
    string Reason,
    string Level,
    int? ContentId,
    bool UsesRecommendation,
    decimal EstimatedMinutes,
    DateOnly ScheduledOn,
    DateOnly OriginallyScheduledOn,
    string Status,
    DateTime? CompletedAt,
    string? CompletionSource,
    string? ResultPath,
    int? Score,
    List<StudyTaskChangeDto> Changes, DateOnly? AutoMovedFrom = null, bool ContentUnavailable = false, bool HasAssignedDeck = false);

public sealed record StudyTaskChangeDto(string Action, string Detail, DateTime ChangedAt);

public sealed record StudyPlanWeekSummary(
    int CompletedTasks,
    int PlannedTasks,
    int SkippedTasks,
    decimal CompletedMinutes,
    decimal PlannedMinutes,
    int ActiveDays,
    List<StudyPlanSkillSummary> Skills,
    string? NextFocusKind);

public sealed record StudyPlanSkillSummary(
    string Kind, int Planned, int Completed, double? AverageScore, int ScoredAttempts, double? PreviousAverageScore);

public sealed record StudyNotebookPage(List<StudyNotebookItem> Items, int Page, int Pages, int Total, int ReviewedWindowDays);

public sealed record StudyNotebookItem(
    string Kind, int Id, string Text, string? Reading, string Meaning, string Level,
    string Reason, string? LearnerSentence, string? SuggestedSentence, int? ConversationResultId, DateTime? ReviewedAt,
    List<string> Sources, int? OutstandingMistakes);

public sealed record StudyNotebookEvent(
    string Key, string Source, string Outcome, DateTime At, string? Prompt, string? UserAnswer, string? CorrectAnswer);
