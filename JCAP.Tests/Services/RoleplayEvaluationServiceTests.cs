using JCAP.Services.Implementations;

namespace JCAP.Tests.Services;

public class RoleplayEvaluationServiceTests
{
    private readonly RoleplayEvaluationService _service = new();

    [Fact]
    public void Evaluate_AggregatesSuccessfulAiFeedbackAndMissionProgress()
    {
        var result = _service.Evaluate(
            [GoodFeedbackJson],
            completedMissionCount: 3,
            totalMissionCount: 3,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.Equal(90, result.GrammarScore);
        Assert.Equal(90, result.VocabularyScore);
        Assert.Equal(92, result.ImpressionScore);
        Assert.Equal(100, result.MissionProgressScore);
        Assert.Equal(95, result.OverallScore);
        Assert.True(result.AllMissionsCompleted);
        Assert.Equal(1, result.EvaluatedTurnCount);
        Assert.Contains("Điểm làm tốt", result.GeneralFeedbackText);
    }

    [Fact]
    public void Evaluate_CapsOverallScoreAndMarksIncompleteMissions()
    {
        var result = _service.Evaluate(
            [GoodFeedbackJson],
            completedMissionCount: 2,
            totalMissionCount: 3,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.Equal(90, result.GrammarScore);
        Assert.Equal(90, result.VocabularyScore);
        Assert.Equal(92, result.ImpressionScore);
        Assert.Equal(67, result.MissionProgressScore);
        Assert.Equal(82, result.OverallScore);
        Assert.False(result.AllMissionsCompleted);
        Assert.Contains("2/3", result.GeneralFeedbackText);
        Assert.Contains("Chưa đạt", result.GeneralFeedbackText);
    }

    [Fact]
    public void Evaluate_GivesZeroMissionContributionWhenNoMissionIsCompleted()
    {
        var result = _service.Evaluate(
            [GoodFeedbackJson],
            completedMissionCount: 0,
            totalMissionCount: 3,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.Equal(0, result.MissionProgressScore);
        Assert.Equal(55, result.OverallScore);
        Assert.False(result.AllMissionsCompleted);
    }

    [Fact]
    public void Evaluate_UsesAllTurnsAndLowersScoresForWarningsAndErrors()
    {
        var result = _service.Evaluate(
            [WarningAndErrorFeedbackJson, MixedFeedbackJson],
            completedMissionCount: 1,
            totalMissionCount: 2,
            isNaturallyConcluded: false);

        Assert.NotNull(result);
        Assert.Equal(78, result.GrammarScore);
        Assert.Equal(48, result.VocabularyScore);
        Assert.Equal(62, result.ImpressionScore);
        Assert.Equal(50, result.MissionProgressScore);
        Assert.Equal(66, result.OverallScore);
        Assert.Contains("Điểm cần cải thiện", result.GeneralFeedbackText);
        Assert.Contains("Cách diễn đạt tự nhiên hơn", result.GeneralFeedbackText);
    }

    [Fact]
    public void Evaluate_FallsBackToTurnStatusWhenCategoryDetailIsMissing()
    {
        var result = _service.Evaluate(
            [MissingCategoryFeedbackJson],
            completedMissionCount: 1,
            totalMissionCount: 1,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.Equal(65, result.GrammarScore);
        Assert.Equal(90, result.VocabularyScore);
        Assert.Equal(72, result.ImpressionScore);
        Assert.Equal(89, result.OverallScore);
    }

    [Fact]
    public void Evaluate_AwardsGoodScoreWhenCategoryEvidenceHasNoViolationsAndTurnStatusIsGood()
    {
        var result = _service.Evaluate(
            [GoodButMissingCategoryFeedbackJson],
            completedMissionCount: 1,
            totalMissionCount: 1,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.Equal(90, result.GrammarScore);
        Assert.Equal(90, result.VocabularyScore);
        Assert.Equal(92, result.ImpressionScore);
        Assert.Equal(95, result.OverallScore);
    }

    [Fact]
    public void Evaluate_IgnoresSimulatorMalformedAndMissingFeedback()
    {
        var result = _service.Evaluate(
            [SimulatorFeedbackJson, "{invalid-json", null, ""],
            completedMissionCount: 1,
            totalMissionCount: 1,
            isNaturallyConcluded: true);

        Assert.Null(result);
    }

    [Fact]
    public void Evaluate_CalculatesFluencyAndConfidenceFromDeliveryMetrics()
    {
        var feedbackWithSpeech = """
        {
          "evaluationSource": "AI",
          "status": "Good",
          "summary": "Rất chính xác",
          "details": [
            { "type": "success", "aspect": "Ngữ pháp", "comment": "Ngữ pháp chuẩn." },
            { "type": "success", "aspect": "Từ vựng", "comment": "Từ vựng tốt." },
            { "type": "success", "aspect": "Kính ngữ", "comment": "Kính ngữ chuẩn." }
          ],
          "speechDelivery": {
            "speakingDurationSeconds": 2.5,
            "responseLatencySeconds": 2.1,
            "speechConfidence": 0.94,
            "speechPace": 4.2,
            "turnFluencyScore": 95
          }
        }
        """;

        var result = _service.Evaluate(
            [feedbackWithSpeech],
            completedMissionCount: 1,
            totalMissionCount: 1,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.Equal(95, result.FluencyScore);
        Assert.Equal(94, result.SpeechConfidenceScore);
        Assert.Equal(2.1, result.AverageResponseLatencySeconds);
        Assert.Equal(4.2, result.AverageSpeechPace);
        Assert.Contains("Độ trôi chảy & Phát âm", result.GeneralFeedbackText);
        Assert.Contains("2.1s", result.GeneralFeedbackText);
    }

    [Fact]
    public void Evaluate_AdheresToAcademicWeighting40_30_20_10()
    {
        var result = _service.Evaluate(
            [GoodFeedbackJson],
            completedMissionCount: 3,
            totalMissionCount: 3,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.NotNull(result.ScoreBreakdown);
        // 40% mission completion
        Assert.Equal(40, result.ScoreBreakdown.MissionCompletionPoints);
        // 30% linguistic appropriateness
        Assert.Equal(27, result.ScoreBreakdown.LinguisticPoints);
        // 20% fluency & reflex
        Assert.Equal(18, result.ScoreBreakdown.FluencyReflexPoints);
        // 10% autonomy
        Assert.Equal(10, result.ScoreBreakdown.AutonomyPoints);
        // Overall: 40 + 27 + 18 + 10 = 95
        Assert.Equal(95, result.OverallScore);
    }

    [Fact]
    public void Evaluate_SurvivalPhraseWaivesAutonomyPenalty()
    {
        var survivalFeedbackJson = """
        {
          "evaluationSource": "AI",
          "status": "Good",
          "summary": "Phản xạ câu sinh tồn giao tiếp tự nhiên",
          "details": [
            { "type": "success", "aspect": "Câu sinh tồn", "comment": "Học viên sử dụng câu sinh tồn 'もう一度お願いします' chuẩn xác." },
            { "type": "info", "aspect": "Gợi ý", "comment": "Đã sử dụng gợi ý sinh tồn để duy trì cuộc thoại." }
          ]
        }
        """;

        var result = _service.Evaluate(
            [survivalFeedbackJson],
            completedMissionCount: 1,
            totalMissionCount: 1,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.NotNull(result.ScoreBreakdown);
        Assert.Equal(100, result.AutonomyScore);
        Assert.Equal(10, result.ScoreBreakdown.AutonomyPoints);
    }

    [Fact]
    public void Evaluate_CalibratesMoraPaceToAcademicStandard()
    {
        // Learner pace around 4.5 mora/s is within the ideal 3.0 - 5.0 range
        var calibratedFeedback = """
        {
          "evaluationSource": "AI",
          "status": "Good",
          "summary": "Tốc độ phát âm chuẩn",
          "speechDelivery": {
            "speakingDurationSeconds": 2.0,
            "responseLatencySeconds": 1.5,
            "speechConfidence": 0.95,
            "speechPace": 4.5,
            "turnFluencyScore": 96
          }
        }
        """;

        var result = _service.Evaluate(
            [calibratedFeedback],
            completedMissionCount: 1,
            totalMissionCount: 1,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.Equal(4.5, result.AverageSpeechPace);
        Assert.Equal(1.5, result.AverageResponseLatencySeconds);
        Assert.True(result.FluencyScore >= 90);
        Assert.Contains("4.5 âm/giây", result.GeneralFeedbackText);
        Assert.Contains("nhịp độ vừa phải", result.GeneralFeedbackText);
    }

    [Fact]
    public void Evaluate_WhenWhisperOfflineWithAudioUrlOnly_ExemptsOralMetricsAndNormalizesOver80Percent()
    {
        var whisperOfflineFeedback = """
        {
          "evaluationSource": "AI",
          "status": "Good",
          "summary": "Câu trả lời rất tự nhiên",
          "details": [
            { "type": "success", "aspect": "Ngữ pháp", "comment": "Chính xác." },
            { "type": "success", "aspect": "Từ vựng", "comment": "Phù hợp." },
            { "type": "success", "aspect": "Ngữ cảnh", "comment": "Tự nhiên." }
          ],
          "speechDelivery": {
            "audioUrl": "/uploads/audio-whisper-offline.webm",
            "isTextInput": false,
            "speechConfidence": null,
            "turnAutonomyScore": 100
          }
        }
        """;

        var result = _service.Evaluate(
            [whisperOfflineFeedback],
            completedMissionCount: 1,
            totalMissionCount: 1,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.NotNull(result.ScoreBreakdown);
        // Buổi không có giọng nói: Trôi chảy không tính, ba phần còn lại ghi theo trọng số đã tính lại
        // và cộng lại đúng bằng điểm tổng.
        Assert.True(result.ScoreBreakdown!.IsVoiceExempt);
        Assert.Contains(result.ScoreBreakdown.Adjustments, a => a.Category == "Độ trôi chảy & Phản xạ (không tính)" && a.DeltaPoints == 0);
        Assert.Contains(result.ScoreBreakdown.Adjustments, a => a.Category == "Nhiệm vụ kịch bản (50%)");
        Assert.DoesNotContain(result.ScoreBreakdown.Adjustments, a => a.Category.Contains("(20%)") || a.Category.Contains("(40%)"));
        Assert.Equal(result.OverallScore, result.ScoreBreakdown.Adjustments.Sum(a => a.DeltaPoints));
        Assert.Equal(0, result.FluencyScore);
        Assert.Equal(0, result.PronunciationScore);
        Assert.Equal(0, result.SpeechConfidenceScore);
        Assert.Equal(100, result.AutonomyScore);
        Assert.True(result.OverallScore >= 95, $"Expected normalized score >= 95 over 80% pillars, got {result.OverallScore}");
    }

    [Fact]
    public void BuildEarlyTerminationResult_ReturnsHonestZeroEvaluatedTurnScore()
    {
        var result = _service.BuildEarlyTerminationResult(
            completedMissionCount: 1,
            totalMissionCount: 3,
            isNaturallyConcluded: false);

        Assert.NotNull(result);
        Assert.Equal(0, result.EvaluatedTurnCount);
        Assert.True(result.OverallScore <= 40, $"Expected OverallScore <= 40, got {result.OverallScore}");
        Assert.False(result.AllMissionsCompleted);
        Assert.NotNull(result.ScoreBreakdown);
        Assert.Contains(result.ScoreBreakdown!.Adjustments, a => a.Category.Contains("Kết thúc sớm"));
    }

    [Fact]
    public void Evaluate_ExcludesAcousticConfidenceGuardFromLinguisticScoring()
    {
        var acousticGuardJson = """
        {
          "evaluationSource": "AcousticConfidenceGuard",
          "status": "Warning",
          "summary": "Âm thanh chưa rõ • Vui lòng nói lại",
          "details": [
            { "type": "warning", "aspect": "Độ rõ âm học (STT Confidence)", "comment": "Âm thanh có độ rõ thấp." }
          ],
          "speechDelivery": {
            "speechConfidence": 0.45,
            "isTextInput": false
          }
        }
        """;

        var result = _service.Evaluate(
            [GoodFeedbackJson, acousticGuardJson],
            completedMissionCount: 1,
            totalMissionCount: 1,
            isNaturallyConcluded: true);

        Assert.NotNull(result);
        Assert.Equal(1, result!.EvaluatedTurnCount);
        Assert.Equal(90, result.GrammarScore);
        Assert.Equal(90, result.VocabularyScore);

        var guardOnlyResult = _service.Evaluate(
            [acousticGuardJson],
            completedMissionCount: 1,
            totalMissionCount: 1,
            isNaturallyConcluded: true);

        Assert.Null(guardOnlyResult);
    }

    private const string GoodFeedbackJson = """
    {
      "evaluationSource": "AI",
      "status": "Good",
      "summary": "Rất tốt",
      "details": [
        { "type": "success", "aspect": "Ngữ pháp", "comment": "Cấu trúc câu chính xác." },
        { "type": "success", "aspect": "Từ vựng", "comment": "Dùng từ phù hợp." },
        { "type": "success", "aspect": "Ngữ cảnh", "comment": "Phản hồi đúng tình huống." }
      ]
    }
    """;

    private const string WarningAndErrorFeedbackJson = """
    {
      "evaluationSource": "AI",
      "status": "Warning",
      "summary": "Cần điều chỉnh",
      "details": [
        { "type": "warning", "aspect": "Trợ từ", "comment": "Cần sửa trợ từ は thành が." },
        { "type": "error", "aspect": "Từ vựng", "comment": "Từ được chọn chưa đúng nghĩa." },
        { "type": "success", "aspect": "Ngữ cảnh", "comment": "Câu trả lời đúng ngữ cảnh." }
      ],
      "naturalAlternative": "ラーメンをお願いします。"
    }
    """;

    private const string MixedFeedbackJson = """
    {
      "evaluationSource": "AI",
      "status": "Good",
      "summary": "Khá tốt",
      "details": [
        { "type": "success", "aspect": "Cấu trúc", "comment": "Cấu trúc dễ hiểu." },
        { "type": "warning", "aspect": "Dùng từ", "comment": "Có thể chọn từ tự nhiên hơn." },
        { "type": "warning", "aspect": "Lịch sự", "comment": "Nên dùng thể lịch sự hơn." }
      ]
    }
    """;

    private const string MissingCategoryFeedbackJson = """
    {
      "evaluationSource": "AI",
      "status": "Warning",
      "summary": "Khá tốt",
      "details": [
        { "type": "success", "aspect": "Từ vựng", "comment": "Dùng từ phù hợp." }
      ]
    }
    """;

    private const string GoodButMissingCategoryFeedbackJson = """
    {
      "evaluationSource": "AI",
      "status": "Good",
      "summary": "Rất tốt",
      "details": [
        { "type": "success", "aspect": "Từ vựng", "comment": "Dùng từ phù hợp." }
      ]
    }
    """;

    private const string SimulatorFeedbackJson = """
    {
      "evaluationSource": "Simulator",
      "status": "Good",
      "summary": "Phản xạ tự nhiên • Đúng ngữ cảnh",
      "details": [
        { "type": "success", "aspect": "Ngữ cảnh", "comment": "Câu trả lời phù hợp." }
      ]
    }
    """;
}
