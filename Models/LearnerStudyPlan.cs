namespace JCAP.Models;

public sealed class LearnerStudyPlan
{
    public string? ProfileSignature { get; set; }
    public Guid Id { get; set; }
    public string UserId { get; set; } = string.Empty;
    public string Goal { get; set; } = "balanced";
    public string TargetLevel { get; set; } = "N5";
    public DateOnly? TargetDate { get; set; }
    public DateOnly? PausedThrough { get; set; }
    public int MinutesPerDay { get; set; }
    public int StartMinute { get; set; } = 1200; // Minutes after midnight in Vietnam.
    public int WeekdayMask { get; set; }
    public Guid Revision { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public List<LearnerStudyWeek> Weeks { get; set; } = [];
}

public sealed class LearnerStudyWeek
{
    public Guid Id { get; set; }
    public Guid PlanId { get; set; }
    public DateOnly StartsOn { get; set; }
    public int PreferredDayMask { get; set; }
    public bool IsClosed { get; set; }
    public List<LearnerStudyTask> Tasks { get; set; } = [];
}

public sealed class LearnerStudyTask
{
    public Guid Id { get; set; }
    public Guid WeekId { get; set; }
    public DateOnly ScheduledOn { get; set; }
    public DateOnly? AutoMovedFrom { get; set; }
    public DateOnly OriginallyScheduledOn { get; set; }
    public string Kind { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public string Level { get; set; } = string.Empty;
    public int? ContentId { get; set; }
    public string? CardKeys { get; set; }
    public bool UsesRecommendation { get; set; }
    public decimal EstimatedMinutes { get; set; }
    public DateTime EligibleFrom { get; set; }
    public DateTime? EditedAt { get; set; }
    public DateTime? SkippedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public string? EvidenceKey { get; set; }
    public int? Score { get; set; }
    public List<LearnerStudyTaskChange> Changes { get; set; } = [];
}

public sealed class LearnerStudyTaskChange
{
    public Guid Id { get; set; }
    public Guid TaskId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string Detail { get; set; } = string.Empty;
    public DateTime ChangedAt { get; set; }
}

[Microsoft.EntityFrameworkCore.PrimaryKey(nameof(UserId), nameof(Day), nameof(Kind), nameof(ContentId))]
public sealed class StudyReadingDay
{
    public string UserId { get; set; } = "";
    public DateOnly Day { get; set; }
    [System.ComponentModel.DataAnnotations.MaxLength(12)]
    public string Kind { get; set; } = "";
    public int ContentId { get; set; }
}

[Microsoft.EntityFrameworkCore.PrimaryKey(nameof(PlanId), nameof(EffectiveOn))]
public sealed class StudyScheduleRule
{
    public Guid PlanId { get; set; }
    public LearnerStudyPlan Plan { get; set; } = null!;
    public DateOnly EffectiveOn { get; set; }
    public int Minutes { get; set; }
    public int DayMask { get; set; }
}
