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
        private readonly ILogger<PlacementTestService> _logger;

        private static readonly JsonSerializerOptions JsonOpts = new()
        {
            PropertyNameCaseInsensitive = true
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
            IPlacementAdaptiveBridgeService? adaptiveBridge = null)
        {
            _dbContext = dbContext;
            _engine = engine;
            _logger = logger;
            _voiceVoxService = voiceVoxService;
            _configuration = configuration;
            _adaptiveBridge = adaptiveBridge;
        }

        private bool IsRetakeAllowedForTesting()
            => _configuration?.GetValue<bool?>("PlacementTest:AllowRetakeForTesting") ?? false;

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

            var activeSessionId = await _dbContext.RoleplaySessions
                .Where(s => s.UserId == userId && s.SessionType == "PlacementTest" && s.Status == "Active")
                .OrderByDescending(s => s.CreatedAt)
                .Select(s => (int?)s.Id)
                .FirstOrDefaultAsync(cancellationToken);

            var currentStatus = string.IsNullOrWhiteSpace(user.PlacementTestStatus) ? "NotStarted" : user.PlacementTestStatus;
            var allowRetake = IsRetakeAllowedForTesting();
            var canStartOrRetake = currentStatus != "Completed" || allowRetake || activeSessionId.HasValue;

            var statusDto = new PlacementTestStatusDto
            {
                PlacementTestStatus = currentStatus,
                HasSeenPlacementPrompt = user.HasSeenPlacementPrompt,
                ActiveSessionId = activeSessionId,
                AllowRetakeForTesting = allowRetake,
                CanStartOrRetake = canStartOrRetake,
                InitialEstimatedLevel = user.InitialEstimatedLevel,
                InitialConfidenceTier = user.InitialConfidenceTier,
                InitialProficiencySnapshotJson = user.InitialProficiencySnapshotJson,
                PlacementTestCompletedAtUtc = user.PlacementTestCompletedAtUtc.HasValue
                    ? DateTime.SpecifyKind(user.PlacementTestCompletedAtUtc.Value, DateTimeKind.Utc)
                    : null,
                ContextPackage = new HotelContextPackageDto
                {
                    GuestName = string.Empty,
                    ReceptionistSpeakerId = ReceptionistVoiceSpeakerId
                }
            };

            return ApiResponse<PlacementTestStatusDto>.Ok(statusDto);
        }

        public async Task<ApiResponse<PlacementTestStartResponseDto>> StartOrResumeSessionAsync(string userId, bool reset = false, CancellationToken cancellationToken = default)
        {
            var userLock = UserSessionLocks.GetOrAdd(userId, _ => new SemaphoreSlim(1, 1));
            await userLock.WaitAsync(cancellationToken);
            try
            {
                return await StartOrResumeSessionCoreAsync(userId, reset, cancellationToken);
            }
            finally
            {
                userLock.Release();
            }
        }

        private async Task<ApiResponse<PlacementTestStartResponseDto>> StartOrResumeSessionCoreAsync(string userId, bool reset, CancellationToken cancellationToken)
        {
            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
            if (user == null)
            {
                return ApiResponse<PlacementTestStartResponseDto>.Fail("Không tìm thấy thông tin người dùng.");
            }

            var allowRetake = IsRetakeAllowedForTesting();
            if (user.PlacementTestStatus == "Completed" && !allowRetake)
            {
                return ApiResponse<PlacementTestStartResponseDto>.Fail("Bạn đã hoàn thành bài kiểm tra xếp lớp đầu vào. Mỗi tài khoản chỉ thực hiện một lần.");
            }

            if (reset)
            {
                // Huỷ bài đang làm dở (Active): xóa hẳn phiên dở và tin nhắn khỏi DB để không lưu rác hay hiển thị trong lịch sử
                if (_dbContext.Database.IsRelational())
                {
                    var activeIds = await _dbContext.RoleplaySessions
                        .Where(s => s.UserId == userId && s.SessionType == "PlacementTest" && s.Status == "Active")
                        .Select(s => s.Id)
                        .ToListAsync(cancellationToken);

                    if (activeIds.Count > 0)
                    {
                        await _dbContext.RoleplayMessages
                            .Where(m => activeIds.Contains(m.RoleplaySessionId))
                            .ExecuteDeleteAsync(cancellationToken);

                        await _dbContext.RoleplaySessions
                            .Where(s => activeIds.Contains(s.Id))
                            .ExecuteDeleteAsync(cancellationToken);
                    }
                }
                else
                {
                    var activeSessions = await _dbContext.RoleplaySessions
                        .Include(s => s.Messages)
                        .Where(s => s.UserId == userId && s.SessionType == "PlacementTest" && s.Status == "Active")
                        .ToListAsync(cancellationToken);

                    foreach (var s in activeSessions)
                    {
                        if (s.Messages.Count > 0)
                        {
                            _dbContext.RoleplayMessages.RemoveRange(s.Messages);
                        }
                        _dbContext.RoleplaySessions.Remove(s);
                    }
                }

                // Không hạ trạng thái "Completed" trước đó về "InProgress" khi đang bật retake để kiểm thử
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
                    var existingState = !string.IsNullOrWhiteSpace(existingSession.AssessmentStateJson)
                        ? JsonSerializer.Deserialize<PlacementAssessmentState>(existingSession.AssessmentStateJson, JsonOpts) ?? new PlacementAssessmentState()
                        : new PlacementAssessmentState();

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

            // 3. Khởi tạo phiên mới (BR-PT-05: CreditDeducted = 0; tách biệt hoàn toàn khỏi kịch bản Roleplay thường)
            var initialState = new PlacementAssessmentState
            {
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
            if (outcome.IsConcluded)
            {
                session.CompletedAt = DateTime.UtcNow;
                session.IsNaturallyConcluded = outcome.TerminationReason == "CompletedNormally";

                if (outcome.TerminationReason == "CompletedNormally")
                {
                    session.Status = "Completed";
                    var finalResult = _engine.ComputeFinalResult(session.Id, updatedState);
                    completedFinalResult = finalResult;

                    if (user != null)
                    {
                        user.PlacementTestStatus = finalResult.PlacementTestStatus;
                        user.InitialEstimatedLevel = finalResult.InitialEstimatedLevel;
                        user.InitialConfidenceTier = finalResult.InitialConfidenceTier;
                        user.InitialProficiencySnapshotJson = JsonSerializer.Serialize(finalResult);
                        user.PlacementTestCompletedAtUtc = DateTime.UtcNow;

                        // Cập nhật JLPTLevel cơ sở nếu xác định được bậc
                        if (finalResult.InitialEstimatedLevel.StartsWith("N"))
                        {
                            var baseLevel = finalResult.InitialEstimatedLevel.Split('-')[0];
                            user.JLPTLevel = baseLevel;
                        }
                    }
                }
                else
                {
                    session.Status = "TerminatedEarly";
                    if (user != null && user.PlacementTestStatus != "Completed")
                    {
                        user.PlacementTestStatus = "InsufficientEvidence";
                    }
                }
            }

            await _dbContext.SaveChangesAsync(cancellationToken);

            if (completedFinalResult != null)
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

            var state = !string.IsNullOrWhiteSpace(session.AssessmentStateJson)
                ? JsonSerializer.Deserialize<PlacementAssessmentState>(session.AssessmentStateJson, JsonOpts) ?? new PlacementAssessmentState()
                : new PlacementAssessmentState();

            var finalResult = _engine.ComputeFinalResult(session.Id, state);

            session.Status = finalResult.PlacementTestStatus == "Completed" ? "Completed" : "InsufficientEvidence";
            session.CompletedAt = DateTime.UtcNow;

            if (finalResult.PlacementTestStatus == "Completed" || user.PlacementTestStatus != "Completed")
            {
                user.PlacementTestStatus = finalResult.PlacementTestStatus;
            }
            if (finalResult.PlacementTestStatus == "Completed" || string.IsNullOrWhiteSpace(user.InitialEstimatedLevel))
            {
                user.InitialEstimatedLevel = finalResult.InitialEstimatedLevel;
                user.InitialConfidenceTier = finalResult.InitialConfidenceTier;
                user.InitialProficiencySnapshotJson = JsonSerializer.Serialize(finalResult);
                user.PlacementTestCompletedAtUtc = DateTime.UtcNow;
            }

            if (finalResult.PlacementTestStatus == "Completed" && finalResult.InitialEstimatedLevel.StartsWith("N"))
            {
                var baseLevel = finalResult.InitialEstimatedLevel.Split('-')[0];
                user.JLPTLevel = baseLevel;
            }

            await _dbContext.SaveChangesAsync(cancellationToken);

            if (finalResult.PlacementTestStatus == "Completed")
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
    }
}