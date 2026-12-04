namespace JCAP.DTOs.Credit
{
    public class PayOsSettings
    {
        public const string SectionName = "PayOS";

        public string ClientId { get; set; } = string.Empty;
        public string ApiKey { get; set; } = string.Empty;
        public string ChecksumKey { get; set; } = string.Empty;
        public string ReturnUrl { get; set; } = string.Empty;
        public string CancelUrl { get; set; } = string.Empty;

        public bool IsConfigured => !string.IsNullOrWhiteSpace(ClientId) &&
                                    !string.IsNullOrWhiteSpace(ApiKey) &&
                                    !string.IsNullOrWhiteSpace(ChecksumKey);
    }

    public class PaymentModeStatusDto
    {
        public bool IsMockMode { get; set; }
        public bool IsPayOsConfigured { get; set; }
    }

    public class UpdatePaymentModeDto
    {
        public bool IsMockMode { get; set; }
    }
}
