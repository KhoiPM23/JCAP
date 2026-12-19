using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using JCAP.Data;
using JCAP.Models;
using JCAP.Services.Implementations;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace JCAP.Tests.Services
{
    public class AdaptiveHotfixTests
    {
        private static AppDbContext CreateInMemoryDb()
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase($"AdaptiveHotfixTests_{Guid.NewGuid()}")
                .Options;
            return new AppDbContext(options);
        }

        [Fact]
        public async Task MasteryLevelFilter_HidesN3VocabAndGrammar_ForN5Learner_ButKeepsN5AndErrorCodesAndUnmapped()
        {
            using var db = CreateInMemoryDb();

            var scenario = new Scenario { Id = 1, ScenarioCode = "SC_TEST", Title = "Test", IsActive = true };
            var cfgN5 = new ScenarioLevelConfiguration { Id = 10, ScenarioId = 1, JLPTLevel = "N5", Status = "Published" };
            var cfgN3 = new ScenarioLevelConfiguration { Id = 30, ScenarioId = 1, JLPTLevel = "N3", Status = "Published" };
            db.Scenarios.Add(scenario);
            db.ScenarioLevelConfigurations.AddRange(cfgN5, cfgN3);

            db.TargetVocabularies.AddRange(
                new TargetVocabulary { Id = 101, ScenarioLevelConfigurationId = 10, Word = "食べる", Meaning = "ăn" },
                new TargetVocabulary { Id = 102, ScenarioLevelConfigurationId = 30, Word = "確認する", Meaning = "xác nhận" },
                // Word present in both N5 and N3 should use lowest level (N5) -> kept for N5 learner
                new TargetVocabulary { Id = 103, ScenarioLevelConfigurationId = 10, Word = "水", Meaning = "nước" },
                new TargetVocabulary { Id = 104, ScenarioLevelConfigurationId = 30, Word = "水", Meaning = "nước" }
            );

            db.TargetGrammars.AddRange(
                new TargetGrammar { Id = 201, ScenarioLevelConfigurationId = 10, Pattern = "～をください", Meaning = "cho tôi" },
                new TargetGrammar { Id = 202, ScenarioLevelConfigurationId = 30, Pattern = "～わけではない", Meaning = "không hẳn là" }
            );
            await db.SaveChangesAsync();

            var items = new List<LearnerSkillMastery>
            {
                new() { UserId = "u1", SkillCode = "VOCAB_食べる", SkillName = "Từ vựng: 食べる", Category = "Vocabulary", Lapses = 2 },
                new() { UserId = "u1", SkillCode = "VOCAB_確認する", SkillName = "Từ vựng: 確認する", Category = "Vocabulary", Lapses = 3 },
                new() { UserId = "u1", SkillCode = "VOCAB_水", SkillName = "Từ vựng: 水", Category = "Vocabulary", Lapses = 2 },
                new() { UserId = "u1", SkillCode = "VOCAB_未知語", SkillName = "Từ vựng: 未知語", Category = "Vocabulary", Lapses = 2 },
                new() { UserId = "u1", SkillCode = "GRAMMAR_201", SkillName = "Ngữ pháp: ～をください", Category = "Grammar", Lapses = 2 },
                new() { UserId = "u1", SkillCode = "GRAMMAR_202", SkillName = "Ngữ pháp: ～わけではない", Category = "Grammar", Lapses = 3 },
                new() { UserId = "u1", SkillCode = "E01_PARTICLE", SkillName = "Trợ từ", Category = "Particle", Lapses = 2 }
            };

            var filteredN5 = await MasteryLevelFilter.FilterByEstimatedLevelAsync(db, items, "N5");
            var codesN5 = filteredN5.Select(x => x.SkillCode).ToHashSet();

            Assert.Contains("VOCAB_食べる", codesN5);
            Assert.DoesNotContain("VOCAB_確認する", codesN5);
            Assert.Contains("VOCAB_水", codesN5);
            Assert.Contains("VOCAB_未知語", codesN5); // unmapped kept
            Assert.Contains("GRAMMAR_201", codesN5);
            Assert.DoesNotContain("GRAMMAR_202", codesN5);
            Assert.Contains("E01_PARTICLE", codesN5); // error code kept

            // When learner reaches N3, N3 items appear again (data was never deleted)
            var filteredN3 = await MasteryLevelFilter.FilterByEstimatedLevelAsync(db, items, "N3");
            Assert.Equal(items.Count, filteredN3.Count);
        }

        [Fact]
        public async Task AdaptiveProfileService_ShadowingCooldown_Excludes24hPassed_Penalizes3DayPassed_ExemptsLowScore()
        {
            using var db = CreateInMemoryDb();

            db.LearnerIntelligenceProfiles.Add(new LearnerIntelligenceProfile
            {
                UserId = "u-shad",
                ThetaEstimate = -0.3,
                CommunicativeProficiencyIndex = 55.0
            });

            db.ShadowingDialogues.AddRange(
                new ShadowingDialogue { Id = 1, Title = "Bài 1 (vừa đạt < 24h)", JLPTLevel = "N5", IsActive = true },
                new ShadowingDialogue { Id = 2, Title = "Bài 2 (đạt 2 ngày trước)", JLPTLevel = "N5", IsActive = true },
                new ShadowingDialogue { Id = 3, Title = "Bài 3 (chưa làm)", JLPTLevel = "N5", IsActive = true },
                new ShadowingDialogue { Id = 4, Title = "Bài 4 (vừa làm nhưng điểm thấp)", JLPTLevel = "N5", IsActive = true }
            );

            var now = DateTime.UtcNow;
            db.ShadowingPracticeSessions.AddRange(
                new ShadowingPracticeSession
                {
                    Id = Guid.NewGuid(),
                    UserId = "u-shad",
                    ShadowingDialogueId = 1,
                    CompletedAt = now.AddHours(-2),
                    WeightedOverallScore = 82, // Passed < 24h -> excluded from top 3
                    IsActive = true
                },
                new ShadowingPracticeSession
                {
                    Id = Guid.NewGuid(),
                    UserId = "u-shad",
                    ShadowingDialogueId = 2,
                    CompletedAt = now.AddDays(-2),
                    WeightedOverallScore = 78, // Passed < 3d -> -18 penalty (ranked behind fresh & low-score)
                    IsActive = true
                },
                new ShadowingPracticeSession
                {
                    Id = Guid.NewGuid(),
                    UserId = "u-shad",
                    ShadowingDialogueId = 4,
                    CompletedAt = now.AddHours(-1),
                    WeightedOverallScore = 50, // Failed (< 65) -> exempt from cooldown!
                    IsActive = true
                }
            );
            await db.SaveChangesAsync();

            var service = new AdaptiveProfileService(db);
            var ctx = await service.GetAdaptiveContextAsync("u-shad");

            Assert.DoesNotContain(1, ctx.RecommendedShadowingIds);
            Assert.Contains(3, ctx.RecommendedShadowingIds);
            Assert.Contains(4, ctx.RecommendedShadowingIds);
            // Bài 3 (fresh) & Bài 4 (low-score exempt) must rank ahead of Bài 2 (2-day cooldown -18 penalty)
            Assert.True(ctx.RecommendedShadowingIds.IndexOf(3) < ctx.RecommendedShadowingIds.IndexOf(2));
            Assert.True(ctx.RecommendedShadowingIds.IndexOf(4) < ctx.RecommendedShadowingIds.IndexOf(2));
        }

        [Fact]
        public async Task AdaptiveProfileService_N5Learner_WeakKeywordsExcludeN3Masteries()
        {
            using var db = CreateInMemoryDb();

            db.LearnerIntelligenceProfiles.Add(new LearnerIntelligenceProfile
            {
                UserId = "u-n5",
                ThetaEstimate = -0.4,
                CommunicativeProficiencyIndex = 50.0
            });

            var sc = new Scenario { Id = 1, ScenarioCode = "SC1", Title = "Test", IsActive = true };
            var cfgN5 = new ScenarioLevelConfiguration { Id = 11, ScenarioId = 1, JLPTLevel = "N5", Status = "Published" };
            var cfgN3 = new ScenarioLevelConfiguration { Id = 13, ScenarioId = 1, JLPTLevel = "N3", Status = "Published" };
            db.Scenarios.Add(sc);
            db.ScenarioLevelConfigurations.AddRange(cfgN5, cfgN3);
            db.TargetVocabularies.AddRange(
                new TargetVocabulary { Id = 1, ScenarioLevelConfigurationId = 11, Word = "食べる", Meaning = "ăn" },
                new TargetVocabulary { Id = 2, ScenarioLevelConfigurationId = 13, Word = "交渉する", Meaning = "đàm phán" }
            );
            db.LearnerSkillMasteries.AddRange(
                new LearnerSkillMastery { UserId = "u-n5", SkillCode = "VOCAB_食べる", SkillName = "Từ vựng: 食べる (ăn)", Category = "Vocabulary", Lapses = 2, Stability = 1.2, LastPracticedUtc = DateTime.UtcNow },
                new LearnerSkillMastery { UserId = "u-n5", SkillCode = "VOCAB_交渉する", SkillName = "Từ vựng: 交渉する (đàm phán)", Category = "Vocabulary", Lapses = 3, Stability = 1.0, LastPracticedUtc = DateTime.UtcNow }
            );
            await db.SaveChangesAsync();

            var service = new AdaptiveProfileService(db);
            var ctx = await service.GetAdaptiveContextAsync("u-n5");

            Assert.Equal("N5", ctx.EstimatedJlptLevel);
            Assert.Contains(ctx.ChronicWeaknesses, w => w.Contains("食べる"));
            Assert.DoesNotContain(ctx.ChronicWeaknesses, w => w.Contains("交渉する"));
            Assert.DoesNotContain(ctx.RecommendedFlashcardKeywords, w => w.Contains("交渉する"));
        }
    }
}
