using JCAP.Data;
using JCAP.Models;
using JCAP.Services.Implementations;
using JCAP.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Moq;

namespace JCAP.Tests.Services
{
    /// <summary>
    /// Thang hạng dùng chung, dấu triện theo đạt/chưa đạt, lọc lịch sử trên toàn bộ dữ liệu
    /// và thưởng Credit thật từ quẻ Omikuji (mỗi buổi một lần).
    /// </summary>
    public class RoleplayResultRankAndOmikujiTests
    {
        private static AppDbContext CreateDb() =>
            new(new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase($"JCAP_RankOmikuji_{Guid.NewGuid()}")
                .Options);

        private static RoleplayResultService CreateService(AppDbContext db) =>
            new(db,
                Mock.Of<IRoleplaySessionSnapshotProvider>(),
                new RoleplayEvaluationService(),
                new Mock<ILogger<RoleplayResultService>>().Object);

        private static RoleplayResult Result(int sessionId, string userId, int score, bool pass,
            string level = "N5", string title = "Gọi món tại quán Ramen", int minutesAgo = 0) => new()
        {
            RoleplaySessionId = sessionId,
            UserId = userId,
            ScenarioTitle = title,
            JLPTLevel = level,
            OverallScore = score,
            PassStatus = pass,
            GeneralFeedbackText = "fb",
            CompletedMissionsSummaryJson = "[]",
            CompletedAt = DateTime.UtcNow.AddMinutes(-minutesAgo)
        };

        private static ApplicationUser User(string id, int balance) => new()
        {
            Id = id,
            UserName = id,
            Email = $"{id}@test.local",
            CreditBalance = balance
        };

        [Theory]
        [InlineData(100, "極")]
        [InlineData(95, "極")]
        [InlineData(94, "優")]
        [InlineData(90, "優")]
        [InlineData(89, "良")]
        [InlineData(80, "良")]
        [InlineData(79, "可")]
        [InlineData(60, "可")]
        [InlineData(59, "研")]
        [InlineData(0, "研")]
        public void KanjiRank_UsesSharedScale_WithPassMarkAt60(int score, string expected)
        {
            Assert.Equal(expected, RoleplayRankPolicy.KanjiRank(score));
        }

        [Fact]
        public void HankoStamp_FollowsPassStatus_NotScore()
        {
            // 85 điểm nhưng còn thiếu nhiệm vụ: chưa đạt thì không được ghi 合格
            Assert.Equal(("Improve", "精進"), RoleplayRankPolicy.HankoStamp(false, 85));
            Assert.Equal(("Improve", "精進"), RoleplayRankPolicy.HankoStamp(false, 98));
            Assert.Equal(("Pass", "合格"), RoleplayRankPolicy.HankoStamp(true, 60));
            Assert.Equal(("Master", "大変よくできました"), RoleplayRankPolicy.HankoStamp(true, 92));
        }

        [Fact]
        public async Task GetHistoryAsync_FiltersByJlptAndKeyword_AcrossAllPages_AndReturnsKanjiRank()
        {
            using var db = CreateDb();
            db.RoleplayResults.AddRange(
                Result(1, "u1", 96, true, "N5", "Gọi món tại quán Ramen", 1),
                Result(2, "u1", 61, true, "N4", "Hỏi đường ở nhà ga", 2),
                Result(3, "u1", 40, false, "N4", "Mua vé tàu ở nhà ga", 3),
                Result(4, "u1", 85, false, "N4", "Phỏng vấn làm thêm", 4),
                Result(5, "u2", 90, true, "N4", "Hỏi đường ở nhà ga", 0));
            await db.SaveChangesAsync();
            var service = CreateService(db);

            // Trang 1 chỉ có 1 dòng, nhưng lọc vẫn đếm trên toàn bộ lịch sử của học viên
            var byLevel = await service.GetHistoryAsync("u1", 1, 1, jlptLevel: "n4");
            Assert.Equal(3, byLevel.Data!.TotalCount);
            Assert.Equal(3, byLevel.Data.TotalPages);
            Assert.All(byLevel.Data.Items, i => Assert.Equal("N4", i.JLPTLevel));

            var byKeyword = await service.GetHistoryAsync("u1", 1, 10, jlptLevel: "N4", search: "nhà ga");
            Assert.Equal(new[] { 2, 3 }, byKeyword.Data!.Items.Select(i => i.RoleplaySessionId).ToArray());

            var all = await service.GetHistoryAsync("u1", 1, 10);
            Assert.Equal(new[] { "極", "可", "研", "良" }, all.Data!.Items.Select(i => i.KanjiRank).ToArray());
        }

