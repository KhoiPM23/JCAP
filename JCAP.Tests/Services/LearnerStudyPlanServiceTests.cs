using JCAP.Data;
using JCAP.DTOs.Learning;
using JCAP.Models;
using JCAP.Services.Implementations;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace JCAP.Tests.Services;

public sealed class LearnerStudyPlanServiceTests
{
    private const string Learner = "study-learner";
    private static readonly DateTimeOffset Monday = new(2026, 12, 14, 3, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly MondayDate = new(2026, 12, 14);
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Theory]
    [InlineData(15, 1, 1, 1, 1, 10, 5)]
    [InlineData(30, 2, 2, 2, 2, 20, 10)]
    [InlineData(60, 3, 3, 3, 3, 20, 10)]
    public async Task AdaptiveFocusRespectsDailyLimitsAndMinuteBudget(
        int minutes, int conversations, int shadows, int quizzes, int flashcards, int words, int grammars)
    {
        var limits = new Dictionary<string, int> {
            ["conversation"] = conversations, ["shadowing"] = shadows, ["quiz"] = quizzes,
            ["flashcard"] = flashcards, ["vocabulary"] = words, ["grammar"] = grammars
        };
        foreach (var (kind, limit) in limits)
            Assert.Equal(limit, LearnerStudyPlanService.DailyActivityLimit(kind, minutes));

        await using var db = Context();
        for (int i = 0; i < 6; i++)
            db.ShadowingDialogues.Add(new() { Title = $"Dialogue {i}", Sentences = [new() { JapaneseText = "こんにちは" }] });
        await db.SaveChangesAsync();
        var profile = new Mock<JCAP.Services.Interfaces.IAdaptiveProfileService>();
        profile.Setup(p => p.GetAdaptiveContextAsync(Learner, Ct)).ReturnsAsync(new JCAP.DTOs.Roleplay.AdaptiveContextDto {
            EstimatedJlptLevel = "N5", TotalCompletedSessions = 2, SkillScores = new() { Pronunciation = 25, Grammar = 80 }
        });
        var service = new LearnerStudyPlanService(db, new LearningRecommendationService(db), new StudyClock(Monday), profile.Object);
        var result = await service.SavePreferencesAsync(Learner, Preferences() with { MinutesPerDay = minutes }, Ct);
        Assert.Equal(shadows, result.Week!.Days[0].Tasks.Count(t => t.Kind == "shadowing"));
        foreach (var day in result.Week.Days)
        {
            Assert.True(day.Tasks.Sum(t => t.EstimatedMinutes) <= minutes);
            foreach (var group in day.Tasks.GroupBy(t => t.Kind))
                Assert.True(group.Count() <= limits[group.Key]);
        }
    }

    [Theory]
    [InlineData(15, 1)]
    [InlineData(30, 2)]
    [InlineData(60, 3)]
    public async Task GeneratesDistinctRecommendedScenariosUpToTheDailyCap(int minutes, int expected)
    {
        await using var db = Context();
        var context = new JCAP.DTOs.Roleplay.AdaptiveContextDto { TotalCompletedSessions = 1 };
        for (int i = 1; i <= 3; i++)
        {
            db.Scenarios.Add(new() { Id = i, Title = $"Scenario {i}",
                LevelConfigurations = [new() { JLPTLevel = "N5", Status = "Published" }] });
            context.RecommendedScenarios.Add(new() { ScenarioId = i, RecommendedLevel = "N5" });
        }
        await db.SaveChangesAsync();
        var profile = new Mock<JCAP.Services.Interfaces.IAdaptiveProfileService>();
        profile.Setup(p => p.GetAdaptiveContextAsync(Learner, Ct)).ReturnsAsync(context);
        var service = new LearnerStudyPlanService(db, new LearningRecommendationService(db), new StudyClock(Monday), profile.Object);
        var result = await service.SavePreferencesAsync(Learner, Preferences() with { MinutesPerDay = minutes }, Ct);
        var tasks = result.Week!.Days[0].Tasks;
        Assert.Equal(expected, tasks.Count);
        Assert.Equal(expected, tasks.Select(t => t.ContentId).Distinct().Count());
        Assert.All(tasks, t => Assert.Equal("conversation", t.Kind));
        Assert.Equal(expected * 15m, tasks.Sum(t => t.EstimatedMinutes));
    }

    [Fact]
    public async Task BuildsAWeekWithinBudgetAndPreservesManualChangesWhenUpdatingThePlan()
    {
        await using var db = Context();
        var service = Service(db);
        var empty = await service.GetDashboardAsync(Learner, null, Ct);
        Assert.Null(empty.Preferences);

        var created = await service.SavePreferencesAsync(Learner, Preferences(), Ct);
        var week = created.Week!;
        Assert.Equal(MondayDate, week.StartsOn);
        Assert.Equal(new[] { MondayDate, MondayDate.AddDays(2), MondayDate.AddDays(4) },
            week.Days.Where(day => day.Tasks.Count > 0).Select(day => day.Date));
        Assert.All(week.Days, day => Assert.InRange(day.Tasks.Sum(task => task.EstimatedMinutes), 0m, 30m));
        var task = week.Days[0].Tasks.First();
        var moved = await service.ChangeTaskAsync(Learner, task.Id, new(created.Preferences!.Revision, "move", MondayDate.AddDays(1), null), Ct);
        var afterMove = Assert.Single(moved.Week!.Days[1].Tasks);
        Assert.Equal(task.Id, afterMove.Id);
        Assert.Equal(MondayDate, afterMove.OriginallyScheduledOn);
        Assert.Single(afterMove.Changes);
        await Assert.ThrowsAsync<StudyPlanError>(() => service.ChangeTaskAsync(Learner, task.Id,
            new(created.Preferences.Revision, "skip", null, null), Ct));
        var unauthorized = await Assert.ThrowsAsync<StudyPlanError>(() => service.ChangeTaskAsync("another", task.Id,
            new(moved.Preferences!.Revision, "skip", null, null), Ct));
        Assert.Equal(404, unauthorized.Status);

        var rebuilt = await service.SavePreferencesAsync(Learner,
            Preferences(moved.Preferences!.Revision) with { Days = [4], RebuildUpcomingDays = true }, Ct);
        Assert.Equal(afterMove.Id, Assert.Single(rebuilt.Week!.Days[1].Tasks).Id);
        Assert.Empty(rebuilt.Week.Days[2].Tasks);
        Assert.NotEmpty(rebuilt.Week.Days[3].Tasks);
        Assert.Empty(rebuilt.Week.Days[4].Tasks);
        Assert.Equal(rebuilt.Preferences!.Revision, (await service.SyncAsync(Learner, Ct)).Preferences!.Revision);
        Assert.Equal(1, await db.LearnerStudyWeeks.CountAsync());
    }

