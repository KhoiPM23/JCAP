using JCAP.Data;
using JCAP.Data.Static;
using JCAP.DTOs.AdminUser;
using JCAP.DTOs.Common;
using JCAP.Models;
using JCAP.Services.Helpers;
using JCAP.Services.Interfaces;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace JCAP.Services.Implementations;

public class AdminUserService : IAdminUserService
{
    private readonly AppDbContext _dbContext;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly IEmailService _emailService;
    private readonly ILogger<AdminUserService> _logger;

    public AdminUserService(
        AppDbContext dbContext,
        UserManager<ApplicationUser> userManager,
        IEmailService emailService,
        ILogger<AdminUserService> logger)
    {
        _dbContext = dbContext;
        _userManager = userManager;
        _emailService = emailService;
        _logger = logger;
    }

    public async Task<ApiResponse<AdminUserPagedResponseDto>> SearchAndFilterUsersAsync(
        AdminUserSearchFilterRequest request,
        CancellationToken cancellationToken = default)
    {
        request ??= new AdminUserSearchFilterRequest();
        int page = request.Page <= 0 ? 1 : request.Page;
        int pageSize = request.PageSize <= 0 ? 10 : Math.Min(request.PageSize, 100);

        var allUsersQuery = _dbContext.Users.AsNoTracking();

        // Tổng thống kê trên toàn hệ thống
        int totalUsersCount = await allUsersQuery.CountAsync(cancellationToken);
        int activeUsersCount = await allUsersQuery.CountAsync(u => u.IsActive, cancellationToken);
        int bannedUsersCount = await allUsersQuery.CountAsync(u => !u.IsActive, cancellationToken);
        int learnerUsersCount = await allUsersQuery.CountAsync(u => u.Role == UserRoles.Learner, cancellationToken);

        var filteredQuery = allUsersQuery;

        // 1. Lọc theo từ khóa tìm kiếm (Họ tên, Email, UserName, ID)
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var kw = request.Search.Trim();
            filteredQuery = filteredQuery.Where(u =>
                (u.FullName != null && EF.Functions.Like(u.FullName, $"%{kw}%")) ||
                (u.Email != null && EF.Functions.Like(u.Email, $"%{kw}%")) ||
                (u.UserName != null && EF.Functions.Like(u.UserName, $"%{kw}%")) ||
                EF.Functions.Like(u.Id, $"%{kw}%"));
        }

        // 2. Lọc theo trạng thái tài khoản (active / banned)
        if (!string.IsNullOrWhiteSpace(request.Status) &&
            !request.Status.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            var st = request.Status.Trim().ToLowerInvariant();
            if (st is "active" or "true" or "unbanned")
            {
                filteredQuery = filteredQuery.Where(u => u.IsActive);
            }
            else if (st is "banned" or "inactive" or "false" or "locked")
            {
                filteredQuery = filteredQuery.Where(u => !u.IsActive);
            }
        }

        // 3. Lọc theo trình độ JLPT (N5, N4, N3)
        if (!string.IsNullOrWhiteSpace(request.JlptLevel) &&
            !request.JlptLevel.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            var lvl = request.JlptLevel.Trim().ToUpperInvariant();
            filteredQuery = filteredQuery.Where(u => u.JLPTLevel == lvl);
        }

        // 4. Lọc theo vai trò (Learner / Admin)
        if (!string.IsNullOrWhiteSpace(request.Role) &&
            !request.Role.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            var roleFilter = request.Role.Trim();
            filteredQuery = filteredQuery.Where(u => u.Role == roleFilter);
        }

        int filteredCount = await filteredQuery.CountAsync(cancellationToken);
        int totalPages = Math.Max(1, (int)Math.Ceiling((double)filteredCount / pageSize));
        if (page > totalPages)
        {
            page = totalPages;
        }

        var users = await filteredQuery
            .OrderByDescending(u => u.CreatedAt)
            .ThenBy(u => u.Email)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var userIds = users.Select(u => u.Id).ToList();