        [Fact]
        public async Task GetDetailAsync_StampFollowsPassStatus_ForHighScoreWithMissingMission()
        {
            using var db = CreateDb();
            db.RoleplayResults.Add(Result(7, "u1", 85, false));
            await db.SaveChangesAsync();

            var detail = await CreateService(db).GetDetailAsync("u1", 7);

            Assert.True(detail.Success);
            Assert.Equal("良", detail.Data!.KanjiRank);
            Assert.Equal("Improve", detail.Data.HankoStampType);
            Assert.Equal("精進", detail.Data.HankoStampText);
            Assert.Equal("中吉", detail.Data.OmikujiRank);
            Assert.Equal(10, detail.Data.OmikujiRewardCredits);
            Assert.Null(detail.Data.OmikujiClaimedAt);
        }

        [Fact]
        public async Task ClaimOmikujiAsync_AddsRealCreditsOnce_AndRecordsRewardTransaction()
        {
            using var db = CreateDb();
            db.Users.Add(User("u1", 20));
            var result = Result(8, "u1", 92, true);
            db.RoleplayResults.Add(result);
            await db.SaveChangesAsync();
            var service = CreateService(db);

            var first = await service.ClaimOmikujiAsync("u1", result.Id, "saved");
            var second = await service.ClaimOmikujiAsync("u1", result.Id, "tied");

            Assert.True(first.Success);
            Assert.False(first.Data!.AlreadyClaimed);
            Assert.Equal("大吉", first.Data.Rank);
            Assert.Equal(15, first.Data.Credits);
            Assert.Equal(35, first.Data.CreditBalance);

            Assert.True(second.Success);
            Assert.True(second.Data!.AlreadyClaimed);
            Assert.Equal("saved", second.Data.Action);
            Assert.Equal(35, second.Data.CreditBalance);

            Assert.Equal(35, (await db.Users.SingleAsync()).CreditBalance);
            var tx = Assert.Single(await db.CreditTransactions.ToListAsync());
            Assert.Equal(15, tx.Amount);
            Assert.Equal("Reward", tx.Type);
            Assert.Equal("Paid", tx.Status);

            var detail = await service.GetDetailAsync("u1", result.Id);
            Assert.NotNull(detail.Data!.OmikujiClaimedAt);
            Assert.Equal("saved", detail.Data.OmikujiClaimAction);
        }

        [Fact]
        public async Task ClaimOmikujiAsync_RejectsOtherLearnersResult_AndUnknownAction()
        {
            using var db = CreateDb();
            db.Users.AddRange(User("u1", 0), User("u2", 0));
            var result = Result(9, "u1", 70, true);
            db.RoleplayResults.Add(result);
            await db.SaveChangesAsync();
            var service = CreateService(db);

            Assert.False((await service.ClaimOmikujiAsync("u2", result.Id, "saved")).Success);
            Assert.False((await service.ClaimOmikujiAsync("u1", result.Id, "double")).Success);
            Assert.Empty(await db.CreditTransactions.ToListAsync());
            Assert.All(await db.Users.ToListAsync(), u => Assert.Equal(0, u.CreditBalance));
        }
    }
}
