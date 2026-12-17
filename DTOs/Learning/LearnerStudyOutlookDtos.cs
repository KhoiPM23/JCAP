namespace JCAP.DTOs.Learning;

public sealed record StudyPlanTrajectory(
    DateOnly From, DateOnly Through, int Weeks, int ActiveDays, int CurrentWeekStreak, int BestWeekStreak,
    int Completed, int Planned, int TotalPracticeSessions, DateOnly? TargetDate,
    List<StudyTrajectoryWeek> Timeline, List<StudyTrajectoryDay> Calendar, List<StudyTrajectorySkill> Skills,
    StudyTrajectoryFocus? Focus);

public sealed record StudyTrajectoryWeek(
    DateOnly StartsOn, bool IsCurrent, int Planned, int Completed, int Skipped, int Carried,
    int ActiveDays, int PracticeSessions);

public sealed record StudyTrajectoryDay(DateOnly Date, int Completed, int PracticeSessions);

public sealed record StudyTrajectorySkill(
    string Kind, int Planned, int Completed, int PracticeSessions, int ScoreSamples,
    double? AverageScore, List<StudyTrajectoryScore> Scores);

public sealed record StudyTrajectoryScore(DateOnly Week, int Count, double? Average);
public sealed record StudyTrajectoryFocus(string Kind, string Reason);

public sealed record PrepareStudyWeekRequest(
    Guid Revision, DateOnly StartsOn, Guid[]? CarryOverTaskIds, bool Rebuild);

public sealed record StudyWeekOutlook(
    DateOnly StartsOn, Guid Revision, bool IsSaved, int MinutesPerDay, List<StudyWeekOutlookDay> Days,
    List<StudyCarryOverTask> Backlog, List<Guid> PlacedCarryOverIds, List<StudyCarryOverRejection> Unplaced);

public sealed record StudyWeekOutlookDay(
    DateOnly Date, bool IsPreferredDay, List<StudyWeekOutlookTask> Tasks);

public sealed record StudyWeekOutlookTask(
    Guid Id, string Kind, string Title, string Reason, string Level, decimal Minutes, bool IsCarriedIn);

public sealed record StudyCarryOverTask(
    Guid Id, string Kind, string Title, string Level, DateOnly DueDate, decimal Minutes);

public sealed record StudyCarryOverRejection(Guid TaskId, string Reason);

public sealed record StudyActivityHistory(DateOnly From, DateOnly Through, string Unit, List<StudyActivityBucket> Buckets);
public sealed record StudyActivityBucket(DateOnly StartsOn, int Sessions);
