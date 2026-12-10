using JCAP.Data;
using JCAP.DTOs.Common;
using JCAP.DTOs.SystemSettings;
using JCAP.Models;
using JCAP.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace JCAP.Services.Implementations;

public class SystemSettingsService : ISystemSettingsService
{
    public const string PlacementSandboxKey = "Sandbox:PlacementTestEnabled";
    public const string FlashcardSrsTestKey = "Sandbox:FlashcardSrsTestEnabled";
    public const string PayOsMockPaymentKey = "Sandbox:PayOsMockPaymentEnabled";
    public const string CreditSandboxKey = "Sandbox:CreditSandboxEnabled";

    private readonly AppDbContext _dbContext;
    private readonly IConfiguration? _configuration;

    public SystemSettingsService(AppDbContext dbContext, IConfiguration? configuration = null)
    {
        _dbContext = dbContext;
        _configuration = configuration;
    }

    private bool GetDefaultPlacementSandboxEnabled()
        => _configuration?.GetValue<bool?>("PlacementTest:EnableSandboxControls") ?? false;

    private bool GetDefaultFlashcardSrsTestEnabled()
        => _configuration?.GetValue<bool?>("Flashcard:EnableSrsDebugTools") ?? false;

    private bool GetDefaultPayOsMockPaymentEnabled()
        => _configuration?.GetValue<bool?>("PayOS:AllowMock") ?? false;

    private bool GetDefaultCreditSandboxEnabled()
        => _configuration?.GetValue<bool?>("Credit:EnableSandboxControls") ?? false;

    private bool IsPayOsConfigured()
        => !string.IsNullOrWhiteSpace(_configuration?["PayOS:ClientId"])
           && !string.IsNullOrWhiteSpace(_configuration?["PayOS:ApiKey"])
           && !string.IsNullOrWhiteSpace(_configuration?["PayOS:ChecksumKey"]);

