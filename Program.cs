using JCAP.Data;
using JCAP.DTOs.Credit;
using JCAP.DTOs.Flashcard;
using JCAP.Hosting;
using JCAP.Models;
using JCAP.Services.Implementations;
using JCAP.Services.Interfaces;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);

// Nạp file appsettings.Local.json (chứa secret chạy local, file này được gitignore)
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true);

// 1. Cấu hình DbContext kết nối SQL Server
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(
        builder.Configuration.GetConnectionString("DefaultConnection"),
        sqlServerOptions =>
        {
            sqlServerOptions.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery);
            sqlServerOptions.CommandTimeout(60);
        }));

// Explicit local imports exit before web startup and all unrelated automatic seeders.
const string fullImportOption = "--import-learning-full=";
var fullImport = args.FirstOrDefault(arg => arg.StartsWith(fullImportOption, StringComparison.Ordinal));
var bundledLearningSeed = args.Contains("--seed-learning-content");
if (bundledLearningSeed || args.Contains("--import-learning-sample") || fullImport is not null)
{
    using var loggerFactory = LoggerFactory.Create(logging =>
        logging.AddSimpleConsole().SetMinimumLevel(LogLevel.Warning));
    var learningOptions = builder.Configuration.GetSection(JCAP.Data.Seeds.LearningContentSeedOptions.SectionName)
        .Get<JCAP.Data.Seeds.LearningContentSeedOptions>() ?? new();
    await using var importDb = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
        .UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection"), sql =>
            sql.CommandTimeout(bundledLearningSeed ? learningOptions.CommandTimeoutSeconds : 60))
        .UseLoggerFactory(loggerFactory).Options);
    var dryRun = args.Contains("--dry-run");
    Environment.ExitCode = bundledLearningSeed
        ? await JCAP.Data.Seeds.LearningContentSeedCommand.RunAsync(importDb, learningOptions, args.Contains("--force"), dryRun)
        : fullImport is null
        ? await JCAP.Data.Seeds.LearningContentSampleCommand.RunAsync(importDb, dryRun)
        : await JCAP.Data.Seeds.LearningContentFullCommand.RunAsync(importDb, fullImport[fullImportOption.Length..], dryRun);
    return;
}

// 2. Cấu hình ASP.NET Core Identity
builder.Services.AddIdentity<ApplicationUser, IdentityRole>(options =>
{
    options.Password.RequireDigit = false;
    options.Password.RequireLowercase = false;
    options.Password.RequireNonAlphanumeric = false;
    options.Password.RequireUppercase = false;
    options.Password.RequiredLength = 6;
    options.User.RequireUniqueEmail = true;
})
.AddEntityFrameworkStores<AppDbContext>()
.AddDefaultTokenProviders();

// 3. Cấu hình JWT Authentication
var jwtKey = builder.Configuration["Jwt:Key"] ?? throw new InvalidOperationException("Jwt:Key chưa được cấu hình.");
var key = Encoding.UTF8.GetBytes(jwtKey);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.RequireHttpsMetadata = false;
    options.SaveToken = true;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(key),
        ValidateIssuer = true,
        ValidIssuer = builder.Configuration["Jwt:Issuer"],
        ValidateAudience = true,
        ValidAudience = builder.Configuration["Jwt:Audience"],
        ValidateLifetime = true,
        ClockSkew = TimeSpan.Zero
    };
});

// 4. Cấu hình Forwarded Headers & CORS cho reverse proxy / frontend
builder.Services.AddJcapForwardedHeaders(builder.Configuration);
builder.Services.AddJcapCors(builder.Configuration);

