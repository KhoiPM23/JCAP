using System;
using System.Collections.Generic;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using JCAP.Controllers;
using JCAP.Data;
using JCAP.DTOs.Common;
using JCAP.DTOs.Notification;
using JCAP.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace JCAP.Tests.Controllers
{
    public class SystemNotificationControllerTests
    {
        private static AppDbContext CreateDb(string name)
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase(name)
                .Options;
            return new AppDbContext(options);
        }

        private static SystemNotificationController CreateController(AppDbContext db, string userId, string role = "Learner")
        {
            var controller = new SystemNotificationController(db);
            var claims = new[]
            {
                new Claim(ClaimTypes.NameIdentifier, userId),
                new Claim(ClaimTypes.Role, role)
            };
            controller.ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(claims, "Test"))
                }
            };
            return controller;
        }

        [Fact]
        public async Task AdminCreateToggleAndLearnerActiveReadFlow_WorksAcrossUsers()
        {
            using var db = CreateDb(nameof(AdminCreateToggleAndLearnerActiveReadFlow_WorksAcrossUsers));
            var adminCtrl = CreateController(db, "admin-1", "Admin");
            var learnerCtrl = CreateController(db, "learner-1", "Learner");

            var createRes = await adminCtrl.Create(new UpsertSystemNotificationDto
            {
                Title = "Bảo trì 22h",
                Content = "Hệ thống sẽ bảo trì 15 phút.",
                StyleType = "MAINTENANCE",
                Placements = new List<string> { "HOME_DASHBOARD", "SCENARIOS" },
                IsEnabled = true
            }, CancellationToken.None);

            var okCreate = Assert.IsType<OkObjectResult>(createRes);
            var createdPayload = Assert.IsType<ApiResponse<SystemNotificationDto>>(okCreate.Value);
            Assert.True(createdPayload.Success);
            Assert.NotNull(createdPayload.Data);
            var id = int.Parse(createdPayload.Data!.Id);

            // Learner fetches active notifications and sees it unread
            var activeRes1 = Assert.IsType<OkObjectResult>(await learnerCtrl.GetActiveForLearner(CancellationToken.None));
            var activePayload1 = Assert.IsType<ApiResponse<LearnerActiveNotificationsDto>>(activeRes1.Value);
            Assert.Single(activePayload1.Data!.Items);
            Assert.Empty(activePayload1.Data.ReadIds);

            // Learner marks it as read
            Assert.IsType<OkObjectResult>(await learnerCtrl.MarkAsRead(id, CancellationToken.None));
            var activeRes2 = Assert.IsType<OkObjectResult>(await learnerCtrl.GetActiveForLearner(CancellationToken.None));
            var activePayload2 = Assert.IsType<ApiResponse<LearnerActiveNotificationsDto>>(activeRes2.Value);
            Assert.Contains(id.ToString(), activePayload2.Data!.ReadIds);

            // Admin disables notification -> Learner no longer receives it as active
            Assert.IsType<OkObjectResult>(await adminCtrl.Update(id, new UpsertSystemNotificationDto
            {
                IsEnabled = false
            }, CancellationToken.None));

            var activeRes3 = Assert.IsType<OkObjectResult>(await learnerCtrl.GetActiveForLearner(CancellationToken.None));
            var activePayload3 = Assert.IsType<ApiResponse<LearnerActiveNotificationsDto>>(activeRes3.Value);
            Assert.Empty(activePayload3.Data!.Items);
        }

        [Fact]
        public async Task GetAllForAdminAndLearnerActive_PreserveUtcStartAndEnd_WhenDbReturnsUnspecifiedKind()
        {
            using var db = CreateDb(nameof(GetAllForAdminAndLearnerActive_PreserveUtcStartAndEnd_WhenDbReturnsUnspecifiedKind));
            var adminCtrl = CreateController(db, "admin-1", "Admin");
            var learnerCtrl = CreateController(db, "learner-1", "Learner");

            var startUtc = DateTime.UtcNow.AddMinutes(-10);
            var endUtc = DateTime.UtcNow.AddHours(2);
            var createdUtc = DateTime.UtcNow.AddMinutes(-15);

            var startUnspecified = DateTime.SpecifyKind(startUtc, DateTimeKind.Unspecified);
            var endUnspecified = DateTime.SpecifyKind(endUtc, DateTimeKind.Unspecified);
            var createdUnspecified = DateTime.SpecifyKind(createdUtc, DateTimeKind.Unspecified);

            db.SystemNotifications.Add(new SystemNotification
            {
                Title = "Bảo trì đêm",
                Content = "Kiểm tra mốc UTC",
                StyleType = "MAINTENANCE",
                PlacementsJson = "[\"HOME_DASHBOARD\"]",
                StartAt = startUnspecified,
                EndAt = endUnspecified,
                IsEnabled = true,
                CreatedAt = createdUnspecified,
                UpdatedAt = createdUnspecified
            });
            await db.SaveChangesAsync();

            var expectedStartIso = DateTime.SpecifyKind(startUnspecified, DateTimeKind.Utc).ToString("O");
            var expectedEndIso = DateTime.SpecifyKind(endUnspecified, DateTimeKind.Utc).ToString("O");

            var adminRes = Assert.IsType<OkObjectResult>(await adminCtrl.GetAllForAdmin(CancellationToken.None));
            var adminPayload = Assert.IsType<ApiResponse<List<SystemNotificationDto>>>(adminRes.Value);
            var adminItem = Assert.Single(adminPayload.Data!);
            Assert.Equal(expectedStartIso, adminItem.StartAt);
            Assert.Equal(expectedEndIso, adminItem.EndAt);

            var learnerRes = Assert.IsType<OkObjectResult>(await learnerCtrl.GetActiveForLearner(CancellationToken.None));
            var learnerPayload = Assert.IsType<ApiResponse<LearnerActiveNotificationsDto>>(learnerRes.Value);
            var learnerItem = Assert.Single(learnerPayload.Data!.Items);
            Assert.Equal(expectedStartIso, learnerItem.StartAt);
            Assert.Equal(expectedEndIso, learnerItem.EndAt);

            var explicitStart = new DateTime(2026, 12, 4, 16, 12, 0, DateTimeKind.Utc);
            var createRes = Assert.IsType<OkObjectResult>(await adminCtrl.Create(new UpsertSystemNotificationDto
            {
                Title = "Thông báo giờ chính xác",
                Content = "Test 23:12 VN",
                StyleType = "ANNOUNCEMENT",
                Placements = new List<string> { "HOME_DASHBOARD" },
                StartAt = "2026-12-04T16:12:00.000Z",
                IsEnabled = true
            }, CancellationToken.None));
            var createPayload = Assert.IsType<ApiResponse<SystemNotificationDto>>(createRes.Value);
            Assert.Equal(explicitStart.ToString("O"), createPayload.Data!.StartAt);
        }
    }
}

