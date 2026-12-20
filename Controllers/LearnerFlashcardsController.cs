using System.Collections.Generic;
using System.Security.Claims;
using System.Threading.Tasks;
using JCAP.DTOs.Common;
using JCAP.DTOs.Flashcard;
using JCAP.Services.Implementations;
using JCAP.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace JCAP.Controllers
{
    [ApiController]
    [Route("api/flashcards")]
    [Authorize]
    public class LearnerFlashcardsController : ControllerBase
    {
        private readonly ILearnerFlashcardService _flashcardService;
        private readonly ISystemSettingsService? _systemSettingsService;

        public LearnerFlashcardsController(
            ILearnerFlashcardService flashcardService,
            ISystemSettingsService? systemSettingsService = null)
        {
            _flashcardService = flashcardService;
            _systemSettingsService = systemSettingsService;
        }

        /// <summary>
        /// Lấy hạn mức (quota) thẻ mới trong ngày của học viên.
        /// </summary>
        [HttpGet("quota")]
        public async Task<ActionResult<ApiResponse<FlashcardQuotaDto>>> GetQuota()
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<FlashcardQuotaDto>.Fail("Chưa xác thực người dùng."));
            }

            var result = await _flashcardService.GetDailyQuotaAsync(userId);
            if (!result.Success)
            {
                return BadRequest(result);
            }
            return Ok(result);
        }

        /// <summary>
        /// Mở khóa thêm thẻ mới trong ngày bằng Credit.
        /// </summary>
        [HttpPost("quota/unlock")]
        public async Task<ActionResult<ApiResponse<FlashcardQuotaDto>>> UnlockExtraQuota()
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<FlashcardQuotaDto>.Fail("Chưa xác thực người dùng."));
            }

            var result = await _flashcardService.UnlockExtraQuotaAsync(userId);
            if (!result.Success)
            {
                return BadRequest(result);
            }
            return Ok(result);
        }

        /// <summary>
        /// UC-55: Xem danh sách các bộ thẻ Flashcard sinh tự động từ các Chủ đề (Topics).
        /// </summary>
        [HttpGet("sets")]
        public async Task<ActionResult<ApiResponse<List<FlashcardSetSummaryDto>>>> GetSets(
            [FromQuery] string? contentType = null,
            [FromQuery] string? jlptLevel = null,
            [FromQuery] string? keyword = null)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<List<FlashcardSetSummaryDto>>.Fail("Chưa xác thực người dùng."));
            }

            var result = await _flashcardService.GetFlashcardSetsAsync(userId, contentType, jlptLevel, keyword);
            return Ok(result);
        }

        /// <summary>
        /// UC-56: Xem chi tiết các thẻ bên trong một bộ thẻ Flashcard kèm trạng thái SRS.
        /// </summary>
        [HttpGet("sets/{topicId:int}/{contentType}")]
        public async Task<ActionResult<ApiResponse<FlashcardSetDetailDto>>> GetSetDetail(
            [FromRoute] int topicId,
            [FromRoute] string contentType)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<FlashcardSetDetailDto>.Fail("Chưa xác thực người dùng."));
            }

            var result = await _flashcardService.GetFlashcardSetDetailAsync(userId, topicId, contentType);
            if (!result.Success)
            {
                return NotFound(result);
            }
            return Ok(result);
        }

        [HttpGet("recommendation-cards")]
        [Authorize(Roles = JCAP.Data.Static.UserRoles.Learner)]
        public async Task<ActionResult<ApiResponse<List<FlashcardCardItemDto>>>> GetRecommendedQuizCards(
            CancellationToken cancellationToken, [FromQuery] string? focusKind, [FromQuery] int? focusId,
            [FromQuery(Name = "card")] string[]? selectedCards, [FromQuery] string? dailyMode = null, [FromQuery] Guid? studyTaskId = null)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
                return Unauthorized(ApiResponse<List<FlashcardCardItemDto>>.Fail("Chưa xác thực người dùng."));

            string? focusKey = null;
            if (focusKind != null || focusId.HasValue)
            {
                if (focusKind is not ("vocabulary" or "grammar") || focusId is null or <= 0)
                    return BadRequest(ApiResponse<List<FlashcardCardItemDto>>.Fail("Mục cần ôn không hợp lệ."));
                focusKey = focusKind == "grammar" ? $"g_{focusId}" : $"v_{focusId}";
            }
            if (selectedCards is { Length: > 0 } &&
                (focusKey != null || selectedCards.Length > FlashcardQuizService.RecommendationQuestionLimit || selectedCards.Any(card => !IsRecommendedCardKey(card))
                    || selectedCards.Distinct(StringComparer.Ordinal).Count() != selectedCards.Length))
                return BadRequest(ApiResponse<List<FlashcardCardItemDto>>.Fail($"Hãy chọn tối đa {FlashcardQuizService.RecommendationQuestionLimit} mục học liệu khác nhau."));

            Response.Headers.CacheControl = "no-store";
            var cards = await _flashcardService.GetRecommendedQuizCardsAsync(userId, cancellationToken, focusKey, selectedCards, dailyMode, studyTaskId);
            return Ok(ApiResponse<List<FlashcardCardItemDto>>.Ok(cards));
        }

        private static bool IsRecommendedCardKey(string? card) =>
            card is { Length: >= 3 and <= 12 } && (card.StartsWith("v_", StringComparison.Ordinal) || card.StartsWith("g_", StringComparison.Ordinal))
                && int.TryParse(card.AsSpan(2), System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out int id)
                && id > 0 && card[2] != '0';

        /// <summary>
        /// UC-54 & UC-57: Bắt đầu một phiên học Flashcard (từ Bộ thẻ Topic, từ Bookmark, hoặc gom thẻ đến hạn DueReview).
        /// </summary>
        [HttpPost("sessions/start")]
        public async Task<ActionResult<ApiResponse<FlashcardSessionDto>>> StartSession([FromBody] StartFlashcardSessionRequestDto request)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<FlashcardSessionDto>.Fail("Chưa xác thực người dùng."));
            }

            var result = await _flashcardService.StartSessionAsync(userId, request);
            if (!result.Success)
            {
                return BadRequest(result);
            }
            return Ok(result);
        }

        /// <summary>
        /// Chấm điểm một thẻ (Again / Good / Easy) ngay trong phiên học.
        /// </summary>
        [HttpPost("sessions/{sessionId:int}/review")]
        public async Task<ActionResult<ApiResponse<FlashcardReviewResultDto>>> SubmitReview(
            [FromRoute] int sessionId,
            [FromBody] SubmitFlashcardReviewRequestDto request)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<FlashcardReviewResultDto>.Fail("Chưa xác thực người dùng."));
            }

            var result = await _flashcardService.SubmitCardReviewAsync(userId, sessionId, request);
            if (!result.Success)
            {
                return BadRequest(result);
            }
            return Ok(result);
        }

        /// <summary>
        /// Kết thúc phiên học (hoặc lưu trạng thái khi thoát phiên giữa chừng) và nhận bảng tổng kết.
        /// </summary>
        [HttpPost("sessions/{sessionId:int}/complete")]
        public async Task<ActionResult<ApiResponse<CompleteFlashcardSessionResponseDto>>> CompleteSession(
            [FromRoute] int sessionId,
            [FromQuery] bool isEarlyExit = false)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<CompleteFlashcardSessionResponseDto>.Fail("Chưa xác thực người dùng."));
            }

            var result = await _flashcardService.CompleteSessionAsync(userId, sessionId, isEarlyExit);
            if (!result.Success)
            {
                return BadRequest(result);
            }
            return Ok(result);
        }

        /// <summary>
        /// UC-58: Xem danh sách lịch sử các phiên ôn tập Flashcard.
        /// </summary>
        [HttpGet("history")]
        public async Task<ActionResult<ApiResponse<List<FlashcardSessionHistoryItemDto>>>> GetHistory()
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<List<FlashcardSessionHistoryItemDto>>.Fail("Chưa xác thực người dùng."));
            }

            var result = await _flashcardService.GetSessionHistoryAsync(userId);
            return Ok(result);
        }

        /// <summary>
        /// UC-58: Xem chi tiết từng lượt lật/chấm thẻ trong một phiên ôn tập.
        /// </summary>
        [HttpGet("history/{sessionId:int}")]
        public async Task<ActionResult<ApiResponse<FlashcardSessionHistoryDetailDto>>> GetHistoryDetail([FromRoute] int sessionId)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<FlashcardSessionHistoryDetailDto>.Fail("Chưa xác thực người dùng."));
            }

            var result = await _flashcardService.GetSessionHistoryDetailAsync(userId, sessionId);
            if (!result.Success)
            {
                return NotFound(result);
            }
            return Ok(result);
        }

        /// <summary>
        /// Giả lập thời gian trôi qua để kiểm thử chu kỳ lặp lại ngắt quãng (SRS) và hạn mức ngày.
        /// </summary>
        [HttpPost("debug/simulate-days")]
        public async Task<ActionResult<ApiResponse<bool>>> SimulateDays([FromQuery] int days = 1)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<bool>.Fail("Chưa xác thực người dùng."));
            }

            if (_systemSettingsService != null && !await _systemSettingsService.IsFlashcardSrsTestEnabledAsync(HttpContext.RequestAborted))
            {
                return StatusCode(403, ApiResponse<bool>.Fail("Bộ công cụ Test SRS Flashcard đang tắt trong Cài đặt hệ thống."));
            }

            var result = await _flashcardService.SimulateTimeAdvanceAsync(userId, days);
            if (!result.Success)
            {
                return BadRequest(result);
            }
            return Ok(result);
        }

        /// <summary>
        /// DEBUG / TEST: Xóa sạch toàn bộ tiến độ và lịch sử flashcard của người dùng hiện tại để test lại từ đầu.
        /// </summary>
        [HttpPost("debug/reset-progress")]
        public async Task<ActionResult<ApiResponse<bool>>> ResetProgress()
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
            {
                return Unauthorized(ApiResponse<bool>.Fail("Chưa xác thực người dùng."));
            }

            if (_systemSettingsService != null && !await _systemSettingsService.IsFlashcardSrsTestEnabledAsync(HttpContext.RequestAborted))
            {
                return StatusCode(403, ApiResponse<bool>.Fail("Bộ công cụ Test SRS Flashcard đang tắt trong Cài đặt hệ thống."));
            }

            var result = await _flashcardService.ResetUserProgressAsync(userId);
            if (!result.Success)
            {
                return BadRequest(result);
            }
            return Ok(result);
        }
    }
}
