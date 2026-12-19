using JCAP.Data;
using JCAP.Models;
using JCAP.Services.Implementations;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace JCAP.Tests.Services;

public class ScenarioServiceTests
{
    private static AppDbContext CreateInMemoryDbContext()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        return new AppDbContext(options);
    }

    [Fact]
    public async Task GetScenariosAsync_ReturnsActiveScenariosWithPublishedLevels()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        dbContext.Scenarios.AddRange(
            new Scenario
            {
                Id = 1,
                Title = "Gọi món Ramen",
                Description = "Giao tiếp quán ăn",
                IsActive = true,
                ScenarioCode = "SCN_RAMEN",
                LevelConfigurations = new List<ScenarioLevelConfiguration>
                {
                    new() { Id = 10, JLPTLevel = "N5", Title = "N5 Ramen", Description = "Ramen N5", Status = "Published" },
                    new() { Id = 11, JLPTLevel = "N4", Title = "N4 Ramen", Description = "Ramen N4", Status = "Draft" }
                }
            },
            new Scenario
            {
                Id = 2,
                Title = "Phỏng vấn Baito",
                Description = "Giao tiếp xin việc",
                IsActive = false,
                ScenarioCode = "SCN_BAITO"
            }
        );
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act
        var response = await service.GetScenariosAsync();

        // Assert
        Assert.True(response.Success);
        Assert.Single(response.Data!);
        Assert.Equal(1, response.Data![0].Id);
        Assert.Equal("Gọi món Ramen", response.Data[0].Title);
        Assert.Single(response.Data[0].SupportedJLPTLevels);
        Assert.Equal("N5", response.Data[0].SupportedJLPTLevels[0]);
    }

    [Fact]
    public async Task GetScenariosAsync_WithSearchQuery_FiltersScenariosByTitleOrDescriptionOrCode()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        dbContext.Scenarios.AddRange(
            new Scenario
            {
                Id = 1,
                Title = "Gọi món Ramen",
                Description = "Giao tiếp quán ăn",
                IsActive = true,
                ScenarioCode = "SCN_RAMEN_01"
            },
            new Scenario
            {
                Id = 2,
                Title = "Phỏng vấn Baito",
                Description = "Giao tiếp xin việc làm thêm",
                IsActive = true,
                ScenarioCode = "SCN_BAITO_01"
            }
        );
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act
        var ramenResponse = await service.GetScenariosAsync("Ramen");
        var baitoResponse = await service.GetScenariosAsync("xin việc");
        var codeResponse = await service.GetScenariosAsync("BAITO");
        var noMatchResponse = await service.GetScenariosAsync("NonExistentQuery");

        // Assert
        Assert.True(ramenResponse.Success);
        Assert.Single(ramenResponse.Data!);
        Assert.Equal("Gọi món Ramen", ramenResponse.Data![0].Title);

        Assert.True(baitoResponse.Success);
        Assert.Single(baitoResponse.Data!);
        Assert.Equal("Phỏng vấn Baito", baitoResponse.Data![0].Title);

        Assert.True(codeResponse.Success);
        Assert.Single(codeResponse.Data!);
        Assert.Equal("Phỏng vấn Baito", codeResponse.Data![0].Title);

        Assert.True(noMatchResponse.Success);
        Assert.Empty(noMatchResponse.Data!);
    }

    [Fact]
    public async Task GetDetailsAsync_ValidId_ReturnsFullScenarioDetails()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        var scenario = new Scenario
        {
            Id = 1,
            Title = "Gọi món Ramen",
            Description = "Giao tiếp quán ăn",
            IsActive = true,
            ScenarioCode = "SCN_RAMEN",
            LevelConfigurations = new List<ScenarioLevelConfiguration>
            {
                new()
                {
                    Id = 10,
                    JLPTLevel = "N5",
                    Title = "Ramen N5",
                    Description = "Mô tả N5",
                    AiPersona = "Nhân viên",
                    CreditCost = 5,
                    Status = "Published",
                    Missions = new List<Mission>
                    {
                        new() { Id = 100, Content = "Gọi mì", Order = 1, CompletionCriteriaJson = "{\"intent\":\"Order\",\"target\":\"Ramen\",\"conditions\":[\"Polite\"]}" }
                    },
                    TargetVocabularies = new List<TargetVocabulary>
                    {
                        new() { Id = 1, Word = "ラーメン", Meaning = "Mì Ramen" }
                    },
                    TargetGrammars = new List<TargetGrammar>
                    {
                        new() { Id = 1, Pattern = "～をお願いします", Meaning = "Cho tôi..." }
                    }
                }
            }
        };
        dbContext.Scenarios.Add(scenario);
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act
        var response = await service.GetDetailsAsync(1);

        // Assert
        Assert.True(response.Success);
        Assert.NotNull(response.Data);
        Assert.Equal("Gọi món Ramen", response.Data!.Title);
        Assert.Single(response.Data.LevelConfigurations);
        Assert.Single(response.Data.LevelConfigurations[0].TargetVocabularies);
        Assert.Single(response.Data.LevelConfigurations[0].TargetGrammars);
        Assert.Single(response.Data.LevelConfigurations[0].Missions);
        Assert.Equal("Order", response.Data.LevelConfigurations[0].Missions[0].CompletionCriteria.Intent);
    }

    [Fact]
    public async Task GetSupportedLevelsAsync_ValidScenario_ReturnsOnlyPublishedLevels()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        dbContext.Scenarios.Add(new Scenario
        {
            Id = 1,
            Title = "Test Scenario",
            IsActive = true,
            LevelConfigurations = new List<ScenarioLevelConfiguration>
            {
                new() { JLPTLevel = "N5", Status = "Published", Title = "N5", Description = "N5" },
                new() { JLPTLevel = "N4", Status = "Published", Title = "N4", Description = "N4" },
                new() { JLPTLevel = "N3", Status = "Draft", Title = "N3", Description = "N3" }
            }
        });
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act
        var response = await service.GetSupportedLevelsAsync(1);

        // Assert
        Assert.True(response.Success);
        Assert.Equal(2, response.Data!.Count);
        Assert.Contains("N5", response.Data);
        Assert.Contains("N4", response.Data);
        Assert.DoesNotContain("N3", response.Data);
    }

    [Fact]
    public async Task GetLevelDetailsAsync_ValidLevel_ReturnsConfigurationAndMissions()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        dbContext.Scenarios.Add(new Scenario
        {
            Id = 1,
            Title = "Test Scenario",
            IsActive = true,
            LevelConfigurations = new List<ScenarioLevelConfiguration>
            {
                new()
                {
                    Id = 10,
                    ScenarioId = 1,
                    JLPTLevel = "N5",
                    Title = "N5 Config",
                    Description = "Mô tả N5",
                    AiPersona = "Phục vụ",
                    CreditCost = 5,
                    Status = "Published",
                    Missions = new List<Mission>
                    {
                        new() { Id = 1, Content = "Chào hỏi", Order = 1, CompletionCriteriaJson = "{\"intent\":\"Greet\",\"target\":\"Staff\",\"conditions\":[\"Say Konnichiwa\"]}" }
                    },
                    TargetVocabularies = new List<TargetVocabulary>
                    {
                        new() { Id = 1, Word = "水", Meaning = "Nước" }
                    }
                }
            }
        });
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act
        var response = await service.GetLevelDetailsAsync(1, "n5");

        // Assert
        Assert.True(response.Success);
        Assert.Equal("N5 Config", response.Data!.Title);
        Assert.Equal("Phục vụ", response.Data.AiPersona);
        Assert.Single(response.Data.Missions);
        Assert.Equal("Greet", response.Data.Missions[0].CompletionCriteria.Intent);
        Assert.Single(response.Data.TargetVocabularies);
    }

    [Fact]
    public async Task CreateScenarioAsync_ValidDto_CreatesScenarioWithLevels()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        var service = new ScenarioService(dbContext);

        var dto = new JCAP.DTOs.Scenario.CreateScenarioDto
        {
            Title = "Kịch bản Mới",
            Description = "Mô tả kịch bản mới",
            ScenarioCode = "SCN_NEW_01",
            IsActive = true,
            LevelConfigurations = new List<JCAP.DTOs.Scenario.CreateScenarioLevelConfigDto>
            {
                new() { JLPTLevel = "N5", Title = "N5 New", Description = "Desc N5", AiPersona = "Nhân viên", CreditCost = 5 }
            }
        };

        // Act
        var response = await service.CreateScenarioAsync(dto);

        // Assert
        Assert.True(response.Success);
        Assert.NotNull(response.Data);
        Assert.Equal("Kịch bản Mới", response.Data!.Title);
        Assert.Equal("SCN_NEW_01", response.Data.ScenarioCode);
        Assert.Single(response.Data.LevelConfigurations);
    }

    [Fact]
    public async Task UpdateScenarioAsync_ValidId_UpdatesScenarioInfo()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        var scenario = new Scenario
        {
            Id = 1,
            Title = "Tên cũ",
            Description = "Mô tả cũ",
            IsActive = true,
            ScenarioCode = "SCN_OLD"
        };
        dbContext.Scenarios.Add(scenario);
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        var updateDto = new JCAP.DTOs.Scenario.UpdateScenarioDto
        {
            Title = "Tên Mới Cập Nhật",
            Description = "Mô tả mới đã sửa",
            ScenarioCode = "SCN_UPDATED",
            IsActive = true
        };

        // Act
        var response = await service.UpdateScenarioAsync(1, updateDto);

        // Assert
        Assert.True(response.Success);
        Assert.Equal("Tên Mới Cập Nhật", response.Data!.Title);
        Assert.Equal("SCN_UPDATED", response.Data.ScenarioCode);
    }

    [Fact]
    public async Task DeleteScenarioAsync_UnusedScenario_HardDeletesScenario()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        var scenario = new Scenario
        {
            Id = 1,
            Title = "Kịch bản sắp xóa",
            Description = "Mô tả",
            IsActive = true
        };
        dbContext.Scenarios.Add(scenario);
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act
        var response = await service.DeleteScenarioAsync(1);

        // Assert
        Assert.True(response.Success);
        Assert.True(response.Data);
        var dbItem = await dbContext.Scenarios.FindAsync(1);
        Assert.Null(dbItem);
    }

    [Fact]
    public async Task DeleteScenarioAsync_WithLearnerSessions_BlocksDeleteAndPreservesScenario()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        var scenario = new Scenario
        {
            Id = 2,
            Title = "Kịch bản có lịch sử",
            Description = "Mô tả",
            IsActive = true,
            LevelConfigurations =
            [
                new ScenarioLevelConfiguration
                {
                    Id = 20,
                    JLPTLevel = "N5",
                    Title = "N5",
                    AiPersona = "Staff"
                }
            ]
        };
        dbContext.Scenarios.Add(scenario);
        dbContext.RoleplaySessions.Add(new RoleplaySession
        {
            Id = 100,
            UserId = "user-1",
            ScenarioLevelConfigurationId = 20,
            Status = "Completed"
        });
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act
        var response = await service.DeleteScenarioAsync(2);

        // Assert
        Assert.False(response.Success);
        Assert.Contains("phiên luyện tập", response.Message ?? string.Empty);
        var dbItem = await dbContext.Scenarios.FindAsync(2);
        Assert.NotNull(dbItem);
        Assert.True(dbItem!.IsActive);
    }

    [Fact]
    public async Task GetTopicsAsync_ReturnsPrimaryTopicsWithScenarioCounts()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        dbContext.LearningTopics.AddRange(
            new LearningTopic { Id = 1, Name = "Ẩm thực", Code = "DINING", Description = "Nhà hàng" },
            new LearningTopic { Id = 2, Name = "Di chuyển", Code = "TRANSPORT", Description = "Giao thông" },
            new LearningTopic { Id = 3, Name = "Đời sống", Code = "DAILY_LIFE", Description = "Sinh hoạt" }
        );
        dbContext.Scenarios.AddRange(
            new Scenario
            {
                Id = 1,
                Title = "Gọi món Ramen",
                Description = "Quán ăn",
                IsActive = true,
                ScenarioCode = "SCN_RAMEN",
                LevelConfigurations = new List<ScenarioLevelConfiguration>
                {
                    new() { Id = 10, JLPTLevel = "N5", Status = "Published" }
                }
            },
            new Scenario
            {
                Id = 2,
                Title = "Hỏi đường tại ga Shinjuku",
                Description = "Ga tàu",
                IsActive = true,
                ScenarioCode = "SCN_TRAIN",
                LevelConfigurations = new List<ScenarioLevelConfiguration>
                {
                    new() { Id = 20, JLPTLevel = "N5", Status = "Published" }
                }
            }
        );
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act
        var result = await service.GetTopicsAsync();

        // Assert
        Assert.True(result.Success);
        Assert.NotNull(result.Data);
        Assert.True(result.Data.Count >= 3);
        var diningTopic = result.Data.FirstOrDefault(t => t.Code == "DINING");
        Assert.NotNull(diningTopic);
        Assert.True(diningTopic!.IsPrimary);
        Assert.Equal(1, diningTopic.ScenarioCount);
    }

    [Fact]
    public async Task GetScenariosAsync_WithTopicFilter_FiltersScenariosCorrectly()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        dbContext.Scenarios.AddRange(
            new Scenario
            {
                Id = 1,
                Title = "Gọi món Ramen",
                Description = "Quán ăn",
                IsActive = true,
                ScenarioCode = "SCN_RAMEN",
                LevelConfigurations = new List<ScenarioLevelConfiguration>
                {
                    new() { Id = 10, JLPTLevel = "N5", Status = "Published" }
                }
            },
            new Scenario
            {
                Id = 2,
                Title = "Hỏi đường tại ga Shinjuku",
                Description = "Ga tàu",
                IsActive = true,
                ScenarioCode = "SCN_TRAIN",
                LevelConfigurations = new List<ScenarioLevelConfiguration>
                {
                    new() { Id = 20, JLPTLevel = "N5", Status = "Published" }
                }
            }
        );
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act
        var result = await service.GetScenariosAsync(topic: "DINING");

        // Assert
        Assert.True(result.Success);
        Assert.NotNull(result.Data);
        Assert.Single(result.Data);
        Assert.Equal("Gọi món Ramen", result.Data[0].Title);
        Assert.Equal("DINING", result.Data[0].TopicCode);
    }


    [Fact]
    public async Task GetTopicsAsync_IncludesDynamicCustomLearningTopics_WhenAddedInDatabase()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        dbContext.LearningTopics.AddRange(
            new LearningTopic { Id = 10, Code = "HOSPITAL", Name = "Y tế & Bệnh viện", IsActive = true },
            new LearningTopic { Id = 11, Code = "INACTIVE_TOPIC", Name = "Chủ đề ẩn", IsActive = false }
        );
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act
        var result = await service.GetTopicsAsync();

        // Assert
        Assert.True(result.Success);
        Assert.NotNull(result.Data);
        Assert.Contains(result.Data, t => t.Code == "HOSPITAL" && t.Name == "Y tế & Bệnh viện");
        Assert.DoesNotContain(result.Data, t => t.Code == "INACTIVE_TOPIC");
        Assert.Contains(result.Data, t => t.Code == "DINING" && t.IsPrimary);
        Assert.Contains(result.Data, t => t.Code == "TRANSPORT" && t.IsPrimary);
        Assert.Contains(result.Data, t => t.Code == "DAILY_LIFE" && t.IsPrimary);
    }

    [Fact]
    public void ResolveScenarioTopicCode_DistinguishesBaitoAndCrossStreetFromFalseKeywordMatches()
    {
        var baito = new Scenario
        {
            ScenarioCode = "SCN_BAITO_01",
            Title = "Phỏng vấn xin việc làm thêm (Baito)",
            Description = "Luyện tập phỏng vấn xin việc làm thêm tại cửa hàng tiện lợi hoặc quán ăn tại Nhật Bản."
        };
        var elderly = new Scenario
        {
            ScenarioCode = "SCN_HELP_ELDER_01",
            Title = "Giúp cụ già băng qua đường",
            Description = "Hỗ trợ người cao tuổi di chuyển an toàn qua ngã tư."
        };

        Assert.Equal("STUDY_WORK", ScenarioService.ResolveScenarioTopicCode(baito));
        Assert.Equal("DAILY_LIFE", ScenarioService.ResolveScenarioTopicCode(elderly));
    }

    [Fact]
    public async Task CreateScenarioAsync_RejectsDuplicateScenarioCode_CaseInsensitive()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        dbContext.Scenarios.Add(new Scenario
        {
            Id = 1,
            Title = "Gọi món Ramen",
            Description = "Giao tiếp quán ăn",
            ScenarioCode = "SCN_RAMEN_01",
            IsActive = true
        });
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);
        var dto = new JCAP.DTOs.Scenario.CreateScenarioDto
        {
            Title = "Kịch bản trùng mã",
            Description = "Mô tả",
            ScenarioCode = "scn_ramen_01",
            IsActive = true
        };

        // Act
        var result = await service.CreateScenarioAsync(dto);

        // Assert
        Assert.False(result.Success);
        Assert.Contains("SCN_RAMEN_01", result.Message);
        Assert.Equal(1, await dbContext.Scenarios.CountAsync());
    }

    [Fact]
    public async Task CreateScenarioAsync_GeneratesUniqueCode_WhenScenarioCodeIsBlank()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        var service = new ScenarioService(dbContext);
        var dto = new JCAP.DTOs.Scenario.CreateScenarioDto
        {
            Title = "Kịch bản tự sinh mã",
            Description = "Mô tả",
            ScenarioCode = "",
            IsActive = true
        };

        // Act
        var result = await service.CreateScenarioAsync(dto);

        // Assert
        Assert.True(result.Success);
        Assert.NotNull(result.Data);
        Assert.StartsWith("SCN_", result.Data!.ScenarioCode);
    }

    [Fact]
    public async Task UpdateScenarioAsync_AddingNewMissionAndDraggingBeforeExisting_PreservesAllMissionsAndOrder()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        var scenario = new Scenario
        {
            Id = 50,
            Title = "Đặt phòng khách sạn",
            Description = "Mô tả",
            ScenarioCode = "SCN_50",
            IsActive = true,
            LevelConfigurations =
            [
                new ScenarioLevelConfiguration
                {
                    Id = 500,
                    JLPTLevel = "N5",
                    Title = "Đặt phòng (N5)",
                    AiPersona = "Lễ tân",
                    Status = "Published",
                    Missions =
                    [
                        new Mission { Id = 1001, Order = 1, Content = "Chào hỏi lễ tân", IsActive = true },
                        new Mission { Id = 1002, Order = 2, Content = "Hỏi giá phòng", IsActive = true }
                    ]
                }
            ]
        };
        dbContext.Scenarios.Add(scenario);
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act: Thêm mới nhiệm vụ (Id = null) và kéo lên vị trí #1, đồng thời đảo thứ tự 2 nhiệm vụ cũ & sửa chữ
        var updateDto = new JCAP.DTOs.Scenario.UpdateScenarioDto
        {
            Title = "Đặt phòng khách sạn",
            Description = "Mô tả",
            ScenarioCode = "SCN_50",
            IsActive = true,
            LevelConfigurations =
            [
                new JCAP.DTOs.Scenario.CreateScenarioLevelConfigDto
                {
                    JLPTLevel = "N5",
                    Title = "Đặt phòng (N5)",
                    AiPersona = "Lễ tân",
                    Status = "Published",
                    Missions =
                    [
                        new JCAP.DTOs.Scenario.CreateMissionDto { Id = null, Order = 1, Content = "Nhiệm vụ mới kéo lên đầu", Target = "Mới" },
                        new JCAP.DTOs.Scenario.CreateMissionDto { Id = 1002, Order = 2, Content = "Hỏi giá phòng (đã sửa)", Target = "Giá" },
                        new JCAP.DTOs.Scenario.CreateMissionDto { Id = 1001, Order = 3, Content = "Chào hỏi lễ tân", Target = "Chào" }
                    ]
                }
            ]
        };

        var result = await service.UpdateScenarioAsync(50, updateDto);

        // Assert
        Assert.True(result.Success);
        Assert.NotNull(result.Data);
        var missions = result.Data!.LevelConfigurations.Single(lc => lc.JLPTLevel == "N5").Missions;
        Assert.Equal(3, missions.Count);
        Assert.Equal("Nhiệm vụ mới kéo lên đầu", missions[0].Content);
        Assert.Equal(1, missions[0].Order);
        Assert.Equal(1002, missions[1].Id);
        Assert.Equal("Hỏi giá phòng (đã sửa)", missions[1].Content);
        Assert.Equal(2, missions[1].Order);
        Assert.Equal(1001, missions[2].Id);
        Assert.Equal("Chào hỏi lễ tân", missions[2].Content);
        Assert.Equal(3, missions[2].Order);
    }

    [Fact]
    public async Task UpdateScenarioAsync_DeletingAndReplacingMission_SoftDeletesOldWithoutCorruptingHistory()
    {
        // Arrange
        using var dbContext = CreateInMemoryDbContext();
        var scenario = new Scenario
        {
            Id = 51,
            Title = "Mua vé tàu",
            Description = "Mô tả",
            ScenarioCode = "SCN_51",
            IsActive = true,
            LevelConfigurations =
            [
                new ScenarioLevelConfiguration
                {
                    Id = 510,
                    JLPTLevel = "N4",
                    Title = "Mua vé (N4)",
                    AiPersona = "Nhân viên ga",
                    Status = "Published",
                    Missions =
                    [
                        new Mission { Id = 2001, Order = 1, Content = "Nhiệm vụ cũ bị xóa", IsActive = true },
                        new Mission { Id = 2002, Order = 2, Content = "Nhiệm vụ giữ lại", IsActive = true }
                    ]
                }
            ]
        };
        dbContext.Scenarios.Add(scenario);
        await dbContext.SaveChangesAsync();

        var service = new ScenarioService(dbContext);

        // Act: Xóa nhiệm vụ 2001, thêm nhiệm vụ mới ở vị trí #1, giữ lại 2002 ở vị trí #2
        var updateDto = new JCAP.DTOs.Scenario.UpdateScenarioDto
        {
            Title = "Mua vé tàu",
            Description = "Mô tả",
            ScenarioCode = "SCN_51",
            IsActive = true,
            LevelConfigurations =
            [
                new JCAP.DTOs.Scenario.CreateScenarioLevelConfigDto
                {
                    JLPTLevel = "N4",
                    Title = "Mua vé (N4)",
                    AiPersona = "Nhân viên ga",
                    Status = "Published",
                    Missions =
                    [
                        new JCAP.DTOs.Scenario.CreateMissionDto { Id = null, Order = 1, Content = "Nhiệm vụ thêm mới", Target = "Mới" },
                        new JCAP.DTOs.Scenario.CreateMissionDto { Id = 2002, Order = 2, Content = "Nhiệm vụ giữ lại", Target = "Giữ" }
                    ]
                }
            ]
        };

        var result = await service.UpdateScenarioAsync(51, updateDto);

        // Assert
        Assert.True(result.Success);
        var activeMissions = result.Data!.LevelConfigurations.Single(lc => lc.JLPTLevel == "N4").Missions;
        Assert.Equal(2, activeMissions.Count);
        Assert.Equal("Nhiệm vụ thêm mới", activeMissions[0].Content);
        Assert.NotEqual(2001, activeMissions[0].Id); // Không cướp ID của nhiệm vụ cũ bị xóa
        Assert.Equal(2002, activeMissions[1].Id);
        Assert.Equal("Nhiệm vụ giữ lại", activeMissions[1].Content);

        // Nhiệm vụ cũ 2001 được soft-delete và giữ nguyên nội dung gốc cho lịch sử / phiên đang dở
        var deletedMission = await dbContext.Missions.FindAsync(2001);
        Assert.NotNull(deletedMission);
        Assert.False(deletedMission!.IsActive);
        Assert.Equal("Nhiệm vụ cũ bị xóa", deletedMission.Content);
    }
}
