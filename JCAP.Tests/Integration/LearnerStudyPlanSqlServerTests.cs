using JCAP.Data;
using JCAP.Models;
using JCAP.Services.Implementations;
using JCAP.Tests.Services;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace JCAP.Tests.Integration;

public sealed class LearnerStudyPlanSqlServerTests
{
    [SqlServerFact]
    public async Task SavesRealSchedulesAndRejectsASecondWriterUsingTheOldRevision()
    {
        var server = Environment.GetEnvironmentVariable("JCAP_SQLSERVER_TEST_SERVER") ?? @".\SQLEXPRESS";
        var database = $"JCAP_StudyPlanTest_{Guid.NewGuid():N}";
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlServer($"Server={server};Database={database};Trusted_Connection=True;TrustServerCertificate=True").Options;
        await using var db = new AppDbContext(options);
        try
        {
            const string user = "sql-learner";
            var ct = CancellationToken.None;
            await db.Database.MigrateAsync();
            Assert.Empty(await db.Database.GetPendingMigrationsAsync());
            db.Users.Add(new ApplicationUser { Id = user, UserName = "sql-study-plan@example.invalid" });
            var word = new Vocabulary { Word = "切符", Meaning = "Vé tàu", JLPTLevel = "N5" };
            db.Vocabularies.Add(word);
            await db.SaveChangesAsync();
            var service = LearnerStudyPlanServiceTests.Service(db);
            var opened = await service.SavePreferencesAsync(user, LearnerStudyPlanServiceTests.Preferences(), ct);

            await using var secondDb = new AppDbContext(options);
            var second = LearnerStudyPlanServiceTests.Service(secondDb);
            var serverCopy = await second.GetDashboardAsync(user, null, ct);
            Assert.Equal(opened.Preferences!.Revision, serverCopy.Preferences!.Revision);
            var task = opened.Week!.Days[0].Tasks.First();
            var skipped = await service.ChangeTaskAsync(user, task.Id,
                new(opened.Preferences.Revision, "skip", null, null), ct);
            var rejected = await Assert.ThrowsAsync<StudyPlanError>(() => second.ChangeTaskAsync(user, task.Id,
                new(serverCopy.Preferences.Revision, "restore", null, null), ct));
            Assert.Equal(409, rejected.Status);
            secondDb.ChangeTracker.Clear();
            var retry = await second.ChangeTaskAsync(user, task.Id,
                new(skipped.Preferences!.Revision, "restore", null, null), ct);
            Assert.Equal("planned", Assert.Single(retry.Week!.Days[0].Tasks, item => item.Id == task.Id).Status);
            var optionsForDay = await second.GetActivityOptionsAsync(user, "vocabulary", "切符", ct);
            var choice = Assert.Single(optionsForDay);
            var added = await second.AddTaskAsync(user, new(retry.Preferences!.Revision, retry.Today.AddDays(1), "vocabulary", choice.Key), ct);
            Assert.Equal(word.Id, Assert.Single(added.Week!.Days[1].Tasks).ContentId);
            Assert.Empty((await second.GetNotebookAsync(user, "reviewed", null, null, 1, ct)).Items);
            var trajectory = await second.GetTrajectoryAsync(user, 8, ct);
            Assert.Equal(8, trajectory.Timeline.Count);
            Assert.Equal(0, trajectory.TotalPracticeSessions);

            db.ChangeTracker.Clear();
            db.LearnerBookmarks.Add(new() { UserId = user, VocabularyId = word.Id });
            await db.SaveChangesAsync();
            var profile = new Mock<JCAP.Services.Interfaces.IAdaptiveProfileService>();
            profile.Setup(p => p.GetAdaptiveContextAsync(user, ct)).ReturnsAsync(new JCAP.DTOs.Roleplay.AdaptiveContextDto());
            var planner = new LearnerStudyPlanService(db, new LearningRecommendationService(db),
                new LearnerStudyPlanServiceTests.StudyClock(new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero)), profile.Object);
            var adaptiveWeek = await planner.SyncAsync(user, ct);
            var assigned = adaptiveWeek.Week!.Days.SelectMany(d => d.Tasks).First(t => t.HasAssignedDeck);
            Assert.Equal(new[] { $"v_{word.Id}" }, await StudyPlanDeck.ReadAsync(db, user, assigned.Id, assigned.Kind, ct));
        }
        finally
        {
            await db.Database.EnsureDeletedAsync();
        }
    }
}
