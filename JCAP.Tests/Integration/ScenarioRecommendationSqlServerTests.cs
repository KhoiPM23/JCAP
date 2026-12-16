using JCAP.Data;
using JCAP.Models;
using JCAP.Services.Implementations;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Tests.Integration;

public sealed class ScenarioRecommendationSqlServerTests
{
    [SqlServerFact]
    public async Task UsesLatestOutcomePerPublishedVersionAndKeepsOtherLearnersSeparate()
    {
        const string userId = "recommendation-sql";
        const string otherId = "another-learner";
        var server = Environment.GetEnvironmentVariable("JCAP_SQLSERVER_TEST_SERVER") ?? @".\SQLEXPRESS";
        var database = $"JCAP_ScenarioRecommendationsTest_{Guid.NewGuid():N}";
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlServer($"Server={server};Database={database};Trusted_Connection=True;TrustServerCertificate=True").Options;
        await using var db = new AppDbContext(options);
        try
        {
            await db.Database.EnsureCreatedAsync();
            db.Users.AddRange(new ApplicationUser { Id = userId }, new ApplicationUser { Id = otherId });
            var scenario = new Scenario { Title = "Gọi món", ScenarioCode = "DINING" };
            var first = new ScenarioLevelConfiguration { Scenario = scenario, JLPTLevel = "N5", Status = "Published", Title = "Gọi món cơ bản" };
            var otherLevel = new ScenarioLevelConfiguration { Scenario = scenario, JLPTLevel = "N4", Status = "Published", Title = "Gọi món nâng cao" };
            var related = new ScenarioLevelConfiguration
            {
                Scenario = new Scenario { Title = "Gọi thêm món", ScenarioCode = "DINING" },
                JLPTLevel = "N5", Status = "Published", Title = "Gọi thêm món"
            };
            var now = DateTime.UtcNow;
            RoleplaySession Practice(string owner, ScenarioLevelConfiguration level, bool passed, int hoursAgo) => new()
            {
                UserId = owner,
                ScenarioLevelConfiguration = level,
                Status = "Completed",
                Result = new RoleplayResult { UserId = owner, PassStatus = passed, CompletedAt = now.AddHours(-hoursAgo) }
            };
            db.ScenarioLevelConfigurations.AddRange(first, otherLevel, related);
            db.RoleplaySessions.AddRange(
                Practice(userId, first, false, 3), Practice(userId, first, true, 2),
                Practice(otherId, first, false, 1), Practice(otherId, related, true, 1));
            var shadowing = new ShadowingDialogue { Scenario = scenario, Title = "Gọi món Shadowing" };
            var shadowingSentence = new ShadowingSentence { JapaneseText = "きってです。" };
            shadowing.Sentences.Add(shadowingSentence);
            db.ShadowingDialogues.Add(shadowing);
            db.ShadowingPracticeSessions.Add(new ShadowingPracticeSession
            {
                UserId = userId, ShadowingDialogue = shadowing, ScoredSentenceCount = 1,
                LearnerSentenceCount = 1, WeightedOverallScore = 50
            });
            db.ShadowingSentenceEvaluations.Add(new ShadowingSentenceEvaluation
            {
                UserId = userId, ShadowingSentence = shadowingSentence, OverallScore = 50,
                DiffTokensJson = """[{"status":"mismatched","errorType":"sokuon"}]"""
            });
            await db.SaveChangesAsync();
            db.ChangeTracker.Clear();

            var recommendationSet = await new LearningRecommendationService(db).GetRecommendationsAsync(userId);
            var suggestions = recommendationSet.Scenarios;
            var shadowingSuggestion = Assert.Single(recommendationSet.Shadowing.Standard.Items);
            Assert.Equal(shadowing.Id, shadowingSuggestion.DialogueId);
            Assert.Equal("review", shadowingSuggestion.ReasonKind);
            Assert.DoesNotContain("âm ngắt", shadowingSuggestion.Reason);
            var recommendation = Assert.Single(suggestions.Standard.Items);
            Assert.Equal(related.ScenarioId, recommendation.ScenarioId);
            Assert.Equal("related", recommendation.ReasonKind);
            var challenge = Assert.Single(suggestions.Challenge.Items);
            Assert.Equal(scenario.Id, challenge.ScenarioId);
            Assert.Equal("N4", challenge.JlptLevel);
        }
        finally
        {
            await db.Database.EnsureDeletedAsync();
        }
    }
}
