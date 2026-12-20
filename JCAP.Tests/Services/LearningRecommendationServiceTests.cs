using System.Text.Json;
using JCAP.Data;
using JCAP.DTOs.Roleplay;
using JCAP.Models;
using JCAP.Services.Implementations;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace JCAP.Tests.Services;

public sealed class LearningRecommendationServiceTests
{
    private const string Learner = "learner";
    private static readonly DateTime FirstDay = new(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc);

    [Fact]
    public async Task SeparateSessionsOutrankRepeatedErrorsFromASingleAttempt()
    {
        await using var db = CreateContext();
        db.Vocabularies.AddRange(Word(1, "駅"), Word(2, "車"));
        foreach (var (word, attempt) in new[] { (1, 1), (1, 1), (1, 1), (2, 1), (2, 2) })
        {
            var item = Quiz(word, 0);
            item.AttemptId = attempt;
            db.FlashcardQuizAttemptItems.Add(item);
        }
        await db.SaveChangesAsync();
        Assert.Equal(new[] { 2, 1 }, (await new LearningRecommendationService(db)
            .GetVocabulariesAsync(Learner)).Select(item => item.Id));
    }

    [Fact]
    public async Task NewLearnerSeesStablePracticeUntilVietnamMidnight()
    {
        await using var db = CreateContext();
        db.Users.Add(new ApplicationUser { Id = Learner, PlacementTestStatus = "Completed", InitialEstimatedLevel = "N4" });
        foreach (int id in Enumerable.Range(1, 5))
            db.ScenarioLevelConfigurations.Add(Level(id, new Scenario { Id = id, Title = $"Bài {id}", ScenarioCode = $"QA{id}" }, "N4"));
        await db.SaveChangesAsync();
        var clock = new LearnerStudyPlanServiceTests.StudyClock(new DateTimeOffset(2026, 12, 1, 16, 59, 59, TimeSpan.Zero));
        var service = new LearningRecommendationService(db, clock);
        var plan = new LearnerStudyPlanService(db, service, clock);
        Assert.Equal("N4", (await plan.SyncAsync(Learner, default)).SuggestedLevel);
        async Task<int[]> Order() => (await service.GetRecommendationsAsync(Learner)).Scenarios.Standard.Items.Select(item => item.ScenarioId).ToArray();
        var before = await Order();
        Assert.Equal(before, await Order());
        clock.Now = clock.Now.AddSeconds(1);
        Assert.NotEqual(before[0], (await Order())[0]);
    }

    [Fact]
    public async Task FlashcardSuccessOnlyClearsRecallMistakesAndQuizSuccessClearsContent()
    {
        await using var db = CreateContext();
        var words = new[]
        {
            Word(1, "食べる"), Word(2, "飲む"), Word(3, "読む"),
            Word(4, "書く"), Word(5, "聞く"), Word(6, "隠す", active: false),
            Word(7, "起きる")
        };
        db.Vocabularies.AddRange(words);
        db.FlashcardQuizAttemptItems.AddRange(
            Quiz(1, 0), Quiz(2, 0), Quiz(2, 2),
            Quiz(3, 0), Quiz(4, 0, skipped: true),
            Quiz(5, 0, userId: "other"), Quiz(6, 0));
        db.FlashcardReviewLogs.AddRange(
            Review(1, 1, FlashcardRating.Good), Review(2, 1, FlashcardRating.Easy),
            Review(3, 1, FlashcardRating.Good, extraPractice: true),
            Review(7, 1, FlashcardRating.Again));
        await db.SaveChangesAsync();
        var service = new LearningRecommendationService(db);

        var suggestions = await service.GetVocabulariesAsync(Learner);
        Assert.Equal(new[] { 2, 7, 1, 3 }, suggestions.Select(item => item.Id));
        var page = await service.GetRecommendationsAsync(Learner);
        Assert.Equal(4, page.PendingItemCount);
        Assert.Equal(3, page.RecallItemCount);
        Assert.Contains("quiz", suggestions.Single(item => item.Id == 2).Reason);

        db.FlashcardQuizAttemptItems.Add(Quiz(2, 3, correct: true));
        await db.SaveChangesAsync();
        Assert.DoesNotContain(await service.GetVocabulariesAsync(Learner), item => item.Id == 2);
    }

