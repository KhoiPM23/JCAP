namespace JCAP.DTOs.Credit
{
    public class RevenueDataPointDto
    {
        public string Key { get; set; } = string.Empty;
        public string Label { get; set; } = string.Empty;
        public string FullLabel { get; set; } = string.Empty;
        public decimal SubscriptionRevenue { get; set; }
        public decimal CreditRevenue { get; set; }
        public int SubscriptionCount { get; set; }
        public int CreditCount { get; set; }
    }

    public class AdminTopPackageDto
    {
        public string Id { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Type { get; set; } = "credit"; // "subscription" | "credit"
        public decimal Price { get; set; }
        public int Orders { get; set; }
        public decimal Revenue { get; set; }
        public string? Badge { get; set; }
        public string BadgeColor { get; set; } = "bg-slate-500";
    }

    public class AdminRevenueSummaryDto
    {
        public string Range { get; set; } = "day";
        public double? GrowthPercent { get; set; }
        public double SuccessRatePercent { get; set; } = 100.0;
        public List<RevenueDataPointDto> TimeSeries { get; set; } = new();
        public List<AdminTopPackageDto> TopPackages { get; set; } = new();
    }
}
