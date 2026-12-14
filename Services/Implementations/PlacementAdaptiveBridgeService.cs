using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using JCAP.Data;
using JCAP.DTOs.PlacementTest;
using JCAP.Models;
using JCAP.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace JCAP.Services.Implementations;

/// <summary>
/// Cầu nối một chiều chuyển kết quả Placement Test thành hồ sơ xuất phát ban đầu
/// cho hệ thống học tập thích ứng, kèm các chốt chặn bảo vệ dữ liệu học thực tế.
/// </summary>
public class PlacementAdaptiveBridgeService : IPlacementAdaptiveBridgeService
{
    private const string PlacementSeedOrigin = "placement_seed";

    private readonly AppDbContext _dbContext;
    private readonly IConfiguration? _configuration;
    private readonly ILogger<PlacementAdaptiveBridgeService>? _logger;

    public PlacementAdaptiveBridgeService(
        AppDbContext dbContext,
        IConfiguration? configuration = null,
        ILogger<PlacementAdaptiveBridgeService>? logger = null)
    {
        _dbContext = dbContext;
        _configuration = configuration;
        _logger = logger;
    }

    private bool IsColdStartSeedingEnabled()
        => _configuration?.GetValue<bool?>("PlacementTest:EnableAdaptiveColdStartSeeding") ?? false;

    private bool IsReseedAllowedWhenNoStandardSessions()
        => _configuration?.GetValue<bool?>("PlacementTest:AllowReseedWhenNoStandardSessions") ?? false;

    public async Task<PlacementAdaptiveSeedOutcome> SeedColdStartFromPlacementAsync(
        string userId,
        int placementSessionId,
        PlacementTestCompleteResponseDto finalResult,
        PlacementAssessmentState? state,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(userId) || placementSessionId <= 0 || finalResult == null)
        {
            return new PlacementAdaptiveSeedOutcome
            {
                Applied = false,
                Reason = "InvalidInput"
            };
        }

        if (!IsColdStartSeedingEnabled())
        {
            return new PlacementAdaptiveSeedOutcome
            {
                Applied = false,
                Reason = "DisabledByConfig"
            };
        }

        if (!string.Equals(finalResult.PlacementTestStatus, "Completed", StringComparison.OrdinalIgnoreCase))
        {
            return new PlacementAdaptiveSeedOutcome
            {
                Applied = false,
                Reason = "PlacementNotCompleted"
            };
        }

        if (string.Equals(finalResult.InitialConfidenceTier, "Low", StringComparison.OrdinalIgnoreCase))
        {
            return new PlacementAdaptiveSeedOutcome
            {
                Applied = false,
                Reason = "LowConfidenceBlocked"
            };
        }

        int completedStandardSessions = await TelemetryEvaluatorService.CountCompletedStandardSessionsAsync(
            _dbContext,
            userId,
            cancellationToken);
        if (completedStandardSessions > 0)
        {
            return new PlacementAdaptiveSeedOutcome
            {
                Applied = false,
                Reason = "HasStandardSessions"
            };
        }

        var profile = await _dbContext.LearnerIntelligenceProfiles
            .FirstOrDefaultAsync(p => p.UserId == userId, cancellationToken);

        var existingTraits = ParseExistingTraitsMetadata(profile?.InferredTraitsJson);

        if (existingTraits.LastEvaluatedSessionId is > 0 &&
            !string.Equals(existingTraits.ProfileOrigin, PlacementSeedOrigin, StringComparison.OrdinalIgnoreCase))
        {
            return new PlacementAdaptiveSeedOutcome
            {
                Applied = false,
                Reason = "HasStandardSessions"
            };
        }

        if (existingTraits.PlacementSeedSessionId == placementSessionId)
        {
            return new PlacementAdaptiveSeedOutcome
            {
                Applied = false,
                Reason = "AlreadySeededSameSession"
            };
        }

        bool isReseed = existingTraits.PlacementSeedSessionId.HasValue
            && existingTraits.PlacementSeedSessionId.Value != placementSessionId;
        if (isReseed && !IsReseedAllowedWhenNoStandardSessions())
        {
            return new PlacementAdaptiveSeedOutcome
            {
                Applied = false,
                Reason = "AlreadySeededLocked"
            };
        }

