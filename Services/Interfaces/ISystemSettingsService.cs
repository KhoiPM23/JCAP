using JCAP.DTOs.Common;
using JCAP.DTOs.SystemSettings;

namespace JCAP.Services.Interfaces;

public interface ISystemSettingsService
{
    Task<SystemRuntimeSettingsDto> GetRuntimeSettingsAsync(CancellationToken cancellationToken = default);
    Task<AdminSystemSettingsDto> GetAdminSettingsAsync(CancellationToken cancellationToken = default);
    Task<ApiResponse<AdminSystemSettingsDto>> UpdateAdminSettingsAsync(
        string adminUserId,
        UpdateAdminSystemSettingsRequestDto request,
        CancellationToken cancellationToken = default);
    Task<bool> IsPlacementSandboxEnabledAsync(CancellationToken cancellationToken = default);
    Task<bool> IsFlashcardSrsTestEnabledAsync(CancellationToken cancellationToken = default);
    Task<bool> IsPayOsMockPaymentEnabledAsync(CancellationToken cancellationToken = default);
    Task<bool> IsCreditSandboxEnabledAsync(CancellationToken cancellationToken = default);
    Task<bool> SetPayOsMockPaymentEnabledAsync(string adminUserId, bool enabled, CancellationToken cancellationToken = default);
}