    private static bool ParseBool(string? value, bool fallback)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return fallback;
        }

        return bool.TryParse(value.Trim(), out var parsed) ? parsed : fallback;
    }

    public async Task<SystemRuntimeSettingsDto> GetRuntimeSettingsAsync(CancellationToken cancellationToken = default)
    {
        var admin = await GetAdminSettingsAsync(cancellationToken);
        return new SystemRuntimeSettingsDto
        {
            PlacementSandboxEnabled = admin.PlacementSandboxEnabled,
            FlashcardSrsTestEnabled = admin.FlashcardSrsTestEnabled,
            CreditSandboxEnabled = admin.CreditSandboxEnabled
        };
    }

    public async Task<AdminSystemSettingsDto> GetAdminSettingsAsync(CancellationToken cancellationToken = default)
    {
        var keys = new[] { PlacementSandboxKey, FlashcardSrsTestKey, PayOsMockPaymentKey, CreditSandboxKey };
        var rows = await _dbContext.SystemSettings
            .AsNoTracking()
            .Where(s => keys.Contains(s.Key))
            .ToDictionaryAsync(s => s.Key, StringComparer.OrdinalIgnoreCase, cancellationToken);

        rows.TryGetValue(PlacementSandboxKey, out var placementRow);
        rows.TryGetValue(FlashcardSrsTestKey, out var flashcardRow);
        rows.TryGetValue(PayOsMockPaymentKey, out var payOsRow);
        rows.TryGetValue(CreditSandboxKey, out var creditSandboxRow);

        return new AdminSystemSettingsDto
        {
            PlacementSandboxEnabled = ParseBool(placementRow?.Value, GetDefaultPlacementSandboxEnabled()),
            FlashcardSrsTestEnabled = ParseBool(flashcardRow?.Value, GetDefaultFlashcardSrsTestEnabled()),
            PayOsMockPaymentEnabled = ParseBool(payOsRow?.Value, GetDefaultPayOsMockPaymentEnabled()),
            CreditSandboxEnabled = ParseBool(creditSandboxRow?.Value, GetDefaultCreditSandboxEnabled()),
            PlacementSandboxUpdatedAtUtc = placementRow != null
                ? DateTime.SpecifyKind(placementRow.UpdatedAtUtc, DateTimeKind.Utc)
                : null,
            PlacementSandboxUpdatedByUserId = placementRow?.UpdatedByUserId,
            FlashcardSrsTestUpdatedAtUtc = flashcardRow != null
                ? DateTime.SpecifyKind(flashcardRow.UpdatedAtUtc, DateTimeKind.Utc)
                : null,
            FlashcardSrsTestUpdatedByUserId = flashcardRow?.UpdatedByUserId,
            PayOsMockPaymentUpdatedAtUtc = payOsRow != null
                ? DateTime.SpecifyKind(payOsRow.UpdatedAtUtc, DateTimeKind.Utc)
                : null,
            PayOsMockPaymentUpdatedByUserId = payOsRow?.UpdatedByUserId,
            CreditSandboxUpdatedAtUtc = creditSandboxRow != null
                ? DateTime.SpecifyKind(creditSandboxRow.UpdatedAtUtc, DateTimeKind.Utc)
                : null,
            CreditSandboxUpdatedByUserId = creditSandboxRow?.UpdatedByUserId,
            IsPayOsConfigured = IsPayOsConfigured()
        };
    }

    public async Task<ApiResponse<AdminSystemSettingsDto>> UpdateAdminSettingsAsync(
        string adminUserId,
        UpdateAdminSystemSettingsRequestDto request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(adminUserId))
        {
            return ApiResponse<AdminSystemSettingsDto>.Fail("Không xác định được tài khoản quản trị viên.");
        }

        var nowUtc = DateTime.UtcNow;
        var keys = new[] { PlacementSandboxKey, FlashcardSrsTestKey, PayOsMockPaymentKey, CreditSandboxKey };
        var existingRows = await _dbContext.SystemSettings
            .Where(s => keys.Contains(s.Key))
            .ToDictionaryAsync(s => s.Key, StringComparer.OrdinalIgnoreCase, cancellationToken);

        UpsertBoolSetting(
            existingRows,
            PlacementSandboxKey,
            request.PlacementSandboxEnabled,
            "Bật/tắt các nút và API Sandbox cho Placement Test (QA / Demo).",
            nowUtc,
            adminUserId);

        UpsertBoolSetting(
            existingRows,
            FlashcardSrsTestKey,
            request.FlashcardSrsTestEnabled,
            "Bật/tắt bộ công cụ và API giả lập kiểm thử Flashcard SRS.",
            nowUtc,
            adminUserId);

        UpsertBoolSetting(
            existingRows,
            PayOsMockPaymentKey,
            request.PayOsMockPaymentEnabled,
            "Bật/tắt chế độ thanh toán thử nghiệm (Mock PayOS — nạp thẳng không cần quét QR).",
            nowUtc,
            adminUserId);

        UpsertBoolSetting(
            existingRows,
            CreditSandboxKey,
            request.CreditSandboxEnabled,
            "Bật/tắt bộ công cụ Test token và credit (Sandbox) trên trang Gói & Hạn mức của học viên.",
            nowUtc,
            adminUserId);

        await _dbContext.SaveChangesAsync(cancellationToken);

        var updated = await GetAdminSettingsAsync(cancellationToken);
        return ApiResponse<AdminSystemSettingsDto>.Ok(updated, "Đã lưu cài đặt hệ thống.");
    }

    private void UpsertBoolSetting(
        Dictionary<string, SystemSetting> existingRows,
        string key,
        bool value,
        string description,
        DateTime nowUtc,
        string adminUserId)
    {
        var serialized = value ? "true" : "false";
        if (existingRows.TryGetValue(key, out var row))
        {
            row.Value = serialized;
            row.Description = description;
            row.UpdatedAtUtc = nowUtc;
            row.UpdatedByUserId = adminUserId;
        }
        else
        {
            _dbContext.SystemSettings.Add(new SystemSetting
            {
                Key = key,
                Value = serialized,
                Description = description,
                UpdatedAtUtc = nowUtc,
                UpdatedByUserId = adminUserId
            });
        }
    }

    public async Task<bool> IsPlacementSandboxEnabledAsync(CancellationToken cancellationToken = default)
    {
        var row = await _dbContext.SystemSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Key == PlacementSandboxKey, cancellationToken);

        return ParseBool(row?.Value, GetDefaultPlacementSandboxEnabled());
    }

    public async Task<bool> IsFlashcardSrsTestEnabledAsync(CancellationToken cancellationToken = default)
    {
        var row = await _dbContext.SystemSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Key == FlashcardSrsTestKey, cancellationToken);

        return ParseBool(row?.Value, GetDefaultFlashcardSrsTestEnabled());
    }

    public async Task<bool> IsPayOsMockPaymentEnabledAsync(CancellationToken cancellationToken = default)
    {
        var row = await _dbContext.SystemSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Key == PayOsMockPaymentKey, cancellationToken);

        return ParseBool(row?.Value, GetDefaultPayOsMockPaymentEnabled());
    }

    public async Task<bool> IsCreditSandboxEnabledAsync(CancellationToken cancellationToken = default)
    {
        var row = await _dbContext.SystemSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Key == CreditSandboxKey, cancellationToken);

        return ParseBool(row?.Value, GetDefaultCreditSandboxEnabled());
    }

    public async Task<bool> SetPayOsMockPaymentEnabledAsync(
        string adminUserId,
        bool enabled,
        CancellationToken cancellationToken = default)
    {
        var effectiveAdminId = string.IsNullOrWhiteSpace(adminUserId) ? "admin" : adminUserId;
        var existingRows = await _dbContext.SystemSettings
            .Where(s => s.Key == PayOsMockPaymentKey)
            .ToDictionaryAsync(s => s.Key, StringComparer.OrdinalIgnoreCase, cancellationToken);

        UpsertBoolSetting(
            existingRows,
            PayOsMockPaymentKey,
            enabled,
            "Bật/tắt chế độ thanh toán thử nghiệm (Mock PayOS — nạp thẳng không cần quét QR).",
            DateTime.UtcNow,
            effectiveAdminId);

        await _dbContext.SaveChangesAsync(cancellationToken);
        return enabled;
    }
}