        var metrics = ComputeSeedMetrics(finalResult);
        var resolvedSkills = ExtractResolvedErrorSkills(state);
        var nowUtc = DateTime.UtcNow;

        int seededSkillCount = await SyncSkillMasteriesAsync(
            userId,
            resolvedSkills,
            existingTraits.PreviousSeededSkillCodes,
            isReseed,
            nowUtc,
            cancellationToken);

        if (profile == null)
        {
            profile = new LearnerIntelligenceProfile
            {
                UserId = userId,
                CreatedAtUtc = nowUtc
            };
            _dbContext.LearnerIntelligenceProfiles.Add(profile);
        }

        profile.ThetaEstimate = metrics.ThetaEstimate;
        profile.CommunicativeProficiencyIndex = metrics.CommunicativeProficiencyIndex;
        profile.ParticleAccuracyRate = metrics.ParticleAccuracyRate;
        profile.KeigoCommandScore = metrics.KeigoCommandScore;
        profile.CommunicativeConfidenceScore = metrics.CommunicativeConfidenceScore;
        profile.HintDependencyRate = metrics.HintDependencyRate;
        profile.SpeakingReflexIndex = metrics.SpeakingReflexIndex;
        profile.AverageMoraRate = metrics.AverageMoraRate;
        profile.UpdatedAtUtc = nowUtc;

        var seededSkillCodes = resolvedSkills.Select(s => s.Code).ToList();
        profile.InferredTraitsJson = JsonSerializer.Serialize(new
        {
            seededFrom = "PlacementTest",
            profileOrigin = PlacementSeedOrigin,
            placementSeedSessionId = placementSessionId,
            placementEstimatedLevel = finalResult.InitialEstimatedLevel,
            placementConfidenceTier = finalResult.InitialConfidenceTier,
            estimatedJlptLevel = metrics.DerivedJlptLevel,
            voiceMetricsUnobserved = metrics.VoiceMetricsUnobserved,
            reflexMetricsUnobserved = metrics.ReflexMetricsUnobserved,
            autonomyMetricsUnobserved = metrics.AutonomyMetricsUnobserved,
            unobservedAxes = new[] { "reflex", "mora", "autonomy" },
            placementSeededSkillCodes = seededSkillCodes,
            seededAtUtc = nowUtc
        });

        await _dbContext.SaveChangesAsync(cancellationToken);

        _logger?.LogInformation(
            "Seeded adaptive cold-start profile for user {UserId} from placement session {SessionId}: Reason={Reason}, Level={Level}, Skills={SkillCount}",
            userId,
            placementSessionId,
            isReseed ? "ReseededForTesting" : "SeededInitial",
            metrics.DerivedJlptLevel,
            seededSkillCount);