    [Fact]
    public async Task UsesConcreteConversationCorrectionsAndOnlyRecommendsVisibleCatalogItems()
    {
        await using var db = CreateContext();
        var hidden = Word(7, "消しゴム");
        hidden.TopicVocabularies.Add(new TopicVocabulary
        {
            Topic = new LearningTopic { Code = "hidden", Name = "Hidden", JLPTLevel = "N5", IsActive = false }
        });

        db.Vocabularies.AddRange(
            Word(1, "お手洗い"), Word(2, "駅"), Word(3, "切符"), Word(4, "会計"),
            Word(5, "切手"), Word(6, "道"), hidden, Word(8, "手紙"), Word(9, "手紙"));
        db.RoleplaySessions.AddRange(
            Conversation(101, "お手洗い", "トイレ", "Standard"),
            Conversation(102, "駅", "電車", "PlacementTest"),
            Conversation(103, "切符", "電車", "Standard", status: "Active"),
            Conversation(104, "会計", "お金", "Standard", aspect: "文法"),
            Conversation(105, "切手", "紙", "Standard", source: "Simulator"),
            Conversation(106, "道", "道", "Standard"),
            Conversation(107, "手紙", "紙", "Standard"),
            Conversation(108, "駅", "電車", "Standard", userId: "other"));
        db.FlashcardQuizAttemptItems.Add(Quiz(7, 0));
        await db.SaveChangesAsync();
        var service = new LearningRecommendationService(db);

        var item = Assert.Single(await service.GetVocabulariesAsync(Learner));
        Assert.Equal(1, item.Id);
        Assert.Equal(101, item.ConversationResultId);
        Assert.Contains("トイレ", item.LearnerSentence);
        Assert.Contains("お手洗い", item.SuggestedSentence);

        db.FlashcardQuizAttemptItems.Add(Quiz(1, 2, correct: true));
        await db.SaveChangesAsync();
        Assert.Empty(await service.GetVocabulariesAsync(Learner));
    }

    [Fact]
    public async Task ReturnsAtMostTenItemsAndPromotesRepeatedMistakes()
    {
        await using var db = CreateContext();
        db.Vocabularies.AddRange(Enumerable.Range(1, 12).Select(id => Word(id, $"word {id}")));
        db.FlashcardQuizAttemptItems.AddRange(Enumerable.Range(1, 12).Select(id => Quiz(id, id)));
        db.FlashcardQuizAttemptItems.Add(Quiz(1, 0));
        await db.SaveChangesAsync();

        var suggestions = await new LearningRecommendationService(db).GetVocabulariesAsync(Learner);

        Assert.Equal(10, suggestions.Count);
        Assert.Equal(1, suggestions[0].Id);
        Assert.Equal(12, suggestions[1].Id);
    }


    [Fact]
    public async Task SeparatesGrammarFromVocabularyWithTheSameIdAndReopensAfterNewMistake()
    {
        await using var db = CreateContext();
        db.Vocabularies.Add(Word(1, "飲む"));
        db.Grammars.Add(new Grammar
        {
            Id = 1, Pattern = "〜てもいい", Meaning = "Được phép", Formation = "Vて + もいい", JLPTLevel = "N5"
        });
        db.FlashcardQuizAttemptItems.Add(Quiz(1, 0));
        db.FlashcardQuizAttemptItems.Add(new FlashcardQuizAttemptItem
        {
            GrammarId = 1, UserId = Learner, AnsweredAt = FirstDay, IsCorrect = true
        });
        db.RoleplaySessions.Add(Conversation(201, "てもいい", "てください", "Standard", aspect: "Ngữ pháp"));
        await db.SaveChangesAsync();
        var service = new LearningRecommendationService(db);

        var initial = await service.GetRecommendationsAsync(Learner);
        var grammar = Assert.Single(initial.Grammars);
        Assert.Equal("〜てもいい", grammar.Text);
        Assert.Equal("Vて + もいい", grammar.Formation);
        Assert.Equal(201, grammar.ConversationResultId);
        Assert.Single(initial.Vocabularies);

        var session = new FlashcardStudySession { UserId = Learner };
        db.FlashcardReviewLogs.Add(new FlashcardReviewLog
        {
            GrammarId = 1, UserId = Learner, ReviewedAt = FirstDay.AddDays(2), Rating = FlashcardRating.Good, Session = session
        });
        await db.SaveChangesAsync();
        var reviewed = await service.GetRecommendationsAsync(Learner);
        Assert.Single(reviewed.Grammars);
        Assert.Single(reviewed.Vocabularies);

        db.FlashcardReviewLogs.Add(new FlashcardReviewLog
        {
            GrammarId = 1, UserId = Learner, ReviewedAt = FirstDay.AddDays(3), Rating = FlashcardRating.Again, Session = session
        });
        await db.SaveChangesAsync();
        var reopened = Assert.Single((await service.GetRecommendationsAsync(Learner)).Grammars);
        Assert.Contains("Học lại", reopened.Reason);
        Assert.Equal(201, reopened.ConversationResultId);
    }

