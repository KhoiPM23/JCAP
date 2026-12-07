using System.Threading;
using System.Threading.Tasks;
using JCAP.DTOs.PlacementTest;

namespace JCAP.Services.Interfaces;

/// <summary>
/// Kết quả chạy cầu nối khởi tạo hồ sơ thích ứng từ Placement Test.
/// </summary>
public sealed class PlacementAdaptiveSeedOutcome
{
    public bool Applied { get; init; }
    public string Reason { get; init; } = string.Empty;
    public string? EstimatedAdaptiveJlptLevel { get; init; }
    public string? EstimatedAdaptiveJlptLabel { get; init; }
    public int SeededSkillMasteryCount { get; init; }
}

/// <summary>
/// Cầu nối một chiều chuyển kết quả Placement Test thành điểm xuất phát ban đầu
/// cho hệ thống học tập thích ứng khi người học chưa có phiên hội thoại chuẩn nào.
/// </summary>
public interface IPlacementAdaptiveBridgeService
{
    Task<PlacementAdaptiveSeedOutcome> SeedColdStartFromPlacementAsync(
        string userId,
        int placementSessionId,
        PlacementTestCompleteResponseDto finalResult,
        PlacementAssessmentState? state,
        CancellationToken cancellationToken = default);
}