        // Đếm số phiên luyện tập Roleplay của từng học viên trong trang hiện tại
        var sessionCounts = await _dbContext.RoleplaySessions
            .AsNoTracking()
            .Where(s => userIds.Contains(s.UserId) && s.SessionType != "PlacementTest")
            .GroupBy(s => s.UserId)
            .Select(g => new { UserId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.UserId, x => x.Count, cancellationToken);

        var items = users.Select(u => new AdminUserListItemDto
        {
            Id = u.Id,
            Email = u.Email ?? string.Empty,
            FullName = !string.IsNullOrWhiteSpace(u.FullName) ? u.FullName : (u.Email ?? "Chưa cập nhật"),
            Role = string.IsNullOrWhiteSpace(u.Role) ? UserRoles.Learner : u.Role,
            JlptLevel = string.IsNullOrWhiteSpace(u.JLPTLevel) ? "N5" : u.JLPTLevel,
            CreditBalance = u.CreditBalance,
            IsActive = u.IsActive,
            EmailConfirmed = u.EmailConfirmed,
            ProfilePictureUrl = u.ProfilePictureUrl,
            CreatedAt = u.CreatedAt,
            TotalRoleplaySessions = sessionCounts.TryGetValue(u.Id, out var c) ? c : 0
        }).ToList();

        var responseDto = new AdminUserPagedResponseDto
        {
            Items = items,
            TotalCount = filteredCount,
            ActiveCount = activeUsersCount,
            BannedCount = bannedUsersCount,
            LearnerCount = learnerUsersCount,
            Page = page,
            PageSize = pageSize,
            TotalPages = totalPages
        };

        return ApiResponse<AdminUserPagedResponseDto>.Ok(
            responseDto,
            "Lấy danh sách học viên thành công.");
    }

    public async Task<ApiResponse<AdminUserListItemDto>> GetUserByIdAsync(
        string userId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(userId))
        {
            return ApiResponse<AdminUserListItemDto>.Fail("Mã người dùng không hợp lệ.");
        }

        var user = await _dbContext.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        if (user == null)
        {
            return ApiResponse<AdminUserListItemDto>.Fail("Không tìm thấy tài khoản người dùng.");
        }

        var sessionsCount = await _dbContext.RoleplaySessions
            .AsNoTracking()
            .CountAsync(s => s.UserId == user.Id && s.SessionType != "PlacementTest", cancellationToken);

        var dto = new AdminUserListItemDto
        {
            Id = user.Id,
            Email = user.Email ?? string.Empty,
            FullName = !string.IsNullOrWhiteSpace(user.FullName) ? user.FullName : (user.Email ?? "Chưa cập nhật"),
            Role = string.IsNullOrWhiteSpace(user.Role) ? UserRoles.Learner : user.Role,
            JlptLevel = string.IsNullOrWhiteSpace(user.JLPTLevel) ? "N5" : user.JLPTLevel,
            CreditBalance = user.CreditBalance,
            IsActive = user.IsActive,
            EmailConfirmed = user.EmailConfirmed,
            ProfilePictureUrl = user.ProfilePictureUrl,
            CreatedAt = user.CreatedAt,
            TotalRoleplaySessions = sessionsCount
        };

