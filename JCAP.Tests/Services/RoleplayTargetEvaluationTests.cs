using JCAP.DTOs.Roleplay;
using JCAP.DTOs.Scenario;
using JCAP.Models;
using JCAP.Services.Implementations;
using Xunit;

namespace JCAP.Tests.Services;

public class RoleplayTargetEvaluationTests
{
    private static RoleplayMessageDto UserMsg(int id, string ja, LinguisticFeedbackDto? feedback = null) => new()
    {
        Id = id,
        Sender = "User",
        JapaneseText = ja,
        LinguisticFeedback = feedback
    };

    [Fact]
    public void EvaluateTargetVocabularies_MatchesConjugatedVerbsAndAdjectives()
    {
        var targets = new List<TargetVocabularyDto>
        {
            new() { Id = 1, Word = "注文する", Reading = "ちゅうもんする", Meaning = "Gọi món" },
            new() { Id = 2, Word = "食べる", Reading = "たべる", Meaning = "Ăn" },
            new() { Id = 3, Word = "買う", Reading = "かう", Meaning = "Mua" },
            new() { Id = 4, Word = "高い", Reading = "たかい", Meaning = "Đắt / cao" },
            new() { Id = 5, Word = "静かな", Reading = "しずかな", Meaning = "Yên tĩnh" },
            new() { Id = 6, Word = "切符", Reading = "きっぷ", Meaning = "Vé" },
        };

        var messages = new List<RoleplayMessageDto>
        {
            UserMsg(1, "ラーメンを注文しました。"),
            UserMsg(2, "昨日、すしを食べました。おみやげを買いたいです。"),
            UserMsg(3, "ちょっと高かったですけど、店の中は静かでした。"),
        };

        var results = RoleplayResultService.EvaluateTargetVocabularies(targets, messages, []);

        Assert.Equal("UsedWell", results.Single(r => r.Id == 1).Status);
        Assert.Equal("UsedWell", results.Single(r => r.Id == 2).Status);
        Assert.Equal("UsedWell", results.Single(r => r.Id == 3).Status);
        Assert.Equal("UsedWell", results.Single(r => r.Id == 4).Status);
        Assert.Equal("UsedWell", results.Single(r => r.Id == 5).Status);
        Assert.Equal("NotAttempted", results.Single(r => r.Id == 6).Status);
    }

    [Fact]
    public void EvaluateTargetVocabularies_AutonomousCorrectTurnOverridesEarlierIssue()
    {
        var targets = new List<TargetVocabularyDto>
        {
            new() { Id = 1, Word = "予約する", Reading = "よやくする", Meaning = "Đặt trước" }
        };

        var messages = new List<RoleplayMessageDto>
        {
            UserMsg(1, "予約するお願いします。", new LinguisticFeedbackDto
            {
                Status = "Warning",
                Details = [new LinguisticDetailItemDto { Type = "warning", Aspect = "Từ vựng", Comment = "Cách dùng 予約する chưa tự nhiên." }]
            }),
            UserMsg(2, "明日、二人で予約しました。", new LinguisticFeedbackDto
            {
                Status = "Good",
                Details = []
            }),
        };

        var results = RoleplayResultService.EvaluateTargetVocabularies(targets, messages, []);
        Assert.Equal("UsedWell", results.Single().Status);
        Assert.Equal(90, results.Single().MasteryScore);
    }

    [Fact]
    public void EvaluateTargetVocabularies_DoesNotPenalizeForUnrelatedGrammarError()
    {
        var targets = new List<TargetVocabularyDto>
        {
            new() { Id = 1, Word = "駅", Reading = "えき", Meaning = "Nhà ga" }
        };

        var messages = new List<RoleplayMessageDto>
        {
            UserMsg(1, "新宿駅がどこですか。", new LinguisticFeedbackDto
            {
                Status = "Warning",
                Details = [new LinguisticDetailItemDto { Type = "warning", Aspect = "Trợ từ", Comment = "Nên dùng は thay cho が." }]
            })
        };

        var results = RoleplayResultService.EvaluateTargetVocabularies(targets, messages, []);
        Assert.Equal("UsedWell", results.Single().Status);
    }

    [Fact]
    public void EvaluateTargetVocabularies_HintLevel2MarksNeedsPractice()
    {
        var targets = new List<TargetVocabularyDto>
        {
            new() { Id = 1, Word = "案内", Reading = "あんない", Meaning = "Hướng dẫn" }
        };

        var messages = new List<RoleplayMessageDto>
        {
            UserMsg(1, "案内をお願いします。", new LinguisticFeedbackDto
            {
                Status = "Good",
                SpeechDelivery = new SpeechDeliveryMetricsDto { HintLevelUsed = 2, TurnAutonomyScore = 60 }
            })
        };

        var results = RoleplayResultService.EvaluateTargetVocabularies(targets, messages, []);
        Assert.Equal("NeedsPractice", results.Single().Status);
        Assert.Contains("gợi ý", results.Single().Reason);
    }

    [Fact]
    public void EvaluateTargetGrammars_DetectsEquivalentAndSplitPatterns()
    {
        var targets = new List<TargetGrammarDto>
        {
            new() { Id = 1, Pattern = "〜をください", Meaning = "Cho tôi..." },
            new() { Id = 2, Pattern = "〜から〜まで", Meaning = "Từ ... đến ..." },
            new() { Id = 3, Pattern = "〜てみる", Meaning = "Thử làm ..." },
            new() { Id = 4, Pattern = "〜てもいいですか", Meaning = "Có thể ... không?" },
            new() { Id = 5, Pattern = "〜たことがある", Meaning = "Đã từng ..." },
        };

        var messages = new List<RoleplayMessageDto>
        {
            UserMsg(1, "コーヒーをお願いします。"),
            UserMsg(2, "東京駅から新宿駅までどのくらいかかりますか。"),
            UserMsg(3, "このラーメンを食べてみました。"),
            UserMsg(4, "ここで写真を撮ってもよろしいですか。"),
        };

        var results = RoleplayResultService.EvaluateTargetGrammars(targets, messages, []);

        var g1 = results.Single(r => r.Id == 1);
        Assert.Equal("UsedEquivalent", g1.Status);
        Assert.Contains("お願いします", g1.MatchedExpression ?? string.Empty);

        var g2 = results.Single(r => r.Id == 2);
        Assert.Equal("UsedWell", g2.Status);

        var g3 = results.Single(r => r.Id == 3);
        Assert.Equal("UsedWell", g3.Status);

        var g4 = results.Single(r => r.Id == 4);
        Assert.Equal("UsedEquivalent", g4.Status);
        Assert.Contains("てもよろしいですか", g4.MatchedExpression ?? string.Empty);

        var g5 = results.Single(r => r.Id == 5);
        Assert.Equal("NotAttempted", g5.Status);
    }
}
