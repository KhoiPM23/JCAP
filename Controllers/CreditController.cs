using JCAP.DTOs.Common;
using JCAP.DTOs.Credit;
using JCAP.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using PayOS.Models.Webhooks;
using System.Security.Claims;

namespace JCAP.Controllers
{
    [ApiController]
    [Route("api/credits")]
    public class CreditController : ControllerBase
    {
        private readonly ICreditService _creditService;
        private readonly IWebHostEnvironment _env;
        private readonly ISystemSettingsService? _systemSettingsService;

        public CreditController(
            ICreditService creditService,
            IWebHostEnvironment env,
            ISystemSettingsService? systemSettingsService = null)
        {
            _creditService = creditService;
            _env = env;
            _systemSettingsService = systemSettingsService;
        }

        private async Task<bool> IsCreditSandboxEnabledAsync(CancellationToken cancellationToken = default)
        {
            if (_systemSettingsService != null)
            {
                return await _systemSettingsService.IsCreditSandboxEnabledAsync(cancellationToken);
            }

            return _env.IsDevelopment();
        }

        /// <summary>
        /// UC11: Lấy danh sách các gói nạp credit đang hoạt động
        /// </summary>
        [HttpGet("packages")]
        [AllowAnonymous]
        public async Task<IActionResult> GetPackages()
        {
            var result = await _creditService.GetActivePackagesAsync();
            return Ok(result);
        }

        /// <summary>
        /// Thống kê số lượt mua thành công của các gói hội viên tháng để gán nhãn Phổ biến nhất
        /// </summary>
        [HttpGet("subscription-popularity")]
        [AllowAnonymous]
        public async Task<IActionResult> GetSubscriptionPopularity()
        {
            var result = await _creditService.GetSubscriptionPopularityAsync();
            return Ok(result);
        }

