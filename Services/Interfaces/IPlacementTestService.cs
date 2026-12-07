using JCAP.DTOs.Common;
using JCAP.DTOs.PlacementTest;

namespace JCAP.Services.Interfaces
{
    public interface IPlacementTestService
    {
        Task<ApiResponse<PlacementTestStatusDto>> GetStatusAsync(string userId, CancellationToken cancellationToken = default);
        Task<ApiResponse<PlacementTestStartResponseDto>> StartOrResumeSessionAsync(string userId, bool reset = false, string? requestedMode = null, CancellationToken cancellationToken = default);
        Task<ApiResponse<bool>> SkipTestAsync(string userId, CancellationToken cancellationToken = default);
        Task<ApiResponse<PlacementTestMessageResponseDto>> ProcessMessageAsync(string userId, int sessionId, PlacementTestMessageRequestDto request, CancellationToken cancellationToken = default);
        Task<ApiResponse<PlacementTestCompleteResponseDto>> CompleteSessionAsync(string userId, int sessionId, CancellationToken cancellationToken = default);

        Task<ApiResponse<List<PlacementTestHistoryItemDto>>> GetHistoryListAsync(string userId, CancellationToken cancellationToken = default);
        Task<ApiResponse<PlacementTestHistoryDetailDto>> GetHistoryDetailAsync(string userId, int sessionId, CancellationToken cancellationToken = default);

        Task<ApiResponse<PlacementTestStatusDto>> SandboxUnlockReassessmentAsync(string userId, CancellationToken cancellationToken = default);
        Task<ApiResponse<PlacementTestStatusDto>> SandboxLockReassessmentAsync(string userId, CancellationToken cancellationToken = default);
        Task<ApiResponse<PlacementTestStatusDto>> SandboxResetDailyPracticeAsync(string userId, CancellationToken cancellationToken = default);
        Task<ApiResponse<PlacementTestStatusDto>> SandboxResetToNotStartedAsync(string userId, CancellationToken cancellationToken = default);
    }
}