// 5. Đăng ký Dependency Injection cho Services
builder.Services.AddHttpContextAccessor();
builder.Services.AddHttpClient();
builder.Services.Configure<EmailOptions>(builder.Configuration.GetSection(EmailOptions.SectionName));
builder.Services.Configure<PayOsSettings>(builder.Configuration.GetSection(PayOsSettings.SectionName));
builder.Services.Configure<FlashcardQuotaOptions>(builder.Configuration.GetSection(FlashcardQuotaOptions.SectionName));
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IProfileService, ProfileService>();
builder.Services.AddScoped<ICreditService, CreditService>();
builder.Services.AddScoped<IRoleplayResultService, RoleplayResultService>();
builder.Services.AddScoped<IRoleplayEvaluationService, RoleplayEvaluationService>();
builder.Services.AddScoped<IRoleplaySessionSnapshotProvider, RoleplaySessionSnapshotProvider>();
builder.Services.AddScoped<IScenarioService, ScenarioService>();
builder.Services.AddScoped<IShadowingService, ShadowingService>();
builder.Services.AddScoped<IAdminShadowingService, AdminShadowingService>();
builder.Services.AddScoped<AdminLearningService>();
builder.Services.AddScoped<AdminLearningImportService>();
builder.Services.AddScoped<LearnerLearningService>();
builder.Services.AddScoped<LearningRecommendationService>();
builder.Services.AddScoped<LearnerStudyPlanService>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<IAdminUserService, AdminUserService>();
builder.Services.AddScoped<IExploreService, ExploreService>();
builder.Services.AddScoped<IAdminExploreService, AdminExploreService>();
builder.Services.AddScoped<IAdminExploreSpotService, AdminExploreSpotService>();
builder.Services.AddSingleton<ISrsCalculationService, SrsCalculationService>();
builder.Services.AddScoped<ILearningTopicLookup, DefaultLearningTopicLookup>();
builder.Services.AddScoped<ILearnerBookmarkService, LearnerBookmarkService>();
builder.Services.AddScoped<ILearnerFlashcardService, LearnerFlashcardService>();
builder.Services.AddScoped<IFlashcardQuizService, FlashcardQuizService>();
builder.Services.AddSingleton<GeminiModelCooldownTracker>();
builder.Services.AddScoped<GeminiAiClient>();
builder.Services.AddScoped<OpenAiCompatibleAiClient>();
builder.Services.AddScoped<IAiClient, AiClientResolver>();
builder.Services.AddScoped<IAiRoleplayService, AiRoleplayService>();
builder.Services.AddScoped<IRoleplaySessionService, RoleplaySessionService>();
builder.Services.AddSingleton<RoleplaySessionChanges>();
builder.Services.AddSingleton<RealtimeChangeNotifier>();
builder.Services.AddSingleton<IFluencyAnalyzer, FluencyAnalyzer>();
builder.Services.AddScoped<IReferenceVoiceProvider, StoredReferenceVoiceProvider>(); // giọng mẫu đã lưu trước, VOICEVOX sau
builder.Services.AddSingleton<IPhonemeRecognizer, OnnxPhonemeRecognizer>();
builder.Services.AddSingleton<ShadowingRecognitionThrottle>();
// Dữ liệu câu mẫu tính sẵn: lúc chấm đọc cách đọc/giọng mẫu từ CSDL thay vì gọi VOICEVOX
builder.Services.AddScoped<IShadowingAssetSource, VoiceVoxAssetSource>();
builder.Services.AddScoped<IShadowingSentenceAssetService, ShadowingSentenceAssetService>();
builder.Services.AddScoped<VoiceVoxReferenceProvider>();
builder.Services.AddHostedService<ShadowingAssetBackfillService>();
// ASR cho chiều Nội dung: dịch vụ Faster-Whisper riêng (tools/shadowing-asr), gọi qua HTTP nội bộ
builder.Services.AddHttpClient<ISpeechRecognitionService, FasterWhisperSpeechRecognitionService>();
// Khi phát triển: dotnet run tự bật dịch vụ đó nếu chưa chạy (tắt: Shadowing:Asr:AutoStart=false)
if (builder.Environment.IsDevelopment()) builder.Services.AddHostedService<ShadowingAsrDevLauncher>();
builder.Services.AddScoped<IShadowingPracticeProgressService, ShadowingPracticeProgressService>();
builder.Services.AddScoped<IShadowingSessionInsightsService, ShadowingSessionInsightsService>();
builder.Services.AddScoped<IShadowingSessionReviewService, ShadowingSessionReviewService>();
// Cách đọc (G2P của VOICEVOX/OpenJTalk): ưu tiên dữ liệu câu mẫu tính sẵn, rồi mới gọi engine VOICEVOX
// (tắt được bằng Shadowing:Reading:UseVoiceVox=false). Không có nguồn nào thì KHÔNG chấm, không đoán cách đọc.
builder.Services.AddHttpClient<VoiceVoxKanaReader>();
builder.Services.AddScoped<IKanaReader, StoredKanaReader>();
builder.Services.AddTransient<IKanaReader>(sp => sp.GetRequiredService<VoiceVoxKanaReader>());
builder.Services.AddScoped<IJapaneseTextComparer, KanaMoraComparer>();
builder.Services.AddScoped<IAiShadowingAssessmentService, ShadowingEvaluationService>();
builder.Services.AddScoped<PlacementAssessmentEngine>();
builder.Services.AddScoped<ISystemSettingsService, SystemSettingsService>();
builder.Services.AddScoped<IPlacementAdaptiveBridgeService, PlacementAdaptiveBridgeService>();
builder.Services.AddScoped<IPlacementTestService, PlacementTestService>();
builder.Services.AddSingleton<IVietnameseLearnerErrorDetector, VietnameseLearnerErrorDetector>();
builder.Services.AddSingleton<IRegisterAnalyzer, RegisterAnalyzer>();
builder.Services.AddSingleton<IEventDirector, EventDirector>();
builder.Services.AddSingleton<IEpisodicFactExtractor, EpisodicFactExtractor>();
builder.Services.AddScoped<ITelemetryEvaluatorService, TelemetryEvaluatorService>();
builder.Services.AddScoped<IAdaptiveProfileService, AdaptiveProfileService>();
builder.Services.AddScoped<IPersonaMemoryService, PersonaMemoryService>();
builder.Services.AddTransient<IEmailService, SmtpEmailService>();
builder.Services.AddScoped<IVoiceVoxService, VoiceVoxService>();
builder.Services.AddScoped<IWhisperSttService, WhisperSttService>();
builder.Services.AddScoped<ICloudStorageService, CloudinaryStorageService>();
builder.Services.AddScoped<IFeedbackService, FeedbackService>();
builder.Services.AddHostedService<BackgroundAudioCleanupService>();