        /// <summary>
        /// UC12: Mua gói credit tạo Payment Link PayOS thật
        /// </summary>
        [HttpPost("purchase")]
        [Authorize]
        public async Task<IActionResult> PurchaseCredit([FromBody] PurchaseCreditRequestDto request)
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<PurchaseCreditResponseDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.PurchasePackageAsync(userId, request.PackageId);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// Mua gói hội viên theo tháng (Subscription Plan) qua PayOS
        /// </summary>
        [HttpPost("purchase-subscription")]
        [Authorize]
        public async Task<IActionResult> PurchaseSubscription([FromBody] PurchaseSubscriptionRequestDto request)
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<PurchaseCreditResponseDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.PurchaseSubscriptionAsync(userId, request);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// UC13: Lấy lịch sử biến động số dư và giao dịch nạp credit của học viên
        /// </summary>
        [HttpGet("history")]
        [Authorize]
        public async Task<IActionResult> GetHistory([FromQuery] int page = 1, [FromQuery] int pageSize = 10)
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<CreditHistoryResponseDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.GetHistoryAsync(userId, page, pageSize);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// Kiểm tra trạng thái đơn hàng sau khi PayOS chuyển hướng về
        /// </summary>
        [HttpGet("verify-order/{orderCode}")]
        [Authorize]
        public async Task<IActionResult> VerifyOrder(long orderCode)
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<CreditTransactionDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.VerifyOrderAsync(userId, orderCode);
            if (!result.Success)
            {
                return NotFound(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// Tiếp tục nạp tiền cho đơn hàng đang ở trạng thái Pending
        /// </summary>
        [HttpPost("continue-payment/{orderCode}")]
        [Authorize]
        public async Task<IActionResult> ContinuePayment(long orderCode)
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<PurchaseCreditResponseDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.ContinuePaymentAsync(userId, orderCode);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// Hủy đơn hàng đang ở trạng thái Pending
        /// </summary>
        [HttpPost("cancel-order/{orderCode}")]
        [Authorize]
        public async Task<IActionResult> CancelOrder(long orderCode)
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<bool>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.CancelOrderAsync(userId, orderCode);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// Webhook IPN tiếp nhận thông báo thanh toán từ PayOS
        /// Bắt buộc xác thực chữ ký số HMAC-SHA256 và cơ chế Idempotency
        /// </summary>
        [HttpPost("/api/webhooks/payos")]
        [AllowAnonymous]
        public async Task<IActionResult> HandlePayOsWebhook([FromBody] Webhook webhook)
        {
            var result = await _creditService.HandlePayOsWebhookAsync(webhook);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// Lấy thông tin hạn ngạch AI Rolling Quota (5 giờ và tuần) được tính toán động từ các phiên học thật
        /// </summary>
        [HttpGet("quota")]
        [Authorize]
        public async Task<IActionResult> GetUserQuota()
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<UserQuotaDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.GetUserQuotaAsync(userId);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// Bật/tắt tùy chọn tự động dùng Credit nạp thêm khi hết hạn mức token gói tháng.
        /// Lưu trực tiếp vào DB (không lưu localStorage). Để bật cần có gói tháng đang hoạt động và CreditBalance &gt;= 5.
        /// </summary>
        [HttpPut("auto-use-credit")]
        [Authorize]
        public async Task<IActionResult> UpdateAutoUseExtraCredits([FromBody] UpdateAutoUseExtraCreditsRequestDto request)
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<AutoUseExtraCreditsResponseDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.UpdateAutoUseExtraCreditsAsync(userId, request?.Enabled ?? false);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// DEBUG / TEST (điều khiển bởi công tắc "Test token và credit" trong Cài đặt hệ thống): Bật/tắt chế độ Test (Sandbox).
        /// Khi bật: chụp lại toàn bộ trạng thái thật hiện tại rồi reset về 0 xu &amp; không có gói.
        /// Khi tắt: luôn cho phép khôi phục nguyên trạng số dư thật, gói tháng thật và dọn các giao dịch Sandbox.
        /// </summary>
        [HttpPost("debug/sandbox")]
        [Authorize]
        public async Task<IActionResult> ToggleSandboxMode([FromQuery] bool enabled = true, CancellationToken cancellationToken = default)
        {
            if (enabled && !await IsCreditSandboxEnabledAsync(cancellationToken))
            {
                return StatusCode(403, ApiResponse<UserQuotaDto>.Fail("Chế độ Test token và credit đang tắt trong Cài đặt hệ thống."));
            }

            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<UserQuotaDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.ToggleSandboxModeAsync(userId, enabled);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// DEBUG / TEST: Gán nhanh gói tháng (plan-pro / plan-promax) trong chế độ Test.
        /// </summary>
        [HttpPost("debug/grant-subscription")]
        [Authorize]
        public async Task<IActionResult> SimulateGrantSubscription([FromQuery] string planId = "plan-pro", CancellationToken cancellationToken = default)
        {
            if (!await IsCreditSandboxEnabledAsync(cancellationToken))
            {
                return StatusCode(403, ApiResponse<UserQuotaDto>.Fail("Chế độ Test token và credit đang tắt trong Cài đặt hệ thống."));
            }

            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<UserQuotaDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.SimulateGrantSubscriptionAsync(userId, planId);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// DEBUG / TEST: Giả lập thời gian trôi qua (giờ/ngày) để kiểm thử hồi phục hạn mức 5h, tuần và hết hạn gói tháng (30 ngày).
        /// </summary>
        [HttpPost("debug/simulate-time")]
        [Authorize]
        public async Task<IActionResult> SimulateTime([FromQuery] double hours = 0, [FromQuery] int days = 0, CancellationToken cancellationToken = default)
        {
            if (!await IsCreditSandboxEnabledAsync(cancellationToken))
            {
                return StatusCode(403, ApiResponse<UserQuotaDto>.Fail("Chế độ Test token và credit đang tắt trong Cài đặt hệ thống."));
            }

            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<UserQuotaDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.SimulateTimeAdvanceAsync(userId, hours, days);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// DEBUG / TEST: Giả lập dùng hết hạn mức 5h hoặc tuần của gói tháng để kiểm thử chặn cuộc trò chuyện &amp; công tắc tự dùng Credit.
        /// </summary>
        [HttpPost("debug/exhaust-quota")]
        [Authorize]
        public async Task<IActionResult> SimulateExhaustQuota([FromQuery] string scope = "5h", CancellationToken cancellationToken = default)
        {
            if (!await IsCreditSandboxEnabledAsync(cancellationToken))
            {
                return StatusCode(403, ApiResponse<UserQuotaDto>.Fail("Chế độ Test token và credit đang tắt trong Cài đặt hệ thống."));
            }

            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<UserQuotaDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.SimulateExhaustQuotaAsync(userId, scope);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        /// <summary>
        /// DEBUG / TEST: Đặt nhanh số dư CreditBalance của người dùng hiện tại để kiểm thử ngưỡng tối thiểu 5 credit.
        /// </summary>
        [HttpPost("debug/set-credits")]
        [Authorize]
        public async Task<IActionResult> SimulateSetCredits([FromQuery] int amount = 0, CancellationToken cancellationToken = default)
        {
            if (!await IsCreditSandboxEnabledAsync(cancellationToken))
            {
                return StatusCode(403, ApiResponse<UserQuotaDto>.Fail("Chế độ Test token và credit đang tắt trong Cài đặt hệ thống."));
            }

            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<UserQuotaDto>.Fail("Chưa đăng nhập hoặc phiên đăng nhập không hợp lệ."));
            }

            var result = await _creditService.SimulateSetCreditBalanceAsync(userId, amount);
            if (!result.Success)
            {
                return BadRequest(result);
            }

            return Ok(result);
        }

        private string? GetCurrentUserId()
        {
            return User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("nameid")
                ?? User.FindFirstValue("sub");
        }
    }
}

