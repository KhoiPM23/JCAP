using System.Security.Claims;
using JCAP.Services.Interfaces;
using JCAP.Services.Subscriptions;
using JCAP.Data;
using JCAP.DTOs.Common;
using JCAP.DTOs.Credit;
using JCAP.DTOs.CreditPackage;
using JCAP.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Controllers
{
    [ApiController]
    [Route("api/admin/credits/packages")]
    [Authorize(Roles = "Admin")]
    public class AdminCreditPackagesController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly ILogger<AdminCreditPackagesController> _logger;

        public AdminCreditPackagesController(AppDbContext context, ILogger<AdminCreditPackagesController> logger)
        {
            _context = context;
            _logger = logger;
        }

        /// <summary>
        /// GET: /api/admin/credits/packages
        /// Lấy toàn bộ danh sách gói credit (bao gồm cả gói không hoạt động), sắp xếp theo Id giảm dần.
        /// </summary>
        [HttpGet]
        public async Task<ActionResult<ApiResponse<IEnumerable<CreditPackage>>>> GetAll()
        {
            try
            {
                var packages = await _context.CreditPackages
                    .OrderByDescending(p => p.Id)
                    .ToListAsync();

                return Ok(ApiResponse<IEnumerable<CreditPackage>>.Ok(packages, "Lấy danh sách gói credit thành công."));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi xảy ra khi lấy danh sách gói credit.");
                return StatusCode(500, ApiResponse<IEnumerable<CreditPackage>>.Fail("Lỗi hệ thống khi tải danh sách gói credit."));
            }
        }

        /// <summary>
        /// GET: /api/admin/credits/packages/{id}
        /// Lấy chi tiết một gói credit theo Id.
        /// </summary>
        [HttpGet("{id:int}")]
        public async Task<ActionResult<ApiResponse<CreditPackage>>> GetById(int id)
        {
            try
            {
                var package = await _context.CreditPackages.FindAsync(id);
                if (package == null)
                {
                    return NotFound(ApiResponse<CreditPackage>.Fail($"Không tìm thấy gói credit với Id = {id}."));
                }

                return Ok(ApiResponse<CreditPackage>.Ok(package, "Lấy thông tin gói credit thành công."));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi lấy gói credit Id = {Id}", id);
                return StatusCode(500, ApiResponse<CreditPackage>.Fail("Lỗi hệ thống khi tải thông tin gói credit."));
            }
        }

        /// <summary>
        /// POST: /api/admin/credits/packages
        /// Tạo mới một gói credit. Mặc định IsActive = true, CreatedAt = DateTime.UtcNow.
        /// </summary>
        [HttpPost]
        public async Task<ActionResult<ApiResponse<CreditPackage>>> Create([FromBody] CreateCreditPackageDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values
                    .SelectMany(v => v.Errors)
                    .Select(e => e.ErrorMessage)
                    .ToList();
                return BadRequest(ApiResponse<CreditPackage>.Fail("Dữ liệu gửi lên không hợp lệ.", errors));
            }

            try
            {
                var package = new CreditPackage
                {
                    Name = dto.Name.Trim(),
                    Credits = dto.Credits,
                    Price = dto.Price,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow
                };

                _context.CreditPackages.Add(package);
                await _context.SaveChangesAsync();

                return CreatedAtAction(
                    nameof(GetById),
                    new { id = package.Id },
                    ApiResponse<CreditPackage>.Ok(package, "Tạo gói credit mới thành công.")
                );
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi tạo gói credit mới.");
                return StatusCode(500, ApiResponse<CreditPackage>.Fail("Lỗi hệ thống khi tạo gói credit."));
            }
        }

        /// <summary>
        /// PUT: /api/admin/credits/packages/{id}
        /// Cập nhật thông tin gói credit (Name, Credits, Price, IsActive).
        /// </summary>
        [HttpPut("{id:int}")]
        public async Task<ActionResult<ApiResponse<CreditPackage>>> Update(int id, [FromBody] UpdateCreditPackageDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values
                    .SelectMany(v => v.Errors)
                    .Select(e => e.ErrorMessage)
                    .ToList();
                return BadRequest(ApiResponse<CreditPackage>.Fail("Dữ liệu gửi lên không hợp lệ.", errors));
            }

            try
            {
                var package = await _context.CreditPackages.FindAsync(id);
                if (package == null)
                {
                    return NotFound(ApiResponse<CreditPackage>.Fail($"Không tìm thấy gói credit với Id = {id}."));
                }

                package.Name = dto.Name.Trim();
                package.Credits = dto.Credits;
                package.Price = dto.Price;
                package.IsActive = dto.IsActive;

                await _context.SaveChangesAsync();

                return Ok(ApiResponse<CreditPackage>.Ok(package, "Cập nhật gói credit thành công."));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi cập nhật gói credit Id = {Id}", id);
                return StatusCode(500, ApiResponse<CreditPackage>.Fail("Lỗi hệ thống khi cập nhật gói credit."));
            }
        }

        /// <summary>
        /// DELETE: /api/admin/credits/packages/{id}
        /// Xóa vĩnh viễn gói credit khỏi database (không ảnh hưởng lịch sử giao dịch vì CreditTransactions lưu snapshot độc lập).
        /// </summary>
        [HttpDelete("{id:int}")]
        public async Task<ActionResult<ApiResponse<CreditPackage>>> Delete(int id)
        {
            try
            {
                var package = await _context.CreditPackages.FindAsync(id);
                if (package == null)
                {
                    return NotFound(ApiResponse<CreditPackage>.Fail($"Không tìm thấy gói credit với Id = {id}."));
                }

                _context.CreditPackages.Remove(package);
                await _context.SaveChangesAsync();

                return Ok(ApiResponse<CreditPackage>.Ok(package, "Đã xóa gói credit thành công."));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi khi xóa gói credit Id = {Id}", id);
                return StatusCode(500, ApiResponse<CreditPackage>.Fail("Lỗi hệ thống khi xóa gói credit."));
            }
        }

        /// <summary>
        /// GET: /api/admin/credits/packages/recent-transactions
        /// Lấy danh sách giao dịch mua gói (TopUp & Subscription) gần đây của người dùng từ cơ sở dữ liệu thật.
        /// </summary>
        [HttpGet("recent-transactions")]
        public async Task<ActionResult<ApiResponse<IEnumerable<AdminRecentTransactionDto>>>> GetRecentTransactions([FromQuery] int limit = 20)
        {
            try
            {
                limit = Math.Clamp(limit, 1, 100);

                var packages = await _context.CreditPackages.AsNoTracking().ToListAsync();

                var transactions = await _context.CreditTransactions
                    .Include(t => t.User)
                    .AsNoTracking()
                    .Where(t => (t.Type == "TopUp" || t.Type == "Subscription") && t.Status == "Paid")
                    .OrderByDescending(t => t.CreatedAt)
                    .Take(limit)
                    .ToListAsync();

                var result = transactions.Select(t =>
                {
                    var isSub = string.Equals(t.Type, "Subscription", StringComparison.OrdinalIgnoreCase);

                    string pkgName = t.Description ?? (isSub ? "Gói Hội Viên Tháng" : "Gói Nạp Credit");
                    if (pkgName.StartsWith("Đăng ký ", StringComparison.OrdinalIgnoreCase))
                    {
                        pkgName = pkgName.Substring("Đăng ký ".Length).Trim();
                    }
                    else if (pkgName.StartsWith("Nạp ", StringComparison.OrdinalIgnoreCase))
                    {
                        pkgName = pkgName.Substring("Nạp ".Length).Trim();
                    }

                    decimal vndAmount = ResolveTransactionVndAmount(t, isSub, pkgName, packages);

                    var userName = t.User != null
                        ? (!string.IsNullOrWhiteSpace(t.User.FullName) ? t.User.FullName : (t.User.UserName ?? "Học viên"))
                        : "Học viên";
                    var email = t.User?.Email ?? "N/A";

                    string method = "VietQR PayOS";
                    if (!string.IsNullOrEmpty(t.Description) && t.Description.Contains("[Mock]", StringComparison.OrdinalIgnoreCase))
                    {
                        method = "VietQR PayOS (Thử nghiệm)";
                    }

                    return new AdminRecentTransactionDto
                    {
                        Id = $"TX-{t.Id:D5}",
                        UserId = t.UserId,
                        User = userName,
                        Email = email,
                        PackageName = pkgName,
                        Type = isSub ? "subscription" : "credit",
                        Amount = vndAmount,
                        Credits = t.Amount,
                        Status = t.Status,
                        Method = method,
                        CreatedAt = t.CreatedAt
                    };
                }).ToList();

                return Ok(ApiResponse<IEnumerable<AdminRecentTransactionDto>>.Ok(result, "Lấy lịch sử giao dịch mua thành công."));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi xảy ra khi lấy danh sách giao dịch mua gần đây.");
                return StatusCode(500, ApiResponse<IEnumerable<AdminRecentTransactionDto>>.Fail("Lỗi hệ thống khi tải lịch sử giao dịch."));
            }
        }

        /// <summary>
        /// GET: /api/admin/credits/packages/revenue-summary?range=day|week|month|year
        /// Tổng hợp doanh thu thực tế từ toàn bộ các giao dịch TopUp &amp; Subscription thành công (Status = Paid, kể cả Mock).
        /// </summary>
        [HttpGet("revenue-summary")]
        public async Task<ActionResult<ApiResponse<AdminRevenueSummaryDto>>> GetRevenueSummary([FromQuery] string range = "day")
        {
            try
            {
                var normalizedRange = (range ?? "day").Trim().ToLowerInvariant();
                if (normalizedRange is not ("day" or "week" or "month" or "year"))
                {
                    normalizedRange = "day";
                }

                var packages = await _context.CreditPackages.AsNoTracking().ToListAsync();

                // Lấy toàn bộ giao dịch TopUp & Subscription (để tính doanh thu Paid và tỷ lệ thành công)
                var allPurchaseTx = await _context.CreditTransactions
                    .AsNoTracking()
                    .Where(t => t.Type == "TopUp" || t.Type == "Subscription")
                    .ToListAsync();

                // Múi giờ Việt Nam (UTC+7)
                var vnOffset = TimeSpan.FromHours(7);
                var nowVn = DateTime.UtcNow.Add(vnOffset);
                var todayVn = nowVn.Date;

                DateTime periodStartVn;
                DateTime periodEndVn;
                DateTime prevPeriodStartVn;
                DateTime prevPeriodEndVn;

                var buckets = new List<(DateTime StartVn, DateTime EndVn, RevenueDataPointDto Point)>();

                if (normalizedRange == "day")
                {
                    // 7 ngày gần nhất tính tới hôm nay
                    periodStartVn = todayVn.AddDays(-6);
                    periodEndVn = todayVn.AddDays(1);
                    prevPeriodStartVn = periodStartVn.AddDays(-7);
                    prevPeriodEndVn = periodStartVn;

                    for (int i = 0; i < 7; i++)
                    {
                        var d = periodStartVn.AddDays(i);
                        var dowShort = d.DayOfWeek switch
                        {
                            DayOfWeek.Monday => "T2",
                            DayOfWeek.Tuesday => "T3",
                            DayOfWeek.Wednesday => "T4",
                            DayOfWeek.Thursday => "T5",
                            DayOfWeek.Friday => "T6",
                            DayOfWeek.Saturday => "T7",
                            _ => "CN"
                        };
                        var dowFull = d.DayOfWeek switch
                        {
                            DayOfWeek.Monday => "Thứ Hai",
                            DayOfWeek.Tuesday => "Thứ Ba",
                            DayOfWeek.Wednesday => "Thứ Tư",
                            DayOfWeek.Thursday => "Thứ Năm",
                            DayOfWeek.Friday => "Thứ Sáu",
                            DayOfWeek.Saturday => "Thứ Bảy",
                            _ => "Chủ Nhật"
                        };
                        var todaySuffix = d == todayVn ? " (Hôm nay)" : string.Empty;

                        buckets.Add((d, d.AddDays(1), new RevenueDataPointDto
                        {
                            Key = $"d-{d:yyyyMMdd}",
                            Label = $"{dowShort} ({d:dd/MM})",
                            FullLabel = $"{dowFull}, {d:dd/MM/yyyy}{todaySuffix}"
                        }));
                    }
                }
                else if (normalizedRange == "week")
                {
                    // 4 tuần gần nhất (mỗi tuần 7 ngày, tuần 4 kết thúc vào hôm nay)
                    periodStartVn = todayVn.AddDays(-27);
                    periodEndVn = todayVn.AddDays(1);
                    prevPeriodStartVn = periodStartVn.AddDays(-28);
                    prevPeriodEndVn = periodStartVn;

                    for (int w = 0; w < 4; w++)
                    {
                        var ws = periodStartVn.AddDays(w * 7);
                        var we = ws.AddDays(7);
                        var weInclusive = we.AddDays(-1);
                        buckets.Add((ws, we, new RevenueDataPointDto
                        {
                            Key = $"w-{w + 1}",
                            Label = $"Tuần {w + 1}",
                            FullLabel = $"Tuần {w + 1} ({ws:dd/MM} - {weInclusive:dd/MM/yyyy})"
                        }));
                    }
                }
                else if (normalizedRange == "month")
                {
                    // 12 tháng của năm hiện tại
                    int year = todayVn.Year;
                    periodStartVn = new DateTime(year, 1, 1);
                    periodEndVn = new DateTime(year + 1, 1, 1);
                    prevPeriodStartVn = new DateTime(year - 1, 1, 1);
                    prevPeriodEndVn = periodStartVn;

                    for (int m = 1; m <= 12; m++)
                    {
                        var ms = new DateTime(year, m, 1);
                        var me = ms.AddMonths(1);
                        var currentSuffix = m == todayVn.Month ? " (Hiện tại)" : string.Empty;
                        buckets.Add((ms, me, new RevenueDataPointDto
                        {
                            Key = $"m-{m}",
                            Label = $"T{m}",
                            FullLabel = $"Tháng {m:D2}/{year}{currentSuffix}"
                        }));
                    }
                }
                else
                {
                    // 3 năm gần nhất
                    int currentYear = todayVn.Year;
                    int startYear = currentYear - 2;
                    periodStartVn = new DateTime(startYear, 1, 1);
                    periodEndVn = new DateTime(currentYear + 1, 1, 1);
                    prevPeriodStartVn = new DateTime(startYear - 3, 1, 1);
                    prevPeriodEndVn = periodStartVn;

                    for (int y = startYear; y <= currentYear; y++)
                    {
                        var ys = new DateTime(y, 1, 1);
                        var ye = new DateTime(y + 1, 1, 1);
                        buckets.Add((ys, ye, new RevenueDataPointDto
                        {
                            Key = $"y-{y}",
                            Label = y == currentYear ? $"{y} (YTD)" : $"{y}",
                            FullLabel = y == currentYear ? $"Năm {y} (Đang diễn ra)" : $"Năm {y}"
                        }));
                    }
                }

                decimal currentPeriodRevenue = 0;
                decimal prevPeriodRevenue = 0;
                int paidInPeriod = 0;
                int totalAttemptsInPeriod = 0;

                // Gom nhóm Top gói bán chạy (tính trên toàn bộ giao dịch Paid trong kỳ; nếu kỳ hiện tại chưa có thì lấy toàn lịch sử)
                var packageStatsInPeriod = new Dictionary<string, (string Name, string Type, int Orders, decimal Revenue)>(StringComparer.OrdinalIgnoreCase);
                var packageStatsAllTime = new Dictionary<string, (string Name, string Type, int Orders, decimal Revenue)>(StringComparer.OrdinalIgnoreCase);

                foreach (var tx in allPurchaseTx)
                {
                    var createdVn = tx.CreatedAt.Kind == DateTimeKind.Utc
                        ? tx.CreatedAt.Add(vnOffset)
                        : DateTime.SpecifyKind(tx.CreatedAt, DateTimeKind.Utc).Add(vnOffset);

                    bool isPaid = string.Equals(tx.Status, "Paid", StringComparison.OrdinalIgnoreCase);
                    bool inCurrentPeriod = createdVn >= periodStartVn && createdVn < periodEndVn;
                    bool inPrevPeriod = createdVn >= prevPeriodStartVn && createdVn < prevPeriodEndVn;

                    if (inCurrentPeriod)
                    {
                        totalAttemptsInPeriod++;
                        if (isPaid) paidInPeriod++;
                    }

                    if (!isPaid) continue;

                    bool isSub = string.Equals(tx.Type, "Subscription", StringComparison.OrdinalIgnoreCase);
                    string rawPkgName = ExtractCleanPackageName(tx, isSub, packages);
                    decimal vndAmount = ResolveTransactionVndAmount(tx, isSub, rawPkgName, packages);

                    // Cập nhật bảng xếp hạng toàn thời gian
                    var allKey = $"{(isSub ? "sub" : "cred")}:{rawPkgName}";
                    if (packageStatsAllTime.TryGetValue(allKey, out var existingAll))
                    {
                        packageStatsAllTime[allKey] = (existingAll.Name, existingAll.Type, existingAll.Orders + 1, existingAll.Revenue + vndAmount);
                    }
                    else
                    {
                        packageStatsAllTime[allKey] = (rawPkgName, isSub ? "subscription" : "credit", 1, vndAmount);
                    }

                    if (inCurrentPeriod)
                    {
                        currentPeriodRevenue += vndAmount;

                        if (packageStatsInPeriod.TryGetValue(allKey, out var existingP))
                        {
                            packageStatsInPeriod[allKey] = (existingP.Name, existingP.Type, existingP.Orders + 1, existingP.Revenue + vndAmount);
                        }
                        else
                        {
                            packageStatsInPeriod[allKey] = (rawPkgName, isSub ? "subscription" : "credit", 1, vndAmount);
                        }

                        var bucket = buckets.FirstOrDefault(b => createdVn >= b.StartVn && createdVn < b.EndVn);
                        if (bucket.Point != null)
                        {
                            if (isSub)
                            {
                                bucket.Point.SubscriptionRevenue += vndAmount;
                                bucket.Point.SubscriptionCount += 1;
                            }
                            else
                            {
                                bucket.Point.CreditRevenue += vndAmount;
                                bucket.Point.CreditCount += 1;
                            }
                        }
                    }
                    else if (inPrevPeriod)
                    {
                        prevPeriodRevenue += vndAmount;
                    }
                }

                double? growthPercent = null;
                if (prevPeriodRevenue > 0)
                {
                    growthPercent = Math.Round((double)((currentPeriodRevenue - prevPeriodRevenue) / prevPeriodRevenue) * 100.0, 1);
                }
                else if (currentPeriodRevenue > 0)
                {
                    growthPercent = 100.0;
                }

                double successRate = totalAttemptsInPeriod > 0
                    ? Math.Round((double)paidInPeriod / totalAttemptsInPeriod * 100.0, 1)
                    : 100.0;

                var statsSource = packageStatsInPeriod.Count > 0 ? packageStatsInPeriod : packageStatsAllTime;
                var topPackages = statsSource.Values
                    .OrderByDescending(v => v.Revenue)
                    .Take(8)
                    .Select((v, idx) =>
                    {
                        string? badge = idx == 0 ? "DOANH THU #1"
                            : v.Type == "subscription" ? "GÓI THÁNG"
                            : "NẠP LẺ";
                        string badgeColor = idx == 0 ? "bg-amber-500"
                            : v.Type == "subscription" ? "bg-[#0878EE]"
                            : "bg-slate-600";

                        return new AdminTopPackageDto
                        {
                            Id = $"pkg-{idx + 1}",
                            Name = v.Name,
                            Type = v.Type,
                            Price = v.Orders > 0 ? Math.Round(v.Revenue / v.Orders, 0) : 0,
                            Orders = v.Orders,
                            Revenue = v.Revenue,
                            Badge = badge,
                            BadgeColor = badgeColor
                        };
                    })
                    .ToList();

                var summary = new AdminRevenueSummaryDto
                {
                    Range = normalizedRange,
                    GrowthPercent = growthPercent,
                    SuccessRatePercent = successRate,
                    TimeSeries = buckets.Select(b => b.Point).ToList(),
                    TopPackages = topPackages
                };

                return Ok(ApiResponse<AdminRevenueSummaryDto>.Ok(summary, "Tổng hợp báo cáo doanh thu thành công."));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Lỗi xảy ra khi tổng hợp báo cáo doanh thu.");
                return StatusCode(500, ApiResponse<AdminRevenueSummaryDto>.Fail("Lỗi hệ thống khi tổng hợp báo cáo doanh thu."));
            }
        }

        private static string ExtractCleanPackageName(CreditTransaction t, bool isSub, List<CreditPackage> packages)
        {
            if (isSub)
            {
                if (!string.IsNullOrWhiteSpace(t.SubscriptionPlanId))
                {
                    var knownPlan = SubscriptionPlanCatalog.Find(t.SubscriptionPlanId);
                    if (knownPlan != null) return knownPlan.Name;
                }

                var desc = t.Description ?? string.Empty;
                if (desc.Contains("promax", StringComparison.OrdinalIgnoreCase) ||
                    desc.Contains("Chuyên Sâu", StringComparison.OrdinalIgnoreCase) ||
                    t.Amount >= 2500)
                {
                    return "Gói Tháng Pro Max (Chuyên Sâu)";
                }

                return "Gói Tháng Pro (Cơ Bản)";
            }

            // Gói nạp Credit lẻ
            var matchedPkg = packages.FirstOrDefault(p =>
                p.Credits == t.Amount ||
                (!string.IsNullOrEmpty(p.Name) && !string.IsNullOrEmpty(t.Description) &&
                 t.Description.Contains(p.Name, StringComparison.OrdinalIgnoreCase)));

            if (matchedPkg != null)
            {
                return $"{matchedPkg.Name} ({matchedPkg.Credits} Credits)";
            }

            string clean = (t.Description ?? $"Gói Nạp Credit ({t.Amount} Credits)")
                .Replace("[Mock]", string.Empty, StringComparison.OrdinalIgnoreCase)
                .Trim();

            if (clean.StartsWith("Nạp ", StringComparison.OrdinalIgnoreCase))
            {
                clean = clean.Substring("Nạp ".Length).Trim();
            }

            return string.IsNullOrWhiteSpace(clean) ? $"Gói Nạp Credit ({t.Amount} Credits)" : clean;
        }

        private static decimal ResolveTransactionVndAmount(CreditTransaction t, bool isSub, string pkgName, List<CreditPackage> packages)
        {
            if (t.AmountVnd > 0)
            {
                return t.AmountVnd;
            }

            if (isSub)
            {
                if (pkgName.Contains("promax", StringComparison.OrdinalIgnoreCase) ||
                    pkgName.Contains("Chuyên Sâu", StringComparison.OrdinalIgnoreCase) ||
                    t.Amount >= 2500)
                {
                    return 349000;
                }
                return 199000;
            }

            var matchedPkg = packages.FirstOrDefault(p =>
                p.Credits == t.Amount ||
                (!string.IsNullOrEmpty(p.Name) && pkgName.Contains(p.Name, StringComparison.OrdinalIgnoreCase)));

            if (matchedPkg != null)
            {
                return matchedPkg.Price;
            }

            return t.Amount * 350;
        }

        /// <summary>
        /// GET: /api/admin/credits/packages/payment-mode
        /// Lấy trạng thái hiện tại của chế độ thanh toán (PayOS Thật hay Mock Test).
        /// </summary>
        [HttpGet("payment-mode")]
        public async Task<ActionResult<ApiResponse<PaymentModeStatusDto>>> GetPaymentMode(
            [FromServices] Microsoft.Extensions.Options.IOptions<PayOsSettings>? payOsOptions = null,
            [FromServices] ISystemSettingsService? systemSettingsService = null)
        {
            var isConfigured = payOsOptions?.Value?.IsConfigured ?? false;
            var isMockMode = systemSettingsService != null
                ? await systemSettingsService.IsPayOsMockPaymentEnabledAsync()
                : false;

            var dto = new PaymentModeStatusDto
            {
                IsMockMode = isMockMode,
                IsPayOsConfigured = isConfigured
            };

            return Ok(ApiResponse<PaymentModeStatusDto>.Ok(dto, "Lấy chế độ thanh toán thành công."));
        }

        /// <summary>
        /// PUT: /api/admin/credits/packages/payment-mode
        /// Bật hoặc tắt chế độ thanh toán thử nghiệm (Mock Mode) trên toàn hệ thống.
        /// </summary>
        [HttpPut("payment-mode")]
        public async Task<ActionResult<ApiResponse<PaymentModeStatusDto>>> UpdatePaymentMode(
            [FromBody] UpdatePaymentModeDto request,
            [FromServices] Microsoft.Extensions.Options.IOptions<PayOsSettings>? payOsOptions = null,
            [FromServices] ISystemSettingsService? systemSettingsService = null)
        {
            var adminUserId = User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("nameid")
                ?? User.FindFirstValue("sub")
                ?? "admin";

            bool persisted = request.IsMockMode;
            if (systemSettingsService != null)
            {
                persisted = await systemSettingsService.SetPayOsMockPaymentEnabledAsync(adminUserId, request.IsMockMode);
            }

            var isConfigured = payOsOptions?.Value?.IsConfigured ?? false;

            _logger.LogInformation("Admin đã chuyển chế độ thanh toán toàn hệ thống sang: {Mode}",
                persisted ? "Mock Test (Nạp thẳng)" : "PayOS Thật (VietQR)");

            var dto = new PaymentModeStatusDto
            {
                IsMockMode = persisted,
                IsPayOsConfigured = isConfigured
            };

            var message = persisted
                ? "Đã bật chế độ Thanh toán Thử nghiệm (Mock Mode) — Học viên bấm mua sẽ được nạp thẳng ngay lập tức!"
                : "Đã chuyển về chế độ Thanh toán PayOS Thật (Quét mã VietQR).";

            return Ok(ApiResponse<PaymentModeStatusDto>.Ok(dto, message));
        }
    }
}
