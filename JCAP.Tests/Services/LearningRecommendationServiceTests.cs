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
    public async Task GoodOrCorrectQuizClearsPriorMistakesAndNewMistakesBringTheItemBack()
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
        Assert.Equal(new[] { 2, 7, 3 }, suggestions.Select(item => item.Id));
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
        Assert.Empty(reviewed.Grammars);
        Assert.Single(reviewed.Vocabularies);

        db.FlashcardReviewLogs.Add(new FlashcardReviewLog
        {
            GrammarId = 1, UserId = Learner, ReviewedAt = FirstDay.AddDays(3), Rating = FlashcardRating.Again, Session = session
        });
        await db.SaveChangesAsync();
        var reopened = Assert.Single((await service.GetRecommendationsAsync(Learner)).Grammars);
        Assert.Contains("Học lại", reopened.Reason);
        Assert.Null(reopened.ConversationResultId);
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
