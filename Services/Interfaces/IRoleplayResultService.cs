using JCAP.DTOs.Common;
using JCAP.DTOs.Roleplay;

namespace JCAP.Services.Interfaces
{
    public interface IRoleplayResultService
    {
        Task<ApiResponse<CompleteRoleplaySessionResponseDto>> CompleteSessionAsync(string userId, int sessionId);
        Task<ApiResponse<RoleplayResultHistoryResponseDto>> GetHistoryAsync(
            string userId,
            int page = 1,
            int pageSize = 10,
            bool? passStatus = null,
            string? jlptLevel = null,
            string? search = null);
        Task<ApiResponse<RoleplayResultDetailDto>> GetDetailAsync(string userId, int resultId);
        Task<ApiResponse<ClaimOmikujiResponseDto>> ClaimOmikujiAsync(
            string userId,
            int resultId,
            string? action,
            CancellationToken cancellationToken = default);
    }
}