    [Fact]
    public async Task LimitsGrammarToFiveAndSkipsAmbiguousOrStylisticCorrections()
    {
        await using var db = CreateContext();
        db.Grammars.AddRange(Enumerable.Range(1, 8).Select(id => new Grammar
        {
            Id = id, Pattern = $"pattern {id}", Meaning = $"meaning {id}", IsActive = id != 8
        }));
        db.Grammars.AddRange(
            new Grammar { Id = 11, Pattern = "〜ので", Meaning = "Vì" },
            new Grammar { Id = 12, Pattern = "～ので", Meaning = "Do" },
            new Grammar { Id = 13, Pattern = "〜です", Meaning = "Là" });
        db.RoleplaySessions.AddRange(
            Conversation(210, "ので", "から", "Standard", aspect: "Ngữ pháp"),
            Conversation(211, "です", "だ", "Standard", aspect: "Văn phong"));
        db.FlashcardQuizAttemptItems.AddRange(Enumerable.Range(1, 8).Select(id => new FlashcardQuizAttemptItem
        {
            GrammarId = id, UserId = Learner, AnsweredAt = FirstDay.AddDays(id)
        }));
        await db.SaveChangesAsync();

        var suggestions = await new LearningRecommendationService(db).GetRecommendationsAsync(Learner);
        Assert.Equal(new[] { 7, 6, 5, 4, 3 }, suggestions.Grammars.Select(item => item.Id));
        Assert.Empty(suggestions.Vocabularies);
    }


    [Fact]
    public async Task ScenarioDifficultyBeginsAtPlacementAndUsesOnlyPublishedActiveVersions()
    {
        await using var db = CreateContext();
        db.Users.AddRange(
            new ApplicationUser { Id = Learner, PlacementTestStatus = "Completed", InitialEstimatedLevel = "N4-N3" },
            new ApplicationUser { Id = "new", JLPTLevel = "N3", PlacementTestStatus = "Skipped" });
        var scenario = new Scenario { Id = 101, Title = "Gọi món", ScenarioCode = "RAMEN" };
        db.ScenarioLevelConfigurations.AddRange(
            Level(101, scenario, "N5"), Level(102, scenario, "N4"), Level(103, scenario, "N3"),
            Level(104, new Scenario { Title = "Kịch bản đã ẩn", IsActive = false }, "N4"),
            Level(105, new Scenario { Title = "Kịch bản bản nháp" }, "N4", "Draft"));
        db.RoleplaySessions.Add(ScenarioPractice(102, true, 1, "PlacementTest"));
        await db.SaveChangesAsync();

        var service = new LearningRecommendationService(db);
        var scenarios = (await service.GetRecommendationsAsync(Learner)).Scenarios;
        Assert.Equal("N4", scenarios.BaseLevel);
        Assert.Equal("N5", Assert.Single(scenarios.Consolidate.Items).JlptLevel);
        var standard = Assert.Single(scenarios.Standard.Items);
        Assert.Equal("N4", standard.JlptLevel);
        Assert.Equal("level", standard.ReasonKind);
        Assert.Equal("N3", Assert.Single(scenarios.Challenge.Items).JlptLevel);

        var beginner = (await service.GetRecommendationsAsync("new")).Scenarios;
        Assert.Equal("N5", beginner.BaseLevel);
        Assert.Equal("N5", Assert.Single(beginner.Standard.Items).JlptLevel);
    }

