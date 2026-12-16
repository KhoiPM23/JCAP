using System.Text.Json;
using JCAP.Data;
using JCAP.Models;
using JCAP.Services.Implementations;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Tests.Services;

public sealed class ShadowingLearningRecommendationTests
{
    private const string Learner = "shadowing-learner";
    private static readonly DateTime Start = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    [Fact]
    public async Task NeedsTwoDifferentSentencesAndRemovesOldEvidenceAfterSuccessfulPractice()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.ShadowingDialogues.AddRange(
            Dialogue(1, "Câu đã luyện", "切手をください。", "ちょっと待って。"),
            Dialogue(2, "Luyện âm ngắt", "切符を買います。", "ゆっくり話します。"),
            Dialogue(3, "Cùng tình huống", "電車に乗ります。"),
            Dialogue(4, "Câu trùng chữ", "切手をください！"));
        Reading(db, 21, "切符を買います。", "っ");
        Reading(db, 22, "ゆっくり話します。", "っ");
        Reading(db, 31, "Văn bản cũ", "っ");
        db.ShadowingPracticeSessions.Add(new ShadowingPracticeSession
        {
            UserId = Learner, ShadowingDialogueId = 1,
            CompletedAt = Start.AddHours(3), ScoredSentenceCount = 2, LearnerSentenceCount = 2, WeightedOverallScore = 75
        });
        db.ShadowingSentenceEvaluations.AddRange(
            Evaluation(11, 1), Evaluation(11, 2), Evaluation(41, 3),
            Evaluation(12, 4, userId: "other"), Evaluation(12, 5, score: null));
        await db.SaveChangesAsync();
        var service = new LearningRecommendationService(db);

        var insufficient = (await service.GetRecommendationsAsync(Learner)).Shadowing.Standard.Items;
        Assert.DoesNotContain(insufficient, item => item.Reason.Contains("âm ngắt"));

        // Lỗi nằm ở chi tiết từng âm, kể cả khi loại lỗi tổng hợp của từ khác.
        db.ShadowingSentenceEvaluations.Add(Evaluation(12, 6, nested: true));
        await db.SaveChangesAsync();
        var repeated = (await service.GetRecommendationsAsync(Learner)).Shadowing.Standard.Items;
        Assert.Equal(2, repeated[0].DialogueId);
        Assert.Contains("âm ngắt っ", repeated[0].Reason);
        Assert.Contains("2 câu", repeated[0].Reason);
        Assert.Contains(repeated, item => item.DialogueId == 3 && item.ReasonKind == "related");
        Assert.DoesNotContain(repeated, item => item.DialogueId == 3 && item.Reason.Contains("âm ngắt"));

        db.ShadowingSentenceEvaluations.AddRange(
            Evaluation(21, 7, score: 100, clean: true), Evaluation(21, 8, score: 100, clean: true));
        await db.SaveChangesAsync();
        var oneCleanSentence = (await service.GetRecommendationsAsync(Learner)).Shadowing.Standard.Items;
        Assert.Contains(oneCleanSentence, item => item.Reason.Contains("âm ngắt"));

        db.ShadowingSentenceEvaluations.Add(Evaluation(22, 9, score: 100, clean: true));
        db.ShadowingPracticeSessions.Add(new ShadowingPracticeSession
        {
            UserId = Learner, ShadowingDialogueId = 2,
            CompletedAt = Start.AddHours(10), ScoredSentenceCount = 2, LearnerSentenceCount = 2, WeightedOverallScore = 100
        });
        await db.SaveChangesAsync();
        var reviewed = (await service.GetRecommendationsAsync(Learner)).Shadowing.Standard.Items;
        Assert.DoesNotContain(reviewed, item => item.DialogueId == 2 || item.Reason.Contains("âm ngắt"));

        db.ShadowingSentenceEvaluations.Add(Evaluation(11, 11));
        await db.SaveChangesAsync();
        Assert.DoesNotContain((await service.GetRecommendationsAsync(Learner)).Shadowing.Standard.Items,
            item => item.Reason.Contains("âm ngắt"));

        db.ShadowingSentenceEvaluations.Add(Evaluation(12, 12));
        await db.SaveChangesAsync();
        var reopened = (await service.GetRecommendationsAsync(Learner)).Shadowing.Standard.Items;
        Assert.Equal(2, reopened[0].DialogueId);
        Assert.Contains("âm ngắt っ", reopened[0].Reason);
    }

    [Fact]
    public async Task ColdStartSharesPracticeLevelAndExcludesHiddenOrEmptyDialogues()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Users.Add(new ApplicationUser { Id = Learner, PlacementTestStatus = "Completed", InitialEstimatedLevel = "N4" });
        var easy = Dialogue(1, "Củng cố", "練習します。");
        var regular = Dialogue(2, "Bình thường", "お願いします。");
        regular.JLPTLevel = "N4";
        var challenge = Dialogue(3, "Thử thách", "ご確認いただけますか。");
        challenge.JLPTLevel = "N3";
        var hidden = Dialogue(4, "Ẩn", "いいえ。");
        hidden.JLPTLevel = "N4";
        hidden.Scenario = new Scenario { Title = "Inactive", IsActive = false };
        var empty = Dialogue(5, "Chưa có câu");
        empty.JLPTLevel = "N4";
        db.ShadowingDialogues.AddRange(easy, regular, challenge, hidden, empty);
        await db.SaveChangesAsync();

        var suggestions = (await new LearningRecommendationService(db).GetRecommendationsAsync(Learner)).Shadowing;
        Assert.Equal("N4", suggestions.BaseLevel);
        Assert.Equal(1, Assert.Single(suggestions.Consolidate.Items).DialogueId);
        Assert.Equal(2, Assert.Single(suggestions.Standard.Items).DialogueId);
        Assert.Equal(3, Assert.Single(suggestions.Challenge.Items).DialogueId);
    }

    private static ShadowingDialogue Dialogue(int id, string title, params string[] sentences) =>
        new()
        {
            Id = id, Title = title, JLPTLevel = "N5",
            Sentences = sentences.Select((text, index) => new ShadowingSentence
            {
                Id = id * 10 + index + 1, OrderIndex = index, JapaneseText = text
            }).ToList()
        };

    private static void Reading(AppDbContext db, int sentenceId, string text, string mora) =>
        db.ShadowingSentenceAssets.Add(new ShadowingSentenceAsset
        {
            ShadowingSentenceId = sentenceId, SourceText = text,
            MoraSequence = JsonSerializer.Serialize(new[] { new { c = mora, d = mora } })
        });

    private static ShadowingSentenceEvaluation Evaluation(int sentenceId, int hour, int? score = 70,
        bool clean = false, bool nested = false, string userId = Learner) =>
        new()
        {
            UserId = userId, ShadowingSentenceId = sentenceId, OverallScore = score, CreatedAt = Start.AddHours(hour),
            DiffTokensJson = clean ? """[{"status":"correct"}]"""
                : nested ? """[{"status":"mismatched","errorType":"mora","issues":[{"errorType":"sokuon"}]}]"""
                : """[{"status":"mismatched","errorType":"sokuon"}]"""
        };
}
