using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using JCAP.Data;
using JCAP.Data.Static;
using JCAP.DTOs.Common;
using JCAP.DTOs.Notification;
using JCAP.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Controllers
{
    [ApiController]
    public class SystemNotificationController : ControllerBase
    {
        private static readonly HashSet<string> AllowedStyles = new(StringComparer.OrdinalIgnoreCase)
        {
            "ANNOUNCEMENT",
            "MAINTENANCE",
            "PROMOTION"
        };

        private static readonly HashSet<string> AllowedPlacements = new(StringComparer.OrdinalIgnoreCase)
        {
            "HOME_DASHBOARD",
            "SCENARIOS",
            "SHADOWING",
            "FLASHCARDS",
            "RESULTS_STAMPS",
            "CREDITS",
            "FEEDBACK",
            "PROFILE_SETTINGS"
        };

        private readonly AppDbContext _dbContext;

        public SystemNotificationController(AppDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        [HttpGet("api/admin/notifications")]
        [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme, Roles = UserRoles.Admin)]
        public async Task<IActionResult> GetAllForAdmin(CancellationToken cancellationToken)
        {
            var items = await _dbContext.SystemNotifications
                .AsNoTracking()
                .OrderByDescending(n => n.UpdatedAt)
                .ThenByDescending(n => n.Id)
                .ToListAsync(cancellationToken);

            var dtos = items.Select(ToDto).ToList();
            return Ok(ApiResponse<List<SystemNotificationDto>>.Ok(dtos));
        }

        [HttpPost("api/admin/notifications")]
        [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme, Roles = UserRoles.Admin)]
        public async Task<IActionResult> Create([FromBody] UpsertSystemNotificationDto dto, CancellationToken cancellationToken)
        {
            var title = (dto?.Title ?? string.Empty).Trim();
            var content = (dto?.Content ?? string.Empty).Trim();
            if (string.IsNullOrEmpty(title))
                return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Vui lòng nhập tiêu đề thông báo."));
            if (string.IsNullOrEmpty(content))
                return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Vui lòng nhập nội dung thông báo."));

            var placements = NormalizePlacements(dto?.Placements);
            if (placements.Count == 0)
                return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Vui lòng chọn ít nhất 1 vị trí hiển thị."));

            if (!TryParseOptionalUtc(dto?.StartAt, out var startAt) || !TryParseOptionalUtc(dto?.EndAt, out var endAt))
                return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Định dạng thời gian không hợp lệ."));

            if (startAt.HasValue && endAt.HasValue && endAt.Value <= startAt.Value)
                return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Thời gian kết thúc phải sau thời gian bắt đầu."));

            var now = DateTime.UtcNow;
            var entity = new SystemNotification
            {
                Title = title.Length > 200 ? title[..200] : title,
                Content = content.Length > 4000 ? content[..4000] : content,
                StyleType = NormalizeStyle(dto?.StyleType),
                PlacementsJson = JsonSerializer.Serialize(placements),
                StartAt = startAt,
                EndAt = endAt,
                IsEnabled = dto?.IsEnabled ?? true,
                CreatedAt = now,
                UpdatedAt = now
            };

            _dbContext.SystemNotifications.Add(entity);
            await _dbContext.SaveChangesAsync(cancellationToken);

            return Ok(ApiResponse<SystemNotificationDto>.Ok(ToDto(entity), "Đã tạo thông báo mới."));
        }

        [HttpPut("api/admin/notifications/{id:int}")]
        [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme, Roles = UserRoles.Admin)]
        public async Task<IActionResult> Update(int id, [FromBody] UpsertSystemNotificationDto dto, CancellationToken cancellationToken)
        {
            var entity = await _dbContext.SystemNotifications.FirstOrDefaultAsync(n => n.Id == id, cancellationToken);
            if (entity == null)
                return NotFound(ApiResponse<SystemNotificationDto>.Fail("Không tìm thấy thông báo."));

            if (dto.Title != null)
            {
                var title = dto.Title.Trim();
                if (string.IsNullOrEmpty(title))
                    return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Tiêu đề thông báo không được để trống."));
                entity.Title = title.Length > 200 ? title[..200] : title;
            }

            if (dto.Content != null)
            {
                var content = dto.Content.Trim();
                if (string.IsNullOrEmpty(content))
                    return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Nội dung thông báo không được để trống."));
                entity.Content = content.Length > 4000 ? content[..4000] : content;
            }

            if (dto.StyleType != null)
            {
                entity.StyleType = NormalizeStyle(dto.StyleType);
            }

            if (dto.Placements != null)
            {
                var placements = NormalizePlacements(dto.Placements);
                if (placements.Count == 0)
                    return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Vui lòng chọn ít nhất 1 vị trí hiển thị."));
                entity.PlacementsJson = JsonSerializer.Serialize(placements);
            }

            if (dto.StartAt != null)
            {
                if (!TryParseOptionalUtc(dto.StartAt, out var startAt))
                    return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Định dạng thời gian bắt đầu không hợp lệ."));
                entity.StartAt = startAt;
            }

            if (dto.EndAt != null)
            {
                if (!TryParseOptionalUtc(dto.EndAt, out var endAt))
                    return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Định dạng thời gian kết thúc không hợp lệ."));
                entity.EndAt = endAt;
            }

            if (entity.StartAt.HasValue && entity.EndAt.HasValue && entity.EndAt.Value <= entity.StartAt.Value)
                return BadRequest(ApiResponse<SystemNotificationDto>.Fail("Thời gian kết thúc phải sau thời gian bắt đầu."));

            if (dto.IsEnabled.HasValue)
            {
                entity.IsEnabled = dto.IsEnabled.Value;
            }

            entity.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(cancellationToken);

            return Ok(ApiResponse<SystemNotificationDto>.Ok(ToDto(entity), "Đã cập nhật thông báo."));
        }

        [HttpDelete("api/admin/notifications/{id:int}")]
        [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme, Roles = UserRoles.Admin)]
        public async Task<IActionResult> Delete(int id, CancellationToken cancellationToken)
        {
            var entity = await _dbContext.SystemNotifications.FirstOrDefaultAsync(n => n.Id == id, cancellationToken);
            if (entity == null)
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy thông báo."));

            _dbContext.SystemNotifications.Remove(entity);
            await _dbContext.SaveChangesAsync(cancellationToken);

            return Ok(ApiResponse<object>.Ok(new { id = id.ToString() }, "Đã xoá thông báo."));
        }

        [HttpPost("api/admin/notifications/reset-reads")]
        [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme, Roles = UserRoles.Admin)]
        public async Task<IActionResult> ResetAllReads(CancellationToken cancellationToken)
        {
            var reads = await _dbContext.SystemNotificationReads.ToListAsync(cancellationToken);
            if (reads.Count > 0)
            {
                _dbContext.SystemNotificationReads.RemoveRange(reads);
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            return Ok(ApiResponse<object>.Ok(new { cleared = reads.Count }, "Đã đặt lại trạng thái đã đọc cho toàn bộ học viên."));
        }

        [HttpGet("api/notifications/active")]
        [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme)]
        public async Task<IActionResult> GetActiveForLearner(CancellationToken cancellationToken)
        {
            var userId = GetCurrentUserId();
            var now = DateTime.UtcNow;

            var activeItems = await _dbContext.SystemNotifications
                .AsNoTracking()
                .Where(n => n.IsEnabled
                    && (!n.StartAt.HasValue || n.StartAt.Value <= now)
                    && (!n.EndAt.HasValue || n.EndAt.Value >= now))
                .OrderByDescending(n => n.UpdatedAt)
                .ThenByDescending(n => n.Id)
                .ToListAsync(cancellationToken);

            var activeIds = activeItems.Select(n => n.Id).ToList();
            var readIds = new List<string>();
            if (!string.IsNullOrEmpty(userId) && activeIds.Count > 0)
            {
                readIds = await _dbContext.SystemNotificationReads
                    .AsNoTracking()
                    .Where(r => r.UserId == userId && activeIds.Contains(r.NotificationId))
                    .Select(r => r.NotificationId.ToString())
                    .ToListAsync(cancellationToken);
            }

            var payload = new LearnerActiveNotificationsDto
            {
                Items = activeItems.Select(ToDto).ToList(),
                ReadIds = readIds
            };

            return Ok(ApiResponse<LearnerActiveNotificationsDto>.Ok(payload));
        }

        [HttpPost("api/notifications/{id:int}/read")]
        [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme)]
        public async Task<IActionResult> MarkAsRead(int id, CancellationToken cancellationToken)
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
                return Unauthorized(ApiResponse<object>.Fail("Chưa đăng nhập."));

            var exists = await _dbContext.SystemNotifications.AnyAsync(n => n.Id == id, cancellationToken);
            if (!exists)
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy thông báo."));

            var alreadyRead = await _dbContext.SystemNotificationReads
                .AnyAsync(r => r.UserId == userId && r.NotificationId == id, cancellationToken);

            if (!alreadyRead)
            {
                _dbContext.SystemNotificationReads.Add(new SystemNotificationRead
                {
                    UserId = userId,
                    NotificationId = id,
                    ReadAt = DateTime.UtcNow
                });
                await _dbContext.SaveChangesAsync(cancellationToken);
            }

            return Ok(ApiResponse<object>.Ok(new { id = id.ToString() }));
        }

        [HttpPost("api/notifications/read-all")]
        [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme)]
        public async Task<IActionResult> MarkAllAsRead(CancellationToken cancellationToken)
        {
            var userId = GetCurrentUserId();
            if (string.IsNullOrEmpty(userId))
                return Unauthorized(ApiResponse<object>.Fail("Chưa đăng nhập."));

            var now = DateTime.UtcNow;
            var activeIds = await _dbContext.SystemNotifications
                .AsNoTracking()
                .Where(n => n.IsEnabled
                    && (!n.StartAt.HasValue || n.StartAt.Value <= now)
                    && (!n.EndAt.HasValue || n.EndAt.Value >= now))
                .Select(n => n.Id)
                .ToListAsync(cancellationToken);

            if (activeIds.Count > 0)
            {
                var existingReadIds = await _dbContext.SystemNotificationReads
                    .Where(r => r.UserId == userId && activeIds.Contains(r.NotificationId))
                    .Select(r => r.NotificationId)
                    .ToListAsync(cancellationToken);

                var existingSet = new HashSet<int>(existingReadIds);
                var toAdd = activeIds
                    .Where(id => !existingSet.Contains(id))
                    .Select(id => new SystemNotificationRead
                    {
                        UserId = userId,
                        NotificationId = id,
                        ReadAt = now
                    })
                    .ToList();

                if (toAdd.Count > 0)
                {
                    _dbContext.SystemNotificationReads.AddRange(toAdd);
                    await _dbContext.SaveChangesAsync(cancellationToken);
                }
            }

            return Ok(ApiResponse<object>.Ok(new { marked = activeIds.Count }));
        }

        private string? GetCurrentUserId()
        {
            return User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub")
                ?? User.FindFirstValue("id");
        }

        private static string NormalizeStyle(string? style)
        {
            var normalized = (style ?? string.Empty).Trim().ToUpperInvariant();
            return AllowedStyles.Contains(normalized) ? normalized : "ANNOUNCEMENT";
        }

        private static List<string> NormalizePlacements(List<string>? placements)
        {
            if (placements == null) return new List<string>();
            return placements
                .Select(p => (p ?? string.Empty).Trim().ToUpperInvariant())
                .Where(p => AllowedPlacements.Contains(p))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
        }

        private static bool TryParseOptionalUtc(string? raw, out DateTime? utc)
        {
            utc = null;
            if (string.IsNullOrWhiteSpace(raw)) return true;

            if (DateTimeOffset.TryParse(raw.Trim(), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dto))
            {
                utc = dto.UtcDateTime;
                return true;
            }

            if (DateTime.TryParse(raw.Trim(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var dt))
            {
                utc = DateTime.SpecifyKind(dt, DateTimeKind.Utc);
                return true;
            }

            return false;
        }

        private static DateTime SpecifyUtc(DateTime value)
        {
            return value.Kind == DateTimeKind.Local
                ? value.ToUniversalTime()
                : DateTime.SpecifyKind(value, DateTimeKind.Utc);
        }

        private static SystemNotificationDto ToDto(SystemNotification n)
        {
            List<string> placements;
            try
            {
                placements = JsonSerializer.Deserialize<List<string>>(n.PlacementsJson) ?? new List<string>();
            }
            catch
            {
                placements = new List<string> { "HOME_DASHBOARD" };
            }

            return new SystemNotificationDto
            {
                Id = n.Id.ToString(),
                Title = n.Title,
                Content = n.Content,
                StyleType = n.StyleType,
                Placements = placements,
                StartAt = n.StartAt.HasValue ? SpecifyUtc(n.StartAt.Value).ToString("O") : null,
                EndAt = n.EndAt.HasValue ? SpecifyUtc(n.EndAt.Value).ToString("O") : null,
                IsEnabled = n.IsEnabled,
                CreatedAt = SpecifyUtc(n.CreatedAt).ToString("O"),
                UpdatedAt = SpecifyUtc(n.UpdatedAt).ToString("O")
            };
        }
    }
}