    [Fact]
    public async Task ScenarioRecommendationsUsePendingMistakesAndRecentTopicsUntilLearnerReviewsOrPasses()
    {
        await using var db = CreateContext();
        db.Users.Add(new ApplicationUser { Id = Learner, PlacementTestStatus = "Completed", InitialEstimatedLevel = "N3" });
        db.LearnerIntelligenceProfiles.Add(new LearnerIntelligenceProfile
        {
            UserId = Learner,
            ThetaEstimate = 0.2,
            CommunicativeProficiencyIndex = 65.0,
            ParticleAccuracyRate = 70.0,
            VocabularyScore = 65.0,
            KeigoCommandScore = 65.0,
            SpeakingReflexIndex = 62.0,
            HintDependencyRate = 25.0
        });
        db.Vocabularies.Add(Word(1, "切符"));
        var matched = Level(201, new Scenario { Id = 201, Title = "Mua vé tàu", ScenarioCode = "TRAIN" }, "N4");
        matched.TargetVocabularies.Add(new TargetVocabulary { VocabularyId = 1, Word = "切符" });
        var otherMatch = Level(202, new Scenario { Id = 202, Title = "Đổi vé tàu", ScenarioCode = "TRAIN" }, "N4");
        otherMatch.TargetVocabularies.Add(new TargetVocabulary { Word = "切符" });
        var passed = Level(203, new Scenario { Id = 203, Title = "Gọi món ramen", ScenarioCode = "RAMEN" }, "N4");
        var related = Level(204, new Scenario { Id = 204, Title = "Gọi thêm món", ScenarioCode = "DINING" }, "N4");
        var failed = Level(205, new Scenario { Id = 205, Title = "Mua đồ", ScenarioCode = "SHOPPING" }, "N4");
        db.ScenarioLevelConfigurations.AddRange(matched, otherMatch, passed, related, failed);
        db.RoleplaySessions.AddRange(ScenarioPractice(203, true, 1), ScenarioPractice(205, false, 2));
        db.FlashcardQuizAttemptItems.Add(Quiz(1, 2));
        await db.SaveChangesAsync();

        var service = new LearningRecommendationService(db);
        var first = (await service.GetRecommendationsAsync(Learner)).Scenarios;
        Assert.Equal("N4", first.BaseLevel);
        Assert.Collection(first.Standard.Items,
            item => { Assert.Equal(201, item.ScenarioId); Assert.Contains("切符", item.Reason); },
            item => { Assert.Equal(202, item.ScenarioId); Assert.Equal("review", item.ReasonKind); },
            item => { Assert.Equal(204, item.ScenarioId); Assert.Equal("related", item.ReasonKind); });
        Assert.DoesNotContain(first.Standard.Items, item => item.ScenarioId == 203);
        Assert.Equal("N4", first.Consolidate.Level);
        Assert.All(first.Consolidate.Items, item => Assert.Equal("N4", item.JlptLevel));

        db.FlashcardQuizAttemptItems.Add(Quiz(1, 3, correct: true));
        db.RoleplaySessions.Add(ScenarioPractice(201, true, 3));
        await db.SaveChangesAsync();

        var updated = (await service.GetRecommendationsAsync(Learner)).Scenarios.Standard.Items;
        Assert.Equal(new[] { 205, 202, 204 }, updated.Select(item => item.ScenarioId));
        Assert.DoesNotContain(updated, item => item.Reason.Contains("切符"));
    }

