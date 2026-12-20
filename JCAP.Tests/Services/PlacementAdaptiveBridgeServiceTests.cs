using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using JCAP.Data;
using JCAP.DTOs.PlacementTest;
using JCAP.Models;
using JCAP.Services.Implementations;
using JCAP.Services.Interfaces;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace JCAP.Tests.Services;

public class PlacementAdaptiveBridgeServiceTests
{
    private static AppDbContext CreateInMemoryContext() =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"PlacementAdaptiveBridge_{Guid.NewGuid()}")
            .Options);

    private static IConfiguration CreateConfig(
        bool enableSeeding = true,
        bool allowReseedWhenNoStandard = true) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["PlacementTest:EnableAdaptiveColdStartSeeding"] = enableSeeding ? "true" : "false",
                ["PlacementTest:AllowReseedWhenNoStandardSessions"] = allowReseedWhenNoStandard ? "true" : "false"
            })
            .Build();

    private static PlacementTestCompleteResponseDto CreateCompletedResult(
        int sessionId,
        string level = "N4",
        string confidence = "High",
        int overall = 78,
        int task = 80,
        int grammar = 76,
        int vocab = 75,
        int pragmatics = 82) =>
        new()
        {
            SessionId = sessionId,
            PlacementTestStatus = "Completed",
            InitialEstimatedLevel = level,
            InitialConfidenceTier = confidence,
            OverallScore = overall,
            TaskFulfillmentScore = task,
            GrammarAccuracyScore = grammar,
            VocabularyRangeScore = vocab,
            PragmaticsScore = pragmatics
        };

    private static PlacementAssessmentState CreateState(
        IEnumerable<string>? errorCodes = null,
        int scaffoldingStep = 0,
        double? voiceLatencySeconds = null) =>
        new()
        {
            CurrentEvent = "CONCLUDED",
            TerminationReason = "CompletedNormally",
            ValidEvidenceTurnCount = 4,
            TurnEvidences =
            [
                new PlacementTurnEvidence
                {
                    TurnIndex = 1,
                    EventCode = "EVT-01",
                    InputClassification = "Valid",
                    DemonstratedBand = "N4",
                    ScaffoldingStepUsed = scaffoldingStep,
                    DetectedRuleErrorCodes = errorCodes?.ToList() ?? [],
                    SpeechDeliveryReference = voiceLatencySeconds.HasValue
                        ? new SpeechDeliveryReferenceDto { ResponseLatencySeconds = voiceLatencySeconds.Value, SpeakingDurationSeconds = 3.2 }
                        : null
                }
            ]
        };

    private static void SeedCatalogScenarios(AppDbContext db)
    {
        var sN5 = new Scenario { Id = 1, Title = "Mua đồ tại Konbini", Description = "Cơ bản N5", IsActive = true };
        sN5.LevelConfigurations.Add(new ScenarioLevelConfiguration { Id = 11, ScenarioId = 1, JLPTLevel = "N5", Status = "Published" });

        var sN4 = new Scenario { Id = 2, Title = "Hỏi đường đi tàu điện", Description = "Trợ từ địa điểm N4", IsActive = true };
        sN4.LevelConfigurations.Add(new ScenarioLevelConfiguration { Id = 12, ScenarioId = 2, JLPTLevel = "N4", Status = "Published" });

        var sN3 = new Scenario { Id = 3, Title = "Thương lượng đặt phòng khách sạn", Description = "Kính ngữ dịch vụ N3", IsActive = true };
        sN3.LevelConfigurations.Add(new ScenarioLevelConfiguration { Id = 13, ScenarioId = 3, JLPTLevel = "N3", Status = "Published" });

        db.Scenarios.AddRange(sN5, sN4, sN3);
        db.ShadowingDialogues.AddRange(
            new ShadowingDialogue { Id = 201, Title = "Chào hỏi Konbini", JLPTLevel = "N5", IsActive = true },
            new ShadowingDialogue { Id = 202, Title = "Đổi lịch hẹn công việc", JLPTLevel = "N3", IsActive = true });
        db.SaveChanges();
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_N3Result_FeedsAdaptiveContextWithoutColdStartToN5()
    {
        using var db = CreateInMemoryContext();
        SeedCatalogScenarios(db);

        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);
        var result = CreateCompletedResult(sessionId: 10, level: "N3", overall: 90, task: 92, grammar: 88, pragmatics: 91);

        var outcome = await bridge.SeedColdStartFromPlacementAsync("user-n3", 10, result, CreateState());

        Assert.True(outcome.Applied);
        Assert.Equal("SeededInitial", outcome.Reason);
        Assert.Equal("N3", outcome.EstimatedAdaptiveJlptLevel);

        var adaptiveService = new AdaptiveProfileService(db);
        var ctx = await adaptiveService.GetAdaptiveContextAsync("user-n3");

        Assert.Equal("N3", ctx.EstimatedJlptLevel);
        Assert.Equal("N3", ctx.RecommendedDifficulty);
        Assert.Equal(0, ctx.TotalCompletedSessions);
        Assert.Contains(ctx.RecommendedScenarios, s => s.RecommendedLevel == "N3");
    }

    [Theory]
    [InlineData("N3", 90, "N3", "N3 (Vững)")]
    [InlineData("N4-N3", 76, "N4", "N4 (Vững)")]
    [InlineData("N4", 80, "N4", "N4 (Vững)")]
    [InlineData("N4", 66, "N4", "N4 (Cơ bản)")]
    [InlineData("N5-N4", 60, "N5", "N5 (Vững)")]
    [InlineData("N5", 50, "N5", "N5 (Cơ bản)")]
    public async Task SeedColdStartFromPlacementAsync_AllFiveEstimatedLevels_AlignWithDynamicJlptDerivation(
        string placementLevel,
        int overallScore,
        string expectedAdaptiveLevel,
        string expectedAdaptiveLabel)
    {
        using var db = CreateInMemoryContext();
        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);
        var result = CreateCompletedResult(sessionId: 20, level: placementLevel, overall: overallScore);

        var outcome = await bridge.SeedColdStartFromPlacementAsync($"user-{placementLevel}", 20, result, CreateState());

        Assert.True(outcome.Applied);
        Assert.Equal(expectedAdaptiveLevel, outcome.EstimatedAdaptiveJlptLevel);
        Assert.Equal(expectedAdaptiveLabel, outcome.EstimatedAdaptiveJlptLabel);
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_ErrorCodes_SeedHotWeaknessesNotChronicWeaknesses()
    {
        using var db = CreateInMemoryContext();
        SeedCatalogScenarios(db);

        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);
        var state = CreateState(errorCodes: new[] { "E02_PLACE_DE_NI", "E11_BARE_NOUN_ORDER" });

        var outcome = await bridge.SeedColdStartFromPlacementAsync("user-err", 30, CreateCompletedResult(30, "N4", overall: 70), state);

        Assert.True(outcome.Applied);
        Assert.Equal(2, outcome.SeededSkillMasteryCount);

        var masteries = await db.LearnerSkillMasteries.Where(m => m.UserId == "user-err").ToListAsync();
        Assert.Equal(2, masteries.Count);
        Assert.All(masteries, m =>
        {
            Assert.Equal(1, m.Lapses);
            Assert.Equal(1, m.Repetitions);
            Assert.Equal(1.2, m.Stability);
            Assert.Equal(5.5, m.Difficulty);
        });

        var adaptiveService = new AdaptiveProfileService(db);
        var ctx = await adaptiveService.GetAdaptiveContextAsync("user-err");

        Assert.NotEmpty(ctx.HotWeaknesses);
        Assert.Empty(ctx.ChronicWeaknesses);
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_MasterSwitchDisabled_LeavesDatabaseUntouched()
    {
        using var db = CreateInMemoryContext();
        var bridge = new PlacementAdaptiveBridgeService(
            db,
            CreateConfig(enableSeeding: false, allowReseedWhenNoStandard: true),
            NullLogger<PlacementAdaptiveBridgeService>.Instance);

        var outcome = await bridge.SeedColdStartFromPlacementAsync(
            "user-off",
            40,
            CreateCompletedResult(40, "N3", overall: 90),
            CreateState(errorCodes: new[] { "E02" }));

        Assert.False(outcome.Applied);
        Assert.Equal("DisabledByConfig", outcome.Reason);
        Assert.Empty(db.LearnerIntelligenceProfiles);
        Assert.Empty(db.LearnerSkillMasteries);
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_UserAlreadyCompletedStandardSession_DoesNotOverwriteAdaptiveData()
    {
        using var db = CreateInMemoryContext();
        SeedCatalogScenarios(db);

        var standardSession = new RoleplaySession
        {
            Id = 501,
            UserId = "user-skipped-first",
            ScenarioLevelConfigurationId = 11,
            SessionType = "Standard",
            Status = "Completed",
            CreatedAt = DateTime.UtcNow.AddDays(-1),
            CompletedAt = DateTime.UtcNow.AddDays(-1)
        };
        db.RoleplaySessions.Add(standardSession);

        db.LearnerIntelligenceProfiles.Add(new LearnerIntelligenceProfile
        {
            UserId = "user-skipped-first",
            ThetaEstimate = -0.35,
            CommunicativeProficiencyIndex = 58.0,
            ParticleAccuracyRate = 61.0,
            KeigoCommandScore = 59.0,
            InferredTraitsJson = JsonSerializer.Serialize(new { lastEvaluatedSessionId = 501 })
        });
        await db.SaveChangesAsync();

        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);
        var outcome = await bridge.SeedColdStartFromPlacementAsync(
            "user-skipped-first",
            601,
            CreateCompletedResult(601, "N3", overall: 94),
            CreateState(errorCodes: new[] { "E08" }));

        Assert.False(outcome.Applied);
        Assert.Equal("HasStandardSessions", outcome.Reason);

        var profile = await db.LearnerIntelligenceProfiles.SingleAsync(p => p.UserId == "user-skipped-first");
        Assert.Equal(-0.35, profile.ThetaEstimate);
        Assert.Equal(58.0, profile.CommunicativeProficiencyIndex);
        Assert.Empty(db.LearnerSkillMasteries.Where(m => m.UserId == "user-skipped-first"));
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_InsufficientEvidence_DoesNotSeed()
    {
        using var db = CreateInMemoryContext();
        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);

        var insufficient = CreateCompletedResult(70, "Chưa xác định", confidence: "Low", overall: 0);
        insufficient.PlacementTestStatus = "InsufficientEvidence";

        var outcome = await bridge.SeedColdStartFromPlacementAsync("user-insuff", 70, insufficient, CreateState());

        Assert.False(outcome.Applied);
        Assert.Equal("PlacementNotCompleted", outcome.Reason);
        Assert.Empty(db.LearnerIntelligenceProfiles);
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_SameSessionCalledTwice_IsIdempotentAndDoesNotInflateLapses()
    {
        using var db = CreateInMemoryContext();
        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);
        var state = CreateState(errorCodes: new[] { "E02" });
        var result = CreateCompletedResult(80, "N4", overall: 74);

        var first = await bridge.SeedColdStartFromPlacementAsync("user-idem", 80, result, state);
        var second = await bridge.SeedColdStartFromPlacementAsync("user-idem", 80, result, state);

        Assert.True(first.Applied);
        Assert.False(second.Applied);
        Assert.Equal("AlreadySeededSameSession", second.Reason);

        var mastery = await db.LearnerSkillMasteries.SingleAsync(m => m.UserId == "user-idem");
        Assert.Equal(1, mastery.Lapses);
        Assert.Equal(1, mastery.Repetitions);
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_ReseedSwitchOnAndNoStandardSessions_UpdatesProfileAndCleansStaleSeededSkills()
    {
        using var db = CreateInMemoryContext();
        var bridge = new PlacementAdaptiveBridgeService(
            db,
            CreateConfig(enableSeeding: true, allowReseedWhenNoStandard: true),
            NullLogger<PlacementAdaptiveBridgeService>.Instance);

        var attempt1 = await bridge.SeedColdStartFromPlacementAsync(
            "user-reseed",
            91,
            CreateCompletedResult(91, "N5", overall: 52, grammar: 50, pragmatics: 55),
            CreateState(errorCodes: new[] { "E02_PLACE_DE_NI" }));

        var attempt2 = await bridge.SeedColdStartFromPlacementAsync(
            "user-reseed",
            92,
            CreateCompletedResult(92, "N3", overall: 88, grammar: 89, pragmatics: 90),
            CreateState(errorCodes: new[] { "E08_SONKEIGO_SELF" }));

        Assert.True(attempt1.Applied);
        Assert.Equal("SeededInitial", attempt1.Reason);
        Assert.True(attempt2.Applied);
        Assert.Equal("ReseededForTesting", attempt2.Reason);
        Assert.Equal("N3", attempt2.EstimatedAdaptiveJlptLevel);

        var profile = await db.LearnerIntelligenceProfiles.SingleAsync(p => p.UserId == "user-reseed");
        Assert.Equal(88.0, profile.CommunicativeProficiencyIndex);

        var masteries = await db.LearnerSkillMasteries.Where(m => m.UserId == "user-reseed").ToListAsync();
        Assert.Single(masteries);
        Assert.Equal("E08_SONKEIGO_SELF", masteries[0].SkillCode);
        Assert.Equal(1, masteries[0].Lapses);
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_ReseedSwitchOff_LocksAfterFirstCompletedPlacement()
    {
        using var db = CreateInMemoryContext();
        var bridge = new PlacementAdaptiveBridgeService(
            db,
            CreateConfig(enableSeeding: true, allowReseedWhenNoStandard: false),
            NullLogger<PlacementAdaptiveBridgeService>.Instance);

        var attempt1 = await bridge.SeedColdStartFromPlacementAsync(
            "user-locked",
            101,
            CreateCompletedResult(101, "N5", overall: 54),
            CreateState(errorCodes: new[] { "E02" }));

        var attempt2 = await bridge.SeedColdStartFromPlacementAsync(
            "user-locked",
            102,
            CreateCompletedResult(102, "N3", overall: 92),
            CreateState(errorCodes: new[] { "E08" }));

        Assert.True(attempt1.Applied);
        Assert.False(attempt2.Applied);
        Assert.Equal("AlreadySeededLocked", attempt2.Reason);

        var profile = await db.LearnerIntelligenceProfiles.SingleAsync(p => p.UserId == "user-locked");
        Assert.Equal(54.0, profile.CommunicativeProficiencyIndex);

        var mastery = await db.LearnerSkillMasteries.SingleAsync(m => m.UserId == "user-locked");
        Assert.Equal("E02_PLACE_DE_NI", mastery.SkillCode);
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_PreExistingEmptyDefaultProfile_UpdatesInPlaceWithoutDuplicate()
    {
        using var db = CreateInMemoryContext();
        db.LearnerIntelligenceProfiles.Add(new LearnerIntelligenceProfile
        {
            UserId = "user-empty-default",
            ThetaEstimate = 0.0,
            CommunicativeProficiencyIndex = 50.0,
            InferredTraitsJson = "{}"
        });
        await db.SaveChangesAsync();

        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);
        var outcome = await bridge.SeedColdStartFromPlacementAsync(
            "user-empty-default",
            110,
            CreateCompletedResult(110, "N4", overall: 74),
            CreateState());

        Assert.True(outcome.Applied);
        Assert.Equal("SeededInitial", outcome.Reason);

        var profiles = await db.LearnerIntelligenceProfiles.Where(p => p.UserId == "user-empty-default").ToListAsync();
        Assert.Single(profiles);
        Assert.Equal(74.0, profiles[0].CommunicativeProficiencyIndex);
        Assert.True(profiles[0].ThetaEstimate > 0.0);
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_LeavesUnmeasuredBehavioralAxesAtNeutralDefaultsAndFlagsThem()
    {
        using var db = CreateInMemoryContext();
        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);

        var n3ResultText = CreateCompletedResult(120, "N3", overall: 86, task: 90, grammar: 88, pragmatics: 91);
        var n3ResultVoice = CreateCompletedResult(121, "N3", overall: 86, task: 90, grammar: 88, pragmatics: 91);

        await bridge.SeedColdStartFromPlacementAsync(
            "user-text",
            120,
            n3ResultText,
            CreateState(scaffoldingStep: 2, voiceLatencySeconds: null));

        await bridge.SeedColdStartFromPlacementAsync(
            "user-voice",
            121,
            n3ResultVoice,
            CreateState(scaffoldingStep: 1, voiceLatencySeconds: 2.5));

        foreach (var userId in new[] { "user-text", "user-voice" })
        {
            var profile = await db.LearnerIntelligenceProfiles.SingleAsync(p => p.UserId == userId);

            // 2 trục ngôn ngữ đo trực tiếp từ Placement Test
            Assert.Equal(88.0, profile.ParticleAccuracyRate);
            Assert.Equal(91.0, profile.KeigoCommandScore);

            // 4 trục hành vi luyện nói không đo tương đương trong Placement -> giữ mặc định trung tính
            Assert.Equal(50.0, profile.CommunicativeConfidenceScore);
            Assert.Equal(50.0, profile.SpeakingReflexIndex);
            Assert.Equal(3.5, profile.AverageMoraRate);
            Assert.Equal(20.0, profile.HintDependencyRate);

            using var doc = JsonDocument.Parse(profile.InferredTraitsJson);
            var root = doc.RootElement;
            Assert.Equal("PlacementTest", root.GetProperty("seededFrom").GetString());
            Assert.True(root.GetProperty("voiceMetricsUnobserved").GetBoolean());
            Assert.True(root.GetProperty("reflexMetricsUnobserved").GetBoolean());
            Assert.True(root.GetProperty("autonomyMetricsUnobserved").GetBoolean());

            var unobservedAxes = root.GetProperty("unobservedAxes")
                .EnumerateArray()
                .Select(x => x.GetString())
                .ToList();
            Assert.Contains("reflex", unobservedAxes);
            Assert.Contains("mora", unobservedAxes);
            Assert.Contains("confidence", unobservedAxes);
            Assert.Contains("autonomy", unobservedAxes);
        }
    }

    [Fact]
    public async Task PlacementTestService_CompleteSessionAsync_InvokesBridgeAndSurvivesBridgeFailure()
    {
        using var db = CreateInMemoryContext();
        var user = new ApplicationUser
        {
            Id = "user-svc-wire",
            UserName = "wire@jcap.test",
            Email = "wire@jcap.test",
            Role = "Learner",
            PlacementTestStatus = "InProgress",
            IsActive = true
        };
        db.Users.Add(user);

        var concludedState = new PlacementAssessmentState
        {
            CurrentEvent = "CONCLUDED",
            TerminationReason = "CompletedNormally",
            ValidEvidenceTurnCount = 4,
            TurnEvidences =
            [
                new PlacementTurnEvidence { TurnIndex = 1, EventCode = "EVT-01", InputClassification = "Valid", DemonstratedBand = "N4", TaskFulfillmentScore = 80, GrammarAccuracyScore = 78, VocabularyRangeScore = 76, PragmaticsScore = 80 },
                new PlacementTurnEvidence { TurnIndex = 2, EventCode = "EVT-02", InputClassification = "Valid", DemonstratedBand = "N4", TaskFulfillmentScore = 80, GrammarAccuracyScore = 78, VocabularyRangeScore = 76, PragmaticsScore = 80 },
                new PlacementTurnEvidence { TurnIndex = 3, EventCode = "EVT-03", InputClassification = "Valid", DemonstratedBand = "N4", TaskFulfillmentScore = 80, GrammarAccuracyScore = 78, VocabularyRangeScore = 76, PragmaticsScore = 80 },
                new PlacementTurnEvidence { TurnIndex = 4, EventCode = "EVT-04", InputClassification = "Valid", DemonstratedBand = "N4", TaskFulfillmentScore = 80, GrammarAccuracyScore = 78, VocabularyRangeScore = 76, PragmaticsScore = 80 }
            ],
            EventSummaries =
            [
                new PlacementEventEvidenceSummary { EventCode = "EVT-01", OutcomeStatus = "Fulfilled", HighestDemonstratedBand = "N4" },
                new PlacementEventEvidenceSummary { EventCode = "EVT-02", OutcomeStatus = "Fulfilled", HighestDemonstratedBand = "N4" },
                new PlacementEventEvidenceSummary { EventCode = "EVT-03", OutcomeStatus = "Fulfilled", HighestDemonstratedBand = "N4" }
            ]
        };

        db.RoleplaySessions.Add(new RoleplaySession
        {
            Id = 900,
            UserId = "user-svc-wire",
            SessionType = "PlacementTest",
            Status = "Active",
            AssessmentStateJson = JsonSerializer.Serialize(concludedState),
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync();

        var throwingBridge = new Mock<IPlacementAdaptiveBridgeService>();
        throwingBridge
            .Setup(b => b.SeedColdStartFromPlacementAsync(
                "user-svc-wire",
                900,
                It.IsAny<PlacementTestCompleteResponseDto>(),
                It.IsAny<PlacementAssessmentState?>(),
                It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("Simulated bridge failure"));

        var engine = new PlacementAssessmentEngine(
            new Mock<IAiClient>().Object,
            new VietnameseLearnerErrorDetector(),
            NullLogger<PlacementAssessmentEngine>.Instance);

        var service = new PlacementTestService(
            db,
            engine,
            NullLogger<PlacementTestService>.Instance,
            voiceVoxService: null,
            configuration: CreateConfig(),
            adaptiveBridge: throwingBridge.Object);

        var response = await service.CompleteSessionAsync("user-svc-wire", 900);

        Assert.True(response.Success);
        Assert.NotNull(response.Data);
        Assert.Equal("Completed", response.Data!.PlacementTestStatus);
        Assert.Equal("N4", response.Data.InitialEstimatedLevel);
        throwingBridge.Verify(b => b.SeedColdStartFromPlacementAsync(
            "user-svc-wire",
            900,
            It.IsAny<PlacementTestCompleteResponseDto>(),
            It.IsAny<PlacementAssessmentState?>(),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    private static RoleplaySessionService CreateRoleplaySessionServiceForProfileTests(AppDbContext db)
    {
        var store = new Mock<IUserStore<ApplicationUser>>();
        var userManager = new Mock<UserManager<ApplicationUser>>(
            store.Object, null!, null!, null!, null!, null!, null!, null!, null!);
        var errorDetector = new VietnameseLearnerErrorDetector();
        var telemetryEvaluator = new TelemetryEvaluatorService(db, errorDetector);

        return new RoleplaySessionService(
            db,
            userManager.Object,
            new Mock<IAiRoleplayService>().Object,
            NullLogger<RoleplaySessionService>.Instance,
            errorDetector,
            telemetryEvaluator,
            new Mock<IPersonaMemoryService>().Object);
    }

    [Fact]
    public void ComputeAlignedProficiency_WithAndWithoutUnobservedAxes_PreservesLegacyAndComputesSubset()
    {
        var profile = new LearnerIntelligenceProfile
        {
            UserId = "u-prof-1",
            SpeakingReflexIndex = 50.0,
            KeigoCommandScore = 86.0,
            ParticleAccuracyRate = 90.0,
            CommunicativeConfidenceScore = 86.0,
            HintDependencyRate = 20.0, // autonomy = 80.0
            AverageMoraRate = 4.2      // moraNorm = 70.0
        };

        // 3 trục đo từ Placement: (86 + 90 + 86) / 3 = 87.3
        double subsetAvg = TelemetryEvaluatorService.ComputeAlignedProficiency(
            profile,
            hasVoiceData: false,
            unobservedAxes: new[] { "reflex", "mora", "autonomy" });
        Assert.Equal(87.3, subsetAvg);

        // Hành vi cũ không truyền unobservedAxes & chưa có voice -> chia 5: (50 + 86 + 90 + 86 + 80) / 5 = 78.4
        double legacyNoVoice = TelemetryEvaluatorService.ComputeAlignedProficiency(profile, hasVoiceData: false);
        Assert.Equal(78.4, legacyNoVoice);

        // Hành vi cũ có voice -> chia 6: (50 + 86 + 90 + 86 + 80 + 70) / 6 = 77.0
        double legacyWithVoice = TelemetryEvaluatorService.ComputeAlignedProficiency(profile, hasVoiceData: true);
        Assert.Equal(77.0, legacyWithVoice);
    }

    [Fact]
    public async Task GetIntelligenceProfileAsync_SeededFromPlacementZeroSessions_ExposesMetadataAndSkipsUnobservedInsights()
    {
        using var db = CreateInMemoryContext();
        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);

        await bridge.SeedColdStartFromPlacementAsync(
            "user-profile-n4",
            114,
            CreateCompletedResult(114, "N4", overall: 79, task: 82, grammar: 90, pragmatics: 86),
            CreateState());

        var sessionService = CreateRoleplaySessionServiceForProfileTests(db);
        var res = await sessionService.GetIntelligenceProfileAsync("user-profile-n4");

        Assert.True(res.Success);
        Assert.NotNull(res.Data);
        Assert.Equal("PlacementTest", res.Data!.SeededFrom);
        Assert.Equal("N4", res.Data.EstimatedJlptLevel);
        Assert.Equal(0, res.Data.TotalSessionsCompleted);
        Assert.Contains("reflex", res.Data.UnobservedAxes);
        Assert.Contains("mora", res.Data.UnobservedAxes);
        Assert.Contains("autonomy", res.Data.UnobservedAxes);

        Assert.DoesNotContain(res.Data.TargetFocusAreas, f => f.Contains("phản xạ", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(res.Data.Strengths, s => s.Contains("Tự chủ", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(res.Data.Strengths, s => s.Contains("Nhịp điệu", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task GetIntelligenceProfileAsync_LegacyPlacementOriginWithoutSeededFromField_StillResolvesPlacementTest()
    {
        using var db = CreateInMemoryContext();
        db.LearnerIntelligenceProfiles.Add(new LearnerIntelligenceProfile
        {
            UserId = "user-legacy-seed",
            ThetaEstimate = 0.7,
            CommunicativeProficiencyIndex = 79.0,
            ParticleAccuracyRate = 90.0,
            KeigoCommandScore = 86.0,
            CommunicativeConfidenceScore = 86.0,
            SpeakingReflexIndex = 50.0,
            AverageMoraRate = 3.5,
            HintDependencyRate = 15.0,
            InferredTraitsJson = JsonSerializer.Serialize(new
            {
                profileOrigin = "placement_seed",
                placementSeedSessionId = 114
            })
        });
        await db.SaveChangesAsync();

        var sessionService = CreateRoleplaySessionServiceForProfileTests(db);
        var res = await sessionService.GetIntelligenceProfileAsync("user-legacy-seed");

        Assert.True(res.Success);
        Assert.NotNull(res.Data);
        Assert.Equal("PlacementTest", res.Data!.SeededFrom);
        Assert.Contains("reflex", res.Data.UnobservedAxes);
        Assert.Contains("mora", res.Data.UnobservedAxes);
        Assert.Contains("autonomy", res.Data.UnobservedAxes);
    }

    [Fact]
    public async Task GetIntelligenceProfileAsync_AfterCompletingFirstStandardSession_ClearsSeededFromAndUnlocksAxes()
    {
        using var db = CreateInMemoryContext();
        SeedCatalogScenarios(db);

        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);
        await bridge.SeedColdStartFromPlacementAsync(
            "user-graduated",
            115,
            CreateCompletedResult(115, "N4", overall: 78, task: 80, grammar: 84, pragmatics: 82),
            CreateState());

        var stdSession = new RoleplaySession
        {
            Id = 701,
            UserId = "user-graduated",
            ScenarioLevelConfigurationId = 12,
            SessionType = "Standard",
            Status = "Completed",
            CreatedAt = DateTime.UtcNow,
            CompletedAt = DateTime.UtcNow
        };
        db.RoleplaySessions.Add(stdSession);
        db.RoleplayResults.Add(new RoleplayResult
        {
            Id = 801,
            UserId = "user-graduated",
            RoleplaySessionId = 701,
            OverallScore = 82,
            PassStatus = true,
            CompletedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync();

        var sessionService = CreateRoleplaySessionServiceForProfileTests(db);
        var res = await sessionService.GetIntelligenceProfileAsync("user-graduated");

        Assert.True(res.Success);
        Assert.NotNull(res.Data);
        Assert.Null(res.Data!.SeededFrom);
        Assert.Equal(1, res.Data.TotalSessionsCompleted);
        Assert.DoesNotContain("reflex", res.Data.UnobservedAxes);
        Assert.DoesNotContain("autonomy", res.Data.UnobservedAxes);
        Assert.Single(res.Data.UnobservedAxes);
        Assert.Equal("mora", res.Data.UnobservedAxes[0]);
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_LowConfidence_IsBlockedAndLeavesProfileUntouched()
    {
        using var db = CreateInMemoryContext();
        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);

        var lowConfidenceResult = CreateCompletedResult(
            sessionId: 720,
            level: "N4-N3",
            confidence: "Low",
            overall: 72,
            task: 72,
            grammar: 72,
            vocab: 72,
            pragmatics: 72);

        var outcome = await bridge.SeedColdStartFromPlacementAsync(
            "user-low-conf",
            720,
            lowConfidenceResult,
            CreateState(errorCodes: new[] { "E02" }));

        Assert.False(outcome.Applied);
        Assert.Equal("LowConfidenceBlocked", outcome.Reason);
        Assert.Empty(db.LearnerIntelligenceProfiles.Where(p => p.UserId == "user-low-conf"));
        Assert.Empty(db.LearnerSkillMasteries.Where(m => m.UserId == "user-low-conf"));
    }

    [Fact]
    public async Task SeedColdStartFromPlacementAsync_MediumConfidence_SeedsUsingAlreadyDampedScores()
    {
        using var db = CreateInMemoryContext();
        var bridge = new PlacementAdaptiveBridgeService(db, CreateConfig(), NullLogger<PlacementAdaptiveBridgeService>.Instance);

        var mediumResult = CreateCompletedResult(
            sessionId: 721,
            level: "N4",
            confidence: "Medium",
            overall: 81,
            task: 81,
            grammar: 81,
            vocab: 81,
            pragmatics: 81);

        var outcome = await bridge.SeedColdStartFromPlacementAsync(
            "user-med-conf",
            721,
            mediumResult,
            CreateState());

        Assert.True(outcome.Applied);
        Assert.Equal("SeededInitial", outcome.Reason);

        var profile = await db.LearnerIntelligenceProfiles.SingleAsync(p => p.UserId == "user-med-conf");
        Assert.Equal(81.0, profile.ParticleAccuracyRate);
        Assert.Equal(81.0, profile.KeigoCommandScore);
        Assert.Equal(50.0, profile.CommunicativeConfidenceScore);
        Assert.Equal(79.0, profile.CommunicativeProficiencyIndex);
    }
}