        return new PlacementAdaptiveSeedOutcome
        {
            Applied = true,
            Reason = isReseed ? "ReseededForTesting" : "SeededInitial",
            EstimatedAdaptiveJlptLevel = metrics.DerivedJlptLevel,
            EstimatedAdaptiveJlptLabel = metrics.DerivedJlptLabel,
            SeededSkillMasteryCount = seededSkillCount
        };
    }

    internal static PlacementSeedMetrics ComputeSeedMetrics(PlacementTestCompleteResponseDto finalResult)
    {
        var level = (finalResult.InitialEstimatedLevel ?? "N5").Trim().ToUpperInvariant();
        int overall = Math.Clamp(finalResult.OverallScore, 0, 100);

        var (theta, proficiencyIndex) = level switch
        {
            "N3" => (
                Math.Round(Math.Clamp(1.25 + (overall - 75.0) / 40.0, 1.20, 1.85), 2),
                Math.Round(Math.Clamp((double)overall, 80.0, 94.0), 1)),
            "N4-N3" => (
                0.75,
                Math.Round(Math.Clamp(overall * 0.95, 72.0, 79.0), 1)),
            "N4" => (
                Math.Round(Math.Clamp(0.10 + (overall - 65.0) / 35.0, 0.05, 1.05), 2),
                Math.Round(Math.Clamp((double)overall, 64.0, 79.0), 1)),
            "N5-N4" => (
                -0.15,
                Math.Round(Math.Clamp(overall * 0.95, 56.0, 61.0), 1)),
            _ => (
                Math.Round(Math.Clamp(-0.90 + (overall - 50.0) / 50.0, -1.20, -0.10), 2),
                Math.Round(Math.Clamp((double)overall, 45.0, 61.0), 1))
        };

        double particleAccuracy = Math.Round(Math.Clamp((double)finalResult.GrammarAccuracyScore, 40.0, 95.0), 1);
        double keigoScore = Math.Round(Math.Clamp((double)finalResult.PragmaticsScore, 40.0, 95.0), 1);
        double confidenceScore = Math.Round(
            Math.Clamp((finalResult.TaskFulfillmentScore * 0.5) + (overall * 0.5), 45.0, 95.0),
            1);

        // Placement Test không đo phát âm âm học, không bấm giờ phản xạ khởi lời chuẩn và không có nút gợi ý 3 cấp,
        // nên 3 trục hành vi luyện nói (Nhịp nói, Phản xạ, Tự chủ) được giữ nguyên mặc định trung tính và gắn cờ chưa đo.
        const double neutralHintDependencyRate = 20.0;
        const double neutralSpeakingReflexIndex = 50.0;
        const double neutralAverageMoraRate = 3.5;

        var (derivedLevel, derivedLabel) = TelemetryEvaluatorService.DeriveDynamicJlptDetails(theta, proficiencyIndex, 0);

        return new PlacementSeedMetrics(
            theta,
            proficiencyIndex,
            particleAccuracy,
            keigoScore,
            confidenceScore,
            neutralHintDependencyRate,
            neutralSpeakingReflexIndex,
            neutralAverageMoraRate,
            VoiceMetricsUnobserved: true,
            ReflexMetricsUnobserved: true,
            AutonomyMetricsUnobserved: true,
            derivedLevel,
            derivedLabel);
    }

    private async Task<int> SyncSkillMasteriesAsync(
        string userId,
        IReadOnlyList<ResolvedSkillItem> resolvedSkills,
        IReadOnlySet<string> previousSeededSkillCodes,
        bool isReseed,
        DateTime nowUtc,
        CancellationToken cancellationToken)
    {
        var existingMasteries = await _dbContext.LearnerSkillMasteries
            .Where(m => m.UserId == userId)
            .ToListAsync(cancellationToken);

        var masteryMap = existingMasteries
            .GroupBy(m => m.SkillCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

        var newSkillCodeSet = resolvedSkills
            .Select(s => s.Code)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        if (isReseed && previousSeededSkillCodes.Count > 0)
        {
            var staleSeedRows = existingMasteries
                .Where(m => previousSeededSkillCodes.Contains(m.SkillCode)
                         && !newSkillCodeSet.Contains(m.SkillCode)
                         && m.Repetitions <= 1
                         && m.Lapses <= 1)
                .ToList();

            if (staleSeedRows.Count > 0)
            {
                _dbContext.LearnerSkillMasteries.RemoveRange(staleSeedRows);
                foreach (var stale in staleSeedRows)
                {
                    masteryMap.Remove(stale.SkillCode);
                }
            }
        }

        foreach (var skill in resolvedSkills)
        {
            if (!masteryMap.TryGetValue(skill.Code, out var mastery))
            {
                var created = new LearnerSkillMastery
                {
                    UserId = userId,
                    SkillCode = skill.Code,
                    SkillName = skill.Name,
                    Category = skill.Category,
                    Stability = 1.2,
                    Difficulty = 5.5,
                    Repetitions = 1,
                    Lapses = 1,
                    LastPracticedUtc = nowUtc,
                    NextRecommendedReviewUtc = nowUtc.AddHours(12)
                };
                _dbContext.LearnerSkillMasteries.Add(created);
                masteryMap[skill.Code] = created;
            }
            else if (previousSeededSkillCodes.Contains(skill.Code))
            {
                // Làm mới thông số nhẹ khi re-seed để tránh cộng dồn Lapses giả từ các lần thi thử trước đó
                mastery.SkillName = skill.Name;
                mastery.Category = skill.Category;
                mastery.Stability = 1.2;
                mastery.Difficulty = 5.5;
                mastery.Repetitions = 1;
                mastery.Lapses = 1;
                mastery.LastPracticedUtc = nowUtc;
                mastery.NextRecommendedReviewUtc = nowUtc.AddHours(12);
            }
        }

        return resolvedSkills.Count;
    }

    private static IReadOnlyList<ResolvedSkillItem> ExtractResolvedErrorSkills(PlacementAssessmentState? state)
    {
        if (state?.TurnEvidences == null || state.TurnEvidences.Count == 0)
        {
            return Array.Empty<ResolvedSkillItem>();
        }

        var rawCodes = state.TurnEvidences
            .Where(t => t.DetectedRuleErrorCodes != null && t.DetectedRuleErrorCodes.Count > 0)
            .SelectMany(t => t.DetectedRuleErrorCodes!)
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .Select(c => c.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase);

        var resolved = new List<ResolvedSkillItem>();
        var seenCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var rawCode in rawCodes)
        {
            var (code, name, category) = TelemetryEvaluatorService.ResolveSkillInfo(rawCode);
            if (string.IsNullOrWhiteSpace(code))
            {
                continue;
            }

            if (code.Length > 100) code = code[..100];
            if (name.Length > 200) name = name[..200];

            if (seenCodes.Add(code))
            {
                resolved.Add(new ResolvedSkillItem(code, name, category));
            }
        }

        return resolved;
    }

    private static ExistingTraitsMetadata ParseExistingTraitsMetadata(string? inferredTraitsJson)
    {
        if (string.IsNullOrWhiteSpace(inferredTraitsJson))
        {
            return new ExistingTraitsMetadata(null, null, null, new HashSet<string>(StringComparer.OrdinalIgnoreCase));
        }

        try
        {
            using var doc = JsonDocument.Parse(inferredTraitsJson);
            if (doc.RootElement.ValueKind != JsonValueKind.Object)
            {
                return new ExistingTraitsMetadata(null, null, null, new HashSet<string>(StringComparer.OrdinalIgnoreCase));
            }

            var root = doc.RootElement;

            int? placementSeedSessionId = null;
            if (root.TryGetProperty("placementSeedSessionId", out var seedSidProp)
                && seedSidProp.ValueKind == JsonValueKind.Number
                && seedSidProp.TryGetInt32(out int parsedSeedSid)
                && parsedSeedSid > 0)
            {
                placementSeedSessionId = parsedSeedSid;
            }

            string? profileOrigin = null;
            if (root.TryGetProperty("profileOrigin", out var originProp)
                && originProp.ValueKind == JsonValueKind.String)
            {
                profileOrigin = originProp.GetString();
            }

            int? lastEvaluatedSessionId = null;
            if (root.TryGetProperty("lastEvaluatedSessionId", out var lastEvalProp)
                && lastEvalProp.ValueKind == JsonValueKind.Number
                && lastEvalProp.TryGetInt32(out int parsedLastEval)
                && parsedLastEval > 0)
            {
                lastEvaluatedSessionId = parsedLastEval;
            }

            var prevCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (root.TryGetProperty("placementSeededSkillCodes", out var codesProp)
                && codesProp.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in codesProp.EnumerateArray())
                {
                    if (item.ValueKind == JsonValueKind.String)
                    {
                        var val = item.GetString();
                        if (!string.IsNullOrWhiteSpace(val))
                        {
                            prevCodes.Add(val.Trim());
                        }
                    }
                }
            }

            return new ExistingTraitsMetadata(placementSeedSessionId, profileOrigin, lastEvaluatedSessionId, prevCodes);
        }
        catch
        {
            return new ExistingTraitsMetadata(null, null, null, new HashSet<string>(StringComparer.OrdinalIgnoreCase));
        }
    }

    internal sealed record PlacementSeedMetrics(
        double ThetaEstimate,
        double CommunicativeProficiencyIndex,
        double ParticleAccuracyRate,
        double KeigoCommandScore,
        double CommunicativeConfidenceScore,
        double HintDependencyRate,
        double SpeakingReflexIndex,
        double AverageMoraRate,
        bool VoiceMetricsUnobserved,
        bool ReflexMetricsUnobserved,
        bool AutonomyMetricsUnobserved,
        string DerivedJlptLevel,
        string DerivedJlptLabel);

    private sealed record ResolvedSkillItem(string Code, string Name, string Category);

    private sealed record ExistingTraitsMetadata(
        int? PlacementSeedSessionId,
        string? ProfileOrigin,
        int? LastEvaluatedSessionId,
        HashSet<string> PreviousSeededSkillCodes);
}
