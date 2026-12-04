using System.Security.Claims;
using JCAP.DTOs.Common;
using JCAP.DTOs.SystemSettings;
using JCAP.Services.Interfaces;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace JCAP.Controllers;

[ApiController]
public class SystemSettingsController : ControllerBase
{
    private readonly ISystemSettingsService _systemSettingsService;

    public SystemSettingsController(ISystemSettingsService systemSettingsService)
    {
        _systemSettingsService = systemSettingsService;
    }

    /// <summary>
    /// GET /api/system-settings/runtime - Các cờ cấu hình runtime phục vụ hiển thị UI cho người dùng đã đăng nhập.
    /// </summary>
    [HttpGet("api/system-settings/runtime")]
    [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme)]
    public async Task<IActionResult> GetRuntimeSettings(CancellationToken cancellationToken)
    {
        var runtime = await _systemSettingsService.GetRuntimeSettingsAsync(cancellationToken);
        return Ok(ApiResponse<SystemRuntimeSettingsDto>.Ok(runtime));
    }

    /// <summary>
    /// GET /api/admin/system-settings - Lấy cấu hình chi tiết trong trang Cài đặt hệ thống của Admin.
    /// </summary>
    [HttpGet("api/admin/system-settings")]
    [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme, Roles = "Admin")]
    public async Task<IActionResult> GetAdminSettings(CancellationToken cancellationToken)
    {
        var settings = await _systemSettingsService.GetAdminSettingsAsync(cancellationToken);
        return Ok(ApiResponse<AdminSystemSettingsDto>.Ok(settings));
    }

    /// <summary>
    /// PUT /api/admin/system-settings - Cập nhật cấu hình Sandbox & Kiểm thử từ trang Admin.
    /// </summary>
    [HttpPut("api/admin/system-settings")]
    [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme, Roles = "Admin")]
    public async Task<IActionResult> UpdateAdminSettings(
        [FromBody] UpdateAdminSystemSettingsRequestDto request,
        CancellationToken cancellationToken)
    {
        var adminUserId = User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue("nameid")
            ?? User.FindFirstValue("sub");

        if (string.IsNullOrEmpty(adminUserId))
        {
            return Unauthorized(ApiResponse<AdminSystemSettingsDto>.Fail("Chưa xác định được tài khoản quản trị viên."));
        }

        var result = await _systemSettingsService.UpdateAdminSettingsAsync(adminUserId, request, cancellationToken);
        if (!result.Success)
        {
            return BadRequest(result);
        }

        return Ok(result);
    }
}