// Giới hạn tần suất gọi đánh giá audio theo người dùng (API STT trả phí).
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("shadowing-evaluate", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? httpContext.Connection.RemoteIpAddress?.ToString()
                ?? "anonymous",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 30,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
    options.AddPolicy("community-write", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? httpContext.Connection.RemoteIpAddress?.ToString()
                ?? "anonymous",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 20,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
    options.AddPolicy("feedback-write", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? httpContext.Connection.RemoteIpAddress?.ToString()
                ?? "anonymous",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
    options.AddPolicy("attachment-upload", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? httpContext.Connection.RemoteIpAddress?.ToString()
                ?? "anonymous",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
    options.AddPolicy("roleplay-ai", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? httpContext.Connection.RemoteIpAddress?.ToString()
                ?? "anonymous",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 30,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
});

builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new UtcDateTimeJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new NullableUtcDateTimeJsonConverter());
    });
builder.Services.AddEndpointsApiExplorer();

// 6. Cấu hình Swagger với nút "Authorize" hỗ trợ Bearer Token
builder.Services.AddSwaggerGen(c =>
{
    c.CustomSchemaIds(type => type.FullName?.Replace("+", "."));
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "JCAP Web API - Nền tảng luyện nói tiếng Nhật cùng AI",
        Version = "v1",
        Description = "API tài liệu và thử nghiệm trực tiếp cho hệ thống JCAP (SEP490)"
    });

    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "Bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Nhập JWT Token của bạn (chỉ cần dán chuỗi token, không cần gõ chữ Bearer)"
    });

    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

app.UseForwardedHeaders();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(c =>
    {
        c.SwaggerEndpoint("/swagger/v1/swagger.json", "JCAP API v1");
        c.RoutePrefix = "swagger";
    });
}

app.UseJcapHttpsRedirection(app.Configuration);

app.UseCors(HostingConfigurationExtensions.DefaultCorsPolicyName);
app.UseStaticFiles();

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapControllers();

// Tự động nạp dữ liệu mẫu (Seed Data)
await JCAP.Data.Seeds.SeedManager.SeedAllAsync(app);

// Tự động kiểm tra và khởi chạy Faster-Whisper Engine ngầm chỉ ở Development khi là URL local
var whisperBaseUrl = string.IsNullOrWhiteSpace(app.Configuration["Whisper:BaseUrl"])
    ? "http://127.0.0.1:50022"
    : app.Configuration["Whisper:BaseUrl"]!;
if (app.Environment.IsDevelopment()
    && app.Configuration.GetValue<bool>("Whisper:AutoStart", true)
    && WhisperSttService.IsLocalUrl(whisperBaseUrl))
{
    _ = Task.Run(async () =>
    {
        try
        {
            using var scope = app.Services.CreateScope();
            var whisperService = scope.ServiceProvider.GetRequiredService<JCAP.Services.Interfaces.IWhisperSttService>();
            if (!await whisperService.IsAvailableAsync())
            {
                await whisperService.TryAutoStartEngineAsync();
            }
        }
        catch
        {
            // Engine vắng mặt thì bỏ qua, hệ thống đã có Web Speech API native fallback
        }
    });
}

app.Run();

public class UtcDateTimeJsonConverter : System.Text.Json.Serialization.JsonConverter<DateTime>
{
    internal static DateTime NormalizeUtc(DateTime value)
    {
        return value.Kind == DateTimeKind.Local
            ? value.ToUniversalTime()
            : DateTime.SpecifyKind(value, DateTimeKind.Utc);
    }

    public override DateTime Read(ref System.Text.Json.Utf8JsonReader reader, Type typeToConvert, System.Text.Json.JsonSerializerOptions options)
    {
        return NormalizeUtc(reader.GetDateTime());
    }

    public override void Write(System.Text.Json.Utf8JsonWriter writer, DateTime value, System.Text.Json.JsonSerializerOptions options)
    {
        writer.WriteStringValue(NormalizeUtc(value).ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ"));
    }
}

public class NullableUtcDateTimeJsonConverter : System.Text.Json.Serialization.JsonConverter<DateTime?>
{
    public override DateTime? Read(ref System.Text.Json.Utf8JsonReader reader, Type typeToConvert, System.Text.Json.JsonSerializerOptions options)
    {
        if (reader.TokenType == System.Text.Json.JsonTokenType.Null) return null;
        return UtcDateTimeJsonConverter.NormalizeUtc(reader.GetDateTime());
    }

    public override void Write(System.Text.Json.Utf8JsonWriter writer, DateTime? value, System.Text.Json.JsonSerializerOptions options)
    {
        if (value.HasValue)
        {
            writer.WriteStringValue(UtcDateTimeJsonConverter.NormalizeUtc(value.Value).ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ"));
        }
        else
        {
            writer.WriteNullValue();
        }
    }
}
