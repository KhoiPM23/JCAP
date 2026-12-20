using JCAP.DTOs.Common;
using JCAP.DTOs.Roleplay;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations
{
    public partial class RoleplayResultService
    {
        /// <summary>Loại giao dịch Credit cho phần thưởng trong app (không phải tiền nạp).</summary>
        public const string RewardTransactionType = "Reward";

        private static readonly TimeSpan VietnamUtcOffset = TimeSpan.FromHours(7);
        private const int MinOmikujiJapaneseUserTurns = 3;
        private const int MinOmikujiScore = 60;

        private static (DateTime StartOfDayUtc, DateTime EndOfDayUtc) GetVietnamDayBoundsUtc(DateTime utcNow)
        {
            var vnNow = utcNow + VietnamUtcOffset;
            var vnStart = vnNow.Date;
            return (vnStart - VietnamUtcOffset, vnStart.AddDays(1) - VietnamUtcOffset);
        }

        private static bool ContainsJapaneseChars(string? text)
        {
            if (string.IsNullOrWhiteSpace(text)) return false;
            return System.Text.RegularExpressions.Regex.IsMatch(text, @"[\u3040-\u30FF\u4E00-\u9FFF]");
        }

        /// <summary>
        /// Nhận thưởng Credit từ quẻ Omikuji của một buổi Hội thoại AI.
        /// Số Credit do server tính từ điểm buổi luyện; mỗi buổi chỉ mở/nhận một lần,
        /// mỗi ngày (theo giờ Việt Nam UTC+7) chỉ nhận Credit tối đa 1 lần và chỉ áp dụng
        /// cho buổi luyện nghiêm túc (đạt buổi hoặc >= 60 điểm, và có >= 3 lượt nói tiếng Nhật thật).
        /// Các buổi chưa đủ điều kiện hoặc vượt giới hạn ngày vẫn mở xem quẻ bình thường nhưng nhận 0 Credit.
        /// </summary>
        public async Task<ApiResponse<ClaimOmikujiResponseDto>> ClaimOmikujiAsync(
            string userId,
            int resultId,
            string? action,
            CancellationToken cancellationToken = default)
        {
            var normalizedAction = action?.Trim().ToLowerInvariant();
            if (normalizedAction != "tied" && normalizedAction != "saved")
            {
                return ApiResponse<ClaimOmikujiResponseDto>.Fail("Cách nhận quẻ không hợp lệ.");
            }

            var result = await _dbContext.RoleplayResults
                .AsNoTracking()
                .FirstOrDefaultAsync(r => r.Id == resultId && r.UserId == userId, cancellationToken);
            if (result == null)
            {
                return ApiResponse<ClaimOmikujiResponseDto>.Fail("Không tìm thấy kết quả buổi luyện.");
            }

            var (rank, baseCredits) = RoleplayRankPolicy.RollOmikuji(result.OverallScore);

            if (result.OmikujiClaimedAt != null)
            {
                return await AlreadyClaimedAsync(userId, rank, result, cancellationToken);
            }

            var now = DateTime.UtcNow;
            var (dayStartUtc, dayEndUtc) = GetVietnamDayBoundsUtc(now);

            // Kiểm tra giới hạn nhận thưởng Credit 1 lần / ngày (theo giờ Việt Nam UTC+7)
            var alreadyRewardedToday = await _dbContext.RoleplayResults
                .AsNoTracking()
                .AnyAsync(r =>
                    r.UserId == userId &&
                    r.Id != result.Id &&
                    r.OmikujiClaimedAt != null &&
                    r.OmikujiClaimedAt >= dayStartUtc &&
                    r.OmikujiClaimedAt < dayEndUtc &&
                    r.OmikujiRewardCredits > 0, cancellationToken);

            // Kiểm tra độ nghiêm túc của buổi hội thoại: Đạt buổi (hoặc >= 60đ) VÀ có >= 3 lượt nói tiếng Nhật thật
            var userTexts = await _dbContext.RoleplayMessages
                .AsNoTracking()
                .Where(m => m.RoleplaySessionId == result.RoleplaySessionId && m.Sender == "User")
                .Select(m => m.JapaneseText)
                .ToListAsync(cancellationToken);
            var japaneseTurnCount = userTexts.Count(ContainsJapaneseChars);
            var isSeriousSession = (result.PassStatus || result.OverallScore >= MinOmikujiScore)
                && japaneseTurnCount >= MinOmikujiJapaneseUserTurns;

            int credits = 0;
            string responseMessage;
            if (!isSeriousSession)
            {
                responseMessage = "Đã mở quẻ Omikuji. Cần đạt buổi (hoặc ≥ 60 điểm) và có ít nhất 3 lượt nói tiếng Nhật để nhận thưởng Credit.";
            }
            else if (alreadyRewardedToday)
            {
                responseMessage = "Đã mở quẻ Omikuji. Hôm nay bạn đã nhận thưởng Credit một lần rồi.";
            }
            else
            {
                credits = baseCredits;
                responseMessage = $"Đã nhận +{credits} Credit.";
            }

            var relational = _dbContext.Database.IsRelational();
            var dbTransaction = relational
                ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
                : null;

            try
            {
                bool claimed;
                if (relational)
                {
                    // Câu UPDATE có điều kiện: hai yêu cầu chạy cùng lúc thì chỉ một bên được affected = 1.
                    var affected = await _dbContext.RoleplayResults
                        .Where(r => r.Id == result.Id && r.UserId == userId && r.OmikujiClaimedAt == null)
                        .ExecuteUpdateAsync(s => s
                            .SetProperty(r => r.OmikujiClaimedAt, now)
                            .SetProperty(r => r.OmikujiRewardCredits, credits)
                            .SetProperty(r => r.OmikujiClaimAction, normalizedAction), cancellationToken);
                    claimed = affected == 1;

                    if (claimed && credits > 0)
                    {
                        await _dbContext.Users
                            .Where(u => u.Id == userId)
                            .ExecuteUpdateAsync(s => s
                                .SetProperty(u => u.CreditBalance, u => u.CreditBalance + credits), cancellationToken);
                    }
                }
                else
                {
                    // InMemory (test): chạy đơn luồng nên kiểm tra rồi ghi là đủ.
                    var tracked = await _dbContext.RoleplayResults.FirstAsync(r => r.Id == result.Id, cancellationToken);
                    claimed = tracked.OmikujiClaimedAt == null;
                    if (claimed)
                    {
                        tracked.OmikujiClaimedAt = now;
                        tracked.OmikujiRewardCredits = credits;
                        tracked.OmikujiClaimAction = normalizedAction;
                        if (credits > 0)
                        {
                            var user = await _dbContext.Users.FirstAsync(u => u.Id == userId, cancellationToken);
                            user.CreditBalance += credits;
                        }
                    }
                }

                if (!claimed)
                {
                    if (dbTransaction != null) await dbTransaction.CommitAsync(cancellationToken);
                    var latest = await _dbContext.RoleplayResults.AsNoTracking()
                        .FirstAsync(r => r.Id == result.Id, cancellationToken);
                    return await AlreadyClaimedAsync(userId, rank, latest, cancellationToken);
                }

                if (credits > 0)
                {
                    _dbContext.CreditTransactions.Add(new CreditTransaction
                    {
                        UserId = userId,
                        Amount = credits,
                        Type = RewardTransactionType,
                        Status = "Paid",
                        Description = $"Thưởng quẻ Omikuji ({rank}) buổi hội thoại \"{Truncate(result.ScenarioTitle, 120)}\"",
                        CreatedAt = now
                    });
                }
                await _dbContext.SaveChangesAsync(cancellationToken);

                if (dbTransaction != null) await dbTransaction.CommitAsync(cancellationToken);

                var balance = await CurrentBalanceAsync(userId, cancellationToken);
                return ApiResponse<ClaimOmikujiResponseDto>.Ok(new ClaimOmikujiResponseDto
                {
                    Rank = rank,
                    Credits = credits,
                    ClaimedAt = DateTime.SpecifyKind(now, DateTimeKind.Utc),
                    Action = normalizedAction,
                    AlreadyClaimed = false,
                    CreditBalance = balance
                }, responseMessage);
            }
            catch
            {
                if (dbTransaction != null) await dbTransaction.RollbackAsync(cancellationToken);
                throw;
            }
            finally
            {
                dbTransaction?.Dispose();
            }
        }

        private async Task<ApiResponse<ClaimOmikujiResponseDto>> AlreadyClaimedAsync(
            string userId,
            string rank,
            RoleplayResult result,
            CancellationToken cancellationToken)
        {
            var balance = await CurrentBalanceAsync(userId, cancellationToken);
            return ApiResponse<ClaimOmikujiResponseDto>.Ok(new ClaimOmikujiResponseDto
            {
                Rank = rank,
                Credits = result.OmikujiRewardCredits ?? 0,
                ClaimedAt = AsUtc(result.OmikujiClaimedAt ?? DateTime.UtcNow),
                Action = result.OmikujiClaimAction ?? "saved",
                AlreadyClaimed = true,
                CreditBalance = balance
            }, "Buổi này đã nhận thưởng quẻ rồi.");
        }

        private async Task<int> CurrentBalanceAsync(string userId, CancellationToken cancellationToken) =>
            await _dbContext.Users.AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => u.CreditBalance)
                .FirstOrDefaultAsync(cancellationToken);

        private static string Truncate(string value, int max) =>
            string.IsNullOrEmpty(value) || value.Length <= max ? value : value[..max];
    }
}