    [Fact]
    public async Task CountsOnlyNewOwnedEvidenceAndNeverAwardsTheSameQuizTwice()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        var created = await service.SavePreferencesAsync(Learner, Preferences(), Ct);
        var week = await db.LearnerStudyWeeks.Include(entry => entry.Tasks).SingleAsync();
        db.LearnerStudyTasks.RemoveRange(week.Tasks.ToArray());
        var quizOne = TaskFor(week, "quiz", 9);
        var quizTwo = TaskFor(week, "quiz", 9);
        var manual = TaskFor(week, "vocabulary", 1);
        db.LearnerStudyTasks.AddRange(quizOne, quizTwo, manual);
        db.FlashcardQuizAttempts.AddRange(
            AnsweredQuiz(Learner, Monday.UtcDateTime.AddMinutes(-1), 9, 80),
            AnsweredQuiz("other", Monday.UtcDateTime.AddMinutes(1), 9, 80),
            AnsweredQuiz(Learner, Monday.UtcDateTime.AddMinutes(1), 12, 80),
            AnsweredQuiz(Learner, Monday.UtcDateTime.AddMinutes(2), 9, 94));
        await db.SaveChangesAsync();
        clock.Now = Monday.AddMinutes(3);

        var first = await service.SyncAsync(Learner, Ct);
        var completed = Assert.Single(first.Week!.Days[0].Tasks, task => task.Status == "completed");
        Assert.Equal(94, completed.Score);
        Assert.Equal("quiz", completed.CompletionSource);
        Assert.Equal(first.Preferences!.Revision, (await service.SyncAsync(Learner, Ct)).Preferences!.Revision);