    [Fact]
    public async Task PageUsesCurrentLevelForConsolidationAndNextLevelForChallenge()
    {
        await using var db = CreateContext();
        db.Users.Add(new ApplicationUser { Id = Learner, PlacementTestStatus = "Completed", InitialEstimatedLevel = "N4" });
        var scenario = new Scenario { Id = 1, Title = "Ở ga", ScenarioCode = "STATION" };
        for (int id = 1; id <= 3; id++)
        {
            var level = $"N{6 - id}";
            db.ScenarioLevelConfigurations.Add(Level(id, scenario, level));
            db.ShadowingDialogues.Add(new ShadowingDialogue
            {
                Id = id, Title = $"Dialogue {id}", JLPTLevel = level,
                Sentences = [new ShadowingSentence { Id = id, OrderIndex = 1, JapaneseText = "こんにちは。" }]
            });
            db.Vocabularies.Add(new() { Id = id, JLPTLevel = level, Word = $"語{id}" });
            db.Grammars.Add(new() { Id = id, JLPTLevel = level, Pattern = $"型{id}" });
        }
        await db.SaveChangesAsync();
        var service = new LearningRecommendationService(db);
        var page = await service.GetDailyAsync(Learner, FirstDay, default);
        Assert.Equal("N4", page.Scenarios.Consolidate.Level);
        Assert.Equal("N4", page.Shadowing.Consolidate.Level);
        Assert.Equal("N3", page.Scenarios.Challenge.Level);
        Assert.Equal("N3", page.Shadowing.Challenge.Level);
        Assert.Equal("N4", Assert.Single(page.Vocabularies).JlptLevel);
        Assert.Equal("N4", Assert.Single(page.Grammars).JlptLevel);
        Assert.Equal("N3", Assert.Single(page.ChallengeVocabularies).JlptLevel);
        Assert.Equal("N3", Assert.Single(page.ChallengeGrammars).JlptLevel);
        Assert.Equal(0, page.PendingItemCount);
        Assert.Equal(0, page.RecallItemCount);
        Assert.Null(page.TopContentKey);
        Assert.Empty((await service.GetRecommendationsAsync(Learner)).Vocabularies);
        Assert.Empty(await service.GetRankedRecommendationsAsync(Learner));
        Assert.DoesNotContain("\"standard\":", JsonSerializer.Serialize(page, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        db.Users.Single().InitialEstimatedLevel = "N3";
        await db.SaveChangesAsync();
        db.Vocabularies.Single(w => w.Id == 2).IsActive = false;
        db.Grammars.Single(w => w.Id == 3).IsActive = false;
        db.ScenarioLevelConfigurations.Single(s => s.JLPTLevel == "N3").Status = "Draft";
        db.ShadowingDialogues.Single(s => s.JLPTLevel == "N4").IsActive = false;
        await db.SaveChangesAsync();
        var cached = await service.GetDailyAsync(Learner, FirstDay, default);
        Assert.Empty(cached.Vocabularies);
        Assert.Empty(cached.ChallengeGrammars);
        Assert.Empty(cached.Scenarios.Challenge.Items);
        Assert.Empty(cached.Shadowing.Consolidate.Items);
        Assert.Single(cached.Scenarios.Consolidate.Items);
        var advanced = await service.GetDailyAsync(Learner, FirstDay.AddDays(1), default);
        Assert.Empty(advanced.ChallengeGrammars); // The only N3 pattern is already in consolidation.
    }

    [Fact]
    public async Task RelatedPracticeTargetsThenTopicsPrecedeFreshAndOldContent()
    {
        await using var db = CreateContext();
        for (int i = 1; i <= 6; i++) db.Vocabularies.Add(Word(i, $"語{i}"));
        db.Grammars.AddRange(new Grammar { Id = 1, Pattern = "〜てもいい" }, new Grammar { Id = 2, Pattern = "〜たい" });
        db.ScenarioLevelConfigurations.Add(Level(1, new Scenario { Title = "Quán ăn", ScenarioCode = "MEAL" }, "N5"));
        db.RoleplaySessions.Add(ScenarioPractice(1, true, 9));
        db.TargetVocabularies.Add(new() { ScenarioLevelConfigurationId = 1, VocabularyId = 2 });
        db.ShadowingDialogues.Add(new() { Id = 1, Title = "Ăn trưa", JLPTLevel = "N5" });
        db.ShadowingPracticeSessions.Add(new() { UserId = Learner, ShadowingDialogueId = 1, IsActive = true, CompletedAt = FirstDay });
        db.ShadowingDialogueGrammars.Add(new() { ShadowingDialogueId = 1, GrammarId = 2 });
        db.LearningTopics.Add(new() { Id = 1, Name = "Ăn uống" });
        db.TopicVocabularies.AddRange(new TopicVocabulary { TopicId = 1, VocabularyId = 3 },
            new TopicVocabulary { TopicId = 1, VocabularyId = 4 });
        db.FlashcardQuizAttemptItems.AddRange(Quiz(1, 9), Quiz(3, 9, correct: true), Quiz(5, 10, userId: "other"));
        db.FlashcardReviewLogs.Add(Review(6, 1, FlashcardRating.Good));
        await db.SaveChangesAsync();

        var page = await new LearningRecommendationService(db).GetDailyAsync(Learner, FirstDay.AddDays(10), default);
        Assert.Equal(new[] { 1, 2, 4, 5, 6 }, page.Vocabularies.Select(x => x.Id));
        Assert.Equal(new[] { "review", "related", "related", "new", "revision" }, page.Vocabularies.Select(x => x.ReasonKind));
        Assert.Equal(2, page.Grammars[0].Id);
        Assert.Equal("related", page.Grammars[0].ReasonKind);
        Assert.Equal("new", page.Grammars[1].ReasonKind);
    }

    [Fact]
    public async Task DailyCardsStayFixedAfterStudyAndChangeAtVietnamMidnight()
    {
        await using var db = CreateContext();
        db.Vocabularies.Add(Word(1, "駅"));
        await db.SaveChangesAsync();
        var now = new DateTimeOffset(FirstDay.AddHours(16).AddMinutes(59));
        var service = new LearningRecommendationService(db);
        var initial = await service.GetDailyAsync(Learner, now, default);
        Assert.Equal(1, Assert.Single(initial.Vocabularies).Id);
        Assert.Empty(initial.CompletedKeys);
        Assert.True(await service.CompleteContentAsync(Learner, "vocabulary", 1, now, default));
        db.Vocabularies.Add(Word(2, "月"));
        await db.SaveChangesAsync();
        var reload = await new LearningRecommendationService(db).GetDailyAsync(Learner, now, default);
        Assert.Equal(1, Assert.Single(reload.Vocabularies).Id);
        Assert.Contains("vocabulary-1", reload.CompletedKeys);
        var other = await service.GetDailyAsync("other", now, default);
        Assert.Empty(other.CompletedKeys);
        var tomorrow = await service.GetDailyAsync(Learner, now.AddMinutes(1), default);
        Assert.NotEqual(initial.Day, tomorrow.Day);
        Assert.Equal(2, Assert.Single(tomorrow.Vocabularies).Id);
        Assert.Empty(tomorrow.CompletedKeys);
        Assert.True(await service.IsContentStudiedAsync(Learner, "vocabulary", 1, null, false, now.AddDays(1), default));
        Assert.False(await service.IsContentStudiedAsync(Learner, "vocabulary", 1, null, true, now.AddDays(1), default));
        Assert.False(await service.IsContentStudiedAsync("other", "vocabulary", 1, null, false, now, default));
    }

    private static ScenarioLevelConfiguration Level(int id, Scenario scenario, string jlptLevel, string status = "Published") =>
        new() { Id = id, Scenario = scenario, Title = scenario.Title, JLPTLevel = jlptLevel, Status = status };

    private static RoleplaySession ScenarioPractice(int configurationId, bool passed, int days, string type = "Standard") =>
        new()
        {
            UserId = Learner,
            SessionType = type,
            Status = "Completed",
            ScenarioLevelConfigurationId = configurationId,
            Result = new RoleplayResult { UserId = Learner, PassStatus = passed, CompletedAt = FirstDay.AddDays(days) }
        };

    private static AppDbContext CreateContext() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static Vocabulary Word(int id, string text, bool active = true) =>
        new() { Id = id, Word = text, Meaning = $"meaning {id}", IsActive = active, JLPTLevel = "N5" };

    private static FlashcardQuizAttemptItem Quiz(int vocabId, int days, bool correct = false, bool skipped = false,
        string userId = Learner) => new()
    {
        VocabularyId = vocabId, UserId = userId, AnsweredAt = FirstDay.AddDays(days), IsCorrect = correct, IsSkipped = skipped
    };

    private static FlashcardReviewLog Review(int vocabId, int days, string rating, bool extraPractice = false) => new()
    {
        VocabularyId = vocabId, UserId = Learner, Rating = rating, ReviewedAt = FirstDay.AddDays(days),
        Session = new FlashcardStudySession { UserId = Learner, IsExtraPractice = extraPractice }
    };

    private static RoleplaySession Conversation(int resultId, string correction, string original, string type,
        string status = "Completed", string aspect = "Từ vựng", string source = "AI", string userId = Learner) =>
        new()
        {
            UserId = userId,
            SessionType = type,
            Status = status,
            Result = new RoleplayResult { Id = resultId, UserId = userId, CompletedAt = FirstDay.AddDays(1) },
            Messages =
            [
                new RoleplayMessage
                {
                    Sender = "User",
                    JapaneseText = $"{original}はどこですか。",
                    LinguisticFeedbackJson = JsonSerializer.Serialize(new LinguisticFeedbackDto
                    {
                        EvaluationSource = source,
                        Details = [new LinguisticDetailItemDto { Type = "error", Aspect = aspect, Comment = $"Dùng 「{correction}」." }],
                        NaturalAlternative = $"{correction}はどこですか。"
                    })
                }
            ]
        };
}
