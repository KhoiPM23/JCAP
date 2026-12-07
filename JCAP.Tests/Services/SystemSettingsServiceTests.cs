using System;
using System.Collections.Generic;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using JCAP.Controllers;
using JCAP.Data;
using JCAP.DTOs.Common;
using JCAP.DTOs.SystemSettings;
using JCAP.Services.Implementations;
using JCAP.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Moq;
using Xunit;

namespace JCAP.Tests.Services;

public class SystemSettingsServiceTests
{
    private static AppDbContext CreateInMemoryContext() =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"SystemSettings_{Guid.NewGuid()}")
            .Options);

    private static IConfiguration BuildConfig(
        bool placementDefault = false,
        bool flashcardDefault = false,
        bool payOsMockDefault = false) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["PlacementTest:EnableSandboxControls"] = placementDefault ? "true" : "false",
                ["Flashcard:EnableSrsDebugTools"] = flashcardDefault ? "true" : "false",
                ["PayOS:AllowMock"] = payOsMockDefault ? "true" : "false"
            })
            .Build();

    private static LearnerFlashcardsController CreateFlashcardsController(
        ISystemSettingsService settingsService,
        Mock<ILearnerFlashcardService>? flashcardMock = null)
    {
        var svc = flashcardMock ?? new Mock<ILearnerFlashcardService>();
        svc.Setup(x => x.SimulateTimeAdvanceAsync(It.IsAny<string>(), It.IsAny<int>()))
            .ReturnsAsync(ApiResponse<bool>.Ok(true, "Simulated"));
        svc.Setup(x => x.ResetUserProgressAsync(It.IsAny<string>()))
            .ReturnsAsync(ApiResponse<bool>.Ok(true, "Reset"));

        var controller = new LearnerFlashcardsController(svc.Object, settingsService);
        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(
                [
                    new Claim(ClaimTypes.NameIdentifier, "learner-1")
                ], "TestAuth"))
            }
        };
        return controller;
    }

    [Fact]
    public async Task GetAdminSettingsAsync_NoDbRows_FallsBackToConfigurationDefaults()
    {
        using var db = CreateInMemoryContext();
        var service = new SystemSettingsService(db, BuildConfig(placementDefault: false, flashcardDefault: true, payOsMockDefault: true));

        var admin = await service.GetAdminSettingsAsync();
        var runtime = await service.GetRuntimeSettingsAsync();

        Assert.False(admin.PlacementSandboxEnabled);
        Assert.True(admin.FlashcardSrsTestEnabled);
        Assert.True(admin.PayOsMockPaymentEnabled);
        Assert.Null(admin.PlacementSandboxUpdatedAtUtc);
        Assert.Null(admin.FlashcardSrsTestUpdatedAtUtc);
        Assert.Null(admin.PayOsMockPaymentUpdatedAtUtc);
        Assert.False(runtime.PlacementSandboxEnabled);
        Assert.True(runtime.FlashcardSrsTestEnabled);
    }

    [Fact]
    public async Task UpdateAdminSettingsAsync_PersistsTogglesAndMetadataInDb()
    {
        using var db = CreateInMemoryContext();
        var service = new SystemSettingsService(db, BuildConfig());

        var res = await service.UpdateAdminSettingsAsync("admin-1", new UpdateAdminSystemSettingsRequestDto
        {
            PlacementSandboxEnabled = true,
            FlashcardSrsTestEnabled = true,
            PayOsMockPaymentEnabled = true,
            CreditSandboxEnabled = true
        });

        Assert.True(res.Success);
        Assert.True(res.Data!.PlacementSandboxEnabled);
        Assert.True(res.Data.FlashcardSrsTestEnabled);
        Assert.True(res.Data.PayOsMockPaymentEnabled);
        Assert.True(res.Data.CreditSandboxEnabled);
        Assert.Equal("admin-1", res.Data.PlacementSandboxUpdatedByUserId);
        Assert.Equal("admin-1", res.Data.FlashcardSrsTestUpdatedByUserId);
        Assert.Equal("admin-1", res.Data.PayOsMockPaymentUpdatedByUserId);
        Assert.Equal("admin-1", res.Data.CreditSandboxUpdatedByUserId);
        Assert.NotNull(res.Data.PlacementSandboxUpdatedAtUtc);
        Assert.NotNull(res.Data.FlashcardSrsTestUpdatedAtUtc);
        Assert.NotNull(res.Data.PayOsMockPaymentUpdatedAtUtc);
        Assert.NotNull(res.Data.CreditSandboxUpdatedAtUtc);

        // Update again to disable one flag and verify existing row updates cleanly
        var res2 = await service.UpdateAdminSettingsAsync("admin-2", new UpdateAdminSystemSettingsRequestDto
        {
            PlacementSandboxEnabled = false,
            FlashcardSrsTestEnabled = true,
            PayOsMockPaymentEnabled = false,
            CreditSandboxEnabled = false
        });

        Assert.True(res2.Success);
        Assert.False(await service.IsPlacementSandboxEnabledAsync());
        Assert.True(await service.IsFlashcardSrsTestEnabledAsync());
        Assert.False(await service.IsPayOsMockPaymentEnabledAsync());
        Assert.False(await service.IsCreditSandboxEnabledAsync());
        Assert.Equal("admin-2", res2.Data!.PlacementSandboxUpdatedByUserId);
        Assert.Equal("admin-2", res2.Data.PayOsMockPaymentUpdatedByUserId);
        Assert.Equal("admin-2", res2.Data.CreditSandboxUpdatedByUserId);
        Assert.Equal(4, await db.SystemSettings.CountAsync());
    }

    [Fact]
    public async Task PayOsMockPayment_DbSettingOverridesConfigAllowMockTrue()
    {
        using var db = CreateInMemoryContext();
        var service = new SystemSettingsService(db, BuildConfig(payOsMockDefault: true));

        // Defaults to config true when no DB row exists
        Assert.True(await service.IsPayOsMockPaymentEnabledAsync());

        // Admin explicitly disables Mock PayOS in DB -> must override PayOS:AllowMock = true
        await service.SetPayOsMockPaymentEnabledAsync("admin-1", false);
        Assert.False(await service.IsPayOsMockPaymentEnabledAsync());

        var admin = await service.GetAdminSettingsAsync();
        Assert.False(admin.PayOsMockPaymentEnabled);
        Assert.Equal("admin-1", admin.PayOsMockPaymentUpdatedByUserId);
    }

    [Fact]
    public async Task LearnerFlashcardsDebugEndpoints_Return403WhenDisabledAnd200WhenEnabled()
    {
        using var db = CreateInMemoryContext();
        var settingsService = new SystemSettingsService(db, BuildConfig());
        var flashcardMock = new Mock<ILearnerFlashcardService>();
        var controller = CreateFlashcardsController(settingsService, flashcardMock);

        // Disabled by default -> 403 Forbidden
        var simDisabled = await controller.SimulateDays(3);
        var resetDisabled = await controller.ResetProgress();

        var simStatus = Assert.IsType<ObjectResult>(simDisabled.Result);
        var resetStatus = Assert.IsType<ObjectResult>(resetDisabled.Result);
        Assert.Equal(403, simStatus.StatusCode);
        Assert.Equal(403, resetStatus.StatusCode);
        flashcardMock.Verify(x => x.SimulateTimeAdvanceAsync(It.IsAny<string>(), It.IsAny<int>()), Times.Never);
        flashcardMock.Verify(x => x.ResetUserProgressAsync(It.IsAny<string>()), Times.Never);

        // Enable in SystemSettings -> 200 OK
        await settingsService.UpdateAdminSettingsAsync("admin-1", new UpdateAdminSystemSettingsRequestDto
        {
            PlacementSandboxEnabled = false,
            FlashcardSrsTestEnabled = true
        });

        var simEnabled = await controller.SimulateDays(3);
        var resetEnabled = await controller.ResetProgress();

        Assert.IsType<OkObjectResult>(simEnabled.Result);
        Assert.IsType<OkObjectResult>(resetEnabled.Result);
        flashcardMock.Verify(x => x.SimulateTimeAdvanceAsync("learner-1", 3), Times.Once);
        flashcardMock.Verify(x => x.ResetUserProgressAsync("learner-1"), Times.Once);
    }
}
