namespace JCAP.DTOs.SystemSettings;

public sealed class SystemRuntimeSettingsDto
{
    public bool PlacementSandboxEnabled { get; set; }
    public bool FlashcardSrsTestEnabled { get; set; }
    public bool CreditSandboxEnabled { get; set; }
}

public sealed class SystemSettingMetadataDto
{
    public string Key { get; set; } = string.Empty;
    public bool Enabled { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public string? UpdatedByUserId { get; set; }
}

public sealed class AdminSystemSettingsDto
{
    public bool PlacementSandboxEnabled { get; set; }
    public bool FlashcardSrsTestEnabled { get; set; }
    public bool PayOsMockPaymentEnabled { get; set; }
    public bool CreditSandboxEnabled { get; set; }
    public DateTime? PlacementSandboxUpdatedAtUtc { get; set; }
    public string? PlacementSandboxUpdatedByUserId { get; set; }
    public DateTime? FlashcardSrsTestUpdatedAtUtc { get; set; }
    public string? FlashcardSrsTestUpdatedByUserId { get; set; }
    public DateTime? PayOsMockPaymentUpdatedAtUtc { get; set; }
    public string? PayOsMockPaymentUpdatedByUserId { get; set; }
    public DateTime? CreditSandboxUpdatedAtUtc { get; set; }
    public string? CreditSandboxUpdatedByUserId { get; set; }
    public bool IsPayOsConfigured { get; set; }
}

public sealed class UpdateAdminSystemSettingsRequestDto
{
    public bool PlacementSandboxEnabled { get; set; }
    public bool FlashcardSrsTestEnabled { get; set; }
    public bool PayOsMockPaymentEnabled { get; set; }
    public bool CreditSandboxEnabled { get; set; }
}
