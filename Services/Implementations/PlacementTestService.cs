using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.RegularExpressions;
using JCAP.Data;
using JCAP.DTOs.Common;
using JCAP.DTOs.PlacementTest;
using JCAP.Models;
using JCAP.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace JCAP.Services.Implementations
{
    public class PlacementTestService : IPlacementTestService
    {
        private readonly AppDbContext _dbContext;
        private readonly PlacementAssessmentEngine _engine;
        private readonly IVoiceVoxService? _voiceVoxService;
        private readonly IConfiguration? _configuration;
        private readonly IPlacementAdaptiveBridgeService? _adaptiveBridge;
        private readonly ISystemSettingsService? _systemSettingsService;
        private readonly ILogger<PlacementTestService> _logger;

        public const int RequiredStandardSessionsForReassessment = 3;
        public const int RequiredDaysForReassessment = 14;
        public const int DailyPracticeRetakeLimit = 2;
        public const string ModeInitial = "Initial";
        public const string ModeLevelUpReassessment = "LevelUpReassessment";
        public const string ModePracticeRetake = "PracticeRetake";
        private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

        private static readonly JsonSerializerOptions JsonOpts = new()
        {
            PropertyNameCaseInsensitive = true
        };

        private static readonly JsonSerializerOptions SnapshotJsonOpts = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        };

        // Khóa theo từng userId để chống race condition (React StrictMode / double-click / multi-tab) khi khởi tạo hoặc huỷ phiên
        private static readonly ConcurrentDictionary<string, SemaphoreSlim> UserSessionLocks = new();

        // Speaker ID nữ lễ tân khách sạn lịch sự (VOICEVOX Meimei / Tsumugi / Kurita)
        private const int ReceptionistVoiceSpeakerId = 14;
        private static readonly Regex JapaneseSentenceChunkRegex = new(@"[^。！？!?]+(?:[。！？!?]+[」』）\)]*)?", RegexOptions.Compiled);
        private const int MinTtsSentenceChunkLength = 12;
        private const int MaxMergedTtsSentenceChunkLength = 70;

        /// <summary>
        /// Tách câu tiếng Nhật thành các đoạn ngắn đồng bộ với Frontend (splitJapaneseSentencesForTts)
        /// để pre-synthesize câu đầu tiên trước, giúp âm thanh phát sớm và tránh trùng hàng đợi CPU VOICEVOX.
        /// </summary>
        internal static IReadOnlyList<string> SplitJapaneseSentencesForTts(string? text)
        {
            if (string.IsNullOrWhiteSpace(text))
            {
                return Array.Empty<string>();
            }

            var trimmed = text.Trim();
            var raw = new List<string>();
            foreach (Match match in JapaneseSentenceChunkRegex.Matches(trimmed))
            {
                var segment = match.Value.Trim();
                if (!string.IsNullOrEmpty(segment))
                {
                    raw.Add(segment);
                }
            }

            if (raw.Count == 0)
            {
                return new[] { trimmed };
            }

            var merged = new List<string>(raw.Count);
            var i = 0;
            while (i < raw.Count)
            {
                var current = raw[i];
                while (current.Length < MinTtsSentenceChunkLength
                    && i + 1 < raw.Count
                    && current.Length + raw[i + 1].Length <= MaxMergedTtsSentenceChunkLength)
                {
                    i++;
                    current += raw[i];
                }
                merged.Add(current);
                i++;
            }

            if (merged.Count >= 2
                && merged[^1].Length < MinTtsSentenceChunkLength
                && merged[^2].Length + merged[^1].Length <= MaxMergedTtsSentenceChunkLength)
            {
                merged[^2] += merged[^1];
                merged.RemoveAt(merged.Count - 1);
            }

            return merged;
        }

        public PlacementTestService(
            AppDbContext dbContext,
            PlacementAssessmentEngine engine,
            ILogger<PlacementTestService> logger,
            IVoiceVoxService? voiceVoxService = null,
            IConfiguration? configuration = null,
            IPlacementAdaptiveBridgeService? adaptiveBridge = null,
            ISystemSettingsService? systemSettingsService = null)
        {
            _dbContext = dbContext;
            _engine = engine;
            _logger = logger;
            _voiceVoxService = voiceVoxService;
            _configuration = configuration;
            _adaptiveBridge = adaptiveBridge;
            _systemSettingsService = systemSettingsService;
        }

        private bool IsRetakeAllowedForTesting()
            => _configuration?.GetValue<bool?>("PlacementTest:AllowRetakeForTesting") ?? false;

        private async Task<bool> IsPlacementSandboxEnabledInternalAsync(CancellationToken cancellationToken)
        {
            if (_systemSettingsService != null)
            {
                return await _systemSettingsService.IsPlacementSandboxEnabledAsync(cancellationToken);
            }
            return _configuration?.GetValue<bool?>("PlacementTest:EnableSandboxControls") ?? false;
        }

        private static string NormalizeMode(string? raw)
        {
            if (string.Equals(raw, ModeLevelUpReassessment, StringComparison.OrdinalIgnoreCase))
            {
                return ModeLevelUpReassessment;
            }
            if (string.Equals(raw, ModePracticeRetake, StringComparison.OrdinalIgnoreCase))
            {
                return ModePracticeRetake;
            }
            return ModeInitial;
        }

        private static int GetJlptLevelRank(string? level)
        {
            if (string.IsNullOrWhiteSpace(level)) return 0;
            var baseLvl = level.Trim().Split('-')[0].ToUpperInvariant();
            return baseLvl switch
            {
                "N3" => 3,
                "N4" => 2,
                "N5" => 1,
                _ => 0
            };
        }

        private static DateTime GetVietnamTodayStartUtc(DateTime utcNow)
        {
            var vnNow = DateTime.SpecifyKind(utcNow, DateTimeKind.Utc) + VietnamOffset;
            var vnMidnight = vnNow.Date;
            return DateTime.SpecifyKind(vnMidnight - VietnamOffset, DateTimeKind.Utc);
        }

        private PlacementAssessmentState ParseStateSafe(string? json)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                return new PlacementAssessmentState();
            }
            try
            {
                return JsonSerializer.Deserialize<PlacementAssessmentState>(json, JsonOpts) ?? new PlacementAssessmentState();
            }
            catch
            {
                return new PlacementAssessmentState();
            }
        }

        private sealed record UnlockAndQuotaInfo(
            PlacementReassessmentProgressDto? ReassessmentProgress,
            int DailyPracticeUsedToday,
            int DailyPracticeRemaining,
            bool CanStartPracticeRetake,
            string? LatestReassessmentLevel,
            string? LatestReassessmentConfidenceTier,
            int? LatestReassessmentOverallScore,
            DateTime? LatestReassessmentCompletedAtUtc);

        private async Task<UnlockAndQuotaInfo> ComputeUnlockAndQuotaAsync(ApplicationUser user, CancellationToken cancellationToken)
        {
            var placementSessions = await _dbContext.RoleplaySessions
                .AsNoTracking()
                .Where(s => s.UserId == user.Id && s.SessionType == "PlacementTest" && s.Status != "Abandoned")
                .OrderByDescending(s => s.CompletedAt ?? s.CreatedAt)
                .ToListAsync(cancellationToken);

            var parsedSessions = placementSessions
                .Select(s => new { Session = s, State = ParseStateSafe(s.AssessmentStateJson), Mode = NormalizeMode(ParseStateSafe(s.AssessmentStateJson).AssessmentMode) })
                .ToList();

            var officialCompleted = parsedSessions
                .Where(x => x.Session.Status == "Completed" && x.Mode != ModePracticeRetake)
                .OrderByDescending(x => x.Session.CompletedAt ?? x.Session.CreatedAt)
                .FirstOrDefault();

            DateTime? lastOfficialCompletedAtUtc = null;
            if (officialCompleted != null)
            {
                var dt = officialCompleted.Session.CompletedAt ?? officialCompleted.Session.CreatedAt;
                lastOfficialCompletedAtUtc = DateTime.SpecifyKind(dt, DateTimeKind.Utc);
            }
            else if (user.PlacementTestCompletedAtUtc.HasValue)
            {
                lastOfficialCompletedAtUtc = DateTime.SpecifyKind(user.PlacementTestCompletedAtUtc.Value, DateTimeKind.Utc);
            }

            var latestReassess = parsedSessions
                .Where(x => x.Session.Status == "Completed" && x.Mode == ModeLevelUpReassessment)
                .OrderByDescending(x => x.Session.CompletedAt ?? x.Session.CreatedAt)
                .FirstOrDefault();

            string? latestReassessLevel = null;
            string? latestReassessTier = null;
            int? latestReassessScore = null;
            DateTime? latestReassessCompletedAt = null;
            if (latestReassess != null)
            {
                var r = _engine.ComputeFinalResult(latestReassess.Session.Id, latestReassess.State);
                latestReassessLevel = r.InitialEstimatedLevel;
                latestReassessTier = r.InitialConfidenceTier;
                latestReassessScore = r.OverallScore;
                latestReassessCompletedAt = latestReassess.Session.CompletedAt.HasValue
                    ? DateTime.SpecifyKind(latestReassess.Session.CompletedAt.Value, DateTimeKind.Utc)
                    : DateTime.SpecifyKind(latestReassess.Session.CreatedAt, DateTimeKind.Utc);
            }

            var isCompleted = string.Equals(user.PlacementTestStatus, "Completed", StringComparison.OrdinalIgnoreCase);
            PlacementReassessmentProgressDto? progress = null;

            if (isCompleted)
            {
                int standardCount = 0;
                int daysSince = 0;
                if (lastOfficialCompletedAtUtc.HasValue)
                {
                    var threshold = lastOfficialCompletedAtUtc.Value;
                    standardCount = await _dbContext.RoleplaySessions
                        .AsNoTracking()
                        .CountAsync(
                            s => s.UserId == user.Id
                                && s.SessionType != "PlacementTest"
                                && s.Status == "Completed"
                                && s.CompletedAt != null
                                && s.CompletedAt > threshold,
                            cancellationToken);

                    daysSince = Math.Max(0, (int)Math.Floor((DateTime.UtcNow - threshold).TotalDays));
                }

                int daysRemaining = Math.Max(0, RequiredDaysForReassessment - daysSince);
                bool unlockedBySessions = standardCount >= RequiredStandardSessionsForReassessment;
                bool unlockedByTime = lastOfficialCompletedAtUtc.HasValue && daysSince >= RequiredDaysForReassessment;
                bool isUnlocked = unlockedBySessions || unlockedByTime;
                string unlockReason = unlockedBySessions ? "Sessions" : (unlockedByTime ? "Time" : "Locked");
                int progressPercent = isUnlocked
                    ? 100
                    : (int)Math.Round(Math.Min(100.0, (standardCount * 100.0) / RequiredStandardSessionsForReassessment));

                progress = new PlacementReassessmentProgressDto
                {
                    StandardSessionsSinceLastOfficial = standardCount,
                    RequiredStandardSessions = RequiredStandardSessionsForReassessment,
                    DaysSinceLastOfficial = daysSince,
                    RequiredDays = RequiredDaysForReassessment,
                    DaysRemaining = daysRemaining,
                    IsUnlockedBySessions = unlockedBySessions,
                    IsUnlockedByTime = unlockedByTime,
                    IsReassessmentUnlocked = isUnlocked,
                    UnlockReason = unlockReason,
                    ProgressPercent = progressPercent,
                    LastOfficialCompletedAtUtc = lastOfficialCompletedAtUtc
                };
            }

            var vnTodayStartUtc = GetVietnamTodayStartUtc(DateTime.UtcNow);
            int usedToday = parsedSessions.Count(x =>
                x.Mode == ModePracticeRetake
                && x.Session.CreatedAt >= vnTodayStartUtc);
            int remainingToday = Math.Max(0, DailyPracticeRetakeLimit - usedToday);
            bool canStartPractice = isCompleted && remainingToday > 0;

            return new UnlockAndQuotaInfo(
                progress,
                usedToday,
                remainingToday,
                canStartPractice,
                latestReassessLevel,
                latestReassessTier,
                latestReassessScore,
                latestReassessCompletedAt);
        }

        private async Task TrySeedAdaptiveProfileAsync(
            string userId,
            int sessionId,
            PlacementTestCompleteResponseDto finalResult,
            PlacementAssessmentState state,
            CancellationToken cancellationToken)
        {
            if (_adaptiveBridge == null)
            {
                return;
            }

            try
            {
                var seedOutcome = await _adaptiveBridge.SeedColdStartFromPlacementAsync(
                    userId,
                    sessionId,
                    finalResult,
                    state,
                    cancellationToken);

                if (seedOutcome.Applied)
                {
                    _logger.LogInformation(
                        "Placement adaptive bridge applied for user {UserId}, session {SessionId}: {Reason} ({Level})",
                        userId,
                        sessionId,
                        seedOutcome.Reason,
                        seedOutcome.EstimatedAdaptiveJlptLevel);
                }
                else
                {
                    _logger.LogDebug(
                        "Placement adaptive bridge skipped for user {UserId}, session {SessionId}: {Reason}",
                        userId,
                        sessionId,
                        seedOutcome.Reason);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(
                    ex,
                    "Placement adaptive bridge failed for user {UserId}, session {SessionId}; placement result remains preserved.",
                    userId,
                    sessionId);
            }
        }

        public async Task<ApiResponse<PlacementTestStatusDto>> GetStatusAsync(string userId, CancellationToken cancellationToken = default)
        {
            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
            if (user == null)
            {
                return ApiResponse<PlacementTestStatusDto>.Fail("Không tìm thấy thông tin người dùng.");
            }

            var activeSession = await _dbContext.RoleplaySessions
                .AsNoTracking()
                .Where(s => s.UserId == userId && s.SessionType == "PlacementTest" && s.Status == "Active")
                .OrderByDescending(s => s.CreatedAt)
                .Select(s => new { s.Id, s.AssessmentStateJson })
                .FirstOrDefaultAsync(cancellationToken);

            var activeSessionId = activeSession?.Id;
            var activeSessionMode = activeSession != null
                ? NormalizeMode(ParseStateSafe(activeSession.AssessmentStateJson).AssessmentMode)
                : null;

            var currentStatus = string.IsNullOrWhiteSpace(user.PlacementTestStatus) ? "NotStarted" : user.PlacementTestStatus;
            var allowRetake = IsRetakeAllowedForTesting();
            var unlockAndQuota = await ComputeUnlockAndQuotaAsync(user, cancellationToken);
            var sandboxEnabled = await IsPlacementSandboxEnabledInternalAsync(cancellationToken);

            var canStartOrRetake = currentStatus != "Completed"
                || allowRetake
                || activeSessionId.HasValue
                || (unlockAndQuota.ReassessmentProgress?.IsReassessmentUnlocked ?? false)
                || unlockAndQuota.CanStartPracticeRetake;

            var statusDto = new PlacementTestStatusDto
            {
                PlacementTestStatus = currentStatus,
                HasSeenPlacementPrompt = user.HasSeenPlacementPrompt,
                ActiveSessionId = activeSessionId,
                ActiveSessionMode = activeSessionMode,
                AllowRetakeForTesting = allowRetake,
                CanStartOrRetake = canStartOrRetake,
                InitialEstimatedLevel = user.InitialEstimatedLevel,
                InitialConfidenceTier = user.InitialConfidenceTier,
                InitialProficiencySnapshotJson = user.InitialProficiencySnapshotJson,
                PlacementTestCompletedAtUtc = user.PlacementTestCompletedAtUtc.HasValue
                    ? DateTime.SpecifyKind(user.PlacementTestCompletedAtUtc.Value, DateTimeKind.Utc)
                    : null,
                ReassessmentProgress = unlockAndQuota.ReassessmentProgress,
                DailyPracticeUsedToday = unlockAndQuota.DailyPracticeUsedToday,
                DailyPracticeLimit = DailyPracticeRetakeLimit,
                DailyPracticeRemaining = unlockAndQuota.DailyPracticeRemaining,
                CanStartPracticeRetake = unlockAndQuota.CanStartPracticeRetake,
                PlacementSandboxEnabled = sandboxEnabled,
                LatestReassessmentLevel = unlockAndQuota.LatestReassessmentLevel,
                LatestReassessmentConfidenceTier = unlockAndQuota.LatestReassessmentConfidenceTier,
                LatestReassessmentOverallScore = unlockAndQuota.LatestReassessmentOverallScore,
                LatestReassessmentCompletedAtUtc = unlockAndQuota.LatestReassessmentCompletedAtUtc,
                ContextPackage = new HotelContextPackageDto
                {
                    GuestName = string.Empty,
                    ReceptionistSpeakerId = ReceptionistVoiceSpeakerId
                }
            };

            return ApiResponse<PlacementTestStatusDto>.Ok(statusDto);
        }

        public async Task<ApiResponse<PlacementTestStartResponseDto>> StartOrResumeSessionAsync(
            string userId,
            bool reset = false,
            string? requestedMode = null,
            CancellationToken cancellationToken = default)
        {
            var userLock = UserSessionLocks.GetOrAdd(userId, _ => new SemaphoreSlim(1, 1));
            await userLock.WaitAsync(cancellationToken);
            try
            {
                return await StartOrResumeSessionCoreAsync(userId, reset, requestedMode, cancellationToken);
            }
            finally
            {
                userLock.Release();
            }
        }

        private async Task<ApiResponse<PlacementTestStartResponseDto>> StartOrResumeSessionCoreAsync(
            string userId,
            bool reset,
            string? requestedMode,
            CancellationToken cancellationToken)
        {
            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
            if (user == null)
            {
                return ApiResponse<PlacementTestStartResponseDto>.Fail("Không tìm thấy thông tin người dùng.");
            }

            var allowRetake = IsRetakeAllowedForTesting();

            if (reset)
            {
                // Huỷ bài đang làm dở (Active): nếu là PracticeRetake đã có >= 1 tin nhắn User thì đánh dấu TerminatedEarly
                // để tránh huỷ ngang né giới hạn 2 lượt/ngày; còn lại xóa hẳn khỏi DB để không lưu rác.
                var activeSessions = await _dbContext.RoleplaySessions
                    .Include(s => s.Messages)
                    .Where(s => s.UserId == userId && s.SessionType == "PlacementTest" && s.Status == "Active")
                    .ToListAsync(cancellationToken);

                foreach (var s in activeSessions)
                {
                    var activeState = ParseStateSafe(s.AssessmentStateJson);
                    var activeMode = NormalizeMode(activeState.AssessmentMode);
                    var hasUserMsg = s.Messages.Any(m => m.Sender == "User");

                    if (activeMode == ModePracticeRetake && hasUserMsg)
                    {
                        s.Status = "TerminatedEarly";
                        s.CompletedAt = DateTime.UtcNow;
                    }
                    else
                    {
                        if (s.Messages.Count > 0)
                        {
                            _dbContext.RoleplayMessages.RemoveRange(s.Messages);
                        }
                        _dbContext.RoleplaySessions.Remove(s);
                    }
                }

                // Không hạ trạng thái "Completed" trước đó về "InProgress"
                if (user.PlacementTestStatus != "Completed")
                {
                    user.PlacementTestStatus = "InProgress";
                }

                try
                {
                    await _dbContext.SaveChangesAsync(cancellationToken);
                }
                catch (DbUpdateConcurrencyException)
                {
                    // Bỏ qua an toàn nếu tiến trình khác vừa xóa cùng bản ghi trong lúc chuyển tiếp
                }
            }
            else
            {
                // Kiểm tra xem có phiên InProgress đang dở không để Resume (BR-PT-16)
                var existingSession = await _dbContext.RoleplaySessions
                    .Include(s => s.Messages)
                    .Where(s => s.UserId == userId && s.SessionType == "PlacementTest" && s.Status == "Active")
                    .OrderByDescending(s => s.CreatedAt)
                    .FirstOrDefaultAsync(cancellationToken);

                if (existingSession != null)
                {
                    var existingState = ParseStateSafe(existingSession.AssessmentStateJson);

                    var history = existingSession.Messages
                        .OrderBy(m => m.CreatedAt)
                        .Select(m => new PlacementTestTurnMessageDto
                        {
                            Id = m.Id,
                            Sender = m.Sender,
                            JapaneseText = m.JapaneseText,
                            VietnameseMeaning = m.VietnameseMeaning,
                            FuriganaHtml = null,
                            CreatedAt = DateTime.SpecifyKind(m.CreatedAt, DateTimeKind.Utc)
                        })
                        .ToList();

                    var opening = history.FirstOrDefault(m => m.Sender == "Ai") ?? new PlacementTestTurnMessageDto();

                    return ApiResponse<PlacementTestStartResponseDto>.Ok(new PlacementTestStartResponseDto
                    {
                        SessionId = existingSession.Id,
                        Status = existingSession.Status,
                        AssessmentMode = NormalizeMode(existingState.AssessmentMode),
                        CurrentEvent = existingState.CurrentEvent,
                        CurrentDifficultyBand = existingState.CurrentDifficultyBand,
                        IsResumed = true,
                        OpeningMessage = opening,
                        MessageHistory = history,
                        ContextPackage = new HotelContextPackageDto
                        {
                            GuestName = string.Empty,
                            ReceptionistSpeakerId = ReceptionistVoiceSpeakerId
                        },
                        EventSummaries = existingState.EventSummaries
                    }, "Tiếp tục bài kiểm tra xếp lớp đang dở.");
                }
            }

            string resolvedMode;
            if (!string.Equals(user.PlacementTestStatus, "Completed", StringComparison.OrdinalIgnoreCase))
            {
                resolvedMode = ModeInitial;
            }
            else
            {
                var unlockAndQuota = await ComputeUnlockAndQuotaAsync(user, cancellationToken);
                var progress = unlockAndQuota.ReassessmentProgress;

                if (string.Equals(requestedMode, ModeLevelUpReassessment, StringComparison.OrdinalIgnoreCase))
                {
                    if (!(progress?.IsReassessmentUnlocked ?? false))
                    {
                        var sessDone = progress?.StandardSessionsSinceLastOfficial ?? 0;
                        var daysRem = progress?.DaysRemaining ?? RequiredDaysForReassessment;
                        return ApiResponse<PlacementTestStartResponseDto>.Fail(
                            $"Bạn chưa đủ điều kiện mở khóa Đánh giá nâng trình ({sessDone}/{RequiredStandardSessionsForReassessment} phiên hội thoại thường hoặc còn {daysRem} ngày chờ).");
                    }
                    resolvedMode = ModeLevelUpReassessment;
                }
                else if (string.Equals(requestedMode, ModePracticeRetake, StringComparison.OrdinalIgnoreCase))
                {
                    if (unlockAndQuota.DailyPracticeRemaining <= 0)
                    {
                        return ApiResponse<PlacementTestStartResponseDto>.Fail(
                            $"Bạn đã sử dụng hết {DailyPracticeRetakeLimit}/{DailyPracticeRetakeLimit} lượt luyện lại Placement Test hôm nay. Hãy quay lại vào ngày mai.");
                    }
                    resolvedMode = ModePracticeRetake;
                }
                else
                {
                    if (progress?.IsReassessmentUnlocked ?? false)
                    {
                        resolvedMode = ModeLevelUpReassessment;
                    }
                    else if (allowRetake)
                    {
                        resolvedMode = ModePracticeRetake;
                    }
                    else
                    {
                        return ApiResponse<PlacementTestStartResponseDto>.Fail("Bạn đã hoàn thành bài kiểm tra xếp lớp đầu vào. Mỗi tài khoản chỉ thực hiện một lần.");
                    }
                }
            }

            // 3. Khởi tạo phiên mới (BR-PT-05: CreditDeducted = 0; tách biệt hoàn toàn khỏi kịch bản Roleplay thường)
            var initialState = new PlacementAssessmentState
            {
                AssessmentMode = resolvedMode,
                CurrentEvent = "EVT-01",
                CurrentDifficultyBand = "N4"
            };

            var newSession = new RoleplaySession
            {
                UserId = userId,
                ScenarioLevelConfigurationId = null,
                Status = "Active",
                CreditDeducted = 0, // Miễn phí 100%
                IsNaturallyConcluded = false,
                SessionType = "PlacementTest",
                AssessmentStateJson = JsonSerializer.Serialize(initialState),
                CreatedAt = DateTime.UtcNow
            };

            _dbContext.RoleplaySessions.Add(newSession);
            await _dbContext.SaveChangesAsync(cancellationToken);

            // Câu mở đầu chuẩn mực của Lễ tân khách sạn Sakura
            const string openingJa = "いらっしゃいませ。ホテルさくらへようこそ。本日のチェックインでいらっしゃいますか？お名前をお伺いしてもよろしいでしょうか？";
            const string openingVi = "Xin kính chào quý khách! Chào mừng quý khách đến với Khách sạn Sakura. Quý khách đến nhận phòng hôm nay phải không ạ? Xin phép được hỏi quý khách tên là gì ạ?";

            var openingMsg = new RoleplayMessage
            {
                RoleplaySessionId = newSession.Id,
                Sender = "Ai",
                JapaneseText = openingJa,
                VietnameseMeaning = openingVi,
                FuriganaHtml = null,
                CreatedAt = DateTime.UtcNow
            };

            _dbContext.RoleplayMessages.Add(openingMsg);

            if (user.PlacementTestStatus != "Completed")
            {
                user.PlacementTestStatus = "InProgress";
            }
            user.HasSeenPlacementPrompt = true;

            await _dbContext.SaveChangesAsync(cancellationToken);

            // Pre-synthesis câu mở đầu đầu tiên của VOICEVOX để khớp với cơ chế phát cuốn chiếu phía Frontend
            if (_voiceVoxService != null)
            {
                var firstOpeningChunk = SplitJapaneseSentencesForTts(openingJa).FirstOrDefault();
                if (!string.IsNullOrWhiteSpace(firstOpeningChunk))
                {
                    _ = Task.Run(async () =>
                    {
                        try
                        {
                            await _voiceVoxService.SynthesizeAsync(firstOpeningChunk, ReceptionistVoiceSpeakerId, CancellationToken.None);
                        }
                        catch (Exception ex)
                        {
                            _logger.LogDebug("Placement VoiceVox pre-synthesis failed: {Msg}", ex.Message);
                        }
                    });
                }
            }

            var openingDto = new PlacementTestTurnMessageDto
            {
                Id = openingMsg.Id,
                Sender = openingMsg.Sender,
                JapaneseText = openingMsg.JapaneseText,
                VietnameseMeaning = openingMsg.VietnameseMeaning,
                FuriganaHtml = null,
                CreatedAt = openingMsg.CreatedAt
            };

            return ApiResponse<PlacementTestStartResponseDto>.Ok(new PlacementTestStartResponseDto
            {
                SessionId = newSession.Id,
                Status = newSession.Status,
                AssessmentMode = resolvedMode,
                CurrentEvent = initialState.CurrentEvent,
                CurrentDifficultyBand = initialState.CurrentDifficultyBand,
                IsResumed = false,
                OpeningMessage = openingDto,
                MessageHistory = [openingDto],
                ContextPackage = new HotelContextPackageDto
                {
                    GuestName = string.Empty,
                    ReceptionistSpeakerId = ReceptionistVoiceSpeakerId
                }
            }, "Bắt đầu bài kiểm tra xếp lớp thành công.");
        }

        public async Task<ApiResponse<bool>> SkipTestAsync(string userId, CancellationToken cancellationToken = default)
        {
            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
            if (user == null)
            {
                return ApiResponse<bool>.Fail("Không tìm thấy thông tin người dùng.");
            }

            user.HasSeenPlacementPrompt = true;
            if (user.PlacementTestStatus == "NotStarted")
            {
                user.PlacementTestStatus = "Skipped";
            }

            await _dbContext.SaveChangesAsync(cancellationToken);
            return ApiResponse<bool>.Ok(true, "Đã bỏ qua bài kiểm tra xếp lớp.");
        }

        public async Task<ApiResponse<PlacementTestMessageResponseDto>> ProcessMessageAsync(
            string userId,
            int sessionId,
            PlacementTestMessageRequestDto request,
            CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(request.Message))
            {
                return ApiResponse<PlacementTestMessageResponseDto>.Fail("Nội dung tin nhắn không được để trống.");
            }

            var session = await _dbContext.RoleplaySessions
                .FirstOrDefaultAsync(s => s.Id == sessionId && s.UserId == userId && s.SessionType == "PlacementTest", cancellationToken);

            if (session == null)
            {
                return ApiResponse<PlacementTestMessageResponseDto>.Fail("Không tìm thấy phiên kiểm tra xếp lớp.");
            }

            if (session.Status != "Active")
            {
                return ApiResponse<PlacementTestMessageResponseDto>.Fail("Phiên kiểm tra này đã kết thúc.");
            }

            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
            const string guestName = "";

            var state = !string.IsNullOrWhiteSpace(session.AssessmentStateJson)
                ? JsonSerializer.Deserialize<PlacementAssessmentState>(session.AssessmentStateJson, JsonOpts) ?? new PlacementAssessmentState()
                : new PlacementAssessmentState();

            // Gọi Engine thích ứng
            var (updatedState, outcome) = await _engine.EvaluateTurnAsync(state, request, guestName, cancellationToken);

            // Lưu tin nhắn User
            var userMsg = new RoleplayMessage
            {
                RoleplaySessionId = session.Id,
                Sender = "User",
                JapaneseText = request.Message.Trim(),
                VietnameseMeaning = outcome.UserVietnameseMeaning,
                FuriganaHtml = null,
                CreatedAt = DateTime.UtcNow
            };
            _dbContext.RoleplayMessages.Add(userMsg);

            // Lưu tin nhắn AI
            var aiMsg = new RoleplayMessage
            {
                RoleplaySessionId = session.Id,
                Sender = "Ai",
                JapaneseText = outcome.AiReplyJapanese,
                VietnameseMeaning = outcome.AiReplyVietnamese,
                FuriganaHtml = null,
                CreatedAt = DateTime.UtcNow
            };
            _dbContext.RoleplayMessages.Add(aiMsg);

            // Cập nhật trạng thái session
            session.AssessmentStateJson = JsonSerializer.Serialize(updatedState);
            session.UpdatedAt = DateTime.UtcNow;

            // Xử lý hoàn tất nếu kết thúc phiên
            PlacementTestCompleteResponseDto? completedFinalResult = null;
            var sessionMode = NormalizeMode(updatedState.AssessmentMode);
            if (outcome.IsConcluded)
            {
                session.CompletedAt = DateTime.UtcNow;
                session.IsNaturallyConcluded = outcome.TerminationReason == "CompletedNormally";

                if (outcome.TerminationReason == "CompletedNormally")
                {
                    session.Status = "Completed";
                    var finalResult = _engine.ComputeFinalResult(session.Id, updatedState);
                    finalResult.AssessmentMode = sessionMode;
                    completedFinalResult = finalResult;

                    if (user != null)
                    {
                        if (sessionMode == ModeInitial)
                        {
                            user.PlacementTestStatus = finalResult.PlacementTestStatus;
                            user.InitialEstimatedLevel = finalResult.InitialEstimatedLevel;
                            user.InitialConfidenceTier = finalResult.InitialConfidenceTier;
                            user.InitialProficiencySnapshotJson = JsonSerializer.Serialize(finalResult, SnapshotJsonOpts);
                            user.PlacementTestCompletedAtUtc = DateTime.UtcNow;

                            if (finalResult.InitialEstimatedLevel.StartsWith("N"))
                            {
                                var baseLevel = finalResult.InitialEstimatedLevel.Split('-')[0];
                                user.JLPTLevel = baseLevel;
                            }
                        }
                        else if (sessionMode == ModeLevelUpReassessment)
                        {
                            // Phương án A: Giữ bất biến Initial* snapshot; chỉ nâng JLPTLevel nếu bậc mới cao hơn
                            if (finalResult.InitialEstimatedLevel.StartsWith("N"))
                            {
                                var newBaseLevel = finalResult.InitialEstimatedLevel.Split('-')[0];
                                if (GetJlptLevelRank(newBaseLevel) > GetJlptLevelRank(user.JLPTLevel))
                                {
                                    user.JLPTLevel = newBaseLevel;
                                }
                            }
                        }
                        // PracticeRetake: không tác động ApplicationUser hay hồ sơ thích ứng
                    }
                }
                else
                {
                    session.Status = "TerminatedEarly";
                    if (user != null && user.PlacementTestStatus != "Completed" && sessionMode == ModeInitial)
                    {
                        user.PlacementTestStatus = "InsufficientEvidence";
                    }
                }
            }

            await _dbContext.SaveChangesAsync(cancellationToken);

            if (completedFinalResult != null && sessionMode == ModeInitial)
            {
                await TrySeedAdaptiveProfileAsync(userId, session.Id, completedFinalResult, updatedState, cancellationToken);
            }

            // Pre-synthesize câu đầu tiên của phản hồi AI để khớp với sentence-streaming phía Frontend
            // (không pre-synthesize cả đoạn dài để tránh nghẽn CPU VOICEVOX nếu người học ngắt giữa chừng)
            if (_voiceVoxService != null && !string.IsNullOrWhiteSpace(outcome.AiReplyJapanese))
            {
                var firstChunk = SplitJapaneseSentencesForTts(outcome.AiReplyJapanese).FirstOrDefault();
                if (!string.IsNullOrWhiteSpace(firstChunk))
                {
                    _ = Task.Run(async () =>
                    {
                        try
                        {
                            await _voiceVoxService.SynthesizeAsync(firstChunk, ReceptionistVoiceSpeakerId, CancellationToken.None);
                        }
                        catch (Exception ex)
                        {
                            _logger.LogDebug("Placement VoiceVox turn pre-synthesis failed: {Msg}", ex.Message);
                        }
                    });
                }
            }

            var responseDto = new PlacementTestMessageResponseDto
            {
                SessionId = session.Id,
                UserMessage = new PlacementTestTurnMessageDto
                {
                    Id = userMsg.Id,
                    Sender = userMsg.Sender,
                    JapaneseText = userMsg.JapaneseText,
                    VietnameseMeaning = userMsg.VietnameseMeaning,
                    FuriganaHtml = null,
                    CreatedAt = userMsg.CreatedAt
                },
                AiMessage = new PlacementTestTurnMessageDto
                {
                    Id = aiMsg.Id,
                    Sender = aiMsg.Sender,
                    JapaneseText = aiMsg.JapaneseText,
                    VietnameseMeaning = aiMsg.VietnameseMeaning,
                    FuriganaHtml = null,
                    CreatedAt = aiMsg.CreatedAt
                },
                CurrentEvent = updatedState.CurrentEvent,
                CurrentDifficultyBand = updatedState.CurrentDifficultyBand,
                ScaffoldingStep = updatedState.CurrentEventScaffoldingStep,
                InputClassification = outcome.InputClassification,
                DetectedIntent = outcome.DetectedIntent,
                DemonstratedBand = outcome.DemonstratedBand,
                IsConcluded = outcome.IsConcluded,
                TerminationReason = outcome.TerminationReason,
                IsStrikeWarning = outcome.IsStrikeWarning,
                StrikeWarningMessage = outcome.StrikeWarningMessage,
                TaskFulfillmentScore = outcome.TaskFulfillmentScore,
                GrammarAccuracyScore = outcome.GrammarAccuracyScore,
                VocabularyRangeScore = outcome.VocabularyRangeScore,
                PragmaticsScore = outcome.PragmaticsScore,
                OverallTurnScore = outcome.OverallTurnScore,
                EvidenceNote = outcome.EvidenceNote,
                EstimatedLevelSoFar = updatedState.CurrentDifficultyBand,
                EventSummaries = updatedState.EventSummaries
            };

            return ApiResponse<PlacementTestMessageResponseDto>.Ok(responseDto);
        }

        public async Task<ApiResponse<PlacementTestCompleteResponseDto>> CompleteSessionAsync(
            string userId,
            int sessionId,
            CancellationToken cancellationToken = default)
        {
            var session = await _dbContext.RoleplaySessions
                .FirstOrDefaultAsync(s => s.Id == sessionId && s.UserId == userId && s.SessionType == "PlacementTest", cancellationToken);

            if (session == null)
            {
                return ApiResponse<PlacementTestCompleteResponseDto>.Fail("Không tìm thấy phiên kiểm tra xếp lớp.");
            }

            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
            if (user == null)
            {
                return ApiResponse<PlacementTestCompleteResponseDto>.Fail("Không tìm thấy thông tin người dùng.");
            }

            var state = ParseStateSafe(session.AssessmentStateJson);
            var sessionMode = NormalizeMode(state.AssessmentMode);

            var finalResult = _engine.ComputeFinalResult(session.Id, state);
            finalResult.AssessmentMode = sessionMode;

            session.Status = finalResult.PlacementTestStatus == "Completed" ? "Completed" : "InsufficientEvidence";
            session.CompletedAt = DateTime.UtcNow;

            if (sessionMode == ModeInitial)
            {
                if (finalResult.PlacementTestStatus == "Completed" || user.PlacementTestStatus != "Completed")
                {
                    user.PlacementTestStatus = finalResult.PlacementTestStatus;
                }
                if (finalResult.PlacementTestStatus == "Completed" || string.IsNullOrWhiteSpace(user.InitialEstimatedLevel))
                {
                    user.InitialEstimatedLevel = finalResult.InitialEstimatedLevel;
                    user.InitialConfidenceTier = finalResult.InitialConfidenceTier;
                    user.InitialProficiencySnapshotJson = JsonSerializer.Serialize(finalResult, SnapshotJsonOpts);
                    user.PlacementTestCompletedAtUtc = DateTime.UtcNow;
                }

                if (finalResult.PlacementTestStatus == "Completed" && finalResult.InitialEstimatedLevel.StartsWith("N"))
                {
                    var baseLevel = finalResult.InitialEstimatedLevel.Split('-')[0];
                    user.JLPTLevel = baseLevel;
                }
            }
            else if (sessionMode == ModeLevelUpReassessment)
            {
                if (finalResult.PlacementTestStatus == "Completed" && finalResult.InitialEstimatedLevel.StartsWith("N"))
                {
                    var newBaseLevel = finalResult.InitialEstimatedLevel.Split('-')[0];
                    if (GetJlptLevelRank(newBaseLevel) > GetJlptLevelRank(user.JLPTLevel))
                    {
                        user.JLPTLevel = newBaseLevel;
                    }
                }
            }

            await _dbContext.SaveChangesAsync(cancellationToken);

            if (finalResult.PlacementTestStatus == "Completed" && sessionMode == ModeInitial)
            {
                await TrySeedAdaptiveProfileAsync(userId, session.Id, finalResult, state, cancellationToken);
            }

            return ApiResponse<PlacementTestCompleteResponseDto>.Ok(finalResult, "Hoàn tất bài kiểm tra xếp lớp.");
        }
    
        public async Task<ApiResponse<List<PlacementTestHistoryItemDto>>> GetHistoryListAsync(
            string userId,
            CancellationToken cancellationToken = default)
        {
            var sessions = await _dbContext.RoleplaySessions
                .Include(s => s.Messages)
                .Where(s => s.UserId == userId && s.SessionType == "PlacementTest" && s.Status != "Abandoned" && s.Status != "Active")
                .OrderByDescending(s => s.CreatedAt)
                .ToListAsync(cancellationToken);

            var items = new List<PlacementTestHistoryItemDto>();

            foreach (var session in sessions)
            {
                var userMessageCount = session.Messages.Count(m => m.Sender == "User");
                var state = !string.IsNullOrWhiteSpace(session.AssessmentStateJson)
                    ? JsonSerializer.Deserialize<PlacementAssessmentState>(session.AssessmentStateJson, JsonOpts) ?? new PlacementAssessmentState()
                    : new PlacementAssessmentState();

                // Loc bo phien rac/trung lap: khong co bat ky cau noi nao cua nguoi hoc hoac khong co bang chung
                if (userMessageCount == 0 && state.TurnEvidences.Count == 0)
                {
                    continue;
                }

                var finalResult = _engine.ComputeFinalResult(session.Id, state);

                items.Add(new PlacementTestHistoryItemDto
                {
                    SessionId = session.Id,
                    Status = session.Status,
                    AssessmentMode = NormalizeMode(state.AssessmentMode),
                    InitialEstimatedLevel = finalResult.InitialEstimatedLevel,
                    InitialConfidenceTier = finalResult.InitialConfidenceTier,
                    OverallScore = finalResult.OverallScore,
                    TaskFulfillmentScore = finalResult.TaskFulfillmentScore,
                    GrammarAccuracyScore = finalResult.GrammarAccuracyScore,
                    VocabularyRangeScore = finalResult.VocabularyRangeScore,
                    PragmaticsScore = finalResult.PragmaticsScore,
                    TotalTurns = state.TurnEvidences.Count > 0 ? state.TurnEvidences.Count : userMessageCount,
                    FulfilledEventsCount = state.EventSummaries.Count(e => e.OutcomeStatus.StartsWith("Fulfilled")),
                    CreatedAt = DateTime.SpecifyKind(session.CreatedAt, DateTimeKind.Utc),
                    CompletedAt = session.CompletedAt.HasValue ? DateTime.SpecifyKind(session.CompletedAt.Value, DateTimeKind.Utc) : null
                });
            }

            return ApiResponse<List<PlacementTestHistoryItemDto>>.Ok(items);
        }

        public async Task<ApiResponse<PlacementTestHistoryDetailDto>> GetHistoryDetailAsync(
            string userId,
            int sessionId,
            CancellationToken cancellationToken = default)
        {
            var session = await _dbContext.RoleplaySessions
                .Include(s => s.Messages)
                .FirstOrDefaultAsync(s => s.Id == sessionId && s.UserId == userId && s.SessionType == "PlacementTest", cancellationToken);

            if (session == null)
            {
                return ApiResponse<PlacementTestHistoryDetailDto>.Fail("Không tìm thấy phiên kiểm tra xếp lớp.");
            }

            var state = !string.IsNullOrWhiteSpace(session.AssessmentStateJson)
                ? JsonSerializer.Deserialize<PlacementAssessmentState>(session.AssessmentStateJson, JsonOpts) ?? new PlacementAssessmentState()
                : new PlacementAssessmentState();

            foreach (var turn in state.TurnEvidences)
            {
                turn.OverallTurnScore ??= PlacementAssessmentEngine.ComputeTurnOverallScore(
                    turn.TaskFulfillmentScore,
                    turn.GrammarAccuracyScore,
                    turn.VocabularyRangeScore,
                    turn.PragmaticsScore);
            }

            var finalResult = _engine.ComputeFinalResult(session.Id, state);

            var messages = session.Messages
                .OrderBy(m => m.CreatedAt)
                .Select(m => new PlacementTestTurnMessageDto
                {
                    Id = m.Id,
                    Sender = m.Sender,
                    JapaneseText = m.JapaneseText,
                    VietnameseMeaning = m.VietnameseMeaning,
                    FuriganaHtml = null,
                    CreatedAt = DateTime.SpecifyKind(m.CreatedAt, DateTimeKind.Utc)
                })
                .ToList();

            var detail = new PlacementTestHistoryDetailDto
            {
                SessionId = session.Id,
                Status = session.Status,
                AssessmentMode = NormalizeMode(state.AssessmentMode),
                InitialEstimatedLevel = finalResult.InitialEstimatedLevel,
                InitialConfidenceTier = finalResult.InitialConfidenceTier,
                OverallScore = finalResult.OverallScore,
                TaskFulfillmentScore = finalResult.TaskFulfillmentScore,
                GrammarAccuracyScore = finalResult.GrammarAccuracyScore,
                VocabularyRangeScore = finalResult.VocabularyRangeScore,
                PragmaticsScore = finalResult.PragmaticsScore,
                SummaryFeedback = finalResult.SummaryFeedback,
                Disclaimer = finalResult.Disclaimer,
                CreatedAt = DateTime.SpecifyKind(session.CreatedAt, DateTimeKind.Utc),
                CompletedAt = session.CompletedAt.HasValue ? DateTime.SpecifyKind(session.CompletedAt.Value, DateTimeKind.Utc) : null,
                EventSummaries = state.EventSummaries,
                TurnEvidences = state.TurnEvidences,
                MessageHistory = messages
            };

            return ApiResponse<PlacementTestHistoryDetailDto>.Ok(detail);
        }

        public async Task<ApiResponse<PlacementTestStatusDto>> SandboxUnlockReassessmentAsync(
            string userId,
            CancellationToken cancellationToken = default)
        {
            if (!await IsPlacementSandboxEnabledInternalAsync(cancellationToken))
            {
                return ApiResponse<PlacementTestStatusDto>.Fail("Chế độ Sandbox Placement Test đang tắt trong Cài đặt hệ thống.");
            }

            var userLock = UserSessionLocks.GetOrAdd(userId, _ => new SemaphoreSlim(1, 1));
            await userLock.WaitAsync(cancellationToken);
            try
            {
                var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
                if (user == null)
                {
                    return ApiResponse<PlacementTestStatusDto>.Fail("Không tìm thấy thông tin người dùng.");
                }

                var completedSessions = await _dbContext.RoleplaySessions
                    .Where(s => s.UserId == userId && s.SessionType == "PlacementTest" && s.Status == "Completed")
                    .OrderByDescending(s => s.CompletedAt ?? s.CreatedAt)
                    .ToListAsync(cancellationToken);

                var officialSessions = completedSessions
                    .Where(s => NormalizeMode(ParseStateSafe(s.AssessmentStateJson).AssessmentMode) != ModePracticeRetake)
                    .ToList();

                var targetSession = officialSessions.FirstOrDefault();
                if (targetSession == null)
                {
                    return ApiResponse<PlacementTestStatusDto>.Fail("Cần hoàn thành ít nhất 1 bài đánh giá chính thức trước khi mở khóa nâng trình.");
                }

                var targetUtc = DateTime.UtcNow.AddDays(-15);
                targetSession.CompletedAt = targetUtc;
                if (targetSession.CreatedAt > targetUtc)
                {
                    targetSession.CreatedAt = targetUtc.AddMinutes(-5);
                }

                if (officialSessions.Count == 1 && user.PlacementTestCompletedAtUtc.HasValue && user.PlacementTestCompletedAtUtc.Value > targetUtc)
                {
                    user.PlacementTestCompletedAtUtc = targetUtc;
                }

                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            finally
            {
                userLock.Release();
            }

            var updatedStatus = await GetStatusAsync(userId, cancellationToken);
            updatedStatus.Message = "Sandbox: Đã lùi mốc thời gian 15 ngày để mở khóa Đánh giá nâng trình.";
            return updatedStatus;
        }

        public async Task<ApiResponse<PlacementTestStatusDto>> SandboxLockReassessmentAsync(
            string userId,
            CancellationToken cancellationToken = default)
        {
            if (!await IsPlacementSandboxEnabledInternalAsync(cancellationToken))
            {
                return ApiResponse<PlacementTestStatusDto>.Fail("Chế độ Sandbox Placement Test đang tắt trong Cài đặt hệ thống.");
            }

            var userLock = UserSessionLocks.GetOrAdd(userId, _ => new SemaphoreSlim(1, 1));
            await userLock.WaitAsync(cancellationToken);
            try
            {
                var completedSessions = await _dbContext.RoleplaySessions
                    .Where(s => s.UserId == userId && s.SessionType == "PlacementTest" && s.Status == "Completed")
                    .OrderByDescending(s => s.CompletedAt ?? s.CreatedAt)
                    .ToListAsync(cancellationToken);

                var targetSession = completedSessions
                    .FirstOrDefault(s => NormalizeMode(ParseStateSafe(s.AssessmentStateJson).AssessmentMode) != ModePracticeRetake);

                if (targetSession == null)
                {
                    return ApiResponse<PlacementTestStatusDto>.Fail("Cần hoàn thành ít nhất 1 bài đánh giá chính thức trước khi đặt lại trạng thái khóa.");
                }

                targetSession.CompletedAt = DateTime.UtcNow;
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            finally
            {
                userLock.Release();
            }

            var updatedStatus = await GetStatusAsync(userId, cancellationToken);
            updatedStatus.Message = "Sandbox: Đã đặt lại mốc hoàn thành về hiện tại (trạng thái khóa 0/3 phiên, còn 14 ngày).";
            return updatedStatus;
        }

        public async Task<ApiResponse<PlacementTestStatusDto>> SandboxResetDailyPracticeAsync(
            string userId,
            CancellationToken cancellationToken = default)
        {
            if (!await IsPlacementSandboxEnabledInternalAsync(cancellationToken))
            {
                return ApiResponse<PlacementTestStatusDto>.Fail("Chế độ Sandbox Placement Test đang tắt trong Cài đặt hệ thống.");
            }

            var userLock = UserSessionLocks.GetOrAdd(userId, _ => new SemaphoreSlim(1, 1));
            await userLock.WaitAsync(cancellationToken);
            try
            {
                var vnTodayStartUtc = GetVietnamTodayStartUtc(DateTime.UtcNow);
                var todaySessions = await _dbContext.RoleplaySessions
                    .Where(s => s.UserId == userId
                        && s.SessionType == "PlacementTest"
                        && s.Status != "Abandoned"
                        && s.CreatedAt >= vnTodayStartUtc)
                    .ToListAsync(cancellationToken);

                foreach (var s in todaySessions)
                {
                    if (NormalizeMode(ParseStateSafe(s.AssessmentStateJson).AssessmentMode) == ModePracticeRetake)
                    {
                        s.CreatedAt = s.CreatedAt.AddDays(-2);
                        if (s.CompletedAt.HasValue)
                        {
                            s.CompletedAt = s.CompletedAt.Value.AddDays(-2);
                        }
                    }
                }

                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            finally
            {
                userLock.Release();
            }

            var updatedStatus = await GetStatusAsync(userId, cancellationToken);
            updatedStatus.Message = "Sandbox: Đã reset lượt luyện lại trong ngày về 0/2.";
            return updatedStatus;
        }

        public async Task<ApiResponse<PlacementTestStatusDto>> SandboxResetToNotStartedAsync(
            string userId,
            CancellationToken cancellationToken = default)
        {
            if (!await IsPlacementSandboxEnabledInternalAsync(cancellationToken))
            {
                return ApiResponse<PlacementTestStatusDto>.Fail("Chế độ Sandbox Placement Test đang tắt trong Cài đặt hệ thống.");
            }

            var userLock = UserSessionLocks.GetOrAdd(userId, _ => new SemaphoreSlim(1, 1));
            await userLock.WaitAsync(cancellationToken);
            try
            {
                var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
                if (user == null)
                {
                    return ApiResponse<PlacementTestStatusDto>.Fail("Không tìm thấy thông tin người dùng.");
                }

                var placementSessions = await _dbContext.RoleplaySessions
                    .Where(s => s.UserId == userId && s.SessionType == "PlacementTest" && s.Status != "Abandoned")
                    .ToListAsync(cancellationToken);

                foreach (var s in placementSessions)
                {
                    s.Status = "Abandoned";
                }

                user.PlacementTestStatus = "NotStarted";
                user.HasSeenPlacementPrompt = false;
                user.InitialEstimatedLevel = null;
                user.InitialConfidenceTier = null;
                user.InitialProficiencySnapshotJson = null;
                user.PlacementTestCompletedAtUtc = null;

                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            finally
            {
                userLock.Release();
            }

            var updatedStatus = await GetStatusAsync(userId, cancellationToken);
            updatedStatus.Message = "Sandbox: Đã đặt lại trạng thái Placement Test của tài khoản về NotStarted.";
            return updatedStatus;
        }
    }
}