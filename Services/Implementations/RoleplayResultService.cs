using System.Text.Json;

using JCAP.Data;

using JCAP.DTOs.Common;

using JCAP.DTOs.Roleplay;

using JCAP.DTOs.Scenario;

using JCAP.Models;

using JCAP.Services.Interfaces;

using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations

{

    public partial class RoleplayResultService : IRoleplayResultService

    {

        private const int PassThreshold = 60;

        private const string LegacyMockFeedback = "Bạn đã duy trì hội thoại rõ ràng và hoàn thành tốt các mục tiêu chính. Hãy tiếp tục luyện cách diễn đạt tự nhiên hơn trong những lượt nói tiếp theo.";

        private readonly AppDbContext _dbContext;

        private readonly IRoleplaySessionSnapshotProvider _sessionSnapshotProvider;

        private readonly IRoleplayEvaluationService _evaluationService;

        private readonly ILogger<RoleplayResultService> _logger;

        private readonly ITelemetryEvaluatorService? _telemetryEvaluator;

        private readonly IPersonaMemoryService? _personaMemory;

        private readonly IAdaptiveProfileService? _adaptiveProfileService;
        private readonly RoleplaySessionChanges? _sessionChanges;

        public RoleplayResultService(

            AppDbContext dbContext,

            IRoleplaySessionSnapshotProvider sessionSnapshotProvider,

            IRoleplayEvaluationService evaluationService,

            ILogger<RoleplayResultService> logger,

            ITelemetryEvaluatorService? telemetryEvaluator = null,

            IPersonaMemoryService? personaMemory = null,

            IAdaptiveProfileService? adaptiveProfileService = null,
            RoleplaySessionChanges? sessionChanges = null)

        {

            _dbContext = dbContext;

            _sessionSnapshotProvider = sessionSnapshotProvider;

            _evaluationService = evaluationService;

            _logger = logger;

            _telemetryEvaluator = telemetryEvaluator;

            _personaMemory = personaMemory;

            _adaptiveProfileService = adaptiveProfileService;
            _sessionChanges = sessionChanges;

        }

        private async Task<(string Persona, int Score, string Title)> LoadNpcInfoAsync(string userId, int sessionId)
    {
        var cfg = await _dbContext.RoleplaySessions
            .AsNoTracking()
            .Where(s => s.Id == sessionId)
            .Select(s => new { AiPersona = s.ScenarioLevelConfiguration != null ? s.ScenarioLevelConfiguration.AiPersona : null, ScenarioId = s.ScenarioLevelConfiguration != null ? (int?)s.ScenarioLevelConfiguration.ScenarioId : null, s.ScenarioLevelConfigurationId, Code = s.ScenarioLevelConfiguration != null && s.ScenarioLevelConfiguration.Scenario != null ? s.ScenarioLevelConfiguration.Scenario.ScenarioCode : null })
            .FirstOrDefaultAsync();
        var persona = string.IsNullOrWhiteSpace(cfg?.AiPersona) ? "Nhân vật AI" : cfg!.AiPersona;
        var npcCode = RoleplaySessionService.ResolveNpcCode(cfg?.Code, cfg?.ScenarioId ?? 0, cfg?.ScenarioLevelConfigurationId);
        var score = await _dbContext.UserNpcRelationships
            .AsNoTracking()
            .Where(r => r.UserId == userId && r.NpcCode == npcCode)
            .Select(r => (int?)r.AffinityScore)
            .FirstOrDefaultAsync() ?? 10;
        int targetScenarioId = cfg?.ScenarioId ?? 0;
        var scenario = targetScenarioId > 0
            ? await _dbContext.Scenarios.AsNoTracking().FirstOrDefaultAsync(s => s.Id == targetScenarioId)
            : null;
        var reg = RoleplaySocialRegister.Deduce(scenario?.Title, cfg?.AiPersona, scenario?.Description);
        var title = RoleplaySocialRegister.GetContextualRelationshipTitle(reg.RegisterType, score);
        return (persona, score, title);
    }

        public Task<ApiResponse<CompleteRoleplaySessionResponseDto>> CompleteSessionAsync(string userId, int sessionId)
        {
            if (string.IsNullOrWhiteSpace(userId) || sessionId <= 0)
                return Task.FromResult(ApiResponse<CompleteRoleplaySessionResponseDto>.Fail("Phiên luyện tập không hợp lệ."));

            return RoleplaySessionService.WithUserTurnLockAsync(userId, () => CompleteSessionCoreAsync(userId, sessionId));
        }

        private async Task<ApiResponse<CompleteRoleplaySessionResponseDto>> CompleteSessionCoreAsync(string userId, int sessionId)
        {

            var existingResult = await _dbContext.RoleplayResults

                .AsNoTracking()

                .FirstOrDefaultAsync(result =>

                    result.RoleplaySessionId == sessionId && result.UserId == userId);

            if (existingResult != null)

            {

                return BuildCompleteResponse(

                    existingResult.Id,

                    isExistingResult: true,

                    isMockEvaluation: IsLegacyMockResult(existingResult));

            }

            var snapshot = await _sessionSnapshotProvider.GetCompletableSessionAsync(sessionId, userId);

            if (snapshot == null || !string.Equals(snapshot.UserId, userId, StringComparison.Ordinal))

            {

                return ApiResponse<CompleteRoleplaySessionResponseDto>.Fail(

                    "Không tìm thấy phiên luyện tập hoặc bạn không có quyền hoàn tất phiên này.");

            }

            var completedMissions = snapshot.CompletedMissions.Select(mission => new CompletedMissionResultDto

            {

                MissionId = mission.MissionId,

                Title = mission.Title

            }).ToList();

            var session = await _dbContext.RoleplaySessions

                .Include(item => item.Messages)

                .Include(item => item.SessionMissions)

                .FirstOrDefaultAsync(item => item.Id == sessionId && item.UserId == userId && item.SessionType != "PlacementTest");

            if (session == null)

            {

                return ApiResponse<CompleteRoleplaySessionResponseDto>.Fail(

                    "Không tìm thấy phiên luyện tập hoặc bạn không có quyền hoàn tất phiên này.");

            }

            var userMessages = session.Messages

                .Where(message => string.Equals(message.Sender, "User", StringComparison.OrdinalIgnoreCase))

                .OrderBy(message => message.CreatedAt)

                .ToList();

            var completedMissionCount = session.SessionMissions.Count(mission => mission.IsCompleted);
            var totalMissionCount = session.SessionMissions.Count;

            var evaluation = (userMessages.Count > 0
                ? _evaluationService.Evaluate(
                    userMessages.Select(message => message.LinguisticFeedbackJson),
                    completedMissionCount,
                    totalMissionCount,
                    session.IsNaturallyConcluded)
                : null)
                ?? _evaluationService.BuildEarlyTerminationResult(
                    completedMissionCount,
                    totalMissionCount,
                    session.IsNaturallyConcluded);

            var completedAt = DateTime.UtcNow;

            session.Status = "Completed";

            session.CompletedAt ??= completedAt;

            session.UpdatedAt = completedAt;

            var result = new RoleplayResult

            {

                RoleplaySessionId = snapshot.SessionId,

                UserId = userId,

                ScenarioTitle = snapshot.ScenarioTitle,

                JLPTLevel = snapshot.JLPTLevel,

                OverallScore = evaluation.OverallScore,

                GrammarScore = evaluation.GrammarScore,

                VocabularyScore = evaluation.VocabularyScore,

                ImpressionScore = evaluation.ImpressionScore,

                PassStatus = evaluation.EvaluatedTurnCount > 0

                    && evaluation.AllMissionsCompleted

                    && evaluation.OverallScore >= PassThreshold,

                GeneralFeedbackText = evaluation.GeneralFeedbackText,

                CompletedMissionsSummaryJson = JsonSerializer.Serialize(completedMissions),

                CompletedAt = session.CompletedAt.Value

            };

            _dbContext.RoleplayResults.Add(result);


            try

            {

                await _dbContext.SaveChangesAsync();
                _sessionChanges?.Publish(session.Id);

                // Ghi nhận NPC Affinity và số buổi luyện tập hoàn thành
                if (_personaMemory != null)
                {
                    try
                    {
                        var cfgInfo = session.ScenarioLevelConfigurationId.HasValue
                            ? await _dbContext.ScenarioLevelConfigurations
                                .AsNoTracking()
                                .Where(c => c.Id == session.ScenarioLevelConfigurationId.Value)
                                .Select(c => new { c.ScenarioId, Code = c.Scenario!.ScenarioCode })
                                .FirstOrDefaultAsync()
                            : null;
                        string npcCode = RoleplaySessionService.ResolveNpcCode(
                            cfgInfo?.Code, cfgInfo?.ScenarioId ?? 0, session.ScenarioLevelConfigurationId);
                        await _personaMemory.RecordSessionAffinityAsync(userId, npcCode, result.PassStatus);
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "Lỗi khi ghi nhận PersonaMemory cho session {SessionId}", sessionId);
                    }
                }

                // Hub-and-Spoke: Đồng bộ điểm số RoleplayResult mới lưu vào LearnerIntelligenceProfile
                if (_telemetryEvaluator != null)
                {
                    try
                    {
                        await _telemetryEvaluator.FinalizeSessionTelemetryAsync(sessionId, userId);
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "Lỗi cập nhật Telemetry khi hoàn tất session {SessionId}", sessionId);
                    }
                }

                // Tổng hợp AI Coaching Snapshot một lần lúc hoàn tất phiên (strict timeout, fallback an toàn)
                if (_adaptiveProfileService != null)
                {
                    try
                    {
                        using var coachingCts = new CancellationTokenSource(TimeSpan.FromMilliseconds(4500));
                        await _adaptiveProfileService.GenerateAndPersistCoachingSnapshotAsync(
                            userId,
                            sessionId,
                            coachingCts.Token);
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "Bỏ qua hoặc timeout khi tổng hợp AI Adaptive Coaching cho session {SessionId}", sessionId);
                    }
                }

                return BuildCompleteResponse(

                    result.Id,

                    isExistingResult: false,

                    isMockEvaluation: false);

            }

            catch (DbUpdateException exception)

            {

                _logger.LogWarning(

                    exception,

                    "Phát hiện yêu cầu hoàn tất trùng cho RoleplaySession {SessionId}.",

                    sessionId);

                _dbContext.Entry(result).State = EntityState.Detached;

                _dbContext.Entry(session).State = EntityState.Detached;

                var concurrentResult = await _dbContext.RoleplayResults

                    .AsNoTracking()

                    .FirstOrDefaultAsync(item =>

                        item.RoleplaySessionId == sessionId && item.UserId == userId);

                if (concurrentResult != null)

                {

                    return BuildCompleteResponse(

                        concurrentResult.Id,

                        isExistingResult: true,

                        isMockEvaluation: IsLegacyMockResult(concurrentResult));

                }

                throw;

            }

        }

        public async Task<ApiResponse<RoleplayResultHistoryResponseDto>> GetHistoryAsync(

            string userId,

            int page = 1,

            int pageSize = 10,

            bool? passStatus = null,

            string? jlptLevel = null,

            string? search = null)

        {

            page = Math.Max(page, 1);

            pageSize = Math.Clamp(pageSize, 1, 50);

            var query = _dbContext.RoleplayResults

                .AsNoTracking()

                .Where(result => result.UserId == userId);

            if (passStatus.HasValue)

            {

                query = query.Where(result => result.PassStatus == passStatus.Value);

            }

            // Lọc trên toàn bộ lịch sử (không chỉ trang đang xem)
            var level = jlptLevel?.Trim().ToUpperInvariant();
            if (level is "N5" or "N4" or "N3" or "N2" or "N1")
            {
                query = query.Where(result => result.JLPTLevel == level);
            }

            var keyword = search?.Trim();
            if (!string.IsNullOrEmpty(keyword))
            {
                if (keyword.Length > 100) keyword = keyword[..100];
                query = query.Where(result => result.ScenarioTitle.Contains(keyword));
            }

            var totalCount = await query.CountAsync();

            var items = await query

                .OrderByDescending(result => result.CompletedAt)

                .Skip((page - 1) * pageSize)

                .Take(pageSize)

                .Select(result => new RoleplayResultSummaryDto

                {

                    Id = result.Id,

                    RoleplaySessionId = result.RoleplaySessionId,

                    ScenarioTitle = result.ScenarioTitle,

                    JLPTLevel = result.JLPTLevel,

                    OverallScore = result.OverallScore,

                    PassStatus = result.PassStatus,

                    CompletedAt = result.CompletedAt

                })

                .ToListAsync();

            foreach (var item in items)

            {

                item.CompletedAt = AsUtc(item.CompletedAt);

                item.KanjiRank = RoleplayRankPolicy.KanjiRank(item.OverallScore);

            }

            return ApiResponse<RoleplayResultHistoryResponseDto>.Ok(new RoleplayResultHistoryResponseDto

            {

                Items = items,

                TotalCount = totalCount,

                Page = page,

                PageSize = pageSize,

                TotalPages = totalCount == 0 ? 0 : (int)Math.Ceiling(totalCount / (double)pageSize)

            }, "Lấy lịch sử luyện hội thoại thành công.");

        }

        public async Task<ApiResponse<RoleplayResultDetailDto>> GetDetailAsync(string userId, int resultId)

        {

            var result = await _dbContext.RoleplayResults

                .AsNoTracking()

                .Where(item => item.UserId == userId && (item.Id == resultId || item.RoleplaySessionId == resultId))
                .OrderByDescending(item => item.Id == resultId)
                .ThenByDescending(item => item.CompletedAt)
                .FirstOrDefaultAsync();

            if (result == null)

            {

                return ApiResponse<RoleplayResultDetailDto>.Fail(

                    "Không tìm thấy kết quả luyện tập hoặc bạn không có quyền xem kết quả này.");

            }

            List<CompletedMissionResultDto> completedMissions;

            try

            {

                completedMissions = JsonSerializer.Deserialize<List<CompletedMissionResultDto>>(

                    result.CompletedMissionsSummaryJson) ?? [];

            }

            catch (JsonException exception)

            {

                _logger.LogWarning(

                    exception,

                    "Không thể đọc snapshot mission của RoleplayResult {ResultId}.",

                    result.Id);

                completedMissions = [];

            }

            List<TargetVocabularyDto> targetVocabularies = [];

            List<TargetGrammarDto> targetGrammars = [];

            List<RoleplayMessageDto> messages = [];

            List<RoleplayMissionProgressDto> allMissions = [];

            int scenarioId = 0;

            int scenarioLevelConfigId = 0;

            // Chấm lại để dựng bảng cách tính điểm: dùng đúng cờ "kết thúc tự nhiên" như lúc chấm thật
            bool naturallyConcluded = result.PassStatus;

            if (result.RoleplaySessionId > 0)

            {

                var sessionData = await _dbContext.RoleplaySessions

                    .AsNoTracking()

                    .Where(s => s.Id == result.RoleplaySessionId)

                    .Select(s => new

                    {

                        Config = s.ScenarioLevelConfiguration,

                        ConfigId = s.ScenarioLevelConfigurationId ?? 0,

                        NaturallyConcluded = s.IsNaturallyConcluded,

                        SessionMissions = s.SessionMissions

                            .OrderBy(sm => sm.Mission != null ? sm.Mission.Order : 0)

                            .Select(sm => new

                            {

                                sm.MissionId,

                                Content = sm.Mission != null ? sm.Mission.Content : "",

                                CriteriaJson = sm.Mission != null ? sm.Mission.CompletionCriteriaJson : null,

                                Order = sm.Mission != null ? sm.Mission.Order : 0,

                                sm.IsCompleted,

                                sm.CompletedAt

                            })

                            .ToList(),

                        Messages = s.Messages

                            .OrderBy(m => m.CreatedAt)

                            .Select(m => new

                            {

                                m.Id,

                                m.Sender,

                                m.JapaneseText,

                                m.VietnameseMeaning,

                                m.FuriganaHtml,

                                m.LinguisticFeedbackJson,

                                m.CreatedAt

                            })

                            .ToList()

                    })

                    .FirstOrDefaultAsync();

                if (sessionData != null)

                {

                    naturallyConcluded = sessionData.NaturallyConcluded;

                    scenarioId = sessionData.Config?.ScenarioId ?? 0;

                    scenarioLevelConfigId = sessionData.ConfigId;

                    allMissions = sessionData.SessionMissions.Select(sm => new RoleplayMissionProgressDto

                    {

                        MissionId = sm.MissionId,

                        Content = sm.Content,

                        Target = ExtractMissionTarget(sm.CriteriaJson),

                        Order = sm.Order,

                        IsCompleted = sm.IsCompleted,

                        CompletedAt = sm.CompletedAt.HasValue ? AsUtc(sm.CompletedAt.Value) : null

                    }).ToList();

                    if (scenarioLevelConfigId > 0)
                    {
                        var fullConfig = await _dbContext.ScenarioLevelConfigurations
                            .AsSplitQuery()
                            .Include(c => c.TargetVocabularies)
                            .Include(c => c.TargetGrammars)
                            .AsNoTracking()
                            .FirstOrDefaultAsync(c => c.Id == scenarioLevelConfigId);

                        if (fullConfig != null)
                        {
                            targetVocabularies = fullConfig.TargetVocabularies.Select(v => new TargetVocabularyDto
                            {
                                Id = v.Id,
                                Word = v.Word,
                                Reading = v.Reading,
                                Meaning = v.Meaning
                            }).ToList();

                            targetGrammars = fullConfig.TargetGrammars.Select(g => new TargetGrammarDto
                            {
                                Id = g.Id,
                                Pattern = g.Pattern,
                                Meaning = g.Meaning,
                                ExampleSentence = g.ExampleSentence
                            }).ToList();
                        }
                    }

                    messages = sessionData.Messages.Select(m =>

                    {

                        LinguisticFeedbackDto? parsedFeedback = null;

                        if (!string.IsNullOrWhiteSpace(m.LinguisticFeedbackJson))

                        {

                            try

                            {

                                parsedFeedback = JsonSerializer.Deserialize<LinguisticFeedbackDto>(

                                    m.LinguisticFeedbackJson,

                                    new JsonSerializerOptions { PropertyNameCaseInsensitive = true });

                            }

                            catch

                            {

                                // Safe fallback if json corrupted

                            }

                        }

                        return new RoleplayMessageDto

                        {

                            Id = m.Id,

                            Sender = m.Sender,

                            JapaneseText = m.JapaneseText,

                            VietnameseMeaning = m.VietnameseMeaning,

                            FuriganaHtml = m.FuriganaHtml,

                            LinguisticFeedback = parsedFeedback,

                            AudioUrl = parsedFeedback?.SpeechDelivery?.AudioUrl,

                            CreatedAt = AsUtc(m.CreatedAt)

                        };

                    }).ToList();

                }

            }

            var userFeedbacks = messages

                .Where(m => string.Equals(m.Sender, "User", StringComparison.OrdinalIgnoreCase) && m.LinguisticFeedback != null)

                .Select(m => m.LinguisticFeedback!)

                .ToList();

            var evalResult = userFeedbacks.Count > 0

                ? _evaluationService.Evaluate(

                    userFeedbacks.Select(f => JsonSerializer.Serialize(f, new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase })),

                    completedMissions.Count,

                    allMissions.Count,

                    naturallyConcluded)

                : null;

            if (evalResult == null && !result.PassStatus)
            {
                evalResult = _evaluationService.BuildEarlyTerminationResult(
                    completedMissions.Count,
                    allMissions.Count,
                    false);
            }

            bool hasVoiceTurns = userFeedbacks.Any(f =>

                f.SpeechDelivery != null &&

                !f.SpeechDelivery.IsTextInput &&

                f.SpeechDelivery.SpeechConfidence.HasValue &&

                f.SpeechDelivery.SpeechConfidence.Value > 0);

            var fluencyScore = hasVoiceTurns ? (evalResult?.FluencyScore ?? 0) : 0;

            var confidenceScore = hasVoiceTurns ? (evalResult?.SpeechConfidenceScore ?? 0) : 0;

            var avgLatency = hasVoiceTurns ? (evalResult?.AverageResponseLatencySeconds ?? 0) : 0;

            var avgPace = hasVoiceTurns ? (evalResult?.AverageSpeechPace ?? 0) : 0;

            var pronScore = hasVoiceTurns ? (evalResult?.PronunciationScore ?? 0) : 0;

            // Tính toán so sánh tiến độ giữa các lần luyện tập (Attempt Progression Analytics)

            var previousAttempts = await _dbContext.RoleplayResults

                .Where(r => r.UserId == userId && r.ScenarioTitle == result.ScenarioTitle && r.Id != result.Id)

                .OrderByDescending(r => r.CompletedAt)

                .ToListAsync();

            var npcInfo = await LoadNpcInfoAsync(result.UserId, result.RoleplaySessionId);

            RoleplayAttemptComparisonDto attemptComparison;

            var attemptNumber = previousAttempts.Count + 1;

            if (previousAttempts.Count > 0)

            {

                var prev = previousAttempts[0];

                var scoreDiff = result.OverallScore - prev.OverallScore;

                var summary = scoreDiff switch

                {

                    > 0 => $"Tiến bộ vượt bậc! Bạn đã tăng {scoreDiff} điểm so với lần luyện tập trước.",

                    0 => "Phong độ rất ổn định! Bạn duy trì đúng số điểm của lần luyện tập trước.",

                    _ => $"Hãy giữ vững sự tự tin! Lần trước bạn đạt {prev.OverallScore} điểm, hãy chú ý ngắt nghỉ và phản xạ nhé."

                };

                attemptComparison = new RoleplayAttemptComparisonDto

                {

                    AttemptNumber = attemptNumber,

                    PreviousOverallScore = prev.OverallScore,

                    IsPersonalBest = result.OverallScore > previousAttempts.Max(a => a.OverallScore),

                    OverallScore = result.OverallScore,

                    CurrentLatencySeconds = avgLatency,

                    CurrentPace = avgPace,

                    ProgressSummary = summary

                };

            }

            else

            {

                attemptComparison = new RoleplayAttemptComparisonDto

                {

                    AttemptNumber = 1,

                    OverallScore = result.OverallScore,

                    CurrentLatencySeconds = avgLatency,

                    CurrentPace = avgPace,

                    ProgressSummary = "Đây là lần đầu tiên bạn hoàn thành kịch bản này! Hãy tiếp tục luyện tập để ghi nhận biểu đồ tiến bộ."

                };

            }

            string? awardedEkiStampName = null;

            int? exploreSpotId = null;

            int? explorePrefectureId = null;

            if (result.RoleplaySessionId > 0)

            {

                if (scenarioLevelConfigId <= 0)

                {

                    scenarioLevelConfigId = await _dbContext.RoleplaySessions

                        .AsNoTracking()

                        .Where(s => s.Id == result.RoleplaySessionId)

                        .Select(s => s.ScenarioLevelConfigurationId ?? 0)

                        .FirstOrDefaultAsync();

                }

                ExploreSpot? linkedSpot = null;

                if (scenarioLevelConfigId > 0)

                {

                    var spotActivity = await _dbContext.ExploreSpotActivities

                        .Include(a => a.Lesson)

                        .AsNoTracking()

                        .FirstOrDefaultAsync(a => a.ActivityType == ExploreActivityType.Roleplay && a.ReferenceId == scenarioLevelConfigId);

                    if (spotActivity?.Lesson != null)

                    {

                        linkedSpot = await _dbContext.ExploreSpots

                            .AsNoTracking()

                            .FirstOrDefaultAsync(s => s.Id == spotActivity.Lesson.SpotId);

                    }

                    else if (spotActivity != null && spotActivity.LessonId > 0)

                    {

                        var lesson = await _dbContext.ExploreSpotLessons.AsNoTracking().FirstOrDefaultAsync(l => l.Id == spotActivity.LessonId);

                        if (lesson != null)

                        {

                            linkedSpot = await _dbContext.ExploreSpots.AsNoTracking().FirstOrDefaultAsync(s => s.Id == lesson.SpotId);

                        }

                    }

                }

                if (linkedSpot != null)
                {
                    exploreSpotId = linkedSpot.Id;
                    explorePrefectureId = linkedSpot.PrefectureId;

                    // Chỉ hiển thị con dấu Eki-stamp nếu đã được AwardAsync cấp thật sự
                    var spotProgress = await _dbContext.Set<ExploreSpotProgress>()
                        .AsNoTracking()
                        .FirstOrDefaultAsync(p => p.UserId == userId && p.SpotId == linkedSpot.Id);

                    if (spotProgress?.RedStampedAt != null)
                    {
                        awardedEkiStampName = !string.IsNullOrWhiteSpace(linkedSpot.NameVi)
                            ? linkedSpot.NameVi
                            : linkedSpot.NameJp;
                    }
                }

            }

            if (scenarioLevelConfigId <= 0 && result.RoleplaySessionId > 0)
            {
                scenarioLevelConfigId = await _dbContext.RoleplaySessions
                    .AsNoTracking()
                    .Where(s => s.Id == result.RoleplaySessionId)
                    .Select(s => s.ScenarioLevelConfigurationId ?? 0)
                    .FirstOrDefaultAsync();
            }

            if (scenarioId <= 0 && scenarioLevelConfigId > 0)
            {
                scenarioId = await _dbContext.ScenarioLevelConfigurations
                    .AsNoTracking()
                    .Where(c => c.Id == scenarioLevelConfigId)
                    .Select(c => c.ScenarioId)
                    .FirstOrDefaultAsync();
            }

            if (targetVocabularies.Count == 0 && targetGrammars.Count == 0 && scenarioLevelConfigId > 0)
            {
                var fullConfig = await _dbContext.ScenarioLevelConfigurations
                    .AsSplitQuery()
                    .Include(c => c.TargetVocabularies)
                    .Include(c => c.TargetGrammars)
                    .AsNoTracking()
                    .FirstOrDefaultAsync(c => c.Id == scenarioLevelConfigId);

                if (fullConfig != null)
                {
                    targetVocabularies = fullConfig.TargetVocabularies.Select(v => new TargetVocabularyDto
                    {
                        Id = v.Id,
                        Word = v.Word,
                        Reading = v.Reading,
                        Meaning = v.Meaning
                    }).ToList();

                    targetGrammars = fullConfig.TargetGrammars.Select(g => new TargetGrammarDto
                    {
                        Id = g.Id,
                        Pattern = g.Pattern,
                        Meaning = g.Meaning,
                        ExampleSentence = g.ExampleSentence
                    }).ToList();
                }
            }

            // Hub-and-Spoke: Đọc Hồ sơ Năng lực Trung tâm & Điểm yếu FSRS lịch sử của học viên
            LearnerIntelligenceProfile? intelligenceProfile = !string.IsNullOrWhiteSpace(userId)
                ? await _dbContext.LearnerIntelligenceProfiles
                    .AsNoTracking()
                    .FirstOrDefaultAsync(p => p.UserId == userId)
                : null;

            List<LearnerSkillMastery> userMasteries = !string.IsNullOrWhiteSpace(userId)
                ? await _dbContext.LearnerSkillMasteries
                    .AsNoTracking()
                    .Where(m => m.UserId == userId)
                    .ToListAsync()
                : [];

            // Gợi ý kịch bản tiếp theo (Next Best Challenge Recommendation từ LearnerIntelligenceProfile)
            int? nextScenarioId = null;
            string? nextScenarioTitle = null;
            string? nextReason = null;
            double? predictedSuccessRate = null;
            string? dominantWeaknessCategory = null;
            int? profileNextScenarioId = null;
            string? profileNextTitle = null;
            string? profileNextReason = null;
            double? profilePredictedSuccess = null;

            if (!string.IsNullOrWhiteSpace(intelligenceProfile?.InferredTraitsJson))
            {
                try
                {
                    using var doc = JsonDocument.Parse(intelligenceProfile.InferredTraitsJson);
                    var root = doc.RootElement;
                    if (root.TryGetProperty("dominantWeaknessCategory", out var dwc) && dwc.ValueKind == JsonValueKind.String)
                        dominantWeaknessCategory = dwc.GetString();
                    if (root.TryGetProperty("nextRecommendedScenarioId", out var nsi) && nsi.ValueKind == JsonValueKind.Number)
                        profileNextScenarioId = nsi.GetInt32();
                    if (root.TryGetProperty("nextRecommendedScenarioTitle", out var nst) && nst.ValueKind == JsonValueKind.String)
                        profileNextTitle = nst.GetString();
                    if (root.TryGetProperty("nextRecommendedReason", out var nrr) && nrr.ValueKind == JsonValueKind.String)
                        profileNextReason = nrr.GetString();
                    if (root.TryGetProperty("predictedSuccessRateNextScenario", out var psr) && psr.ValueKind == JsonValueKind.Number)
                    {
                        var rawPsr = psr.GetDouble();
                        profilePredictedSuccess = rawPsr > 1.0 ? Math.Round(rawPsr / 100.0, 2) : Math.Round(rawPsr, 2);
                    }
                }
                catch { }
            }

            if (_adaptiveProfileService != null)
            {
                try
                {
                    var adaptiveCtx = await _adaptiveProfileService.GetAdaptiveContextAsync(
                        userId,
                        new AdaptiveContextQuery
                        {
                            ExcludeScenarioId = scenarioId > 0 ? scenarioId : null,
                            SessionPassed = result.PassStatus,
                            SessionLevel = result.JLPTLevel
                        });
                    var topPick = adaptiveCtx.RecommendedScenarios.FirstOrDefault(r => r.IsTopPick)
                        ?? adaptiveCtx.RecommendedScenarios.FirstOrDefault(r => string.Equals(r.Tier, "Core", StringComparison.OrdinalIgnoreCase))
                        ?? adaptiveCtx.RecommendedScenarios.FirstOrDefault();

                    if (topPick != null && topPick.ScenarioId > 0 && topPick.ScenarioId != scenarioId)
                    {
                        var verifiedAdaptiveNext = await _dbContext.Scenarios
                            .AsNoTracking()
                            .Where(s => s.Id == topPick.ScenarioId && s.IsActive)
                            .Select(s => new { s.Id, s.Title })
                            .FirstOrDefaultAsync();
                        if (verifiedAdaptiveNext != null)
                        {
                            nextScenarioId = verifiedAdaptiveNext.Id;
                            nextScenarioTitle = verifiedAdaptiveNext.Title;
                            nextReason = !string.IsNullOrWhiteSpace(topPick.ReasonVi)
                                ? topPick.ReasonVi
                                : $"Đề xuất thích ứng '{verifiedAdaptiveNext.Title}' phù hợp với năng lực hiện tại của bạn.";
                            predictedSuccessRate = Math.Round(topPick.PredictedPassRate / 100.0, 2);
                        }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning("Không thể lấy NextRecommendedScenario từ AdaptiveProfileService: {Msg}", ex.Message);
                }
            }

            if (!nextScenarioId.HasValue && profileNextScenarioId.HasValue && profileNextScenarioId.Value > 0 && profileNextScenarioId.Value != scenarioId)
            {
                var verifiedProfileNext = await _dbContext.Scenarios
                    .AsNoTracking()
                    .Where(s => s.Id == profileNextScenarioId.Value && s.IsActive)
                    .Select(s => new { s.Id, s.Title })
                    .FirstOrDefaultAsync();
                if (verifiedProfileNext != null)
                {
                    nextScenarioId = verifiedProfileNext.Id;
                    nextScenarioTitle = !string.IsNullOrWhiteSpace(profileNextTitle) ? profileNextTitle : verifiedProfileNext.Title;
                    nextReason = !string.IsNullOrWhiteSpace(profileNextReason)
                        ? profileNextReason
                        : $"Hồ sơ năng lực gợi ý '{verifiedProfileNext.Title}' để rèn luyện trọng tâm kỹ năng {dominantWeaknessCategory ?? "giao tiếp"}.";
                    predictedSuccessRate = profilePredictedSuccess ?? (result.PassStatus ? 0.85 : 0.65);
                }
            }

            if (!nextScenarioId.HasValue && scenarioId > 0)
            {
                var nextScenario = await _dbContext.Scenarios
                    .AsNoTracking()
                    .Where(s => s.Id != scenarioId && s.IsActive)
                    .OrderBy(s => s.Id > scenarioId ? 0 : 1)
                    .ThenBy(s => s.Id)
                    .FirstOrDefaultAsync();

                if (nextScenario != null)
                {
                    nextScenarioId = nextScenario.Id;
                    nextScenarioTitle = nextScenario.Title;
                    predictedSuccessRate = profilePredictedSuccess ?? (result.PassStatus ? 0.85 : 0.65);
                    string focusHint = !string.IsNullOrWhiteSpace(dominantWeaknessCategory) && dominantWeaknessCategory != "Balanced"
                        ? $" Trực tiếp cải thiện nhóm kỹ năng {dominantWeaknessCategory} từ hồ sơ của bạn."
                        : string.Empty;
                    nextReason = (result.PassStatus
                        ? $"Bạn đã làm chủ kịch bản '{result.ScenarioTitle}' ({result.OverallScore}đ)! Thử thách tiếp theo phù hợp nhất cho bạn là '{nextScenario.Title}'."
                        : $"Để củng cố thêm kỹ năng giao tiếp, bạn có thể thử sức với kịch bản '{nextScenario.Title}' hoặc luyện lại tình huống hiện tại.") + focusHint;
                }
            }

            
            var kanjiRank = RoleplayRankPolicy.KanjiRank(result.OverallScore);
            var (hankoType, hankoText) = RoleplayRankPolicy.HankoStamp(result.PassStatus, result.OverallScore);
            var (omikujiRank, omikujiCredits) = RoleplayRankPolicy.Omikuji(result.OverallScore);

            List<LearnerBehaviorSignal> signals = [];
            if (result.RoleplaySessionId > 0)
            {
                signals = await _dbContext.LearnerBehaviorSignals
                    .AsNoTracking()
                    .Where(s => s.SessionId == result.RoleplaySessionId)
                    .OrderBy(s => s.TurnIndex)
                    .ToListAsync();
            }

            bool usedAnyHint = signals.Any(s => s.HintLevelUsed > 0);
            var badges = new List<string>();
            if (result.ImpressionScore >= 85) badges.Add("Văn phong Chuẩn mực");
            if (!usedAnyHint && (evalResult?.AutonomyScore ?? 100) >= 95) badges.Add("Tự chủ Không gợi ý");
            else if (usedAnyHint && (evalResult?.AutonomyScore ?? 100) >= 80) badges.Add("Chủ động Khám phá");
            if (!usedAnyHint && hasVoiceTurns && fluencyScore >= 80) badges.Add("Phản xạ Tức thì");
            else if (!usedAnyHint && (evalResult?.AutonomyScore ?? 100) >= 90) badges.Add("Phản xạ Độc lập");
            else if (!hasVoiceTurns && result.PassStatus) badges.Add("Đối đáp Chuẩn xác");
            if (result.GrammarScore >= 85) badges.Add("Ngữ pháp Chuẩn xác");
            if (result.VocabularyScore >= 85) badges.Add("Vốn từ Phong phú");

            var targetVocabularyEvaluations = EvaluateTargetVocabularies(targetVocabularies, messages, signals, userMasteries);
            var targetGrammarEvaluations = EvaluateTargetGrammars(targetGrammars, messages, signals, userMasteries);
            var weakVocabularies = targetVocabularyEvaluations
                .Where(e => e.Status is "NeedsPractice" or "NotAttempted")
                .Select(e => new WeakVocabularyDto
                {
                    Id = e.Id,
                    Word = e.Word,
                    Reading = e.Reading,
                    Meaning = e.Meaning,
                    MasteryScore = e.MasteryScore,
                    Status = e.Status,
                    Reason = e.Reason
                })
                .ToList();
            var weakGrammars = targetGrammarEvaluations
                .Where(e => e.Status is "NeedsPractice" or "NotAttempted")
                .Select(e => new WeakGrammarDto
                {
                    Id = e.Id,
                    Pattern = e.Pattern,
                    Meaning = e.Meaning,
                    ExampleSentence = e.ExampleSentence,
                    MasteryScore = e.MasteryScore,
                    Status = e.Status,
                    Reason = e.Reason
                })
                .ToList();
            var recommendedShadowingDialogues = await RecommendShadowingDialoguesAsync(
                scenarioId,
                result.ScenarioTitle,
                result.JLPTLevel,
                weakVocabularies,
                weakGrammars,
                userMasteries);

            // Đề xuất từ vựng & ngữ pháp mở rộng theo chủ đề (Adaptive Topic Reinforcement)
            var topicCode = "DAILY_LIFE";
            var scenarioEntity = await _dbContext.Scenarios.AsNoTracking().FirstOrDefaultAsync(s => s.Id == scenarioId);
            if (scenarioEntity != null)
            {
                topicCode = ScenarioService.ResolveScenarioTopicCode(scenarioEntity);
            }
            var topicMeta = ScenarioService.GetTopicMetadata(topicCode);
            var dbTopic = await _dbContext.LearningTopics
                .AsNoTracking()
                .Include(t => t.TopicVocabularies).ThenInclude(tv => tv.Vocabulary)
                .Include(t => t.TopicGrammars).ThenInclude(tg => tg.Grammar)
                .FirstOrDefaultAsync(t => (t.Code == topicCode || t.Code.StartsWith(topicCode + "_")) && t.JLPTLevel == result.JLPTLevel)
                ?? await _dbContext.LearningTopics.AsNoTracking().Include(t => t.TopicVocabularies).ThenInclude(tv => tv.Vocabulary).Include(t => t.TopicGrammars).ThenInclude(tg => tg.Grammar).FirstOrDefaultAsync(t => t.Code == topicCode);

            var topicRecommendedVocabs = new List<WeakVocabularyDto>();
            var topicRecommendedGrammars = new List<WeakGrammarDto>();

            if (dbTopic != null)
            {
                var usedWords = targetVocabularies.Select(v => v.Word.Trim()).ToHashSet(StringComparer.OrdinalIgnoreCase);
                var usedPatterns = targetGrammars.Select(g => g.Pattern.Trim()).ToHashSet(StringComparer.OrdinalIgnoreCase);

                topicRecommendedVocabs = dbTopic.TopicVocabularies
                    .Where(tv => tv.Vocabulary != null && tv.Vocabulary.IsActive && !usedWords.Contains(tv.Vocabulary.Word.Trim()))
                    .OrderBy(tv => tv.OrderIndex)
                    .Select(tv => new WeakVocabularyDto
                    {
                        Id = tv.VocabularyId,
                        Word = tv.Vocabulary.Word,
                        Reading = tv.Vocabulary.Reading,
                        Meaning = tv.Vocabulary.Meaning,
                        MasteryScore = 70,
                        Status = "AdaptiveTopicExpansion",
                        Reason = $"Từ vựng mở rộng thuộc chủ đề {dbTopic.Name}"
                    })
                    .Take(6)
                    .ToList();

                topicRecommendedGrammars = dbTopic.TopicGrammars
                    .Where(tg => tg.Grammar != null && tg.Grammar.IsActive && !usedPatterns.Contains(tg.Grammar.Pattern.Trim()))
                    .OrderBy(tg => tg.OrderIndex)
                    .Select(tg => new WeakGrammarDto
                    {
                        Id = tg.GrammarId,
                        Pattern = tg.Grammar.Pattern,
                        Meaning = tg.Grammar.Meaning,
                        ExampleSentence = tg.Grammar.ExampleSentence,
                        MasteryScore = 70,
                        Status = "AdaptiveTopicExpansion",
                        Reason = $"Mẫu ngữ pháp mở rộng thuộc chủ đề {dbTopic.Name}"
                    })
                    .Take(4)
                    .ToList();
            }

            return ApiResponse<RoleplayResultDetailDto>.Ok(new RoleplayResultDetailDto

            {

                HankoStampType = hankoType,
                KanjiRank = kanjiRank,
                HankoStampText = hankoText,
                OmikujiRank = omikujiRank,
                OmikujiRewardCredits = result.OmikujiRewardCredits ?? omikujiCredits,
                OmikujiClaimedAt = result.OmikujiClaimedAt.HasValue ? AsUtc(result.OmikujiClaimedAt.Value) : null,
                OmikujiClaimAction = result.OmikujiClaimAction,
                CompetencyBadges = badges,
                TopicCode = topicCode,
                TopicName = dbTopic?.Name ?? topicMeta.Name,
                TopicId = dbTopic?.Id,
                TopicRecommendedVocabularies = topicRecommendedVocabs,
                TopicRecommendedGrammars = topicRecommendedGrammars,
                Id = result.Id,
                NextRecommendedScenarioId = nextScenarioId,
                NextRecommendedScenarioTitle = nextScenarioTitle,
                NextRecommendedReason = nextReason,
                PredictedSuccessRateNextScenario = predictedSuccessRate,

                RoleplaySessionId = result.RoleplaySessionId,

                ScenarioId = scenarioId,

                ScenarioTitle = result.ScenarioTitle,

                JLPTLevel = result.JLPTLevel,

                OverallScore = result.OverallScore,

                GrammarScore = result.GrammarScore,

                VocabularyScore = result.VocabularyScore,

                ImpressionScore = result.ImpressionScore,

                FluencyScore = fluencyScore,

                SpeechConfidenceScore = confidenceScore,

                PronunciationScore = pronScore,

                AutonomyScore = evalResult?.AutonomyScore ?? 100,

                ScoreBreakdown = evalResult?.ScoreBreakdown,

                AverageResponseLatencySeconds = avgLatency,

                AverageSpeechPace = avgPace,

                PassStatus = result.PassStatus,

                GeneralFeedbackText = result.GeneralFeedbackText,

                CompletedMissions = completedMissions,

                AllMissions = allMissions,

                TargetVocabularies = targetVocabularies,

                TargetGrammars = targetGrammars,
                WeakVocabularies = weakVocabularies,
                WeakGrammars = weakGrammars,
                TargetVocabularyEvaluations = targetVocabularyEvaluations,
                TargetGrammarEvaluations = targetGrammarEvaluations,
                RecommendedShadowingDialogues = recommendedShadowingDialogues,

                Messages = messages,

                AttemptComparison = attemptComparison,
                AiPersona = npcInfo.Persona,
                NpcAffinityScore = npcInfo.Score,
                NpcRelationshipTitle = npcInfo.Title,

                AwardedEkiStampName = awardedEkiStampName,

                ExploreSpotId = exploreSpotId,

                ExplorePrefectureId = explorePrefectureId,

                CompletedAt = AsUtc(result.CompletedAt)

            }, "Lấy chi tiết kết quả luyện hội thoại thành công.");

        }
    }
}