        var marked = await service.ChangeTaskAsync(Learner, manual.Id, new(first.Preferences.Revision, "reviewed", null, null), Ct);
        Assert.Equal("manual", Assert.Single(marked.Week!.Days[0].Tasks, task => task.Id == manual.Id).CompletionSource);
        Assert.Equal(2, marked.Week.Summary.CompletedTasks);
        Assert.Equal(94, Assert.Single(marked.Week.Summary.Skills, skill => skill.Kind == "quiz").AverageScore);
    }

    [Fact]
    public async Task WeekRolloverUsesVietnamTimeAndKeepsWorkCompletedOnSunday()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        await service.SavePreferencesAsync(Learner, Preferences(), Ct);
        var week = await db.LearnerStudyWeeks.Include(entry => entry.Tasks).SingleAsync();
        db.LearnerStudyTasks.RemoveRange(week.Tasks.ToArray());
        var quiz = TaskFor(week, "quiz", 9);
        db.LearnerStudyTasks.Add(quiz);
        clock.Now = new DateTimeOffset(2026, 12, 20, 23, 0, 0, TimeSpan.Zero);
        db.FlashcardQuizAttempts.Add(AnsweredQuiz(Learner, clock.Now.UtcDateTime.AddHours(-10), 9, 92));
        await db.SaveChangesAsync();

        var next = await service.SyncAsync(Learner, Ct);
        Assert.Equal(MondayDate.AddDays(7), next.CurrentWeek);
        var history = await service.GetDashboardAsync(Learner, MondayDate, Ct);
        Assert.False(history.Week!.Editable);
        Assert.Equal(1, history.Week.Summary.CompletedTasks);
        Assert.True(week.IsClosed);
        Assert.Equal(2, next.AvailableWeeks.Count);
    }

    [Fact]
    public async Task SuggestsReinforcementFromANewLowScoreAndAppliesItOnlyOnce()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        var topic = new LearningTopic { Id = 9, Code = "TRAVEL", Name = "Di chuyển", JLPTLevel = "N5" };
        topic.TopicVocabularies.Add(new TopicVocabulary
        {
            Vocabulary = new Vocabulary { Word = "切符", Meaning = "Vé tàu", JLPTLevel = "N5" }
        });
        db.LearningTopics.Add(topic);
        await db.SaveChangesAsync();
        await service.SavePreferencesAsync(Learner, Preferences(), Ct);

        var week = await db.LearnerStudyWeeks.Include(entry => entry.Tasks).SingleAsync();
        db.LearnerStudyTasks.RemoveRange(week.Tasks.ToArray());
        db.LearnerStudyTasks.Add(TaskFor(week, "quiz", topic.Id));
        clock.Now = Monday.AddHours(2);
        db.FlashcardQuizAttempts.Add(AnsweredQuiz(Learner, clock.Now.UtcDateTime.AddMinutes(-1), topic.Id, 40));
        await db.SaveChangesAsync();

        var synced = await service.SyncAsync(Learner, Ct);
        var adjustment = Assert.Single(synced.Week!.Adjustments);
        Assert.Equal("reinforce", adjustment.Code);
        var request = new ApplyStudyPlanAdjustmentRequest(synced.Preferences!.Revision,
            adjustment.Code, adjustment.BasedOnTaskId, adjustment.ScheduledOn);
        var applied = await service.ApplyAdjustmentAsync(Learner, request, Ct);
        Assert.Empty(applied.Week!.Adjustments);
        var added = Assert.Single(applied.Week.Days.SelectMany(day => day.Tasks), task => task.Status == "planned");
        Assert.Equal(topic.Id, added.ContentId);
        Assert.Contains("40/100", added.Reason);
        Assert.Single(added.Changes);
        Assert.Equal(409, (await Assert.ThrowsAsync<StudyPlanError>(() => service.ApplyAdjustmentAsync(Learner, request, Ct))).Status);
    }

    [Fact]
    public async Task TracksPlanCompletionsAndPracticeOutsideThePlanAcrossVietnameseWeeks()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        await service.SavePreferencesAsync(Learner, Preferences(), Ct);
        var week = await db.LearnerStudyWeeks.Include(entry => entry.Tasks).SingleAsync();
        db.LearnerStudyTasks.RemoveRange(week.Tasks.ToArray());
        var task = TaskFor(week, "vocabulary", 44);
        task.CompletedAt = Monday.AddHours(1).UtcDateTime;
        task.EvidenceKey = $"manual:{task.Id:N}";
        db.LearnerStudyTasks.Add(task);
        db.FlashcardQuizAttempts.AddRange(
            AnsweredQuiz(Learner, Monday.AddDays(-1).UtcDateTime, 9, 60),
            AnsweredQuiz(Learner, Monday.AddDays(1).UtcDateTime, 9, 86),
            AnsweredQuiz("other", Monday.AddDays(2).UtcDateTime, 9, 100));
        await db.SaveChangesAsync();
        clock.Now = Monday.AddDays(2);

        var trajectory = await service.GetTrajectoryAsync(Learner, 4, Ct);
        Assert.Equal(4, trajectory.Timeline.Count);
        Assert.Equal(3, trajectory.ActiveDays);
        Assert.Equal(2, trajectory.CurrentWeekStreak);
        Assert.Equal(1, trajectory.Completed);
        Assert.Equal(2, trajectory.TotalPracticeSessions);
        var quiz = Assert.Single(trajectory.Skills, skill => skill.Kind == "quiz");
        Assert.Equal(73, quiz.AverageScore);
        Assert.Equal(2, quiz.ScoreSamples);
        Assert.Equal(MondayDate.AddDays(1), Assert.Single(trajectory.Calendar, day => day.Date == MondayDate.AddDays(1)).Date);
        await Assert.ThrowsAsync<StudyPlanError>(() => service.GetTrajectoryAsync(Learner, 7, Ct));
    }

    [Fact]
    public async Task ShowsRecentRepairsAndDoesNotRevealAnotherLearnersAnswers()
    {
        await using var db = Context();
        var service = Service(db);
        db.Vocabularies.Add(new Vocabulary { Id = 1, Word = "切符", Reading = "きっぷ", Meaning = "Vé tàu", JLPTLevel = "N5" });
        db.FlashcardQuizAttemptItems.AddRange(
            new FlashcardQuizAttemptItem { VocabularyId = 1, UserId = Learner, UserAnswer = "sách", AnsweredAt = Monday.AddDays(-2).UtcDateTime },
            new FlashcardQuizAttemptItem { VocabularyId = 1, UserId = Learner, UserAnswer = "vé tàu", IsCorrect = true, AnsweredAt = Monday.AddDays(-1).UtcDateTime },
            new FlashcardQuizAttemptItem { VocabularyId = 1, UserId = "other", UserAnswer = "unrelated", AnsweredAt = Monday.UtcDateTime });
        await db.SaveChangesAsync();

        Assert.Empty((await service.GetNotebookAsync(Learner, "pending", null, null, 1, Ct)).Items);
        var reviewed = await service.GetNotebookAsync(Learner, "reviewed", "vocabulary", "ve tau", 1, Ct, source: "quiz", level: "N5");
        var repaired = Assert.Single(reviewed.Items);
        Assert.Equal(1, repaired.Id);
        Assert.Equal("quiz", Assert.Single(repaired.Sources));
        Assert.Empty((await service.GetNotebookAsync(Learner, "reviewed", null, null, 1, Ct, source: "flashcard")).Items);
        var history = await service.GetNotebookHistoryAsync(Learner, "vocabulary", 1, Ct);
        Assert.Equal(new[] { "vé tàu", "sách" }, history.Select(entry => entry.UserAnswer));
        Assert.DoesNotContain(history, entry => entry.UserAnswer == "unrelated");
    }

    [Fact]
    public async Task ManualOverBudgetAdditionRequiresExplicitConsentAfterRegeneration()
    {
        await using var db = Context();
        for (var index = 1; index <= 24; index++)
            db.Vocabularies.Add(new Vocabulary { Word = $"単語{index}", Meaning = $"Từ {index}", JLPTLevel = "N5" });
        await db.SaveChangesAsync();
        var service = Service(db);
        await Assert.ThrowsAsync<StudyPlanError>(() => service.SavePreferencesAsync(Learner, Preferences() with { MinutesPerDay = 20 }, Ct));
        var plan = await service.SavePreferencesAsync(Learner, Preferences() with { MinutesPerDay = 60 }, Ct);
        var monday = plan.Week!.Days[0];
        var words = monday.Tasks.Where(task => task.Kind == "vocabulary").ToList();
        Assert.Equal(20, words.Count);
        Assert.Equal(20, words.Select(word => word.ContentId).Distinct().Count());
        Assert.All(words, word => Assert.Equal(0.5m, word.EstimatedMinutes));
        var manual = await service.SavePreferencesAsync(Learner, Preferences(plan.Preferences!.Revision) with { MinutesPerDay = 15 }, Ct);
        var date = MondayDate.AddDays(1);
        var withQuiz = await service.AddTaskAsync(Learner, new(manual.Preferences!.Revision, date, "quiz", "library"), Ct);
        var add = new AddStudyTaskRequest(withQuiz.Preferences!.Revision, date, "conversation", "library");
        await Assert.ThrowsAsync<StudyPlanError>(() => service.AddTaskAsync(Learner, add, Ct));
        var confirmed = await service.AddTaskAsync(Learner, add with { ConfirmOverBudget = true }, Ct);
        Assert.Equal(25m, confirmed.Week!.Days[1].Tasks.Sum(task => task.EstimatedMinutes));
    }

    [Fact]
    public async Task PauseExemptsExistingTasksAndBlocksAdditions()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        var opening = await service.SavePreferencesAsync(Learner, Preferences(), Ct);
        var week = await db.LearnerStudyWeeks.Include(item => item.Tasks).SingleAsync();
        db.LearnerStudyTasks.RemoveRange(week.Tasks.ToArray());
        var automatic = TaskFor(week, "quiz", 17);
        var manual = TaskFor(week, "quiz", 18);
        manual.EditedAt = clock.Now.UtcDateTime;
        db.LearnerStudyTasks.AddRange(automatic, manual);
        await db.SaveChangesAsync();

        var paused = await service.SetPauseAsync(Learner, new(opening.Preferences!.Revision, MondayDate.AddDays(1)), Ct);
        await Assert.ThrowsAsync<StudyPlanError>(() => service.AddTaskAsync(Learner, new(paused.Preferences!.Revision, MondayDate, "quiz", "library"), Ct));
        clock.Now = Monday.AddDays(1);
        var tuesday = await service.SyncAsync(Learner, Ct);
        Assert.Equal(paused.Preferences!.Revision, tuesday.Preferences!.Revision);
        Assert.Equal(2, tuesday.Week!.Days[0].Tasks.Count);

        clock.Now = Monday.AddDays(2);
        var resumed = await service.SyncAsync(Learner, Ct);
        Assert.Null(resumed.Preferences!.PausedThrough);
        Assert.All(resumed.Week!.Days[0].Tasks, task => Assert.Equal("skipped", task.Status));
        Assert.Empty(resumed.Week.Days[2].Tasks);
    }

    [Fact]
    public async Task PauseAcrossWeeksResumesFromTodayWithoutFillingMissedDays()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        var start = await service.SavePreferencesAsync(Learner, Preferences(), Ct);
        await service.SetPauseAsync(Learner, new(start.Preferences!.Revision, MondayDate.AddDays(15)), Ct);
        clock.Now = Monday.AddDays(7);
        Assert.Null((await service.SyncAsync(Learner, Ct)).Week);
        clock.Now = Monday.AddDays(16);
        var resumed = await service.SyncAsync(Learner, Ct);
        Assert.Empty(resumed.Week!.Days[0].Tasks);
        Assert.NotEmpty(resumed.Week.Days[2].Tasks);
    }

    [Fact]
    public async Task SyncCarriesUnfinishedWorkOnceAndStaysWithinBudget()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        await service.SavePreferencesAsync(Learner, Preferences() with { Days = [1], MinutesPerDay = 15 }, Ct);
        clock.Now = Monday.AddDays(7);
        var week = (await service.SyncAsync(Learner, Ct)).Week!;
        var carried = await db.LearnerStudyTasks.Where(task => task.ScheduledOn == MondayDate.AddDays(7) && task.OriginallyScheduledOn == MondayDate).ToListAsync();
        Assert.NotEmpty(carried);
        Assert.True(week.Days[0].Tasks.Sum(task => task.EstimatedMinutes) <= 15);
        var count = await db.LearnerStudyTasks.CountAsync();
        await service.SyncAsync(Learner, Ct);
        Assert.Equal(count, await db.LearnerStudyTasks.CountAsync());
        clock.Now = Monday.AddDays(14);
        await service.SyncAsync(Learner, Ct);
        Assert.False(await db.LearnerStudyTasks.AnyAsync(task => task.OriginallyScheduledOn == MondayDate
            && task.ScheduledOn >= MondayDate.AddDays(14)));
    }

    [Fact]
    public async Task HiddenContentIsReplacedOnlyForAutomaticTasksAndCanBecomeAvailableAgain()
    {
        await using var db = Context();
        var service = Service(db);
        await service.SavePreferencesAsync(Learner, Preferences(), Ct);
        var week = await db.LearnerStudyWeeks.Include(item => item.Tasks).SingleAsync();
        db.LearnerStudyTasks.RemoveRange(week.Tasks.ToArray());
        var original = new Vocabulary { Id = 11, Word = "目", Meaning = "mắt", JLPTLevel = "N5", IsActive = false };
        db.Vocabularies.AddRange(original, new Vocabulary { Id = 12, Word = "耳", Meaning = "tai", JLPTLevel = "N5" });
        var automatic = TaskFor(week, "vocabulary", 11);
        var manual = TaskFor(week, "vocabulary", 11);
        manual.EditedAt = Monday.UtcDateTime;
        db.LearnerStudyTasks.AddRange(automatic, manual);
        await db.SaveChangesAsync();
        var synced = await service.SyncAsync(Learner, Ct);
        var tasks = synced.Week!.Days[0].Tasks;
        Assert.Equal(12, tasks.Single(item => item.Id == automatic.Id).ContentId);
        var kept = tasks.Single(item => item.Id == manual.Id);
        Assert.Equal(11, kept.ContentId);
        Assert.True(kept.ContentUnavailable);
        Assert.Equal(synced.Preferences!.Revision, (await service.SyncAsync(Learner, Ct)).Preferences!.Revision);
        original.IsActive = true;
        await db.SaveChangesAsync();
        Assert.False((await service.SyncAsync(Learner, Ct)).Week!.Days[0].Tasks.Single(item => item.Id == manual.Id).ContentUnavailable);
    }

    [Theory]
    [InlineData(59, 75, "reinforce", "N5")]
    [InlineData(60, 75, null, null)]
    [InlineData(80, 90, null, null)]
    [InlineData(81, 80, null, null)]
    [InlineData(81, 85, "stretch", "N4")]
    public async Task NextWeekUsesScoreThresholds(int last, int previous, string? action, string? level)
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        var scenario = new Scenario { Id = 101, Title = "Bài", ScenarioCode = "QA" };
        foreach (string jlpt in new[] { "N5", "N4" })
            db.ScenarioLevelConfigurations.Add(new ScenarioLevelConfiguration { Scenario = scenario, JLPTLevel = jlpt, Title = jlpt, Status = "Published" });
        await db.SaveChangesAsync();
        await service.SavePreferencesAsync(Learner, Preferences(), Ct);
        var week = await db.LearnerStudyWeeks.SingleAsync();
        foreach (var (score, minute) in new[] { (previous, 1), (last, 2) })
        {
            var task = TaskFor(week, "conversation", 101);
            task.Score = score;
            task.CompletedAt = Monday.UtcDateTime.AddMinutes(minute);
            db.LearnerStudyTasks.Add(task);
        }
        await db.SaveChangesAsync();
        clock.Now = Monday.AddDays(7);
        var next = await service.SyncAsync(Learner, Ct);
        var priority = next.Week!.Days.SelectMany(day => day.Tasks)
            .Where(task => task.Changes.Any(change => change.Action is "stretch" or "reinforce")).ToList();
        if (action == null) Assert.Empty(priority);
        else
        {
            var task = Assert.Single(priority);
            Assert.Equal(level, task.Level);
            Assert.Equal(action, Assert.Single(task.Changes).Action);
        }
    }

    [Fact]
    public async Task ReminderStartsThirtyMinutesBeforeTheVietnamStudyTimeAndPauseSuppressesIt()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        var plan = await service.SavePreferencesAsync(Learner, Preferences() with { StartMinute = 631 }, Ct);
        Assert.Null(await service.GetReminderAsync(Learner, Ct)); // 10:00 Vietnam
        clock.Now = Monday.AddMinutes(1);
        Assert.Equal(631, (await service.GetReminderAsync(Learner, Ct))!.StartMinute);
        await service.SetPauseAsync(Learner, new(plan.Preferences!.Revision, MondayDate), Ct);
        Assert.Null(await service.GetReminderAsync(Learner, Ct));
    }

    [Fact]
    public async Task ReminderForMidnightSessionAppearsOnPreviousVietnamDate()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        await service.SavePreferencesAsync(Learner, Preferences() with { Days = [2], StartMinute = 15 }, Ct);
        clock.Now = Monday.AddHours(13).AddMinutes(44); // Monday 23:44 in Vietnam
        Assert.Null(await service.GetReminderAsync(Learner, Ct));
        clock.Now = clock.Now.AddMinutes(1);
        Assert.Equal(MondayDate.AddDays(1), (await service.GetReminderAsync(Learner, Ct))!.Day);
    }

    [Fact]
    public async Task MarkingReadingCompleteCanSatisfyAnUpcomingTaskOnce()
    {
        await using var db = Context();
        db.Vocabularies.Add(new() { Id = 11, Word = "耳", JLPTLevel = "N5" });
        await db.SaveChangesAsync();
        var service = Service(db);
        await service.SavePreferencesAsync(Learner, Preferences() with { Days = [3, 5] }, Ct);
        await new LearningRecommendationService(db).CompleteContentAsync(Learner, "vocabulary", 11, Monday.AddMinutes(1), Ct);
        var week = (await service.SyncAsync(Learner, Ct)).Week!;
        var completed = Assert.Single(week.Days.SelectMany(d => d.Tasks), t => t.Status == "completed");
        Assert.Equal(MondayDate.AddDays(2), completed.ScheduledOn);
        Assert.Equal(11, completed.ContentId);
    }

    [Fact]
    public async Task OpeningOneOfTwoIdenticalReadingsCompletesOnlyTheSelectedDay()
    {
        await using var db = Context();
        db.Vocabularies.Add(new() { Id = 11, Word = "耳", JLPTLevel = "N5" });
        await db.SaveChangesAsync();
        var service = Service(db);
        var plan = await service.SavePreferencesAsync(Learner, Preferences() with { Days = [3, 5] }, Ct);
        var friday = plan.Week!.Days[4].Tasks.Single(task => task.Kind == "vocabulary" && task.ContentId == 11);
        var recommendations = new LearningRecommendationService(db);
        Assert.False(await recommendations.CompleteContentAsync("other-learner", "vocabulary", 11, Monday, Ct, friday.Id));
        Assert.True(await recommendations.CompleteContentAsync(Learner, "vocabulary", 11, Monday, Ct, friday.Id));
        Assert.True(await recommendations.IsContentStudiedAsync(Learner, "vocabulary", 11, friday.Id, false, Monday, Ct));
        Assert.False(await recommendations.IsContentStudiedAsync("other-learner", "vocabulary", 11, friday.Id, false, Monday, Ct));
        var synced = await service.SyncAsync(Learner, Ct);
        Assert.Equal(friday.Id, Assert.Single(synced.Week!.Days.SelectMany(day => day.Tasks), task => task.Status == "completed").Id);
    }

    [Theory]
    [InlineData(15)]
    [InlineData(30)]
    [InlineData(60)]
    public async Task FullStudyDayAndCatchUpReserveRespectTheSelectedBudget(int minutes)
    {
        await using var db = Context();
        for (var id = 1; id <= 12; id++)
        {
            db.ScenarioLevelConfigurations.Add(new() { Id = id, Scenario = new() { Id = id, ScenarioCode = $"S{id}", Title = $"S{id}" }, JLPTLevel = "N5", Status = "Published" });
            db.Vocabularies.Add(new() { Id = id, Word = $"語{id}", JLPTLevel = "N5" });
            db.Grammars.Add(new() { Id = id, Pattern = $"型{id}", JLPTLevel = "N5" });
            db.ShadowingDialogues.Add(new() { Id = id, Title = $"Bài {id}", JLPTLevel = "N5",
                Sentences = [new() { JapaneseText = "テスト" }] });
        }
        await db.SaveChangesAsync();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        var plan = await service.SavePreferencesAsync(Learner, Preferences() with { Days = [1, 3, 5], MinutesPerDay = minutes }, Ct);
        Assert.Equal((decimal)minutes, plan.Week!.Days[0].Tasks.Sum(t => t.EstimatedMinutes));
        Assert.InRange(plan.Week.Days[4].Tasks.Sum(t => t.EstimatedMinutes), 0.5m, minutes - 5m);
        await Assert.ThrowsAsync<StudyPlanError>(() => service.SetPauseAsync(Learner, new(plan.Preferences!.Revision, MondayDate.AddDays(30)), Ct));
        clock.Now = Monday.AddDays(1);
        var synced = await service.SyncAsync(Learner, Ct);
        Assert.Contains(synced.Week!.Days.SelectMany(day => day.Tasks), task =>
            task.OriginallyScheduledOn == MondayDate && task.ScheduledOn > MondayDate);
        Assert.All(synced.Week.Days, day => Assert.True(day.Tasks.Sum(task => task.EstimatedMinutes) <= minutes));
    }

    [Fact]
    public async Task SavingMidweekRebuildsFromTodayEvenWhenOnlyStartTimeChanges()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        var original = await service.SavePreferencesAsync(Learner, Preferences(), Ct);
        var before = original.Week!.Days;
        clock.Now = Monday.AddDays(2);
        var updated = await service.SavePreferencesAsync(Learner,
            Preferences(original.Preferences!.Revision) with { StartMinute = 420 }, Ct);
        var after = updated.Week!.Days;
        Assert.Equal(before[0].Tasks.Select(t => t.Id).Order(), after[0].Tasks.Select(t => t.Id).Order());
        foreach (var index in new[] { 2, 4 })
        {
            Assert.NotEmpty(before[index].Tasks);
            Assert.NotEmpty(after[index].Tasks);
            Assert.Empty(before[index].Tasks.Select(t => t.Id).Intersect(after[index].Tasks.Select(t => t.Id)));
        }
    }

    [Fact]
    public async Task CountsIndependentPracticeByVolumeAndKeepsEarnedDaysAfterScheduleChanges()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        await service.SavePreferencesAsync(Learner, Preferences() with { MinutesPerDay = 15 }, Ct);
        var quiz = AnsweredQuiz(Learner, Monday.UtcDateTime, 42, 50);
        quiz.CorrectCount = 5;
        quiz.WrongCount = 6;
        quiz.SkippedCount = 3;
        quiz.TotalQuestions = 14;
        db.FlashcardQuizAttempts.Add(quiz);
        for (int id = 1; id <= 6; id++)
            db.StudyReadingDays.Add(new() { UserId = Learner, Kind = "grammar", Day = MondayDate, ContentId = id });
        await db.SaveChangesAsync();
        var below = await service.SyncAsync(Learner, Ct);
        Assert.Equal(690, below.ActivitySeconds![MondayDate]);
        Assert.Equal(0, below.Streak);
        db.StudyReadingDays.Add(new() { UserId = Learner, Kind = "vocabulary", Day = MondayDate, ContentId = 2 });
        await db.SaveChangesAsync();
        Assert.Equal(1, (await service.SyncAsync(Learner, Ct)).Streak);
        clock.Now = Monday.AddDays(1);
        var outside = AnsweredQuiz(Learner, clock.Now.UtcDateTime, 99, 100);
        outside.TotalQuestions = outside.CorrectCount = 24;
        db.FlashcardQuizAttempts.Add(outside);
        await db.SaveChangesAsync();
        var tuesday = await service.SyncAsync(Learner, Ct);
        Assert.Equal(2, tuesday.Streak);
        clock.Now = Monday.AddDays(2);
        var changed = await service.SavePreferencesAsync(Learner, Preferences(tuesday.Preferences!.Revision) with { MinutesPerDay = 60 }, Ct);
        Assert.Equal(2, changed.Streak);
        clock.Now = Monday.AddDays(3);
        Assert.Equal(2, (await service.SyncAsync(Learner, Ct)).Streak);
        clock.Now = Monday.AddDays(4);
        Assert.Equal(2, (await service.SyncAsync(Learner, Ct)).Streak);
        clock.Now = Monday.AddDays(5);
        Assert.Equal(0, (await service.SyncAsync(Learner, Ct)).Streak);
    }

    [Fact]
    public async Task MeetingTheTargetOnARestDayClearsThePreviousMiss()
    {
        await using var db = Context();
        var clock = new StudyClock(Monday);
        var service = Service(db, clock);
        await service.SavePreferencesAsync(Learner, Preferences() with { MinutesPerDay = 15 }, Ct);
        // Monday qualifies, Wednesday is missed, Thursday qualifies, Friday is missed.
        foreach (var offset in new[] { 0, 3 })
        {
            var quiz = AnsweredQuiz(Learner, Monday.AddDays(offset).UtcDateTime, 42, 100);
            quiz.TotalQuestions = quiz.CorrectCount = 24;
            db.FlashcardQuizAttempts.Add(quiz);
        }
        await db.SaveChangesAsync();
        clock.Now = Monday.AddDays(5);
        Assert.Equal(2, (await service.SyncAsync(Learner, Ct)).Streak);
        clock.Now = Monday.AddDays(8);
        Assert.Equal(0, (await service.SyncAsync(Learner, Ct)).Streak);
    }

    [Fact]
    public async Task SyncRebuildsRemainingDaysOnlyWhenProfileChanges()
    {
        await using var db = Context();
        db.ShadowingDialogues.Add(new() { Title = "N4", JLPTLevel = "N4", Sentences = [new() { JapaneseText = "こんにちは" }] });
        await db.SaveChangesAsync();
        var context = new JCAP.DTOs.Roleplay.AdaptiveContextDto {
            TotalCompletedSessions = 3, EstimatedJlptLevel = "N4",
            SkillScores = new() { Grammar = 70, Vocabulary = 75, Fluency = 70, Pronunciation = 30, Autonomy = 80 }
        };
        var profile = new Moq.Mock<JCAP.Services.Interfaces.IAdaptiveProfileService>();
        profile.Setup(p => p.GetAdaptiveContextAsync(Learner, Ct)).ReturnsAsync(context);
        var service = new LearnerStudyPlanService(db, new LearningRecommendationService(db), new StudyClock(Monday), profile.Object);
        var opened = await service.SavePreferencesAsync(Learner, Preferences(), Ct);
        Assert.Equal("shadowing", opened.Preferences!.Goal);
        Assert.Equal("N4", opened.Preferences.TargetLevel);
        Assert.Contains(opened.Week!.Days.SelectMany(d => d.Tasks), t => t.Kind == "shadowing");
        Assert.Equal(opened.Preferences.Revision, (await service.SyncAsync(Learner, Ct)).Preferences!.Revision);
        context.SkillScores.Vocabulary = 20;
        var rebuilt = await service.SyncAsync(Learner, Ct);
        Assert.Equal("knowledge", rebuilt.Preferences!.Goal);
        Assert.NotEqual(opened.Preferences.Revision, rebuilt.Preferences.Revision);
    }

    [Fact]
    public async Task ScheduledDecksUseOwnedProfileItemsAndValidateActualQuizSubmission()
    {
        await using var db = Context();
        db.Users.Add(new() { Id = Learner, UserName = Learner });
        for (int i = 1; i <= 42; i++)
        {
            var word = new Vocabulary { Id = i, Word = $"語{i}", Meaning = $"Nghĩa {i}", IsActive = true, JLPTLevel = "N5" };
            db.Vocabularies.Add(word);
            db.LearnerBookmarks.Add(new() { UserId = Learner, Vocabulary = word, CreatedAt = Monday.UtcDateTime.AddSeconds(-i) });
        }
        db.Grammars.Add(new() { Id = 1, Pattern = "〜たい", Meaning = "muốn", IsActive = true, JLPTLevel = "N5" });
        db.LearnerSkillMasteries.Add(new() { UserId = Learner, SkillCode = "GRAMMAR_〜たい", SkillName = "〜たい",
            LastPracticedUtc = Monday.UtcDateTime.AddDays(-1), NextRecommendedReviewUtc = Monday.UtcDateTime });
        db.Vocabularies.Add(new() { Id = 99, Word = "外", IsActive = true });
        await db.SaveChangesAsync();
        var profile = new Mock<JCAP.Services.Interfaces.IAdaptiveProfileService>();
        profile.Setup(p => p.GetAdaptiveContextAsync(Learner, Ct)).ReturnsAsync(new JCAP.DTOs.Roleplay.AdaptiveContextDto());
        var service = new LearnerStudyPlanService(db, new LearningRecommendationService(db), new StudyClock(Monday), profile.Object);
        var result = await service.SavePreferencesAsync(Learner, Preferences() with { MinutesPerDay = 60 }, Ct);
        var day = result.Week!.Days[0].Tasks;
        Assert.DoesNotContain(day, t => t.Kind == "conversation" || t.Kind == "shadowing" || t.ContentId == 99);
        var decks = db.LearnerStudyTasks.Where(t => t.ScheduledOn == MondayDate && t.CardKeys != null).ToList();
        var first = decks.First(t => t.Kind == "flashcard" && t.CardKeys!.Contains("g_1"));
        var quiz = decks.Single(t => t.Kind == "quiz" && t.CardKeys == first.CardKeys);
        foreach (var group in decks.GroupBy(t => t.Kind))
        {
            var all = group.SelectMany(t => t.CardKeys!.Split(',')).ToList();
            Assert.Equal(all.Count, all.Distinct().Count());
        }

        var lookup = new DefaultLearningTopicLookup(db);
        var cards = new LearnerFlashcardService(db, new SrsCalculationService(), lookup,
            Microsoft.Extensions.Options.Options.Create(new JCAP.DTOs.Flashcard.FlashcardQuotaOptions()));
        var session = await cards.StartSessionAsync(Learner, new() { SourceType = "Recommendation", StudyTaskId = first.Id });
        Assert.True(session.Success, session.Message);
        Assert.Equal(20, session.Data!.Cards.Count);
        var questions = await cards.GetRecommendedQuizCardsAsync(Learner, Ct, studyTaskId: quiz.Id);
        Assert.Equal(session.Data.Cards.Select(c => (c.ItemType, c.ItemId)), questions.Select(c => (c.ItemType, c.ItemId)));
        Assert.Empty(await cards.GetRecommendedQuizCardsAsync("other", Ct, studyTaskId: quiz.Id));
        var exam = new FlashcardQuizService(db, lookup);
        var request = new JCAP.DTOs.Flashcard.SubmitFlashcardQuizAttemptRequestDto
        {
            StudyTaskId = quiz.Id, SourceType = "Recommendation", ClientSubmissionId = Guid.NewGuid(),
            Items = questions.Select(c => new JCAP.DTOs.Flashcard.SubmitFlashcardQuizAttemptItemDto
            { ItemId = c.ItemId, ItemType = c.ItemType, QuestionType = "written", UserAnswer = c.Meaning }).ToList()
        };
        request.Items[0].ItemId = 99;
        Assert.False((await exam.SubmitAttemptAsync(Learner, request)).Success);
        request.Items[0].ItemId = questions[0].ItemId;
        var submitted = await exam.SubmitAttemptAsync(Learner, request);
        Assert.True(submitted.Success, submitted.Message);
        var attempt = Assert.Single(db.FlashcardQuizAttempts);
        Assert.Equal(quiz.Id, attempt.StudyTaskId);
        attempt.CompletedAt = Monday.UtcDateTime;
        await db.SaveChangesAsync();
        var synced = await service.SyncAsync(Learner, Ct);
        Assert.Equal(600, synced.ActivitySeconds![MondayDate]);
        Assert.Equal("completed", synced.Week!.Days[0].Tasks.Single(t => t.Id == quiz.Id).Status);
    }

    [Fact]
    public async Task ShadowingUsesLastSubmittedScoreAndEnforces24Hours()
    {
        await using var db = Context();
        for (int id = 1; id <= 3; id++)
        {
            db.ShadowingDialogues.Add(new() { Id = id, Title = $"Bài {id}", Sentences = [new() { JapaneseText = "そう" }] });
            db.ShadowingPracticeSessions.Add(new() { UserId = Learner, ShadowingDialogueId = id,
                WeightedOverallScore = id == 1 ? 60 : 59, CompletedAt = Monday.UtcDateTime.AddHours(id == 3 ? -23 : -25) });
        }
        await db.SaveChangesAsync();
        var profile = new Mock<JCAP.Services.Interfaces.IAdaptiveProfileService>();
        profile.Setup(p => p.GetAdaptiveContextAsync(Learner, Ct)).ReturnsAsync(new JCAP.DTOs.Roleplay.AdaptiveContextDto
            { TotalCompletedSessions = 1, RecommendedShadowings = [new() { DialogueId = 1, ReasonVi = "Hồ sơ" }] });
        var clock = new StudyClock(Monday);
        var service = new LearnerStudyPlanService(db, new LearningRecommendationService(db), clock, profile.Object);
        var opened = await service.SavePreferencesAsync(Learner, Preferences() with { MinutesPerDay = 15 }, Ct);
        Assert.Equal(2, Assert.Single(opened.Week!.Days[0].Tasks).ContentId);
        db.ShadowingPracticeSessions.Add(new() { UserId = Learner, ShadowingDialogueId = 2, WeightedOverallScore = 65, CompletedAt = Monday.UtcDateTime.AddMinutes(-30) });
        await db.SaveChangesAsync();
        var next = await service.SyncAsync(Learner, Ct);
        Assert.Equal(1, Assert.Single(next.Week!.Days[0].Tasks).ContentId);
        clock.Now = Monday.AddHours(1);
        Assert.Equal(3, Assert.Single((await service.SyncAsync(Learner, Ct)).Week!.Days[0].Tasks).ContentId);
    }

    internal static AppDbContext Context() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    internal static LearnerStudyPlanService Service(AppDbContext db, StudyClock? clock = null) =>
        new(db, new LearningRecommendationService(db), clock ?? new StudyClock(Monday));

    internal static SaveStudyPlanRequest Preferences(Guid? revision = null) =>
        new(revision, "balanced", "N5", null, 30, [1, 3, 5], false);

    private static FlashcardQuizAttempt AnsweredQuiz(string userId, DateTime at, int topic, int score) =>
        new() { UserId = userId, CompletedAt = at, TopicId = topic, CorrectCount = 1, TotalQuestions = 1, ScorePercent = score };

    private static LearnerStudyTask TaskFor(LearnerStudyWeek week, string kind, int contentId) =>
        new()
        {
            Id = Guid.NewGuid(), WeekId = week.Id, Kind = kind, ContentId = contentId, Title = kind, Level = "N5",
            ScheduledOn = MondayDate, OriginallyScheduledOn = MondayDate, EligibleFrom = Monday.UtcDateTime, EstimatedMinutes = 10
        };

    internal sealed class StudyClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }
}
