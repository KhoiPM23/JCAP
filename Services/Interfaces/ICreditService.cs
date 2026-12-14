using JCAP.DTOs.Common;
using JCAP.DTOs.Credit;
using PayOS.Models.Webhooks;

namespace JCAP.Services.Interfaces
{
    public interface ICreditService
    {
        Task<ApiResponse<List<CreditPackageDto>>> GetActivePackagesAsync();
        Task<ApiResponse<Dictionary<string, int>>> GetSubscriptionPopularityAsync();
        Task<ApiResponse<PurchaseCreditResponseDto>> PurchasePackageAsync(string userId, int packageId);
        Task<ApiResponse<PurchaseCreditResponseDto>> PurchaseSubscriptionAsync(string userId, PurchaseSubscriptionRequestDto request);
        Task<ApiResponse<CreditHistoryResponseDto>> GetHistoryAsync(string userId, int page = 1, int pageSize = 10);
        Task<ApiResponse<bool>> HandlePayOsWebhookAsync(Webhook webhook);
        Task<ApiResponse<CreditTransactionDto>> VerifyOrderAsync(string userId, long orderCode);
        Task<ApiResponse<PurchaseCreditResponseDto>> ContinuePaymentAsync(string userId, long orderCode);
        Task<ApiResponse<bool>> CancelOrderAsync(string userId, long orderCode);
        Task<ApiResponse<UserQuotaDto>> GetUserQuotaAsync(string userId);
        Task<ApiResponse<AutoUseExtraCreditsResponseDto>> UpdateAutoUseExtraCreditsAsync(string userId, bool enabled);
        Task<ApiResponse<UserQuotaDto>> SimulateTimeAdvanceAsync(string userId, double hours, int days);
        Task<ApiResponse<UserQuotaDto>> SimulateExhaustQuotaAsync(string userId, string scope);
        Task<ApiResponse<UserQuotaDto>> SimulateSetCreditBalanceAsync(string userId, int amount);
        Task<ApiResponse<UserQuotaDto>> ToggleSandboxModeAsync(string userId, bool enabled);
        Task<ApiResponse<UserQuotaDto>> SimulateGrantSubscriptionAsync(string userId, string planId);
    }
}