        return ApiResponse<AdminUserListItemDto>.Ok(dto, "Lấy thông tin chi tiết học viên thành công.");
    }

    public async Task<ApiResponse<AdminUserListItemDto>> ChangeUserAccountStatusAsync(
        string targetUserId,
        ChangeUserAccountStatusDto dto,
        string? currentAdminUserId = null,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(targetUserId))
        {
            return ApiResponse<AdminUserListItemDto>.Fail("Mã người dùng không hợp lệ.");
        }

        var user = await _userManager.FindByIdAsync(targetUserId);
        if (user == null)
        {
            return ApiResponse<AdminUserListItemDto>.Fail("Không tìm thấy tài khoản người dùng cần cập nhật.");
        }

        // Không cho phép Admin tự khóa chính mình hoặc khóa tài khoản Admin khác
        if (!dto.IsActive)
        {
            if (!string.IsNullOrWhiteSpace(currentAdminUserId) &&
                string.Equals(user.Id, currentAdminUserId, StringComparison.OrdinalIgnoreCase))
            {
                return ApiResponse<AdminUserListItemDto>.Fail("Không thể tự khóa tài khoản Quản trị viên đang đăng nhập.");
            }

            var roles = await _userManager.GetRolesAsync(user);
            if (string.Equals(user.Role, UserRoles.Admin, StringComparison.OrdinalIgnoreCase) ||
                roles.Any(r => string.Equals(r, UserRoles.Admin, StringComparison.OrdinalIgnoreCase)))
            {
                return ApiResponse<AdminUserListItemDto>.Fail("Không thể khóa tài khoản có vai trò Quản trị viên (Admin).");
            }
        }

        user.IsActive = dto.IsActive;

        // Cập nhật SecurityStamp khi khóa tài khoản để tăng tính bảo mật
        if (!dto.IsActive)
        {
            user.SecurityStamp = Guid.NewGuid().ToString();
        }

        var updateResult = await _userManager.UpdateAsync(user);
        if (!updateResult.Succeeded)
        {
            var errors = updateResult.Errors.Select(e => e.Description).ToList();
            return ApiResponse<AdminUserListItemDto>.Fail("Cập nhật trạng thái tài khoản thất bại.", errors);
        }

        var sessionsCount = await _dbContext.RoleplaySessions
            .AsNoTracking()
            .CountAsync(s => s.UserId == user.Id && s.SessionType != "PlacementTest", cancellationToken);

        var updatedDto = new AdminUserListItemDto
        {
            Id = user.Id,
            Email = user.Email ?? string.Empty,
            FullName = !string.IsNullOrWhiteSpace(user.FullName) ? user.FullName : (user.Email ?? "Chưa cập nhật"),
            Role = string.IsNullOrWhiteSpace(user.Role) ? UserRoles.Learner : user.Role,
            JlptLevel = string.IsNullOrWhiteSpace(user.JLPTLevel) ? "N5" : user.JLPTLevel,
            CreditBalance = user.CreditBalance,
            IsActive = user.IsActive,
            EmailConfirmed = user.EmailConfirmed,
            ProfilePictureUrl = user.ProfilePictureUrl,
            CreatedAt = user.CreatedAt,
            TotalRoleplaySessions = sessionsCount
        };

        var actionText = dto.IsActive
            ? $"Đã mở khóa (Unban) tài khoản '{updatedDto.FullName}' ({updatedDto.Email}) thành công."
            : $"Đã khóa (Ban) tài khoản '{updatedDto.FullName}' ({updatedDto.Email}) thành công.";

        await TrySendAccountEmailAsync(
            user.Email,
            updatedDto.FullName,
            dto.IsActive ? "UNBAN" : "BAN",
            dto.Reason,
            cancellationToken);

        return ApiResponse<AdminUserListItemDto>.Ok(updatedDto, actionText);
    }

    public async Task<ApiResponse<bool>> DeleteUserAsync(
        string targetUserId,
        string? reason = null,
        string? currentAdminUserId = null,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(targetUserId))
        {
            return ApiResponse<bool>.Fail("Mã người dùng không hợp lệ.");
        }

        var user = await _userManager.FindByIdAsync(targetUserId);
        if (user == null)
        {
            return ApiResponse<bool>.Fail("Không tìm thấy tài khoản người dùng cần xóa.");
        }

        if (!string.IsNullOrWhiteSpace(currentAdminUserId) &&
            string.Equals(user.Id, currentAdminUserId, StringComparison.OrdinalIgnoreCase))
        {
            return ApiResponse<bool>.Fail("Không thể tự xóa tài khoản Quản trị viên đang đăng nhập.");
        }

        var roles = await _userManager.GetRolesAsync(user);
        if (string.Equals(user.Role, UserRoles.Admin, StringComparison.OrdinalIgnoreCase) ||
            roles.Any(r => string.Equals(r, UserRoles.Admin, StringComparison.OrdinalIgnoreCase)))
        {
            return ApiResponse<bool>.Fail("Không thể xóa tài khoản có vai trò Quản trị viên (Admin).");
        }

        var recipientEmail = user.Email;
        var fullName = !string.IsNullOrWhiteSpace(user.FullName) ? user.FullName : (user.Email ?? "bạn");

        await using var tx = await _dbContext.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            // Xóa toàn bộ dữ liệu liên quan (đặc biệt các bảng Restrict/NoAction) để tài khoản biến mất hoàn toàn
            await _dbContext.ShadowingSentenceEvaluations.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.ShadowingPracticeProgresses.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.ShadowingPracticeSessions.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);

            await _dbContext.LearnerBehaviorSignals
                .Where(s => s.Session != null && s.Session.UserId == targetUserId)
                .ExecuteDeleteAsync(cancellationToken);
            await _dbContext.RoleplayResults.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.RoleplaySessions.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);

            await _dbContext.CreditTransactions.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);

            await _dbContext.Set<ExploreSpotProgress>().Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.Set<ExplorePrefectureStamp>().Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.Set<ExploreChapterUnlock>().Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);

            await _dbContext.FlashcardQuizAttemptItems
                .Where(i => i.Attempt != null && i.Attempt.UserId == targetUserId)
                .ExecuteDeleteAsync(cancellationToken);
            await _dbContext.FlashcardQuizAttempts.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.FlashcardReviewLogs.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.FlashcardStudySessions.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.LearnerFlashcardProgresses.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.LearnerBookmarks.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.LearnerDailyFlashcardQuotas.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);

            await _dbContext.FeedbackTickets.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);

            await _dbContext.CommunityAttachments
                .Where(a => (a.CommunityComment != null && (a.CommunityComment.AuthorUserId == targetUserId || (a.CommunityComment.CommunityPost != null && a.CommunityComment.CommunityPost.AuthorUserId == targetUserId)))
                         || (a.CommunityPost != null && a.CommunityPost.AuthorUserId == targetUserId))
                .ExecuteDeleteAsync(cancellationToken);
            await _dbContext.CommunityPostUpvotes
                .Where(u => u.UserId == targetUserId || (u.CommunityPost != null && u.CommunityPost.AuthorUserId == targetUserId))
                .ExecuteDeleteAsync(cancellationToken);
            await _dbContext.CommunityComments
                .Where(c => c.AuthorUserId == targetUserId || (c.CommunityPost != null && c.CommunityPost.AuthorUserId == targetUserId))
                .ExecuteDeleteAsync(cancellationToken);
            await _dbContext.CommunityPosts.Where(p => p.AuthorUserId == targetUserId).ExecuteDeleteAsync(cancellationToken);

            await _dbContext.LearnerIntelligenceProfiles.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.LearnerSkillMasteries.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.UserNpcRelationships.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.LearnerMemories.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);
            await _dbContext.CharacterMemories.Where(e => e.UserId == targetUserId).ExecuteDeleteAsync(cancellationToken);

            var deleteResult = await _userManager.DeleteAsync(user);
            if (!deleteResult.Succeeded)
            {
                await tx.RollbackAsync(cancellationToken);
                var errors = deleteResult.Errors.Select(e => e.Description).ToList();
                return ApiResponse<bool>.Fail("Xóa tài khoản thất bại.", errors);
            }

            await tx.CommitAsync(cancellationToken);
        }
        catch (Exception ex)
        {
            await tx.RollbackAsync(cancellationToken);
            _logger.LogError(ex, "Lỗi khi xóa vĩnh viễn tài khoản {UserId}", targetUserId);
            return ApiResponse<bool>.Fail("Không thể xóa tài khoản do còn dữ liệu ràng buộc trên hệ thống.");
        }

        await TrySendAccountEmailAsync(recipientEmail, fullName, "DELETE", reason, cancellationToken);
        return ApiResponse<bool>.Ok(true, $"Đã xóa vĩnh viễn tài khoản '{fullName}' ({recipientEmail}) thành công.");
    }

    private async Task TrySendAccountEmailAsync(
        string? recipientEmail,
        string fullName,
        string actionType,
        string? reason,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(recipientEmail))
        {
            return;
        }

        var subject = actionType switch
        {
            "BAN" => "[JCAP] Thông báo tạm khóa tài khoản",
            "UNBAN" => "[JCAP] Thông báo mở khóa tài khoản",
            _ => "[JCAP] Thông báo xóa tài khoản vĩnh viễn"
        };

        try
        {
            var html = EmailTemplateHelper.BuildAccountStatusNotificationBody(fullName, actionType, reason);
            await _emailService.SendAsync(recipientEmail, subject, html, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể gửi email thông báo {ActionType} tới {Email}", actionType, recipientEmail);
        }
    }
}

