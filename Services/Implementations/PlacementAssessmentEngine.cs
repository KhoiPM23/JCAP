using System.Text.Json;
using System.Text.RegularExpressions;
using JCAP.DTOs.PlacementTest;
using JCAP.Services.Interfaces;
using JCAP.Services.Models;
using Microsoft.Extensions.Logging;

namespace JCAP.Services.Implementations
{
    /// <summary>
    /// Động cơ điều phối và đánh giá thích ứng của bài Placement Test (EVT-01 .. EVT-05).
    /// Hoạt động độc lập, không phụ thuộc vào RoleplaySessionService hay TelemetryEvaluatorService.
    /// </summary>
    public sealed class PlacementAssessmentEngine
    {
        private readonly IAiClient _aiClient;
        private readonly IVietnameseLearnerErrorDetector _errorDetector;
        private readonly ILogger<PlacementAssessmentEngine> _logger;

        private static readonly JsonSerializerOptions JsonOpts = new()
        {
            PropertyNameCaseInsensitive = true
        };

        private const int DeterministicSeed = 20260501;

        // Danh sách cụm từ báo hiệu khó khăn giao tiếp (Communication Difficulty)
        private static readonly string[] CommunicationDifficultyPhrases =
        [
            "わかりません", "分かりません", "分りません",
            "もう一度", "もういちど", "もう一回", "もういっかい",
            "ゆっくり", "ゆっくり話して", "ゆっくりおねがいします",
            "聞き取れません", "聞き取れなかった", "ききとれません",
            "意味が分かりません", "意味がわかりません",
            "何と言いましたか", "なんと言いましたか", "えっ？", "え？"
        ];

        public PlacementAssessmentEngine(
            IAiClient aiClient,
            IVietnameseLearnerErrorDetector errorDetector,
            ILogger<PlacementAssessmentEngine> logger)
        {
            _aiClient = aiClient;
            _errorDetector = errorDetector;
            _logger = logger;
        }

        /// <summary>
        /// Kiểm tra nhanh tiền xử lý (Pre-flight check) 0 token: spam, thô tục, ngoại ngữ thuần, hoặc khó khăn giao tiếp.
        /// </summary>
        public string PreflightClassify(string? text)
        {
            if (string.IsNullOrWhiteSpace(text))
            {
                return "AbusiveOrSpam";
            }

            var trimmed = text.Trim();

            // 1. Ký tự lặp vô nghĩa (e.g. "aaaaa", "?????", "......", "123123")
            if (Regex.IsMatch(trimmed, @"^(.)\1{3,}$") || Regex.IsMatch(trimmed, @"^[\d\s\p{P}]+$"))
            {
                return "AbusiveOrSpam";
            }

            // 2. Không có bất kỳ ký tự tiếng Nhật nào (Hiragana, Katakana, Kanji)
            if (RoleplaySocialRegister.IsPureForeignOrVietnamese(trimmed))
            {
                return "AbusiveOrSpam";
            }

            // 3. Khó khăn giao tiếp cấp độ bế tắc (Chỉ áp dụng khi người học nói cụt lủn dưới 8 ký tự như "え？", "わかりません")
            // Nếu người học nói cả câu hoặc có thể nhờ vả, câu sẽ chuyển vào LLM để phân tích trọn vẹn và không bị đè câu.
            if (trimmed.Length <= 8)
            {
                foreach (var phrase in CommunicationDifficultyPhrases)
                {
                    if (trimmed.Equals(phrase, StringComparison.OrdinalIgnoreCase))
                    {
                        return "CommunicationDifficulty";
                    }
                }
            }

            return "CandidateValid";
        }

        /// <summary>
        /// Xử lý 1 lượt đối thoại của học viên qua 1 lần gọi LLM kết hợp Conditional Event Directives.
        /// </summary>
        public async Task<(PlacementAssessmentState UpdatedState, EngineTurnOutcome Outcome)> EvaluateTurnAsync(
            PlacementAssessmentState state,
            PlacementTestMessageRequestDto request,
            string userFullName,
            CancellationToken cancellationToken = default)
        {
            var userText = request.Message.Trim();
            var preflight = PreflightClassify(userText);
            var turnIndex = state.TurnEvidences.Count + 1;

            // XỬ LÝ NHÓM 1: SPAM HOẶC NGOẠI NGỮ THUẦN (0 Token LLM Guard)
            if (preflight == "AbusiveOrSpam")
            {
                state.AbuseOrSpamStrikeCount++;
                var isMaxSpam = state.AbuseOrSpamStrikeCount >= 3;

                string aiJa;
                string aiVi;
                if (isMaxSpam)
                {
                    state.TerminationReason = "AbuseOrSpamLimit";
                    aiJa = "恐れ入りますが、日本語での確認が難しいため、本日の手続きはいったん保留とさせていただきます。またのご利用をお待ちしております。";
                    aiVi = "Rất xin lỗi quý khách, vì không thể xác nhận thông tin bằng tiếng Nhật nên thủ tục hôm nay xin phép tạm dừng. Hẹn gặp lại quý khách lần sau.";
                }
                else
                {
                    aiJa = "恐れ入りますが、日本語でお話しいただけますでしょうか。チェックインのお手続きを続けさせていただきます。";
                    aiVi = "Xin thứ lỗi, quý khách có thể trao đổi bằng tiếng Nhật được không ạ? Chúng tôi xin phép tiếp tục hỗ trợ thủ tục nhận phòng.";
                }

                var spamEvidence = new PlacementTurnEvidence
                {
                    TurnIndex = turnIndex,
                    EventCode = state.CurrentEvent,
                    PromptDifficultyBand = state.CurrentDifficultyBand,
                    ScaffoldingStepUsed = state.CurrentEventScaffoldingStep,
                    InputClassification = "AbusiveOrSpam",
                    DetectedIntent = "SpamOrForeignLanguage",
                    DemonstratedBand = "Unobserved",
                    TaskFulfillmentScore = 0,
                    GrammarAccuracyScore = 0,
                    VocabularyRangeScore = 0,
                    PragmaticsScore = 0,
                    SpeechDeliveryReference = BuildSpeechReference(request),
                    EvidenceNote = "Phát hiện ký tự lặp, spam hoặc văn bản không chứa ký tự tiếng Nhật."
                };
                state.TurnEvidences.Add(spamEvidence);

                return (state, new EngineTurnOutcome
                {
                    AiReplyJapanese = aiJa,
                    AiReplyVietnamese = aiVi,
                    AiReplyFuriganaHtml = null,
                    UserVietnameseMeaning = userText,
                    UserFuriganaHtml = null,
                    InputClassification = "AbusiveOrSpam",
                    DetectedIntent = "SpamOrForeignLanguage",
                    DemonstratedBand = "Unobserved",
                    IsStrikeWarning = !isMaxSpam,
                    StrikeWarningMessage = !isMaxSpam ? $"Cảnh báo nhắc nhở ({state.AbuseOrSpamStrikeCount}/3): Vui lòng sử dụng tiếng Nhật có ý nghĩa để hoàn thành bài đánh giá xếp lớp." : "Bài kiểm tra đã dừng do vi phạm quy tắc hội thoại quá 3 lần.",
                    IsConcluded = isMaxSpam,
                    TerminationReason = state.TerminationReason
                });
            }

            // XỬ LÝ NHÓM 2: KHÓ KHĂN GIAO TIẾP (COMMUNICATION DIFFICULTY - Không phạt strike, hỗ trợ thích ứng)
            if (preflight == "CommunicationDifficulty")
            {
                state.CommunicationDifficultyCount++;
                state.CurrentEventScaffoldingStep++;

                // Hạ bậc độ khó câu hỏi của AI để học viên dễ tiếp cận hơn
                if (state.CurrentDifficultyBand == "N3") state.CurrentDifficultyBand = "N4";
                else if (state.CurrentDifficultyBand == "N4") state.CurrentDifficultyBand = "N5";

                var commOutcome = GenerateScaffoldingAiReply(state, userText);

                var commEvidence = new PlacementTurnEvidence
                {
                    TurnIndex = turnIndex,
                    EventCode = state.CurrentEvent,
                    PromptDifficultyBand = state.CurrentDifficultyBand,
                    ScaffoldingStepUsed = state.CurrentEventScaffoldingStep,
                    InputClassification = "CommunicationDifficulty",
                    DetectedIntent = "CommunicationDifficulty",
                    DemonstratedBand = "N5",
                    TaskFulfillmentScore = 50,
                    GrammarAccuracyScore = 60,
                    VocabularyRangeScore = 50,
                    PragmaticsScore = 70, // Đánh giá cao việc biết nhờ vả/xin nói lại lịch sự
                    SpeechDeliveryReference = BuildSpeechReference(request),
                    EvidenceNote = "Người học sử dụng chiến lược giao tiếp nhờ nhắc lại hoặc bày tỏ chưa hiểu. Hệ thống hạ độ khó câu hỏi AI và gợi ý diễn đạt."
                };
                state.TurnEvidences.Add(commEvidence);

                // Nếu đã hỗ trợ đến bước 3 tại cùng 1 sự kiện mà vẫn khó khăn -> chuyển sang event kế tiếp
                if (state.CurrentEventScaffoldingStep >= 3)
                {
                    RecordEventSummary(state, "InsufficientEvidence", "Cần hỗ trợ gợi ý quá 2 lần tại sự kiện này; chuyển tiếp sang tình huống khác.");
                    AdvanceToNextEvent(state);
                }

                return (state, commOutcome);
            }

            // XỬ LÝ NHÓM 3 & 4: CANDIDATE VALID HOẶC OFF-TOPIC (Gọi LLM 1 lần duy nhất)
            var effectiveReplyBand = ResolveEffectiveReplyBand(state, userText);
            var systemInstruction = BuildSystemInstruction(state, userFullName, effectiveReplyBand);
            var userPrompt = BuildUserPrompt(state, userText, effectiveReplyBand);

            var aiReq = AiRequest.CreateJson(systemInstruction, userPrompt, temperature: 0.0);
            aiReq.Seed = DeterministicSeed;
            aiReq.PreferredModel = state.PreferredAiModel;
            aiReq.FallbackOnAnyError = true;
            var aiResp = await _aiClient.GenerateAsync(aiReq, cancellationToken);

            if (!aiResp.IsSuccess || string.IsNullOrWhiteSpace(aiResp.Content))
            {
                _logger.LogWarning("LLM Placement Test call failed: {Err}", aiResp.ErrorMessage);
                return FallbackSafeResponse(state, request, userText);
            }

            try
            {
                using var doc = JsonDocument.Parse(aiResp.Content);
                var root = doc.RootElement;

                var replyJa = root.TryGetProperty("replyJapanese", out var rj) ? rj.GetString() ?? "" : "";
                var replyVi = root.TryGetProperty("replyVietnamese", out var rv) ? rv.GetString() ?? "" : "";
                var userVi = root.TryGetProperty("userVietnameseMeaning", out var uv) ? uv.GetString() ?? userText : userText;

                var analysis = root.GetProperty("turnAnalysis");
                var inputCat = analysis.TryGetProperty("inputCategory", out var ic) ? ic.GetString() ?? "Valid" : "Valid";
                var detectedIntent = analysis.TryGetProperty("detectedIntent", out var di) ? di.GetString() ?? "GeneralResponse" : "GeneralResponse";
                var demonstratedBand = analysis.TryGetProperty("demonstratedBand", out var db) ? db.GetString() ?? "N4" : "N4";
                var evidenceNote = analysis.TryGetProperty("evidenceNote", out var en) ? en.GetString() ?? "" : "";

                if (!string.IsNullOrWhiteSpace(aiResp.ModelUsed))
                {
                    state.PreferredAiModel = aiResp.ModelUsed;
                }

                // Quét nhanh các lỗi ngữ pháp đặc thù người Việt (E01-E10)
                var detectedErrors = _errorDetector.DetectErrors(userText);
                var errorCodes = detectedErrors.Select(e => e.Code).ToList();

                // BẢO VỆ CHIẾN LƯỢC GIAO TIẾP (Communication Repair / Clarification Strategy)
                // Các ý định xin giải thích đơn giản hơn, hỏi lại, bày tỏ chưa hiểu, hỏi chi tiết:
                // HOÀN TOÀN HỢP LỆ VÀ THUỘC BỐI CẢNH, TUYỆT ĐỐI KHÔNG COI LÀ OFFTOPIC.
                var isClarificationOrStrategy = detectedIntent.Contains("Simplif", StringComparison.OrdinalIgnoreCase)
                    || detectedIntent.Contains("Clarif", StringComparison.OrdinalIgnoreCase)
                    || detectedIntent.Contains("Repeat", StringComparison.OrdinalIgnoreCase)
                    || detectedIntent.Contains("Repetition", StringComparison.OrdinalIgnoreCase)
                    || detectedIntent.Contains("Ask", StringComparison.OrdinalIgnoreCase)
                    || detectedIntent.Equals("CommunicationDifficulty", StringComparison.OrdinalIgnoreCase);

                if (isClarificationOrStrategy)
                {
                    inputCat = "Valid";
                }

                // Trích xuất bằng chứng quan sát được (Approach C - JF Standard & Dekiru Nihongo)
                var observableEvidence = ParseObservableEvidence(analysis);
                int taskScore;
                int grammarScore;
                int vocabScore;
                int pragmaticsScore;

                var rawDemonstratedBand = demonstratedBand;
                if (observableEvidence != null)
                {
                    (taskScore, grammarScore, vocabScore, pragmaticsScore, demonstratedBand) =
                        ComputeDeterministicTurnScores(
                            userText,
                            inputCat,
                            detectedIntent,
                            rawDemonstratedBand,
                            observableEvidence,
                            errorCodes,
                            isClarificationOrStrategy);
                }
                else
                {
                    // Fallback tương thích ngược nếu JSON thiếu khối evidence
                    taskScore = analysis.TryGetProperty("taskFulfillmentScore", out var ts) ? ts.GetInt32() : 75;
                    grammarScore = analysis.TryGetProperty("grammarAccuracyScore", out var gs) ? gs.GetInt32() : 75;
                    vocabScore = analysis.TryGetProperty("vocabularyRangeScore", out var vs) ? vs.GetInt32() : 75;
                    pragmaticsScore = analysis.TryGetProperty("pragmaticsScore", out var ps) ? ps.GetInt32() : 75;

                    if (errorCodes.Count > 0)
                    {
                        grammarScore = Math.Max(40, grammarScore - (errorCodes.Count * 10));
                    }
                    if (isClarificationOrStrategy)
                    {
                        pragmaticsScore = Math.Max(pragmaticsScore, 75);
                    }
                }

                // XỬ LÝ VI PHẠM NGỮ NGHĨA (SPAM CHỮ NHẬT VÔ NGHĨA / XÚC PHẠM) HOẶC OFF-TOPIC STRIKE
                bool isStrikeWarning = false;
                string? strikeWarningMsg = null;
                var isAiDetectedSpam = !isClarificationOrStrategy && (
                    inputCat.Equals("AbusiveOrSpam", StringComparison.OrdinalIgnoreCase) ||
                    inputCat.Equals("IncoherentOrAbusive", StringComparison.OrdinalIgnoreCase) ||
                    detectedIntent.Equals("AbusiveOrSpam", StringComparison.OrdinalIgnoreCase));

                var isOffTopic = !isClarificationOrStrategy && !isAiDetectedSpam && (
                    inputCat.Equals("OffTopic", StringComparison.OrdinalIgnoreCase) ||
                    detectedIntent.Equals("OffTopic", StringComparison.OrdinalIgnoreCase));

                if (isAiDetectedSpam)
                {
                    inputCat = "AbusiveOrSpam";
                    detectedIntent = "SpamOrIncoherentJapanese";
                    demonstratedBand = "Unobserved";
                    taskScore = 0;
                    grammarScore = 0;
                    vocabScore = 0;
                    pragmaticsScore = 0;

                    state.AbuseOrSpamStrikeCount++;
                    if (state.AbuseOrSpamStrikeCount >= 3)
                    {
                        state.TerminationReason = "AbuseOrSpamLimit";
                        replyJa = "恐れ入りますが、日本語での確認が難しいため、本日の手続きはいったん保留とさせていただきます。またのご利用をお待ちしております。";
                        replyVi = "Rất xin lỗi quý khách, vì không thể xác nhận thông tin bằng tiếng Nhật nên thủ tục hôm nay xin phép tạm dừng. Hẹn gặp lại quý khách lần sau.";
                        isStrikeWarning = false;
                        strikeWarningMsg = "Bài kiểm tra đã dừng do vi phạm quy tắc hội thoại quá 3 lần.";
                    }
                    else
                    {
                        isStrikeWarning = true;
                        strikeWarningMsg = $"Cảnh báo nhắc nhở ({state.AbuseOrSpamStrikeCount}/3): Vui lòng sử dụng câu tiếng Nhật có ý nghĩa và lịch sự để hoàn thành bài đánh giá xếp lớp.";
                    }
                }
                else if (isOffTopic)
                {
                    inputCat = "OffTopic";
                    demonstratedBand = "Unobserved";
                    taskScore = 0;
                    grammarScore = 0;
                    vocabScore = 0;
                    pragmaticsScore = 0;

                    state.ConsecutiveOffTopicCount++;
                    if (state.ConsecutiveOffTopicCount >= 3)
                    {
                        state.TerminationReason = "OffTopicLimit";
                        replyJa = "恐れ入りますが、お話が確認できませんでしたので、本日のチェックインは保留とさせていただきます。";
                        replyVi = "Xin thứ lỗi, do không thể xác nhận thông tin liên quan nên thủ tục nhận phòng hôm nay xin phép tạm dừng.";
                    }
                    else
                    {
                        isStrikeWarning = true;
                        strikeWarningMsg = $"Lưu ý ({state.ConsecutiveOffTopicCount}/3): Vui lòng phản hồi đúng theo bối cảnh làm thủ tục nhận phòng khách sạn.";
                    }
                }
                else
                {
                    // Reset bộ đếm off-topic liên tiếp ngay khi có câu đúng chủ đề
                    state.ConsecutiveOffTopicCount = 0;
                    state.ValidEvidenceTurnCount++;

                    if (observableEvidence != null)
                    {
                        evidenceNote = BuildConsistentEvidenceNote(
                            evidenceNote,
                            rawDemonstratedBand,
                            demonstratedBand,
                            observableEvidence,
                            errorCodes,
                            userText,
                            isClarificationOrStrategy);
                    }
                }

                var overallTurnScore = ComputeTurnOverallScore(taskScore, grammarScore, vocabScore, pragmaticsScore);

                // Ghi nhận bằng chứng lượt
                var turnEvidence = new PlacementTurnEvidence
                {
                    TurnIndex = turnIndex,
                    EventCode = state.CurrentEvent,
                    PromptDifficultyBand = state.CurrentDifficultyBand,
                    ScaffoldingStepUsed = state.CurrentEventScaffoldingStep,
                    InputClassification = inputCat,
                    DetectedIntent = detectedIntent,
                    DemonstratedBand = demonstratedBand,
                    TaskFulfillmentScore = taskScore,
                    GrammarAccuracyScore = grammarScore,
                    VocabularyRangeScore = vocabScore,
                    PragmaticsScore = pragmaticsScore,
                    OverallTurnScore = overallTurnScore,
                    SpeechDeliveryReference = BuildSpeechReference(request),
                    DetectedRuleErrorCodes = errorCodes,
                    ObservableEvidence = observableEvidence,
                    EvidenceNote = evidenceNote
                };
                state.TurnEvidences.Add(turnEvidence);

                // ĐIỀU CHỈNH TRẠNG THÁI SỰ KIỆN VÀ ĐỘ KHÓ (CHỈ THỰC HIỆN KHI LƯỢT HỢP LỆ - KHÔNG CHUYỂN EVENT KHI OFF-TOPIC/SPAM)
                if (inputCat == "Valid")
                {
                    ApplyEventTransition(
                        state,
                        detectedIntent,
                        demonstratedBand,
                        taskScore,
                        grammarScore,
                        vocabScore,
                        evidenceNote,
                        userText,
                        replyJa);
                }

                var isConcluded = state.TerminationReason != "None" || state.CurrentEvent == "CONCLUDED";
                if (!isConcluded && inputCat == "Valid")
                {
                    (replyJa, replyVi) = SanitizePrematureKeyHandover(state, replyJa, replyVi);
                }

                return (state, new EngineTurnOutcome
                {
                    AiReplyJapanese = replyJa,
                    AiReplyVietnamese = replyVi,
                    AiReplyFuriganaHtml = null,
                    UserVietnameseMeaning = userVi,
                    UserFuriganaHtml = null,
                    InputClassification = inputCat,
                    DetectedIntent = detectedIntent,
                    DemonstratedBand = demonstratedBand,
                    IsStrikeWarning = isStrikeWarning,
                    StrikeWarningMessage = strikeWarningMsg,
                    IsConcluded = isConcluded,
                    TerminationReason = state.TerminationReason,
                    TaskFulfillmentScore = taskScore,
                    GrammarAccuracyScore = grammarScore,
                    VocabularyRangeScore = vocabScore,
                    PragmaticsScore = pragmaticsScore,
                    OverallTurnScore = overallTurnScore,
                    EvidenceNote = evidenceNote
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error parsing Placement Test LLM output");
                return FallbackSafeResponse(state, request, userText);
            }
        }

        /// <summary>
        /// Chuyển dịch trạng thái sự kiện và cập nhật bậc độ khó dựa trên kết quả lượt (Backend controlled).
        /// </summary>
        private static bool ContainsAny(string? source, params string[] keywords)
        {
            if (string.IsNullOrWhiteSpace(source)) return false;
            foreach (var kw in keywords)
            {
                if (source.Contains(kw, StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
            return false;
        }

        public static void ApplyEventTransition(
            PlacementAssessmentState state,
            string detectedIntent,
            string demonstratedBand,
            int taskScore,
            int grammarScore,
            int vocabScore,
            string evidenceNote,
            string userText = "",
            string aiReplyJapanese = "")
        {
            // Điều chỉnh bậc độ khó thích ứng cho câu hỏi của AI bám đúng năng lực thực tế (demonstratedBand)
            if (taskScore < 55)
            {
                if (state.CurrentDifficultyBand == "N3") state.CurrentDifficultyBand = "N4";
                else if (state.CurrentDifficultyBand == "N4") state.CurrentDifficultyBand = "N5";
            }
            else if (demonstratedBand == "N3" && taskScore >= 75 && grammarScore >= 75)
            {
                state.CurrentDifficultyBand = "N3";
            }
            else if (demonstratedBand == "N4" && taskScore >= 70 && grammarScore >= 70)
            {
                state.CurrentDifficultyBand = "N4";
            }
            else if (demonstratedBand == "N5")
            {
                state.CurrentDifficultyBand = "N5";
            }

            // Chuyển dịch Event
            switch (state.CurrentEvent)
            {
                case "EVT-01":
                    if (detectedIntent is "ConfirmReservation" or "ConfirmReservationWithQuietRequest")
                    {
                        bool aiAssignedRoom512 = ContainsAny(aiReplyJapanese, "512");
                        bool aiStillAskingName = ContainsAny(aiReplyJapanese, "お名前", "名前を") && !aiAssignedRoom512;
                        bool userProvidedIdentityOrCheckIn = ContainsAny(
                            userText,
                            "申します", "と言います", "といいます", "名前", "です", "予約", "チェックイン");

                        if ((taskScore >= 60 && !aiStillAskingName) || aiAssignedRoom512 || (userProvidedIdentityOrCheckIn && !aiStillAskingName))
                        {
                            state.ReservationConfirmed = true;
                            RecordEventSummary(state, "Fulfilled", demonstratedBand, evidenceNote);
                            state.CurrentEvent = "EVT-02";
                            state.CurrentEventScaffoldingStep = 0;
                            state.CurrentEventStayCount = 0;
                        }
                        else
                        {
                            state.CurrentEventStayCount++;
                        }
                    }
                    else if (detectedIntent is "GreetingOnlyOrIncomplete")
                    {
                        state.CurrentEventStayCount++;
                    }
                    break;

                case "EVT-02":
                    {
                        bool intentRequestsChange = ContainsAny(
                            detectedIntent,
                            "RequestRoomChange",
                            "RoomChange",
                            "AskAlternative",
                            "AskOtherRoom",
                            "AskDeluxe",
                            "Upgrade");

                        bool userAsksAlternativeRoom = ContainsAny(
                            userText,
                            "ほかの部屋",
                            "他の部屋",
                            "別の部屋",
                            "違う部屋",
                            "ほかのへや",
                            "他のへや",
                            "別のへや",
                            "部屋を変え",
                            "変えて",
                            "変えられ",
                            "変更",
                            "デラックス",
                            "ツイン",
                            "空いて",
                            "空き");

                        bool aiOfferedAlternativeOrFull = ContainsAny(
                            aiReplyJapanese,
                            "デラックス",
                            "満室",
                            "アップグレード",
                            "2,000円",
                            "2000円",
                            "6,000円",
                            "6000円");

                        bool isAcceptAssigned512 = string.Equals(
                            detectedIntent.Trim(),
                            "AcceptAssignedRoom",
                            StringComparison.OrdinalIgnoreCase);

                        bool isAcceptDeluxeDirect = ContainsAny(
                            detectedIntent,
                            "AcceptDeluxeUpgrade",
                            "AcceptUpgrade",
                            "SelectDeluxe");

                        if (isAcceptDeluxeDirect)
                        {
                            state.RoomChangeRequested = true;
                            state.AlternativeRoomOffered = true;
                            state.SelectedRoom = "Deluxe_Upgrade";
                            RecordEventSummary(state, "Fulfilled", demonstratedBand, evidenceNote);
                            state.CurrentEvent = "EVT-03";
                            RecordEventSummary(state, "Fulfilled", demonstratedBand, evidenceNote);
                            state.CurrentEvent = "EVT-04";
                            state.CurrentEventScaffoldingStep = 0;
                            state.CurrentEventStayCount = 0;
                        }
                        else if (intentRequestsChange || (!isAcceptAssigned512 && (userAsksAlternativeRoom || aiOfferedAlternativeOrFull)))
                        {
                            // Học viên đã yêu cầu tìm/đổi phòng khác hoặc hội thoại đã chuyển sang phương án phòng thay thế (Deluxe/Full)
                            state.RoomChangeRequested = true;
                            if (ContainsAny(aiReplyJapanese, "デラックス", "2,000円", "2000円"))
                            {
                                state.AlternativeRoomOffered = true;
                            }
                            RecordEventSummary(state, "Fulfilled", demonstratedBand, evidenceNote);
                            state.CurrentEvent = "EVT-03";
                            state.CurrentEventScaffoldingStep = 0;
                            state.CurrentEventStayCount = 0;
                        }
                        else if (isAcceptAssigned512)
                        {
                            state.SelectedRoom = "Standard_512";
                            RecordEventSummary(state, "Fulfilled", demonstratedBand, evidenceNote);
                            state.CurrentEvent = "EVT-04";
                            state.CurrentEventScaffoldingStep = 0;
                            state.CurrentEventStayCount = 0;
                        }
                        else
                        {
                            // Khách mới hỏi thông tin về chính phòng 512 hoặc băn khoăn chung: duy trì ở EVT-02
                            state.CurrentEventStayCount++;
                            if (state.CurrentEventStayCount >= 4)
                            {
                                // Nếu hỏi nhiều lượt về phòng 512 mà chưa chốt, Lễ tân chủ động giới thiệu Deluxe
                                state.RoomChangeRequested = true;
                                state.AlternativeRoomOffered = true;
                                RecordEventSummary(state, "Fulfilled", demonstratedBand, "Khách băn khoăn về phòng 512 cạnh thang máy; Lễ tân chủ động giới thiệu Deluxe.");
                                state.CurrentEvent = "EVT-03";
                                state.CurrentEventScaffoldingStep = 0;
                                state.CurrentEventStayCount = 0;
                            }
                        }
                        break;
                    }

                case "EVT-03":
                    if (ContainsAny(detectedIntent, "AcceptDeluxeUpgrade", "AcceptUpgrade", "SelectDeluxe"))
                    {
                        state.AlternativeRoomOffered = true;
                        state.SelectedRoom = "Deluxe_Upgrade";
                        RecordEventSummary(state, "Fulfilled", demonstratedBand, evidenceNote);
                        state.CurrentEvent = "EVT-04";
                        state.CurrentEventScaffoldingStep = 0;
                        state.CurrentEventStayCount = 0;
                    }
                    else if (ContainsAny(detectedIntent, "KeepOriginalStandardRoom", "KeepStandard", "DeclineUpgrade"))
                    {
                        state.SelectedRoom = "Standard_512";
                        RecordEventSummary(state, "Fulfilled", demonstratedBand, evidenceNote);
                        state.CurrentEvent = "EVT-04";
                        state.CurrentEventScaffoldingStep = 0;
                        state.CurrentEventStayCount = 0;
                    }
                    else
                    {
                        // Khách hỏi thêm chi phí, so sánh phòng, hoặc cân nhắc giữ Standard cũ: BẮT BUỘC GIỮ Ở EVT-03
                        state.CurrentEventStayCount++;
                        if (state.CurrentEventStayCount >= 5)
                        {
                            // Chỉ chuyển tiếp khi đã vượt quá 4 lượt trao đổi mà học viên vẫn không đưa ra quyết định
                            RecordEventSummary(state, "InsufficientEvidence", demonstratedBand, "Khách chưa đưa ra quyết định chọn phòng sau nhiều lượt trao đổi; hệ thống chuyển sang bước tiếp theo.");
                            state.CurrentEvent = "EVT-04";
                            state.CurrentEventScaffoldingStep = 0;
                            state.CurrentEventStayCount = 0;
                        }
                    }
                    break;

                case "EVT-04":
                    if (detectedIntent is "AddBreakfast" or "DeclineBreakfast")
                    {
                        state.BreakfastDecision = detectedIntent == "AddBreakfast" ? "Added" : "Declined";
                        RecordEventSummary(state, "Fulfilled", demonstratedBand, evidenceNote);
                        state.CurrentEvent = "EVT-05";
                        state.CurrentEventScaffoldingStep = 0;
                        state.CurrentEventStayCount = 0;
                    }
                    else
                    {
                        // Khách hỏi giờ ăn, giá ăn, thực đơn: duy trì ở EVT-04
                        state.CurrentEventStayCount++;
                        if (state.CurrentEventStayCount >= 4)
                        {
                            RecordEventSummary(state, "Fulfilled", demonstratedBand, "Đã trao đổi thông tin bữa sáng; chuyển sang hoàn tất thủ tục.");
                            state.CurrentEvent = "EVT-05";
                            state.CurrentEventScaffoldingStep = 0;
                            state.CurrentEventStayCount = 0;
                        }
                    }
                    break;

                case "EVT-05":
                    var isEvt5Concluding = detectedIntent is "ConfirmAndThank" or "GeneralResponse" or "PaymentConfirmation"
                        || detectedIntent.Contains("Thank", StringComparison.OrdinalIgnoreCase)
                        || detectedIntent.Contains("Confirm", StringComparison.OrdinalIgnoreCase)
                        || detectedIntent.Contains("Cảm ơn", StringComparison.OrdinalIgnoreCase)
                        || detectedIntent.Contains("Xác nhận", StringComparison.OrdinalIgnoreCase)
                        || taskScore >= 60;

                    if (isEvt5Concluding)
                    {
                        RecordEventSummary(state, "Fulfilled", demonstratedBand, evidenceNote);
                        state.CurrentEvent = "CONCLUDED";
                        state.TerminationReason = "CompletedNormally";
                    }
                    break;
            }
        }

        /// <summary>
        /// Hậu kiểm C# ngăn chặn tuyệt đối việc AI tự ý trao chìa khóa phòng hoặc chào kết thúc check-in
        /// trước khi phiên bước vào trạng thái CONCLUDED (sau khi hoàn tất EVT-05).
        /// </summary>
        public static (string ReplyJa, string ReplyVi) SanitizePrematureKeyHandover(
            PlacementAssessmentState state,
            string replyJa,
            string replyVi)
        {
            if (state.CurrentEvent == "CONCLUDED" || string.IsNullOrWhiteSpace(replyJa))
            {
                return (replyJa, replyVi);
            }

            bool hasPrematureKeyOrFarewell = ContainsAny(
                replyJa,
                "鍵", "ルームキー", "お寛ぎ", "おくつろぎ", "良いご滞在", "よいご滞在", "素敵なご滞在", "ご滞在をお楽しみ");

            if (!hasPrematureKeyOrFarewell)
            {
                return (replyJa, replyVi);
            }

            // Nếu đang ở EVT-03 mà chưa chốt phòng nhưng AI đã tự chốt nâng hạng + trao chìa khóa (như case #91)
            if (state.CurrentEvent == "EVT-03" &&
                string.Equals(state.SelectedRoom, "Undecided", StringComparison.OrdinalIgnoreCase) &&
                ContainsAny(replyJa, "変更いたし", "変更しまし", "ご用意いたし"))
            {
                return (
                    "かしこまりました。あいにく他のスタンダードルームは満室でございますが、静かなデラックスルームの801号室はご用意可能でございます。1泊につき2,000円（3泊で6,000円）の追加料金がかかりますが、こちらにご変更なさいますか？",
                    "Tôi đã rõ ạ. Rất tiếc các phòng Standard khác đã kín, nhưng chúng tôi có sẵn Phòng Deluxe 801 yên tĩnh. Phụ phí là 2,000 Yên/đêm (6,000 Yên cho 3 đêm), quý khách có muốn đổi sang phòng này không ạ?"
                );
            }

            string StripPrematureSentences(string text, string[] markers, string pattern)
            {
                if (string.IsNullOrWhiteSpace(text)) return string.Empty;
                var kept = new List<string>();
                foreach (Match m in Regex.Matches(text, pattern))
                {
                    var sent = m.Value.Trim();
                    if (!string.IsNullOrWhiteSpace(sent) && !ContainsAny(sent, markers))
                    {
                        kept.Add(sent);
                    }
                }
                return string.Join(" ", kept).Trim();
            }

            var cleanJa = StripPrematureSentences(
                replyJa,
                ["鍵", "ルームキー", "お寛ぎ", "おくつろぎ", "良いご滞在", "よいご滞在", "素敵なご滞在", "ご滞在をお楽しみ"],
                @"[^。？！]+[。？！]?");

            var cleanVi = StripPrematureSentences(
                replyVi,
                ["chìa khóa", "chìa khoá", "nghỉ ngơi thoải mái", "kỳ nghỉ vui vẻ", "kỳ nghỉ"],
                @"[^.?!]+[.?!]?");

            bool isN5Reply = string.Equals(state.CurrentDifficultyBand, "N5", StringComparison.OrdinalIgnoreCase);

            switch (state.CurrentEvent)
            {
                case "EVT-02":
                    if (!ContainsAny(cleanJa, "よろしい", "いかが", "だいじょうぶ", "大丈夫", "？"))
                    {
                        if (isN5Reply)
                        {
                            cleanJa = (cleanJa + " 512号室で だいじょうぶですか？").Trim();
                            cleanVi = (cleanVi + " Phòng 512 này có ổn không ạ?").Trim();
                        }
                        else
                        {
                            cleanJa = (cleanJa + " 512号室でよろしいでしょうか？それとも別のお部屋をお探ししましょうか？").Trim();
                            cleanVi = (cleanVi + " Quý khách thấy phòng 512 này có ổn không ạ, hay muốn tìm phòng khác ạ?").Trim();
                        }
                    }
                    break;
                case "EVT-03":
                    if (!ContainsAny(cleanJa, "？"))
                    {
                        if (isN5Reply)
                        {
                            cleanJa = (cleanJa + " デラックスルーム（801号室、1ぱく +2,000えん）にしますか？").Trim();
                            cleanVi = (cleanVi + " Bạn có chọn Phòng Deluxe 801 (+2,000 Yên/đêm) không ạ?").Trim();
                        }
                        else
                        {
                            cleanJa = (cleanJa + " 1泊2,000円（3泊で6,000円）の追加料金でデラックスルームの801号室へご変更なさいますか？").Trim();
                            cleanVi = (cleanVi + " Quý khách có đồng ý đổi sang Phòng Deluxe 801 với phụ phí 2,000 Yên/đêm (6,000 Yên/3 đêm) không ạ?").Trim();
                        }
                    }
                    break;
                case "EVT-04":
                    if (!ContainsAny(cleanJa, "朝食", "朝ごはん", "あさごはん"))
                    {
                        if (isN5Reply)
                        {
                            cleanJa = (cleanJa + " あさごはん（1,500えん）は つけますか？").Trim();
                            cleanVi = (cleanVi + " Bạn có muốn thêm bữa sáng (1,500 Yên) không ạ?").Trim();
                        }
                        else
                        {
                            cleanJa = (cleanJa + " なお、ご朝食（1,500円）はいかがなさいますか？").Trim();
                            cleanVi = (cleanVi + " Ngoài ra, quý khách có muốn đăng ký thêm bữa sáng (1,500 Yên) không ạ?").Trim();
                        }
                    }
                    break;
                case "EVT-05":
                    if (!ContainsAny(cleanJa, "？"))
                    {
                        if (isN5Reply)
                        {
                            cleanJa = (cleanJa + " ほかに しつもんは ありますか？").Trim();
                            cleanVi = (cleanVi + " Bạn còn câu hỏi nào khác không ạ?").Trim();
                        }
                        else
                        {
                            cleanJa = (cleanJa + " 他にご質問やご要望はございますか？").Trim();
                            cleanVi = (cleanVi + " Quý khách còn câu hỏi hay yêu cầu nào khác nữa không ạ?").Trim();
                        }
                    }
                    break;
            }

            return (cleanJa, cleanVi);
        }

        private static void AdvanceToNextEvent(PlacementAssessmentState state)
        {
            state.CurrentEventScaffoldingStep = 0;
            state.CurrentEventStayCount = 0;
            state.CurrentEvent = state.CurrentEvent switch
            {
                "EVT-01" => "EVT-02",
                "EVT-02" => "EVT-03",
                "EVT-03" => "EVT-04",
                "EVT-04" => "EVT-05",
                _ => "CONCLUDED"
            };

            if (state.CurrentEvent == "CONCLUDED")
            {
                state.TerminationReason = "CompletedNormally";
            }
        }

        private static int GetBandRank(string? band) => band switch
        {
            "N3" => 3,
            "N4" => 2,
            "N5" => 1,
            _ => 0
        };

        private static void RecordEventSummary(PlacementAssessmentState state, string status, string band, string explanation)
        {
            // Tìm lượt nói hợp lệ có bậc thể hiện cao nhất trong toàn bộ các lượt thuộc Event hiện tại
            // để tránh việc lượt xác nhận ngắn cuối cùng (예: "はい、お願いします") ghi đè mất bằng chứng N3 của lượt hỏi/thương lượng trước đó.
            var bestBand = band;
            var bestExplanation = explanation;

            var eventValidTurns = state.TurnEvidences
                .Where(t => t.EventCode == state.CurrentEvent && t.InputClassification == "Valid")
                .ToList();

            foreach (var turn in eventValidTurns)
            {
                if (GetBandRank(turn.DemonstratedBand) > GetBandRank(bestBand))
                {
                    bestBand = turn.DemonstratedBand;
                    if (!string.IsNullOrWhiteSpace(turn.EvidenceNote))
                    {
                        bestExplanation = turn.EvidenceNote;
                    }
                }
            }

            var existing = state.EventSummaries.FirstOrDefault(e => e.EventCode == state.CurrentEvent);
            if (existing != null)
            {
                if (GetBandRank(existing.HighestDemonstratedBand) > GetBandRank(bestBand))
                {
                    bestBand = existing.HighestDemonstratedBand;
                    if (!string.IsNullOrWhiteSpace(existing.SummaryExplanation))
                    {
                        bestExplanation = existing.SummaryExplanation;
                    }
                }

                existing.OutcomeStatus = status;
                existing.HighestDemonstratedBand = bestBand;
                existing.SummaryExplanation = bestExplanation;
                existing.ScaffoldingStepsNeeded = state.CurrentEventScaffoldingStep;
            }
            else
            {
                state.EventSummaries.Add(new PlacementEventEvidenceSummary
                {
                    EventCode = state.CurrentEvent,
                    CommunicativeGoal = GetEventGoal(state.CurrentEvent),
                    OutcomeStatus = status,
                    HighestDemonstratedBand = bestBand,
                    ScaffoldingStepsNeeded = state.CurrentEventScaffoldingStep,
                    SummaryExplanation = bestExplanation
                });
            }
        }

        private static void RecordEventSummary(PlacementAssessmentState state, string status, string explanation)
        {
            RecordEventSummary(state, status, "Unobserved", explanation);
        }

        private static string GetEventGoal(string eventCode) => eventCode switch
        {
            "EVT-01" => "Xác nhận đặt phòng và cung cấp thông tin cá nhân",
            "EVT-02" => "Tiếp nhận thông tin phòng 512 cạnh thang máy và bày tỏ mong muốn",
            "EVT-03" => "Đưa ra quyết định đối với phương án nâng hạng Deluxe hoặc giữ phòng cũ",
            "EVT-04" => "Trao đổi và quyết định về dịch vụ bữa sáng",
            "EVT-05" => "Xác nhận tổng kết phương án và kết thúc thủ tục nhận phòng",
            _ => "Giao tiếp tại quầy lễ tân"
        };

        private static SpeechDeliveryReferenceDto? BuildSpeechReference(PlacementTestMessageRequestDto req)
        {
            if (req.FallbackToTextInput)
            {
                return null; // BR-PT-23: Unobservable when typing
            }

            return new SpeechDeliveryReferenceDto
            {
                SpeakingDurationSeconds = req.SpeakingDurationSeconds,
                ResponseLatencySeconds = req.ResponseLatencySeconds,
                SpeechConfidence = req.SpeechConfidence
            };
        }

        private static (PlacementAssessmentState, EngineTurnOutcome) FallbackSafeResponse(
            PlacementAssessmentState state,
            PlacementTestMessageRequestDto request,
            string userText)
        {
            var fallbackJa = "かしこまりました。それでは、ご案内を続けさせていただきます。";
            var fallbackVi = "Tôi đã hiểu ạ. Sau đây tôi xin phép tiếp tục hướng dẫn quý khách.";

            return (state, new EngineTurnOutcome
            {
                AiReplyJapanese = fallbackJa,
                AiReplyVietnamese = fallbackVi,
                AiReplyFuriganaHtml = null,
                UserVietnameseMeaning = userText,
                UserFuriganaHtml = null,
                InputClassification = "Valid",
                DetectedIntent = "GeneralResponse",
                DemonstratedBand = "N4",
                IsConcluded = false,
                TerminationReason = "None",
                TaskFulfillmentScore = 70,
                GrammarAccuracyScore = 70,
                VocabularyRangeScore = 70,
                PragmaticsScore = 70,
                OverallTurnScore = ComputeTurnOverallScore(70, 70, 70, 70),
                EvidenceNote = "Phản hồi hợp lệ trong bối cảnh nhận phòng khách sạn."
            });
        }

        private static EngineTurnOutcome GenerateScaffoldingAiReply(PlacementAssessmentState state, string userText)
        {
            string ja;
            string vi;

            if (state.CurrentEventScaffoldingStep == 1)
            {
                // Bước 1: Nói lại chậm và đơn giản hơn
                ja = state.CurrentEvent switch
                {
                    "EVT-01" => "すみません。ゆっくり言いますね。チェックインのお名前を教えていただけますか？",
                    "EVT-02" => "お部屋はエレベーターのとなりの512号室ですが、こちらでよろしいですか？",
                    "EVT-03" => "デラックスルームなら静かですが、1泊2,000円高くなります。どうなさいますか？",
                    "EVT-04" => "朝ごはんは1,500円ですが、つけますか？それともいりませんか？",
                    _ => "ゆっくり確認しますね。大丈夫ですか？"
                };
                vi = state.CurrentEvent switch
                {
                    "EVT-01" => "Xin lỗi quý khách. Tôi nói chậm lại nhé. Quý khách có thể cho tôi biết tên đặt phòng được không ạ?",
                    "EVT-02" => "Phòng của quý khách là phòng 512 cạnh thang máy, phòng này có ổn không ạ?",
                    "EVT-03" => "Phòng Deluxe thì yên tĩnh nhưng thêm 2,000 Yên một đêm. Quý khách muốn chọn thế nào ạ?",
                    "EVT-04" => "Bữa sáng là 1,500 Yên, quý khách có muốn đăng ký không ạ?",
                    _ => "Tôi sẽ xác nhận lại chậm rãi nhé. Quý khách thấy ổn không ạ?"
                };
            }
            else
            {
                // Bước 2: Đưa ra câu hỏi lựa chọn ngắn A hoặc B
                ja = state.CurrentEvent switch
                {
                    "EVT-01" => "チェックインですね。お名前を教えていただけますか？",
                    "EVT-02" => "この部屋で「いい」ですか？それとも「変えたい」ですか？",
                    "EVT-03" => "「デラックスにする」か「このままでいい」か、どちらがよろしいですか？",
                    "EVT-04" => "朝食は「おねがいします」か「けっこうです」、どちらですか？",
                    _ => "「はい」ですか？「いいえ」ですか？"
                };
                vi = state.CurrentEvent switch
                {
                    "EVT-01" => "Quý khách đến làm thủ tục nhận phòng phải không ạ? Quý khách cho tôi biết tên đặt phòng được không ạ?",
                    "EVT-02" => "Phòng này 'được' ạ? Hay quý khách 'muốn đổi' ạ?",
                    "EVT-03" => "Quý khách 'đổi sang Deluxe' hay 'giữ phòng này' ạ?",
                    "EVT-04" => "Bữa sáng quý khách 'đăng ký' hay 'thôi không cần' ạ?",
                    _ => "Là 'Vâng' hay 'Không' ạ?"
                };
            }

            return new EngineTurnOutcome
            {
                AiReplyJapanese = ja,
                AiReplyVietnamese = vi,
                AiReplyFuriganaHtml = null,
                UserVietnameseMeaning = userText,
                UserFuriganaHtml = null,
                InputClassification = "CommunicationDifficulty",
                DetectedIntent = "CommunicationDifficulty",
                DemonstratedBand = "N5",
                IsStrikeWarning = false,
                IsConcluded = false,
                TerminationReason = "None",
                TaskFulfillmentScore = 65,
                GrammarAccuracyScore = 70,
                VocabularyRangeScore = 60,
                PragmaticsScore = 75,
                OverallTurnScore = ComputeTurnOverallScore(65, 70, 60, 75),
                EvidenceNote = "Người học sử dụng chiến lược giao tiếp nhờ nhắc lại hoặc xin giải thích đơn giản. Hệ thống hạ độ khó câu hỏi của AI."
            };
        }

        private static readonly string[] N4ReplyPacingMarkers =
        [
            "から、", "から ", "ので", "んですが", "んですけど", "たいです", "たいと",
            "つもり", "てもらえませんか", "てもいいですか", "てくれますか",
            "予約した", "予約している", "変えてもらえ", "変えてくれ"
        ];

        /// <summary>
        /// Ước lượng nhanh bậc phong cách phản hồi của AI ngay cho lượt hiện tại dựa trên câu nói đầu vào,
        /// tránh độ trễ hạ độ khó 1 nhịp (đặc biệt ở lượt 2 khi học viên chỉ đáp ngắn kiểu "ミンです" hoặc "ミンと申します").
        /// Không thay đổi logic chấm điểm N4LinguisticMarkers.
        /// </summary>
        internal static string ResolveEffectiveReplyBand(PlacementAssessmentState state, string? userUtterance)
        {
            if (string.IsNullOrWhiteSpace(userUtterance))
            {
                return "N5";
            }

            if (HasN3LinguisticSignal(userUtterance))
            {
                return "N3";
            }

            foreach (var marker in N4ReplyPacingMarkers)
            {
                if (userUtterance.Contains(marker, StringComparison.Ordinal))
                {
                    return "N4";
                }
            }

            return "N5";
        }

        internal static string BuildDifficultyStyleDirective(string? difficultyBand) =>
            (difficultyBand ?? "N4").Trim().ToUpperInvariant() switch
            {
                "N5" => @"BẮT BUỘC NÓI MỨC N5 ĐƠN GIẢN, THÂN THIỆN:
     + Chỉ dùng 1–2 câu đơn ngắn (tổng <= 75 ký tự), thể lịch sự cơ bản 「です・ます」 và từ vựng sơ cấp N5.
     + TUYỆT ĐỐI KHÔNG dùng kính ngữ khách sạn nặng hay câu khuôn mẫu dài: CẤM 「本日」「本日は」「確認いたしました」「ご用意」「とのことですが」「〜のため」「でございます」「いたします」「かしこまりました」「あいにく」「なお」「につき」「1名様」「お伺いしてもよろしいでしょうか」「場合もございます」.
     + Ví dụ đúng chuẩn N5: 「ミンさんですね、ありがとうございます。512号室はエレベーターのとなりで、少しうるさいです。だいじょうぶですか？」「ほかのへやは いっぱいです。8かいの デラックスルームは 1ぱく 2,000えん たかくなります。どうしますか？」「あさごはんは 1,500えんです。つけますか？」",
                "N4" => @"BẮT BUỘC NÓI MỨC N4 LỊCH SỰ VỪA SỨC:
     + Dùng 2 câu gọn, rõ ý (tổng <= 95 ký tự), thể 「です・ます」「〜んですが」「〜になります」「〜でしょうか」 tiêu chuẩn sơ trung cấp.
     + TUYỆT ĐỐI tránh câu khuôn mẫu trang trọng dài dòng: CẤM 「本日」「本日は」「確認いたしました」「ご用意できる」「とのことですが」「あいにく〜でございます」「なお〜につき」.
     + Ví dụ đúng chuẩn N4: 「ミン様ですね。3泊のご予約を確認しました。512号室はエレベーターの隣で少しうるさいですが、よろしいでしょうか？」",
                _ => @"NÓI MỨC N3 TỰ NHIÊN CHUẨN LỄ TÂN KHÁCH SẠN:
     + Dùng 2–3 câu gãy gọn (tổng <= 125 ký tự), kết hợp kính ngữ dịch vụ tự nhiên như 「ございます」「いたします」「いかがでしょうか」."
            };

        internal static string BuildSystemInstruction(PlacementAssessmentState state, string userFullName, string? effectiveReplyBand = null)
        {
            var replyBand = string.IsNullOrWhiteSpace(effectiveReplyBand) ? state.CurrentDifficultyBand : effectiveReplyBand;
            var difficultyDirective = BuildDifficultyStyleDirective(replyBand);
            return $@"Bạn là Lễ tân khách sạn Sakura (ホテルさくら フロント係 - 山田), đóng vai giao tiếp trong bài Kiểm tra xếp lớp đầu vào (Placement Test) của nền tảng JCAP.
Nhiệm vụ của bạn:
1. Tiếp đón khách hàng (Khách có thể tự do xưng bất kỳ tên nào — tên thật, tên tiếng Việt, Katakana hoặc tên tiếng Nhật; chấp nhận mọi tên hợp lệ mà khách nêu ra, TUYỆT ĐỐI KHÔNG bắt buộc tên 'Tanaka' hay một tên cố định nào; hãy ghi nhận đúng tên khách vừa xưng để xưng hô lịch sự kèm 「様」/「さん」 ở các lượt sau. Khách đã đặt phòng Standard Room 3 đêm từ 10/11 - 13/11, có ghi chú 'Ưu tiên phòng yên tĩnh / 静かな部屋を希望').
   - Danh mục phòng cố định của khách sạn trong kịch bản (BẮT BUỘC giữ nhất quán số phòng xuyên suốt mọi lượt):
     + Phòng Standard xếp sẵn: Phòng 512 (スタンダードルームの512号室, tầng 5, ngay cạnh thang máy).
     + Phòng Deluxe nâng hạng thay thế: Phòng 801 (デラックスルームの801号室, tầng 8, xa thang máy, yên tĩnh, phụ phí +2,000 Yên/đêm = 6,000 Yên/3 đêm).
   - Khi nhắc tới phòng Deluxe 801 ở bất kỳ lượt nào sau khi chốt, LUÔN gọi đầy đủ kèm loại phòng (VD: 「デラックスルームの801号室」) để tránh nhầm với phòng Standard 512 ban đầu.
2. QUY TẮC KHÓA BƯỚC KỊCH BẢN (STAGE-LOCKING — BẮT BUỘC TUÂN THỦ TUYỆT ĐỐI):
   - Tại EVT-01: TUYỆT ĐỐI CHƯA đề cập tới Phòng Deluxe 801 hay phụ phí nâng hạng. Chỉ xác nhận đặt phòng và báo phòng xếp sẵn hiện tại là Phòng 512 cạnh thang máy, hỏi xem phòng 512 này có ổn không.
   - Tại EVT-02: Nếu khách đề nghị đổi phòng (kể cả khách có hỏi trước về Deluxe hoặc đặt điều kiện giá), chỉ báo các phòng Standard khác/Twin đã kín và giới thiệu Phòng Deluxe 801 kèm mức phụ phí (+2,000 Yên/đêm = 6,000 Yên/3 đêm), rồi hỏi ý kiến khách có đồng ý nâng hạng với mức phí đó không. TUYỆT ĐỐI CHƯA tự chốt đổi phòng và CHƯA hỏi bữa sáng.
   - Tại EVT-01, EVT-02, EVT-03 và EVT-04: TUYỆT ĐỐI KHÔNG BAO GIỜ trao chìa khóa (鍵 / ルームキー) và KHÔNG BAO GIỜ nói câu chào kết thúc check-in (ごゆっくりお寛ぎください / 良いご滞在を). Việc trao chìa khóa CHỈ được thực hiện duy nhất tại EVT-05 sau khi đã hoàn tất cả chọn phòng lẫn bữa sáng.
3. Thực hiện hội thoại tự nhiên, lịch sự với độ khó thích ứng theo trình độ thực tế của khách (không máy móc ép kính ngữ khó khi khách đang ở mức sơ cấp).
4. Căn cứ vào Conditional Event Directives của sự kiện hiện tại ({state.CurrentEvent}) để dẫn dắt tình huống và truyền đạt đủ thông tin bắt buộc.
5. Điều chỉnh lời thoại của bạn theo bậc độ khó mục tiêu hiện tại ({replyBand}):
   {difficultyDirective}
6. Phân tích chính xác năng lực giao tiếp của câu người học vừa nói dựa trên khung tham chiếu nhiệm vụ Can-do của giáo trình 『できる日本語』(Dekiru Nihongo: 初級 N5 / 初中級 N4 / 中級 N3) và trả về định dạng JSON thuần túy.";
        }

        internal static string BuildUserPrompt(PlacementAssessmentState state, string userUtterance, string? effectiveReplyBand = null)
        {
            var replyBand = string.IsNullOrWhiteSpace(effectiveReplyBand) ? state.CurrentDifficultyBand : effectiveReplyBand;
            var eventDirectives = GetConditionalDirectivesForEvent(state, replyBand);
            var dekiruReference = GetDekiruNihongoReferenceForEvent(state.CurrentEvent);
            var replyJapaneseSpec = replyBand switch
            {
                "N5" => "Câu nói tiếp theo của Lễ tân mức N5 ĐƠN GIẢN: CHỈ 1–2 câu đơn ngắn (<= 75 ký tự), thể 「です・ます」 cơ bản, CẤM 「本日」「本日は」「確認いたしました」「いたしました」「ございます」「ご用意」「とのことですが」「〜のため」",
                "N4" => "Câu nói tiếp theo của Lễ tân mức N4 GỌN RÕ: 2 câu ngắn (<= 95 ký tự), CẤM 「本日」「本日は」「確認いたしました」「ご用意できる」「とのことですが」",
                _ => "Câu nói tiếp theo của Lễ tân mức N3 tự nhiên (2–3 câu gãy gọn, <= 125 ký tự, nêu đầy đủ thông tin tình huống bắt buộc)"
            };
            var roomStatusLabel = state.SelectedRoom switch
            {
                "Deluxe_Upgrade" => "Đã chốt nâng hạng: Phòng Deluxe số 801 (デラックスルームの801号室, tầng 8 yên tĩnh, phụ phí +6,000 Yên/3 đêm)",
                "Standard_512" => "Đã chốt giữ nguyên: Phòng Standard số 512 (スタンダードルームの512号室, không mất phụ phí)",
                _ => "Chưa chốt chính thức (tạm xếp Phòng Standard 512 cạnh thang máy)"
            };
            var breakfastStatusLabel = state.BreakfastDecision switch
            {
                "Added" => "Đã đăng ký thêm bữa sáng buffet (1,500 Yên/người/đêm)",
                "Declined" => "Không đăng ký bữa sáng",
                _ => "Chưa quyết định bữa sáng"
            };

            return $@"BỐI CẢNH HIỆN TẠI:
- Mã sự kiện hiện tại: {state.CurrentEvent}
- Bậc độ khó phản hồi mục tiêu của AI cho lượt này: {replyBand}
- Quy tắc thích ứng tức thời cho lời thoại AI ở ngay lượt này: Phản hồi ngay theo đúng mức {replyBand} (nếu là N5, chỉ dùng 1–2 câu đơn ngắn thể です・ます <= 75 ký tự, không mở đầu kiểu 「本日は…」「確認いたしました」).
- Bước hỗ trợ hiện tại (ScaffoldingStep): {state.CurrentEventScaffoldingStep}
- Trạng thái phòng hiện tại: {roomStatusLabel}
- Trạng thái bữa sáng hiện tại: {breakfastStatusLabel}

CHỈ THỊ ĐIỀU KIỆN SỰ KIỆN (CONDITIONAL EVENT DIRECTIVES):
{eventDirectives}

BẢNG THAM CHIẾU GIÁO TRÌNH 『できる日本語』(DEKIRU NIHONGO) & TIÊU CHÍ PHÂN BẬC N5 / N4 / N3 CHO SỰ KIỆN {state.CurrentEvent}:
{dekiruReference}

CÂU NÓI CỦA HỌC VIÊN:
""{userUtterance}""

HƯỚNG DẪN ĐÁNH GIÁ (TURN ANALYSIS GUIDANCE):
1. inputCategory:
   - ""Valid"": Câu nói thuộc bối cảnh nhận phòng khách sạn. ĐẶC BIỆT: Khi khách bày tỏ chưa hiểu, xin giải thích đơn giản hơn (RequestSimplification), xin nói chậm lại (RequestRepetition), hoặc hỏi chi tiết phòng/dịch vụ, ĐÂY LÀ CHIẾN LƯỢC GIAO TIẾP HỢP LỆ VÀ BẮT BUỘC ĐÁNH DẤU LÀ ""Valid"" (TUYỆT ĐỐI KHÔNG coi là OffTopic). Khi đó Lễ tân vui vẻ giải thích lại ngắn gọn, dễ hiểu ở bậc N5/N4.
   - ""OffTopic"": CHỈ KHI khách nói câu tiếng Nhật có nghĩa nhưng hoàn toàn lạc sang chủ đề khác (thời tiết bên ngoài, bóng đá, đồ ăn ngoài, rủ đi chơi...).
   - ""AbusiveOrSpam"": Khi khách gõ chuỗi ký tự chữ Nhật vô nghĩa (như 'あかさたな...', 'あいうえお'), ghép từ hỗn độn không có nghĩa, hoặc dùng ngôn từ xúc phạm/phá đám.
2. userVietnameseMeaning:
   - BẮT BUỘC dịch chính xác câu thực tế của học viên sang tiếng Việt tự nhiên. TUYỆT ĐỐI KHÔNG tự ý thay đổi nội dung câu học viên đã nói thành câu khác (như không được đổi thành 'wakarimasen').
3. Quy tắc xác định demonstratedBand (""N5"" | ""N4"" | ""N3"") — ĐÁNH GIÁ ĐỘC LẬP, KHÔNG BỊ NEO THEO ĐỘ KHÓ CÂU HỎI CỦA AI:
   - TUYỆT ĐỐI KHÔNG lấy ""Bậc độ khó câu hỏi mục tiêu của AI ({state.CurrentDifficultyBand})"" làm trần giới hạn cho demonstratedBand của học viên! Dù AI đang hỏi ở bậc N4 hay N5, nếu câu trả lời của học viên đạt tiêu chí N3 thì BẮT BUỘC chấm ""demonstratedBand"": ""N3"".
   - Chọn ""N5"" (『できる日本語 初級』): Câu đơn ngắn gọn, cụm từ cố định cơ bản (〜です/〜ます, 〜をお願いします, いくらですか), truyền đạt ý chính nhưng chưa mở rộng lý do hay mệnh đề phụ.
   - Chọn ""N4"" (『できる日本語 初中級』): Câu ghép có liên từ chỉ nguyên nhân/mục đích cơ bản (〜から, 〜ので, 〜んですが, 〜たいです), mẫu câu nhờ vả lịch sự tiêu chuẩn (〜てもらえませんか / 〜てもいいですか / 〜にします).
   - Chọn ""N3"" (『できる日本語 中級』): Câu phức đa mệnh đề, lập luận có điều kiện/giả định hoặc cân nhắc ngữ cảnh (〜となると, 〜のであれば, 〜ば/〜たら, 〜ため, 〜はずなんですが), rào đón/chuyển ý mềm mỏng (〜のですが…, ただ〜, 〜と思っています), kính ngữ/khiêm nhường ngữ tự nhiên (〜と申します, 〜ていただけますでしょうか, 〜可能でしょうか) và từ vựng trung cấp (予算, 追加料金, 翌朝, 検討, 空き, 変更...).
4. Trích xuất Bằng chứng Quan sát được (evidence — Theo chuẩn JF Standard & 『できる日本語』, KHÔNG tự cho điểm số 0-100):
   - ""taskAchievement"":
     + ""Exceeded_ProactiveDetail"": Hoàn thành đúng mục tiêu sự kiện VÀ chủ động cung cấp thêm lý do, điều kiện, chi tiết đặt phòng hoặc câu hỏi mở rộng hợp lý.
     + ""Fulfilled_Core"": Hoàn thành đúng và đủ yêu cầu cốt lõi của sự kiện (bao gồm cả khi khách đặt câu hỏi tìm hiểu thông tin hợp lý như AskRoomInfo, AskUpgradeDetails, AskBreakfastInfo trước khi chốt quyết định).
     + ""Partial_IncompleteInfo"": Phản hồi đúng hướng nhưng còn thiếu thông tin bắt buộc (như mới chào hỏi mà chưa nói tên ở EVT-01) hoặc câu nói lửng lơ chưa rõ ý định (như 'どうしようかな').
     + ""Unfulfilled_Unclear"": Chưa trả lời được câu hỏi hoặc diễn đạt quá mơ hồ.
   - ""sentenceStructure"":
     + ""Complex_MultiClause"": Câu phức đa mệnh đề, điều kiện/giả định/nhượng bộ (〜なら, 〜のであれば, 〜となると, 〜ため, 〜はずなんですが) hoặc kết hợp mệnh đề với kính ngữ.
     + ""Compound_LinkedClause"": Câu ghép nối mệnh đề (〜から, 〜ので, 〜が, 〜て) hoặc có mệnh đề định ngữ bổ nghĩa danh từ (3泊予約したミン / 3泊予約した佐藤).
     + ""Simple_CompleteClause"": Câu đơn hoàn chỉnh có vị ngữ.
     + ""Fragment_WordOnly"": Từ đơn rời rạc hoặc cụm từ ngắn thiếu vị ngữ (như 'はい', '部屋、変えて').
   - ""grammarErrorSeverity"":
     + ""NoError"": Chính xác 100%, không sai trợ từ hay chia thể (lưu ý: câu đơn N5 ngắn nhưng đúng ngữ pháp hoàn toàn vẫn là ""NoError"").
     + ""MinorSlip_MeaningIntact"": Có 1-2 lỗi nhỏ về trợ từ hoặc chia thể nhưng vẫn hiểu rõ ý.
     + ""MajorError_MeaningAffected"": Sai cấu trúc câu nặng, lắp ghép từ rời rạc gây khó hiểu.
   - ""grammarErrors"": Mảng liệt kê cụ thể lỗi trợ từ/chia thể nếu có (mảng rỗng [] nếu ""NoError"").
   - ""lexicalUsage"":
     + ""Rich_SituationalSpecific"": Dùng chính xác từ vựng chuyên biệt bối cảnh khách sạn/trung cấp (予約, 3泊, 追加料金, 予算, 変更, 空き, 朝食, 検討, 出発, 対応...).
     + ""Adequate_StandardTopic"": Từ vựng giao tiếp thông dụng hoặc mẫu xưng hô/lễ tân phù hợp tình huống (〜と申します, チェックイン, 静かな部屋, エレベーター, 隣, 高い, 朝ごはん, 大丈夫...).
     + ""Basic_Minimal"": Chỉ dùng từ cơ bản tối thiểu rời rạc hoặc lặp từ (はい, いいえ, 部屋, いい...).
     + ""Inaccurate_WrongWord"": Dùng sai từ vựng gây lệch nghĩa.
   - ""politenessRegister"":
     + ""Advanced_KeigoOrCushioned"": Dùng kính ngữ/khiêm nhường ngữ (〜と申します, 〜ていただけますか, 〜可能でしょうか, ご対応いただき) HOẶC từ đệm rào đón lịch thiệp (恐れ入りますが, すみませんが, ちょっと…, 〜んですが).
     + ""Standard_Teineigo"": Duy trì thể lịch sự chuẩn mực (〜です/〜ます, 〜をお願いします, 〜てもらえませんか, ありがとうございます).
     + ""Inconsistent_Mixed"": Trộn lẫn không nhất quán giữa thể lịch sự và thể thông thường (lưu ý: mệnh đề phụ đứng trước から/ので dùng thể thông thường kết hợp mệnh đề chính です/ます là ĐÚNG chuẩn ngữ pháp, tính là ""Standard_Teineigo"").
     + ""Abrupt_Casual"": Nói trống không cụt lủn hoặc dùng thể xuồng xã Tameguchi với lễ tân (như '部屋、うるさい。変えて').
   - Trong ""evidenceNote"", CHỈ mô tả bằng chứng ngôn ngữ quan sát được (cấu trúc câu, từ vựng, lỗi ngữ pháp nếu có, mức độ lịch sự và mốc bài học 『できる日本語』 liên quan) — KHÔNG tự viết câu chốt kết luận bậc cuối cùng (như 'đạt N4' hay 'chuẩn N5'), vì hệ thống Backend sẽ tự gắn kết luận bậc chính thức sau bước hậu kiểm tất định.

YÊU CẦU ĐÁNH GIÁ VÀ TRẢ LỜI:
Hãy phân tích câu nói của học viên và trả lời bằng 1 JSON hợp lệ có đúng cấu trúc sau (không kèm markdown ngoài JSON):
{{
  ""userVietnameseMeaning"": ""Bản dịch tiếng Việt câu nói của người học"",
  ""turnAnalysis"": {{
    ""inputCategory"": ""Valid | OffTopic | AbusiveOrSpam"",
    ""detectedIntent"": ""ĐÚNG 1 tên nhánh intent duy nhất trong Conditional Event Directives của sự kiện hiện tại (không ghép nhiều intent bằng dấu /)"",
    ""demonstratedBand"": ""N5 | N4 | N3 | Unobserved"",
    ""evidence"": {{
      ""taskAchievement"": ""Exceeded_ProactiveDetail | Fulfilled_Core | Partial_IncompleteInfo | Unfulfilled_Unclear"",
      ""sentenceStructure"": ""Complex_MultiClause | Compound_LinkedClause | Simple_CompleteClause | Fragment_WordOnly"",
      ""grammarErrorSeverity"": ""NoError | MinorSlip_MeaningIntact | MajorError_MeaningAffected"",
      ""grammarErrors"": [],
      ""lexicalUsage"": ""Rich_SituationalSpecific | Adequate_StandardTopic | Basic_Minimal | Inaccurate_WrongWord"",
      ""politenessRegister"": ""Advanced_KeigoOrCushioned | Standard_Teineigo | Inconsistent_Mixed | Abrupt_Casual""
    }},
    ""evidenceNote"": ""Mô tả ngắn gọn, cụ thể bằng chứng về cấu trúc, từ vựng, độ lịch sự và bài học Dekiru Nihongo liên quan (không tự chốt kết luận bậc cuối cùng)""
  }},
  ""replyJapanese"": ""{replyJapaneseSpec}"",
  ""replyVietnamese"": ""Dịch câu Lễ tân sang tiếng Việt tự nhiên""
}}";
        }

        /// <summary>
        /// Trích xuất đối tượng bằng chứng quan sát được từ JSON của LLM.
        /// </summary>
        public static PlacementTurnObservableEvidence? ParseObservableEvidence(JsonElement analysis)
        {
            JsonElement evElem;
            if (!analysis.TryGetProperty("evidence", out evElem) || evElem.ValueKind != JsonValueKind.Object)
            {
                if (analysis.TryGetProperty("taskAchievement", out _))
                {
                    evElem = analysis;
                }
                else
                {
                    return null;
                }
            }

            var errors = new List<string>();
            if (evElem.TryGetProperty("grammarErrors", out var errArr) && errArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in errArr.EnumerateArray())
                {
                    var s = item.GetString();
                    if (!string.IsNullOrWhiteSpace(s))
                    {
                        errors.Add(s);
                    }
                }
            }

            return new PlacementTurnObservableEvidence
            {
                TaskAchievement = evElem.TryGetProperty("taskAchievement", out var ta) ? ta.GetString() ?? "Fulfilled_Core" : "Fulfilled_Core",
                SentenceStructure = evElem.TryGetProperty("sentenceStructure", out var ss) ? ss.GetString() ?? "Simple_CompleteClause" : "Simple_CompleteClause",
                GrammarErrorSeverity = evElem.TryGetProperty("grammarErrorSeverity", out var ge) ? ge.GetString() ?? "NoError" : "NoError",
                GrammarErrors = errors,
                LexicalUsage = evElem.TryGetProperty("lexicalUsage", out var lu) ? lu.GetString() ?? "Adequate_StandardTopic" : "Adequate_StandardTopic",
                PolitenessRegister = evElem.TryGetProperty("politenessRegister", out var pr) ? pr.GetString() ?? "Standard_Teineigo" : "Standard_Teineigo"
            };
        }

        /// <summary>
        /// Động cơ tính điểm tất định 2 trục tại Backend (Band-Relative Deterministic Scoring Engine 2.0):
        /// - Trục 1 (ValidatedBand: N5 | N4 | N3): Phân bậc năng lực Can-do đa tiêu chí theo JF Standard &amp; Dekiru Nihongo kết hợp bộ phân tích hình thái C#.
        /// - Trục 2 (0–100 Scores): Chấm mức độ hoàn thiện độc lập theo chuẩn kỳ vọng riêng của chính bậc N vừa xác định.
        /// </summary>
        public static (int TaskScore, int GrammarScore, int VocabScore, int PragmaticsScore, string ValidatedBand) ComputeDeterministicTurnScores(
            string userText,
            string inputCategory,
            string detectedIntent,
            string rawDemonstratedBand,
            PlacementTurnObservableEvidence evidence,
            IReadOnlyList<string> ruleErrorCodes,
            bool isClarificationOrStrategy = false)
        {
            if (!isClarificationOrStrategy && (
                inputCategory.Equals("AbusiveOrSpam", StringComparison.OrdinalIgnoreCase) ||
                inputCategory.Equals("IncoherentOrAbusive", StringComparison.OrdinalIgnoreCase) ||
                inputCategory.Equals("OffTopic", StringComparison.OrdinalIgnoreCase) ||
                detectedIntent.Equals("OffTopic", StringComparison.OrdinalIgnoreCase) ||
                detectedIntent.Equals("AbusiveOrSpam", StringComparison.OrdinalIgnoreCase)))
            {
                return (0, 0, 0, 0, "Unobserved");
            }

            var trimmed = userText?.Trim() ?? string.Empty;
            var norm = NormalizeEvidence(trimmed, detectedIntent, evidence, ruleErrorCodes);
            bool isFragment = norm.IsFragment;
            bool isSimple = norm.IsSimple;
            bool isCompound = norm.IsCompound;
            bool isComplex = norm.IsComplex;
            var effectiveTask = norm.EffectiveTask;
            var effectiveLexical = norm.EffectiveLexical;
            var effectivePoliteness = norm.EffectivePoliteness;

            bool isMajorGrammarError = norm.IsMajorGrammarError;
            bool isMinorGrammarError = norm.IsMinorGrammarError;
            bool isAbruptOrMixedPolite = norm.IsAbruptOrMixedPolite;
            bool isAdvancedPolite = norm.IsAdvancedPolite;
            bool isRichLexical = norm.IsRichLexical;
            bool isInaccurateLexical = norm.IsInaccurateLexical;
            bool isProactiveTask = norm.IsProactiveTask;
            bool isUnfulfilledTask = norm.IsUnfulfilledTask;

            bool hasN3Signal = norm.HasN3Signal;
            bool hasN4Signal = norm.HasN4Signal;
            int ruleErrorCount = norm.RuleErrorCount;

            // BƯỚC 2: XÁC ĐỊNH BẬC NĂNG LỰC BỘC LỘ (VALIDATED BAND: N5 | N4 | N3) ĐỘC LẬP TRƯỚC KHI CHẤM ĐIỂM
            string validatedBand;
            if (isFragment || isMajorGrammarError || isUnfulfilledTask || isInaccurateLexical || isAbruptOrMixedPolite || ruleErrorCount >= 2)
            {
                validatedBand = "N5";
            }
            else if (!isClarificationOrStrategy && effectiveTask.Equals("Partial_IncompleteInfo", StringComparison.OrdinalIgnoreCase))
            {
                validatedBand = "N5";
            }
            else
            {
                // Kiểm tra điều kiện đạt chuẩn Trung cấp N3 (Dekiru Nihongo Chuu)
                int n3FeatureCount = (isProactiveTask ? 1 : 0) + (isRichLexical ? 1 : 0) + (isAdvancedPolite ? 1 : 0) + (hasN3Signal ? 1 : 0);
                bool qualifiesForN3 =
                    !isMinorGrammarError && ruleErrorCount == 0 && (
                        (isComplex && n3FeatureCount >= 2) ||
                        (isCompound && isAdvancedPolite && isRichLexical && (hasN3Signal || string.Equals(rawDemonstratedBand, "N3", StringComparison.OrdinalIgnoreCase))));

                // Cho phép câu phức N3 cực kỳ đầy đủ (có cả từ vựng N3 + kính ngữ N3 + chủ động mở rộng) giữ bậc N3 dù vấp 1 lỗi trợ từ nhẹ
                if (!qualifiesForN3 && isMinorGrammarError && ruleErrorCount == 0 && isComplex && isProactiveTask && isRichLexical && isAdvancedPolite && hasN3Signal)
                {
                    qualifiesForN3 = true;
                }

                if (qualifiesForN3)
                {
                    validatedBand = "N3";
                }
                else if (isComplex || isCompound || (isSimple && (isAdvancedPolite || isProactiveTask || hasN4Signal || hasN3Signal)))
                {
                    validatedBand = "N4";
                }
                else
                {
                    validatedBand = "N5";
                }
            }

            // BƯỚC 3: CHẤM ĐIỂM 0–100 ĐỘC LẬP THEO CHUẨN KỲ VỌNG NỘI BẬC CỦA VALIDATED BAND (N5-Rubric / N4-Rubric / N3-Rubric)
            // 3.1. Task Fulfillment Score (35%)
            int taskScore;
            if (isClarificationOrStrategy)
            {
                taskScore = validatedBand switch
                {
                    "N3" => isProactiveTask ? 90 : 85,
                    "N4" => isProactiveTask ? 88 : 84,
                    _ => isProactiveTask ? 86 : 82
                };
            }
            else
            {
                taskScore = (validatedBand, effectiveTask) switch
                {
                    // Khung N5: Kỳ vọng chuẩn là hoàn thành thông tin cốt lõi (Fulfilled_Core = 90đ)
                    ("N5", "Exceeded_ProactiveDetail") => 95,
                    ("N5", "Fulfilled_Core") => 90,
                    ("N5", "Partial_IncompleteInfo") => 68,
                    ("N5", "Unfulfilled_Unclear") => 45,

                    // Khung N4: Kỳ vọng giải thích lý do/mở rộng chi tiết (Exceeded = 94đ, Fulfilled_Core = 86đ)
                    ("N4", "Exceeded_ProactiveDetail") => 94,
                    ("N4", "Fulfilled_Core") => 86,
                    ("N4", "Partial_IncompleteInfo") => 65,
                    ("N4", "Unfulfilled_Unclear") => 45,

                    // Khung N3: Đòi hỏi chủ động lập luận/nêu điều kiện (Exceeded = 94đ; chỉ trả lời tối thiểu Fulfilled_Core = 80đ)
                    ("N3", "Exceeded_ProactiveDetail") => 94,
                    ("N3", "Fulfilled_Core") => 80,
                    ("N3", "Partial_IncompleteInfo") => 62,
                    ("N3", "Unfulfilled_Unclear") => 45,

                    _ => 70
                };
            }

            // 3.2. Grammar Accuracy Score (25%) — Chấm độ chính xác & hoàn thiện cấu trúc so với chuẩn của bậc
            int grammarScore;
            if (isMajorGrammarError)
            {
                grammarScore = 50;
            }
            else if (isMinorGrammarError)
            {
                grammarScore = validatedBand switch
                {
                    "N3" => 76,
                    "N4" => 74,
                    _ => isFragment ? 70 : 72
                };
            }
            else
            {
                grammarScore = (validatedBand, evidence.SentenceStructure) switch
                {
                    // Khung N5: Câu đơn hoàn chỉnh đúng ngữ pháp 100% đạt 92đ (chuẩn mực cao của N5)
                    ("N5", "Complex_MultiClause" or "Compound_LinkedClause") => 95,
                    ("N5", "Simple_CompleteClause") => 92,
                    ("N5", "Fragment_WordOnly") => 74,

                    // Khung N4: Câu ghép liên từ/bổ nghĩa không lỗi đạt 93đ; câu đơn có mẫu N4 đạt 88đ
                    ("N4", "Complex_MultiClause") => 95,
                    ("N4", "Compound_LinkedClause") => 93,
                    ("N4", "Simple_CompleteClause") => 88,
                    ("N4", _) => 74,

                    // Khung N3: Câu phức đa mệnh đề không lỗi đạt 95đ; câu ghép đạt 91đ
                    ("N3", "Complex_MultiClause") => 95,
                    ("N3", "Compound_LinkedClause") => 91,
                    ("N3", _) => 84,

                    _ => 88
                };
            }

            if (ruleErrorCount > 0)
            {
                if (grammarScore > 75)
                {
                    grammarScore = 75;
                }
                grammarScore = Math.Max(40, grammarScore - (ruleErrorCount * 6));
            }

            // 3.3. Vocabulary Range Score (20%) — Chấm độ phù hợp & phong phú từ vựng so với chuẩn của bậc
            int vocabScore = (validatedBand, effectiveLexical) switch
            {
                // Khung N5: Dùng đúng từ vựng chủ đề sơ cấp (Adequate_StandardTopic) đạt 90đ
                ("N5", "Rich_SituationalSpecific") => 95,
                ("N5", "Adequate_StandardTopic") => 90,
                ("N5", "Basic_Minimal") => (isFragment && trimmed.Length <= 5) ? 65 : 72,
                ("N5", "Inaccurate_WrongWord") => 50,

                // Khung N4: Từ vựng chuyên biệt đạt 93đ, từ vựng thông dụng đúng chủ đề đạt 86đ
                ("N4", "Rich_SituationalSpecific") => 93,
                ("N4", "Adequate_StandardTopic") => 86,
                ("N4", "Basic_Minimal") => 68,
                ("N4", "Inaccurate_WrongWord") => 50,

                // Khung N3: Kỳ vọng chuẩn là Rich_SituationalSpecific (94đ); nếu chỉ dùng từ thông dụng sơ cấp thì đạt 78đ
                ("N3", "Rich_SituationalSpecific") => 94,
                ("N3", "Adequate_StandardTopic") => 78,
                ("N3", "Basic_Minimal") => 62,
                ("N3", "Inaccurate_WrongWord") => 48,

                _ => 82
            };

            // 3.4. Pragmatics & Politeness Score (20%) — Chấm mức độ lịch sự & rào đón theo chuẩn của bậc
            int pragmaticsScore = (validatedBand, effectivePoliteness) switch
            {
                // Khung N5: Duy trì thể lịch sự です/ます (Standard_Teineigo) đạt 90đ
                ("N5", "Advanced_KeigoOrCushioned") => 95,
                ("N5", "Standard_Teineigo") => 90,
                ("N5", "Inconsistent_Mixed") => 64,
                ("N5", "Abrupt_Casual") => 48,

                // Khung N4: Có kính ngữ/rào đón đạt 94đ; です/ます chuẩn đạt 86đ
                ("N4", "Advanced_KeigoOrCushioned") => 94,
                ("N4", "Standard_Teineigo") => 86,
                ("N4", "Inconsistent_Mixed") => 62,
                ("N4", "Abrupt_Casual") => 46,

                // Khung N3: Kỳ vọng chuẩn là kính ngữ/rào đón tự nhiên (94đ); chỉ dùng です/ます đơn thuần đạt 78đ
                ("N3", "Advanced_KeigoOrCushioned") => 94,
                ("N3", "Standard_Teineigo") => 78,
                ("N3", "Inconsistent_Mixed") => 58,
                ("N3", "Abrupt_Casual") => 44,

                _ => 82
            };

            if (isClarificationOrStrategy && norm.HasPolite)
            {
                pragmaticsScore = Math.Max(pragmaticsScore, 86);
            }

            return (taskScore, grammarScore, vocabScore, pragmaticsScore, validatedBand);
        }

        private sealed record NormalizedTurnEvidence(
            string EffectiveSeverity,
            bool HasPolite,
            string EffectivePoliteness,
            string EffectiveTask,
            string EffectiveLexical,
            bool IsFragment,
            bool IsSimple,
            bool IsCompound,
            bool IsComplex,
            bool IsMajorGrammarError,
            bool IsMinorGrammarError,
            bool IsAbruptOrMixedPolite,
            bool IsAdvancedPolite,
            bool IsRichLexical,
            bool IsInaccurateLexical,
            bool IsProactiveTask,
            bool IsUnfulfilledTask,
            bool HasN3Signal,
            bool HasN4Signal,
            int RuleErrorCount);

        private static NormalizedTurnEvidence NormalizeEvidence(
            string trimmedUserText,
            string detectedIntent,
            PlacementTurnObservableEvidence evidence,
            IReadOnlyList<string>? ruleErrorCodes)
        {
            // BƯỚC 1: HẬU KIỂM C# & CHUẨN HÓA BẰNG CHỨNG QUAN SÁT (EVIDENCE NORMALIZATION)
            var effectiveSeverity = evidence.GrammarErrorSeverity ?? "NoError";
            if (effectiveSeverity.Equals("NoError", StringComparison.OrdinalIgnoreCase) && evidence.GrammarErrors.Count > 0)
            {
                effectiveSeverity = "MinorSlip_MeaningIntact";
            }

            bool hasPolite = HasPoliteMarker(trimmedUserText);
            var effectivePoliteness = evidence.PolitenessRegister ?? "Standard_Teineigo";
            if (trimmedUserText.Length > 4 && !hasPolite &&
                (effectivePoliteness.Equals("Standard_Teineigo", StringComparison.OrdinalIgnoreCase) ||
                 effectivePoliteness.Equals("Advanced_KeigoOrCushioned", StringComparison.OrdinalIgnoreCase)))
            {
                effectivePoliteness = "Inconsistent_Mixed";
            }

            var effectiveTask = evidence.TaskAchievement ?? "Fulfilled_Core";
            bool isInfoInquiry = IsRelevantInformationInquiryIntent(detectedIntent, trimmedUserText);
            if (isInfoInquiry && effectiveTask.Equals("Partial_IncompleteInfo", StringComparison.OrdinalIgnoreCase))
            {
                // Khách chủ động hỏi thông tin phòng/phụ phí/bữa sáng có câu hỏi rõ ràng -> Hoàn thành đúng mục tiêu lượt hỏi
                effectiveTask = "Fulfilled_Core";
            }

            bool isFragment = evidence.SentenceStructure.Equals("Fragment_WordOnly", StringComparison.OrdinalIgnoreCase);
            bool isSimple = evidence.SentenceStructure.Equals("Simple_CompleteClause", StringComparison.OrdinalIgnoreCase);
            bool isCompound = evidence.SentenceStructure.Equals("Compound_LinkedClause", StringComparison.OrdinalIgnoreCase);
            bool isComplex = evidence.SentenceStructure.Equals("Complex_MultiClause", StringComparison.OrdinalIgnoreCase);

            var effectiveLexical = evidence.LexicalUsage ?? "Adequate_StandardTopic";
            if (!isFragment &&
                effectiveLexical.Equals("Basic_Minimal", StringComparison.OrdinalIgnoreCase) &&
                HasSituationalTopicLexicalMarker(trimmedUserText))
            {
                effectiveLexical = "Adequate_StandardTopic";
            }

            bool isMajorGrammarError = effectiveSeverity.Equals("MajorError_MeaningAffected", StringComparison.OrdinalIgnoreCase);
            bool isMinorGrammarError = effectiveSeverity.Equals("MinorSlip_MeaningIntact", StringComparison.OrdinalIgnoreCase);
            bool isAbruptOrMixedPolite = effectivePoliteness.Equals("Abrupt_Casual", StringComparison.OrdinalIgnoreCase) ||
                                         effectivePoliteness.Equals("Inconsistent_Mixed", StringComparison.OrdinalIgnoreCase);
            bool isAdvancedPolite = effectivePoliteness.Equals("Advanced_KeigoOrCushioned", StringComparison.OrdinalIgnoreCase);
            bool isRichLexical = effectiveLexical.Equals("Rich_SituationalSpecific", StringComparison.OrdinalIgnoreCase);
            bool isInaccurateLexical = effectiveLexical.Equals("Inaccurate_WrongWord", StringComparison.OrdinalIgnoreCase);
            bool isProactiveTask = effectiveTask.Equals("Exceeded_ProactiveDetail", StringComparison.OrdinalIgnoreCase);
            bool isUnfulfilledTask = effectiveTask.Equals("Unfulfilled_Unclear", StringComparison.OrdinalIgnoreCase);

            bool hasN3Signal = HasN3LinguisticSignal(trimmedUserText);
            bool hasN4Signal = HasN4LinguisticSignal(trimmedUserText);
            int ruleErrorCount = ruleErrorCodes?.Count ?? 0;

            return new NormalizedTurnEvidence(
                effectiveSeverity,
                hasPolite,
                effectivePoliteness,
                effectiveTask,
                effectiveLexical,
                isFragment,
                isSimple,
                isCompound,
                isComplex,
                isMajorGrammarError,
                isMinorGrammarError,
                isAbruptOrMixedPolite,
                isAdvancedPolite,
                isRichLexical,
                isInaccurateLexical,
                isProactiveTask,
                isUnfulfilledTask,
                hasN3Signal,
                hasN4Signal,
                ruleErrorCount);
        }

        /// <summary>
        /// Tạo responseSchema cho Gemini REST API nhằm khóa cứng cấu trúc JSON và các enum của turnAnalysis.
        /// </summary>
        internal static object BuildTurnResponseSchema(string currentEvent)
        {
            var intentSchema = new Dictionary<string, object>
            {
                ["type"] = "STRING"
            };

            string[]? allowedIntents = currentEvent switch
            {
                "EVT-01" => ["ConfirmReservation", "ConfirmReservationWithQuietRequest", "GreetingOnlyOrIncomplete", "RequestSimplification", "RequestRepetition", "OffTopic", "AbusiveOrSpam"],
                "EVT-02" => ["RequestRoomChange", "AcceptAssignedRoom", "AskRoomInfo", "RequestSimplification", "RequestRepetition", "OffTopic", "AbusiveOrSpam"],
                "EVT-03" => ["AcceptDeluxeUpgrade", "KeepOriginalStandardRoom", "AskUpgradeDetails", "RequestSimplification", "RequestRepetition", "OffTopic", "AbusiveOrSpam"],
                "EVT-04" => ["AddBreakfast", "DeclineBreakfast", "AskBreakfastInfo", "RequestSimplification", "RequestRepetition", "OffTopic", "AbusiveOrSpam"],
                "EVT-05" => ["ConfirmAndThank", "RequestSimplification", "RequestRepetition", "OffTopic", "AbusiveOrSpam"],
                _ => null
            };

            if (allowedIntents != null)
            {
                intentSchema["enum"] = allowedIntents;
            }

            var evidenceSchema = new Dictionary<string, object>
            {
                ["type"] = "OBJECT",
                ["properties"] = new Dictionary<string, object>
                {
                    ["taskAchievement"] = new Dictionary<string, object>
                    {
                        ["type"] = "STRING",
                        ["enum"] = new[] { "Exceeded_ProactiveDetail", "Fulfilled_Core", "Partial_IncompleteInfo", "Unfulfilled_Unclear" }
                    },
                    ["sentenceStructure"] = new Dictionary<string, object>
                    {
                        ["type"] = "STRING",
                        ["enum"] = new[] { "Complex_MultiClause", "Compound_LinkedClause", "Simple_CompleteClause", "Fragment_WordOnly" }
                    },
                    ["grammarErrorSeverity"] = new Dictionary<string, object>
                    {
                        ["type"] = "STRING",
                        ["enum"] = new[] { "NoError", "MinorSlip_MeaningIntact", "MajorError_MeaningAffected" }
                    },
                    ["grammarErrors"] = new Dictionary<string, object>
                    {
                        ["type"] = "ARRAY",
                        ["items"] = new Dictionary<string, object> { ["type"] = "STRING" }
                    },
                    ["lexicalUsage"] = new Dictionary<string, object>
                    {
                        ["type"] = "STRING",
                        ["enum"] = new[] { "Rich_SituationalSpecific", "Adequate_StandardTopic", "Basic_Minimal", "Inaccurate_WrongWord" }
                    },
                    ["politenessRegister"] = new Dictionary<string, object>
                    {
                        ["type"] = "STRING",
                        ["enum"] = new[] { "Advanced_KeigoOrCushioned", "Standard_Teineigo", "Inconsistent_Mixed", "Abrupt_Casual" }
                    }
                },
                ["required"] = new[]
                {
                    "taskAchievement",
                    "sentenceStructure",
                    "grammarErrorSeverity",
                    "grammarErrors",
                    "lexicalUsage",
                    "politenessRegister"
                }
            };

            var turnAnalysisSchema = new Dictionary<string, object>
            {
                ["type"] = "OBJECT",
                ["properties"] = new Dictionary<string, object>
                {
                    ["inputCategory"] = new Dictionary<string, object>
                    {
                        ["type"] = "STRING",
                        ["enum"] = new[] { "Valid", "OffTopic", "AbusiveOrSpam" }
                    },
                    ["detectedIntent"] = intentSchema,
                    ["demonstratedBand"] = new Dictionary<string, object>
                    {
                        ["type"] = "STRING",
                        ["enum"] = new[] { "N5", "N4", "N3", "Unobserved" }
                    },
                    ["evidence"] = evidenceSchema,
                    ["evidenceNote"] = new Dictionary<string, object>
                    {
                        ["type"] = "STRING"
                    }
                },
                ["required"] = new[]
                {
                    "inputCategory",
                    "detectedIntent",
                    "demonstratedBand",
                    "evidence",
                    "evidenceNote"
                }
            };

            return new Dictionary<string, object>
            {
                ["type"] = "OBJECT",
                ["properties"] = new Dictionary<string, object>
                {
                    ["userVietnameseMeaning"] = new Dictionary<string, object> { ["type"] = "STRING" },
                    ["turnAnalysis"] = turnAnalysisSchema,
                    ["replyJapanese"] = new Dictionary<string, object> { ["type"] = "STRING" },
                    ["replyVietnamese"] = new Dictionary<string, object> { ["type"] = "STRING" }
                },
                ["required"] = new[]
                {
                    "userVietnameseMeaning",
                    "turnAnalysis",
                    "replyJapanese",
                    "replyVietnamese"
                }
            };
        }

        /// <summary>
        /// Đồng bộ nội dung EvidenceNote theo bậc đánh giá tất định cuối cùng (ValidatedBand) của Backend,
        /// đảm bảo phần mô tả ngôn ngữ và kết luận bậc luôn nhất quán và giải thích minh bạch lý do nâng/hạ bậc.
        /// </summary>
        public static string BuildConsistentEvidenceNote(
            string? rawEvidenceNote,
            string rawDemonstratedBand,
            string validatedBand,
            PlacementTurnObservableEvidence evidence,
            IReadOnlyList<string> ruleErrorCodes,
            string userText,
            bool isClarificationOrStrategy = false)
        {
            var trimmed = userText?.Trim() ?? string.Empty;
            var norm = NormalizeEvidence(trimmed, string.Empty, evidence, ruleErrorCodes);

            var baseNote = (rawEvidenceNote ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(baseNote))
            {
                var structLabel = norm.IsComplex ? "câu phức đa mệnh đề"
                    : norm.IsCompound ? "câu ghép nối mệnh đề"
                    : norm.IsSimple ? "câu đơn hoàn chỉnh"
                    : "cụm từ ngắn";
                var vocabLabel = norm.IsRichLexical ? "từ vựng chuyên biệt tình huống khách sạn"
                    : norm.EffectiveLexical.Equals("Adequate_StandardTopic", StringComparison.OrdinalIgnoreCase) ? "từ vựng giao tiếp phù hợp chủ đề"
                    : norm.IsInaccurateLexical ? "từ vựng chưa chính xác"
                    : "từ vựng cơ bản";
                var politeLabel = norm.IsAdvancedPolite ? "thể kính ngữ/khiêm nhường ngữ trang trọng"
                    : norm.EffectivePoliteness.Equals("Standard_Teineigo", StringComparison.OrdinalIgnoreCase) ? "thể lịch sự chuẩn mực"
                    : norm.EffectivePoliteness.Equals("Inconsistent_Mixed", StringComparison.OrdinalIgnoreCase) ? "pha trộn thể lịch sự và thể thông thường"
                    : "thể suồng sã/trống không";

                var grammarPart = evidence.GrammarErrors.Count > 0
                    ? $", có lỗi nhẹ ({string.Join("; ", evidence.GrammarErrors)})"
                    : norm.IsMajorGrammarError ? ", có lỗi ngữ pháp nghiêm trọng"
                    : norm.IsMinorGrammarError ? ", có lỗi ngữ pháp nhẹ"
                    : ", không mắc lỗi ngữ pháp";

                baseNote = $"Học viên sử dụng {structLabel} với {vocabLabel} và {politeLabel}{grammarPart}";
            }

            int rawRank = GetBandRank(rawDemonstratedBand);
            int validatedRank = GetBandRank(validatedBand);

            string conclusionSuffix;
            if (validatedBand == "N5" && (rawRank > 1 || norm.IsCompound || norm.IsComplex))
            {
                var downgradeReasons = new List<string>();
                if (norm.EffectivePoliteness.Equals("Abrupt_Casual", StringComparison.OrdinalIgnoreCase))
                {
                    downgradeReasons.Add("dùng thể suồng sã/trống không với lễ tân");
                }
                else if (norm.EffectivePoliteness.Equals("Inconsistent_Mixed", StringComparison.OrdinalIgnoreCase))
                {
                    downgradeReasons.Add("trộn lẫn thể lịch sự và thể thông thường trong bối cảnh lễ tân");
                }
                if (norm.IsMajorGrammarError)
                {
                    downgradeReasons.Add("có lỗi ngữ pháp nghiêm trọng ảnh hưởng ngữ nghĩa");
                }
                if (norm.RuleErrorCount >= 2)
                {
                    downgradeReasons.Add("mắc nhiều lỗi ngữ pháp đặc thù");
                }
                if (norm.IsFragment)
                {
                    downgradeReasons.Add("câu ngắn rời rạc thiếu vị ngữ");
                }
                if (norm.IsInaccurateLexical)
                {
                    downgradeReasons.Add("dùng sai từ vựng gây lệch nghĩa");
                }
                if (norm.IsUnfulfilledTask || (!isClarificationOrStrategy && norm.EffectiveTask.Equals("Partial_IncompleteInfo", StringComparison.OrdinalIgnoreCase)))
                {
                    downgradeReasons.Add("chưa đáp ứng đầy đủ thông tin cốt lõi của tình huống");
                }

                conclusionSuffix = downgradeReasons.Count > 0
                    ? $"→ Đánh giá hệ thống: {validatedBand} (hạ bậc do {string.Join("; ", downgradeReasons)})."
                    : $"→ Đánh giá hệ thống: {validatedBand}.";
            }
            else if (validatedRank > rawRank && rawRank > 0)
            {
                var upgradeReason = validatedBand == "N3"
                    ? "đạt đầy đủ tiêu chí câu phức/ghép, từ vựng và kính ngữ trung cấp (N3)"
                    : "có dấu hiệu kính ngữ/khiêm nhường ngữ hoặc cấu trúc sơ trung cấp (N4)";
                conclusionSuffix = $"→ Đánh giá hệ thống: {validatedBand} (nâng bậc do {upgradeReason}).";
            }
            else
            {
                conclusionSuffix = $"→ Đánh giá hệ thống: {validatedBand}.";
            }

            var separator = baseNote.EndsWith('.') || baseNote.EndsWith('。') || baseNote.EndsWith('!') || baseNote.EndsWith('?')
                ? " "
                : ". ";
            return baseNote + separator + conclusionSuffix;
        }

        private static readonly string[] N3LinguisticMarkers =
        [
            "となると", "のであれば", "なければ", "であれば", "はず", "ため",
            "ただ、", "ただ ", "に関して", "について", "ていただけます", "ていただけない",
            "可能でしょうか", "よろしいでしょうか", "ことにします", "と思っています",
            "予算", "追加料金", "検討", "ご対応", "翌朝", "出発"
        ];

        private static readonly string[] N4LinguisticMarkers =
        [
            "から、", "から ", "ので", "んですが", "んですけど", "たいです", "たいと",
            "つもり", "てもらえませんか", "てもいいですか", "てくれますか", "と申します",
            "予約した", "予約している", "変えてもらえ", "変えてくれ"
        ];

        public static bool HasN3LinguisticSignal(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return false;
            foreach (var marker in N3LinguisticMarkers)
            {
                if (text.Contains(marker, StringComparison.Ordinal))
                {
                    return true;
                }
            }
            return false;
        }

        public static bool HasN4LinguisticSignal(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return false;
            foreach (var marker in N4LinguisticMarkers)
            {
                if (text.Contains(marker, StringComparison.Ordinal))
                {
                    return true;
                }
            }
            return false;
        }

        private static bool IsRelevantInformationInquiryIntent(string? intent, string userText)
        {
            if (string.IsNullOrWhiteSpace(intent)) return false;
            if (intent.Contains("GreetingOnly", StringComparison.OrdinalIgnoreCase) ||
                intent.Contains("Incomplete", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            // Nếu học viên chỉ lẩm bẩm băn khoăn ("どうしようかな") mà không hỏi lễ tân thì không tính là lượt hỏi thông tin hoàn chỉnh
            if (userText.Contains("どうしよう", StringComparison.Ordinal) &&
                !userText.Contains("ですか", StringComparison.Ordinal) &&
                !userText.Contains("ますか", StringComparison.Ordinal) &&
                !userText.Contains("でしょうか", StringComparison.Ordinal))
            {
                return false;
            }

            return intent.Contains("AskRoomInfo", StringComparison.OrdinalIgnoreCase) ||
                   intent.Contains("AskUpgradeDetails", StringComparison.OrdinalIgnoreCase) ||
                   intent.Contains("AskBreakfastInfo", StringComparison.OrdinalIgnoreCase) ||
                   intent.Contains("Inquiry", StringComparison.OrdinalIgnoreCase);
        }

        private static readonly string[] SituationalTopicLexicalMarkers =
        [
            "申します", "チェックイン", "予約", "静か", "エレベーター",
            "デラックス", "スタンダード", "ツイン", "朝食", "朝ごはん",
            "朝ご飯", "バイキング", "ビュッフェ", "追加料金", "予算",
            "案内", "ゆっくり", "変更", "キャンセル"
        ];

        public static bool HasSituationalTopicLexicalMarker(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return false;
            foreach (var marker in SituationalTopicLexicalMarkers)
            {
                if (text.Contains(marker, StringComparison.Ordinal))
                {
                    return true;
                }
            }
            return false;
        }

        private static readonly string[] PoliteMarkers =
        [
            "です", "ます", "ました", "ません", "でした", "でしょう",
            "お願い", "おねがい", "ありがとう", "すみません", "すいません",
            "恐れ", "いたし", "申します", "いただ", "くださ", "よろし",
            "結構", "かしこまり", "ございま", "はい", "ええ"
        ];

        public static bool HasPoliteMarker(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return false;
            foreach (var marker in PoliteMarkers)
            {
                if (text.Contains(marker, StringComparison.Ordinal))
                {
                    return true;
                }
            }
            return false;
        }

        private static string GetDekiruNihongoReferenceForEvent(string eventCode) => eventCode switch
        {
            "EVT-01" => @"- Tham chiếu giáo trình 『できる日本語』:
  + 初級 (Sho - N5): Bài 1 ST1 (Nói thông tin cá nhân cơ bản và mục đích đến quầy).
  + 初中級 (Shochuu - N4): Bài 1 ST1 (Tự giới thiệu trang trọng kèm thông tin đặt chỗ).
  + 中級 (Chuu - N3): Bài 4 ST1/ST2 (Xác nhận chi tiết dịch vụ đã đặt trước và chủ động đề cập yêu cầu đặc biệt).
- Tiêu chí phân bậc câu nói của học viên tại EVT-01 (chấp nhận mọi tên hợp lệ mà người học xưng, không ràng buộc tên cố định):
  + Mức N5: Xác nhận check-in và nêu tên bằng câu đơn ngắn (VD: 「チェックインをお願いします。[Tên]です」).
  + Mức N4: Nêu tên kèm chi tiết kỳ lưu trú (3 đêm) hoặc dùng khiêm nhường ngữ cơ bản (VD: 「今日から3泊予約した[Tên]と申します。チェックインをお願いします」).
  + Mức N3: Xác nhận đầy đủ thông tin đặt phòng kèm chủ động nhắc lại yêu cầu phòng yên tĩnh hoặc rào đón tự nhiên (VD: 「本日3泊で予約している[Tên]と申します。予約時に静かな部屋をお願いしたんですが、確認していただけますか」).",

            "EVT-02" => @"- Tham chiếu giáo trình 『できる日本語』:
  + 初級 (Sho - N5): Bài 2 ST1 (Hỏi thông tin cơ bản tại quầy).
  + 初中級 (Shochuu - N4): Bài 4 ST1 & Bài 5 ST2 (Trình bày lý do bất tiện và nhờ nhân viên hỗ trợ đổi phương án).
  + 中級 (Chuu - N3): Bài 2 ST4 & Bài 4 ST2 (Giải thích lịch sự sự khác biệt so với kỳ vọng/yêu cầu ban đầu và thương lượng đổi phòng tinh tế).
- Tiêu chí phân bậc câu nói của học viên tại EVT-02:
  + Mức N5: Đồng ý ngắn gọn hoặc hỏi câu đơn xem có phòng khác không (VD: 「大丈夫です」 / 「ほかの部屋はありますか？」).
  + Mức N4: Nêu lý do muốn phòng yên tĩnh (〜ので / 〜から) và nhờ lễ tân đổi phòng (VD: 「静かな部屋がいいので、他の部屋に変えてもらえませんか？」).
  + Mức N3: Trình bày lịch sự hoàn cảnh/mong muốn nghỉ ngơi hoặc nhắc lại yêu cầu lúc đặt (〜はずなんですが / 〜たいんですが / 〜ため) và đề nghị kiểm tra/đổi phòng xa thang máy bằng kính ngữ/cấu trúc trang trọng (VD: 「予約した時に静かな部屋をお願いしたはずなんですが、エレベーターから離れた部屋に変えていただくことは可能でしょうか」).",

            "EVT-03" => @"- Tham chiếu giáo trình 『できる日本語』:
  + 初級 (Sho - N5): Bài 2 ST2 (Hỏi giá tiền và chọn phương án đơn giản).
  + 初中級 (Shochuu - N4): Bài 2 ST1/ST2 (So sánh điều kiện 2 phương án và đưa ra quyết định kèm lý do).
  + 中級 (Chuu - N3): Bài 8 ST1 & Bài 14 ST2 (Đánh giá chi phí - lợi ích, nêu điều kiện ngân sách/lịch trình và thương lượng/chốt phương án lịch thiệp).
- Tiêu chí phân bậc câu nói của học viên tại EVT-03:
  + Mức N5: Hỏi giá đơn giản hoặc đưa ra lựa chọn câu đơn (VD: 「いくらですか？」 / 「デラックスをお願いします」 / 「元の部屋にします」).
  + Mức N4: Xác nhận phụ phí 3 đêm và nêu quyết định kèm lý do ngắn (VD: 「3泊で6,000円ですね。ちょっと高いので元の部屋でいいです」 / 「静かな方がいいのでデラックスにします」).
  + Mức N3: Cân nhắc điều kiện ngân sách hoặc lịch trình cá nhân bằng câu phức (〜となると / 予算を超えてしまうのですが / 予定があるため), đặt câu hỏi/điều kiện giả định (〜のであれば / 〜でしょうか) và chốt phương án lịch sự (VD: 「3泊で6,000円の追加料金がかかるとなると、少し予算を超えてしまうのですが、翌朝早くから予定があるため、静かな部屋で休みたいと思っています。スタンダードルームに空きがないのであれば、デラックスルームに変更していただけますでしょうか」).",

            "EVT-04" => @"- Tham chiếu giáo trình 『できる日本語』:
  + 初級 (Sho - N5): Bài 3 ST1 (Hỏi giờ giấc, giá tiền và đăng ký/từ chối dịch vụ).
  + 初中級 (Shochuu - N4): Bài 3 ST1 (Hỏi chi tiết dịch vụ kèm trình bày kế hoạch cá nhân).
  + 中級 (Chuu - N3): Bài 4 ST1 (Đặt câu hỏi điều kiện linh hoạt hoặc kết hợp giải thích lịch trình với việc tìm hiểu chi tiết thực đơn trước khi cân nhắc).
- Tiêu chí phân bậc câu nói của học viên tại EVT-04:
  + Mức N5: Hỏi giờ ăn sáng, giá tiền hoặc đăng ký/từ chối đơn giản (VD: 「朝ごはんは何時からですか？」 / 「お願いします」 / 「けっこうです」).
  + Mức N4: Hỏi thông tin bữa sáng và quyết định kèm lý do/kế hoạch cá nhân (VD: 「明日は早く出かけるつもりなので、朝食は結構です」 / 「朝ごはんもつけてもらえますか」).
  + Mức N3: Trình bày lịch trình kết hợp đặt điều kiện tìm hiểu thêm nội dung/thực đơn hoặc hỏi phương án đăng ký linh hoạt (VD: 「翌朝は早く出発する予定なので今回は利用しないことにします。ただ、ビュッフェには興味がありますので、もし朝食の内容やメニューについて詳しく教えていただけるのであれば、検討してみたいと思います」 / 「3泊のうち1日だけ朝食をつけることはできますか」).",

            "EVT-05" => @"- Tham chiếu giáo trình 『できる日本語』:
  + 初級 (Sho - N5): Bài 1–2 (Xác nhận ngắn và cảm ơn khi hoàn tất thủ tục).
  + 初中級 (Shochuu - N4): Bài 5 (Xác nhận lại thông tin tổng kết và cảm ơn lịch sự).
  + 中級 (Chuu - N3): Bài 4 (Xác nhận tổng kết phương án và đáp lễ trang trọng chuẩn mực khi kết thúc giao dịch).
- Tiêu chí phân bậc câu nói của học viên tại EVT-05:
  + Mức N5: Xác nhận và cảm ơn cơ bản (VD: 「はい、わかりました。ありがとうございます」).
  + Mức N4: Xác nhận lại chi tiết/tổng tiền và cảm ơn lịch sự (VD: 「はい、確認しました。いろいろありがとうございます」).
  + Mức N3: Xác nhận tổng kết rõ ràng kèm lời cảm ơn và chào kết thúc trang trọng tự nhiên (VD: 「丁寧にご対応いただきありがとうございます。3日間よろしくお願いいたします」).",

            _ => "- Đối chiếu năng lực thực tế câu nói của học viên theo khung 『できる日本語』: 初級 (N5 - câu đơn cơ bản), 初中級 (N4 - câu ghép nêu lý do/nhờ vả), 中級 (N3 - câu phức đa mệnh đề, điều kiện giả định, kính ngữ và thương lượng tinh tế)."
        };

        private static string GetConditionalDirectivesForEvent(PlacementAssessmentState state, string effectiveReplyBand) => state.CurrentEvent switch
        {
            "EVT-01" => effectiveReplyBand switch
            {
                "N5" => @"Sự kiện EVT-01 (Greeting & Reservation Confirmation — Phản hồi mức N5 NGẮN GỌN):
- Nhánh 1 (ConfirmReservation) & Nhánh 2 (ConfirmReservationWithQuietRequest): CHỈ CHỌN KHI khách đã nêu tên (chấp nhận MỌI tên hợp lệ, không ràng buộc 'Tanaka') hoặc xác nhận check-in. Trả lời NGẮN GỌN mức N5 (<= 75 ký tự, 2 câu đơn ngắn): ghi nhận tên khách + báo Phòng 512 cạnh thang máy hơi ồn + hỏi có ổn không.
  + Mẫu tham chiếu: 「[Tên]さんですね、ありがとうございます。512号室はエレベーターのとなりで、少しうるさいです。だいじょうぶですか？」
  + CẤM 「本日は」「確認いたしました」「静かなお部屋をご希望とのことですが」「エレベーターのすぐ隣のため…」「場合もございます」.
  + **TUYỆT ĐỐI CHƯA nhắc tới Phòng Deluxe 801 hay phụ phí và CHƯA trao chìa khóa** (chuyển sang EVT-02).
- Nhánh 3 (GreetingOnlyOrIncomplete): Khách MỚI CHỈ chào hỏi ngắn (như おはよう, こんにちは) mà CHƯA nêu tên hoặc thông tin đặt phòng -> Lễ tân chào ngắn gọn và hỏi tên khách (BẮT BUỘC đặt taskAchievement = Partial_IncompleteInfo, duy trì ở EVT-01).
- Nhánh 4 (OffTopic): Khách nói nội dung không liên quan -> Lễ tân hỏi lại ngắn gọn xem có phải khách đến nhận phòng không.",
                "N4" => @"Sự kiện EVT-01 (Greeting & Reservation Confirmation — Phản hồi mức N4 GỌN RÕ):
- Nhánh 1 (ConfirmReservation) & Nhánh 2 (ConfirmReservationWithQuietRequest): CHỈ CHỌN KHI khách đã nêu tên (chấp nhận MỌI tên hợp lệ, không ràng buộc 'Tanaka') hoặc xác nhận check-in. Trả lời gọn 2 câu (<= 95 ký tự): xác nhận đặt phòng 3 đêm + báo Phòng 512 cạnh thang máy có thể hơi ồn + hỏi ý kiến khách.
  + Mẫu tham chiếu: 「[Tên]様ですね。3泊のご予約を確認しました。512号室はエレベーターの隣で少しうるさいですが、よろしいでしょうか？」
  + CẤM 「本日は」「確認いたしました」「静かなお部屋をご希望とのことですが」.
  + **TUYỆT ĐỐI CHƯA nhắc tới Phòng Deluxe 801 hay phụ phí và CHƯA trao chìa khóa** (chuyển sang EVT-02).
- Nhánh 3 (GreetingOnlyOrIncomplete): Khách MỚI CHỈ chào hỏi ngắn (như おはよう, こんにちは) mà CHƯA nêu tên hoặc thông tin đặt phòng -> Lễ tân chào đáp lễ lịch sự và hỏi xin tên người đặt phòng (BẮT BUỘC đặt taskAchievement = Partial_IncompleteInfo, duy trì ở EVT-01).
- Nhánh 4 (OffTopic): Khách nói nội dung không liên quan -> Lễ tân lịch sự hỏi lại xem có phải khách đến nhận phòng không.",
                _ => @"Sự kiện EVT-01 (Greeting & Reservation Confirmation):
- Nhánh 1 (ConfirmReservation): CHỈ CHỌN KHI khách đã nêu tên (chấp nhận MỌI tên hợp lệ: tên Việt, Katakana, tên Nhật hay bất kỳ tên nào — TUYỆT ĐỐI KHÔNG bắt buộc phải là Tanaka) hoặc xác nhận đặt phòng check-in -> Lễ tân cảm ơn, gọi đúng tên khách vừa xưng kèm 「様」 (nếu có), xác nhận đặt phòng Standard 3 đêm (có lưu ý khách muốn phòng yên tĩnh), thông báo rõ Phòng 512 nằm ngay cạnh thang máy nên có thể hơi ồn, rồi hỏi ý kiến khách xem phòng 512 này có ổn không hay muốn tìm phòng khác (2–3 câu gãy gọn, <= 125 ký tự). **TUYỆT ĐỐI CHƯA nhắc tới Phòng Deluxe 801 hay phụ phí và CHƯA trao chìa khóa** (chuyển sang EVT-02).
- Nhánh 2 (ConfirmReservationWithQuietRequest): Khách nêu tên kèm chủ động nhắc lại yêu cầu phòng yên tĩnh -> Lễ tân xin lỗi, gọi đúng tên khách kèm 「様」 và báo rõ Phòng 512 cạnh thang máy chưa yên tĩnh như yêu cầu đã đặt, hỏi ý kiến khách xem có ổn không hay muốn tìm phòng khác. **TUYỆT ĐỐI CHƯA đề xuất Phòng Deluxe 801 hay phụ phí ở bước này và CHƯA trao chìa khóa** (chuyển sang EVT-02).
- Nhánh 3 (GreetingOnlyOrIncomplete): Khách MỚI CHỈ chào hỏi ngắn (như おはよう, こんにちは) mà CHƯA nêu tên hoặc thông tin đặt phòng -> Lễ tân chào đáp lễ lịch sự và hỏi xin tên người đặt phòng (BẮT BUỘC đặt taskAchievement = Partial_IncompleteInfo, duy trì ở EVT-01).
- Nhánh 4 (OffTopic): Khách nói nội dung không liên quan -> Lễ tân lịch sự hỏi lại xem có phải khách đến nhận phòng không."
            },

            "EVT-02" => @"Sự kiện EVT-02 (Room Assignment Problem - Room 512 near elevator):
- Nhánh 1 (RequestRoomChange): Khách không hài lòng với phòng 512 ồn ào, đề nghị đổi phòng, hỏi xem có phòng nào khác không (như ほかの部屋はありますか, 別の部屋), hoặc hỏi có điều kiện về phòng Deluxe/Twin (VD: 'nếu phụ phí không quá cao thì đổi sang Deluxe 801 được không?') -> Lễ tân kiểm tra hệ thống, báo các phòng Standard khác và Twin đều đã kín (満室), đồng thời giới thiệu Phòng Deluxe (デラックスルームの801号室, tầng 8 xa thang máy) có phụ phí +2,000 Yên/đêm (tổng 6,000 Yên cho 3 đêm) và **hỏi khách có đồng ý nâng hạng với mức phụ phí này không**. **TUYỆT ĐỐI CHƯA tự chốt đổi phòng, CHƯA hỏi bữa sáng, CHƯA trao chìa khóa (鍵/ルームキー) và CHƯA chào chúc nghỉ ngơi** (chuyển sang EVT-03).
- Nhánh 2 (AcceptAssignedRoom): Khách đồng ý ở phòng 512 -> Lễ tân cảm ơn, xác nhận giữ Phòng Standard 512 (スタンダードルームの512号室) (**CHƯA trao chìa khóa**) và hỏi khách có muốn đăng ký thêm bữa sáng (1,500 Yên/ngày) không (chuyển sang EVT-04).
- Nhánh 3 (AskRoomInfo): Khách CHỈ hỏi thông tin về chính phòng 512 (tầng mấy, diện tích, độ ồn) hoặc bày tỏ băn khoăn chung mà CHƯA hỏi đổi phòng khác -> Lễ tân giải thích phòng 18m2 tầng 5 có cửa cách âm, nhưng giờ cao điểm có thể nghe tiếng thang máy; sau đó hỏi khách có chấp nhận phòng 512 này không hay muốn tìm phòng khác (duy trì ở EVT-02).
- Nhánh 4 (OffTopic): Nhắc khéo khách về việc xác nhận phòng 512.",

            "EVT-03" => @"Sự kiện EVT-03 (Alternative Room Availability - Deluxe Room Offer):
- Nhánh 1 (AcceptDeluxeUpgrade): Khách đồng ý nâng lên Deluxe +2,000 Yên/đêm -> Lễ tân cảm ơn, xác nhận đổi sang **Phòng Deluxe số 801 (デラックスルームの801号室, tầng 8 yên tĩnh, phụ phí 6,000 Yên/3 đêm)** (BẮT BUỘC nêu rõ cả chữ デラックスルーム và số phòng 801号室, CHƯA trao chìa khóa), đồng thời hỏi khách có muốn dùng thêm bữa sáng buffet (1,500 Yên/người) không (chuyển sang EVT-04).
- Nhánh 2 (KeepOriginalStandardRoom): Khách chọn giữ phòng cũ 512 -> Lễ tân xác nhận giữ **Phòng Standard số 512 (スタンダードルームの512号室)** (CHƯA trao chìa khóa), đồng thời hỏi khách có muốn đăng ký thêm bữa sáng (1,500 Yên/người) không (chuyển sang EVT-04).
- Nhánh 3 (AskUpgradeDetails): Khách hỏi chi tiết giá (tổng 3 đêm là 6,000 Yên), hỏi diện tích/tiện ích phòng Deluxe, hoặc hỏi xem có thể quay lại giữ phòng Standard cũ được không -> Lễ tân giải thích rõ ràng, trung thực và lịch sự (ví dụ: 3 đêm Phòng Deluxe 801 phụ phí 6,000 Yên; nếu giữ Phòng Standard 512 thì không mất phí; Twin đã kín). ĐẶC BIỆT: Sau khi giải đáp thông tin, Lễ tân CHỦ ĐỘNG TÓM TẮT 2 phương án và lịch sự hỏi khách muốn chọn phương án nào (nâng hạng Deluxe hay giữ phòng Standard 512 ban đầu). Duy trì ở EVT-03 cho đến khi khách đưa ra quyết định.
- Nhánh 4 (OffTopic): Lễ tân mời khách chọn giữa nâng hạng Deluxe hoặc giữ phòng cũ.",

            "EVT-04" => @"Sự kiện EVT-04 (Additional Service Inquiry - Breakfast):
- Nhánh 1 (AddBreakfast hoặc DeclineBreakfast): Khách đăng ký hoặc từ chối bữa sáng -> Lễ tân ghi nhận quyết định bữa sáng, xác nhận tóm tắt lại đúng phòng đã chốt (nếu là Deluxe thì BẮT BUỘC ghi rõ 「デラックスルームの801号室」, nếu giữ phòng cũ thì ghi rõ 「スタンダードルームの512号室」), **TUYỆT ĐỐI CHƯA trao chìa khóa (ルームキー/鍵) và CHƯA chào kết thúc**, đồng thời **hỏi thêm câu đệm lịch sự xem quý khách còn yêu cầu hay câu hỏi nào khác nữa không** (VD: 他にご質問やご要望はございますか？) (chuyển sang EVT-05).
- Nhánh 2 (AskBreakfastInfo): Khách hỏi giờ hoặc thông tin bữa sáng -> Lễ tân giải thích phục vụ từ 7:00 đến 10:00 tại nhà hàng tầng 1, giá 1,500 Yên/người buffet món Nhật và Tây; sau đó hỏi khách có muốn đăng ký dùng bữa sáng không (duy trì ở EVT-04 cho đến khi khách quyết định).",

            "EVT-05" => @"Sự kiện EVT-05 (Solution Confirmation & Natural Hand-off):
- Nhánh 1 (ConfirmAndThank): Khách xác nhận không còn yêu cầu gì thêm, nói cảm ơn hoặc chào kết thúc (VD: いいえ大丈夫です, 特にありません, ありがとうございます, よろしくお願いします) -> Lúc này Lễ tân **CHÍNH THỨC trao chìa khóa phòng (nêu rõ đúng loại phòng & số phòng đã chốt: 「デラックスルームの801号室の鍵でございます」 hoặc 「スタンダードルームの512号室の鍵でございます」)** và chúc quý khách có một kỳ nghỉ 3 ngày vui vẻ, thoải mái tại Khách sạn Sakura.", 

            _ => "Duy trì đối thoại lịch sự theo bối cảnh lễ tân khách sạn."
        };

        /// <summary>
        /// Tính điểm tổng hợp trung bình có trọng số cho một lượt nói theo đúng tỷ trọng Rubric
        /// (35% Task + 25% Grammar + 20% Vocabulary + 20% Pragmatics).
        /// </summary>
        public static int ComputeTurnOverallScore(int taskScore, int grammarScore, int vocabScore, int pragmaticsScore)
        {
            return (int)Math.Round(
                (0.35 * taskScore) +
                (0.25 * grammarScore) +
                (0.20 * vocabScore) +
                (0.20 * pragmaticsScore));
        }

        /// <summary>
        /// Tổng kết điểm 4 chiều Rubric, mức độ tin cậy và xếp hạng trình độ ban đầu (BR-PT-11..24).
        /// </summary>
        public PlacementTestCompleteResponseDto ComputeFinalResult(int sessionId, PlacementAssessmentState state)
        {
            var validTurns = state.TurnEvidences.Where(t => t.InputClassification == "Valid").ToList();

            // Nếu dừng do spam, off-topic quá mức hoặc có dưới 2 lượt bằng chứng hợp lệ
            if (state.TerminationReason is "AbuseOrSpamLimit" or "OffTopicLimit" || validTurns.Count < 2)
            {
                return new PlacementTestCompleteResponseDto
                {
                    SessionId = sessionId,
                    PlacementTestStatus = "InsufficientEvidence",
                    InitialEstimatedLevel = "Chưa xác định",
                    InitialConfidenceTier = "Low",
                    OverallScore = 0,
                    TaskFulfillmentScore = 0,
                    GrammarAccuracyScore = 0,
                    VocabularyRangeScore = 0,
                    PragmaticsScore = 0,
                    SpeechDeliveryReference = null,
                    EventSummaries = state.EventSummaries,
                    SummaryFeedback = "Hệ thống chưa thu thập đủ bằng chứng hội thoại hợp lệ để đưa ra kết luận xếp lớp chính xác. Bạn có thể thực hiện lại bài đánh giá khi sẵn sàng.",
                    CompletedAtUtc = DateTime.UtcNow
                };
            }

            // 1. Tính Confidence Score & Confidence Tier
            int fulfilledEventsCount = state.EventSummaries.Count(e => e.OutcomeStatus.StartsWith("Fulfilled"));
            double cQuantity = Math.Min(1.0, validTurns.Count / 4.0);
            double cCoverage = Math.Min(1.0, fulfilledEventsCount / 3.0);

            // Tính độ nhất quán giữa các lượt
            var bands = validTurns.Select(t => t.DemonstratedBand).Where(b => b is "N5" or "N4" or "N3").ToList();
            double cConsistency = 0.8;
            if (bands.Count >= 2)
            {
                var distinct = bands.Distinct().Count();
                cConsistency = distinct == 1 ? 1.0 : (distinct == 2 ? 0.8 : 0.5);
            }

            // Mức độ tin cậy của dữ liệu đánh giá: Tỷ lệ lượt hợp lệ / tổng lượt hội thoại
            double cDataReliability = state.TurnEvidences.Count > 0 ? (double)validTurns.Count / state.TurnEvidences.Count : 1.0;

            double confidenceScore = (0.35 * cQuantity) + (0.35 * cCoverage) + (0.20 * cConsistency) + (0.10 * cDataReliability);

            string confidenceTier = "Medium";
            if (confidenceScore >= 0.75 && validTurns.Count >= 4 && fulfilledEventsCount >= 3)
            {
                confidenceTier = "High";
            }
            else if (confidenceScore < 0.50 || validTurns.Count < 3)
            {
                confidenceTier = "Low";
            }

            // 2. Xác định Bậc mục tiêu sơ bộ theo Đa số Sự kiện (Majority across completed events)
            // và tính Điểm Trung bình Quy chiếu về đúng Mặt bằng Trình độ đó (Cross-Band Re-anchoring + Turn Role Weighting)
            int n3Count = state.EventSummaries.Count(e => e.HighestDemonstratedBand == "N3");
            int n4Count = state.EventSummaries.Count(e => e.HighestDemonstratedBand == "N4");
            int n4OrAboveCount = n3Count + n4Count;
            int requiredMajorityEvents = fulfilledEventsCount >= 4 ? 3 : 2;

            // Nếu EventSummaries chưa kịp ghi nhận đủ (VD: bài test mô phỏng ngắn), suy luận bổ sung từ các lượt nói hợp lệ
            if (state.EventSummaries.Count == 0 && bands.Count > 0)
            {
                n3Count = bands.Count(b => b == "N3");
                n4Count = bands.Count(b => b == "N4");
                n4OrAboveCount = n3Count + n4Count;
            }

            string anchorBand;
            int avgTask;
            int avgGrammar;
            int avgVocab;
            int avgPragmatics;
            int overallScore;

            if (n3Count >= 2 && n4OrAboveCount >= requiredMajorityEvents)
            {
                var n3Anchored = ComputeAnchoredRubricAverages(validTurns, "N3");
                if (n3Anchored.OverallScore >= 75)
                {
                    anchorBand = "N3";
                    (avgTask, avgGrammar, avgVocab, avgPragmatics, overallScore) = n3Anchored;
                }
                else
                {
                    anchorBand = "N4";
                    (avgTask, avgGrammar, avgVocab, avgPragmatics, overallScore) = ComputeAnchoredRubricAverages(validTurns, "N4");
                }
            }
            else if (n4OrAboveCount >= requiredMajorityEvents)
            {
                var n4Anchored = ComputeAnchoredRubricAverages(validTurns, "N4");
                if (n4Anchored.OverallScore >= 65)
                {
                    anchorBand = "N4";
                    (avgTask, avgGrammar, avgVocab, avgPragmatics, overallScore) = n4Anchored;
                }
                else
                {
                    anchorBand = "N5";
                    (avgTask, avgGrammar, avgVocab, avgPragmatics, overallScore) = ComputeAnchoredRubricAverages(validTurns, "N5");
                }
            }
            else
            {
                anchorBand = "N5";
                (avgTask, avgGrammar, avgVocab, avgPragmatics, overallScore) = ComputeAnchoredRubricAverages(validTurns, "N5");
            }

            string estimatedLevel = confidenceTier == "Low"
                ? (anchorBand is "N3" or "N4" ? "N4-N3" : "N5-N4")
                : anchorBand;

            // 2b. Điều chỉnh điểm một chiều theo độ tin cậy (Bảng B: neo tại 60, chỉ co phần vượt trên 60 theo tỷ lệ 100% / 70% / 40%)
            if (!string.Equals(confidenceTier, "High", StringComparison.OrdinalIgnoreCase))
            {
                avgTask = ApplyConfidenceDamping(avgTask, confidenceTier);
                avgGrammar = ApplyConfidenceDamping(avgGrammar, confidenceTier);
                avgVocab = ApplyConfidenceDamping(avgVocab, confidenceTier);
                avgPragmatics = ApplyConfidenceDamping(avgPragmatics, confidenceTier);
                overallScore = ComputeTurnOverallScore(avgTask, avgGrammar, avgVocab, avgPragmatics);
            }

            // 3. Lấy SpeechDelivery tham khảo từ lượt mới nhất có âm thanh (nếu có)
            var speechRef = validTurns.Select(t => t.SpeechDeliveryReference).LastOrDefault(s => s != null);

            var feedbackSummary = $"Kết quả xếp lớp tương đương trình độ {estimatedLevel} với độ tin cậy {confidenceTier}. " +
                $"Điểm độ thuần thục tại trình độ {anchorBand} đạt {overallScore}/100. Người học đã hoàn thành {fulfilledEventsCount} tình huống giao tiếp.";
            if (string.Equals(confidenceTier, "Medium", StringComparison.OrdinalIgnoreCase))
            {
                feedbackSummary += $" Do bài đánh giá mới ghi nhận {validTurns.Count} lượt hợp lệ và {fulfilledEventsCount} tình huống (độ tin cậy Trung bình), điểm tổng kết đã được điều chỉnh thận trọng theo độ tin cậy.";
            }
            else if (string.Equals(confidenceTier, "Low", StringComparison.OrdinalIgnoreCase))
            {
                feedbackSummary += $" Do bài đánh giá kết thúc sớm với {validTurns.Count} lượt hợp lệ (độ tin cậy Thấp), điểm tổng kết đã được điều chỉnh thận trọng về mức an toàn và chưa đủ cơ sở để khởi tạo hồ sơ năng lực thích ứng.";
            }

            return new PlacementTestCompleteResponseDto
            {
                SessionId = sessionId,
                PlacementTestStatus = "Completed",
                InitialEstimatedLevel = estimatedLevel,
                InitialConfidenceTier = confidenceTier,
                OverallScore = overallScore,
                TaskFulfillmentScore = avgTask,
                GrammarAccuracyScore = avgGrammar,
                VocabularyRangeScore = avgVocab,
                PragmaticsScore = avgPragmatics,
                SpeechDeliveryReference = speechRef,
                EventSummaries = state.EventSummaries,
                SummaryFeedback = feedbackSummary,
                CompletedAtUtc = DateTime.UtcNow
            };
        }

        /// <summary>
        /// Co điểm một chiều theo độ tin cậy (Bảng B: mốc neo 60, trọng số High = 100%, Medium = 70%, Low = 40%).
        /// Chỉ co phần điểm vượt lên trên 60; nếu điểm gốc &lt;= 60 thì giữ nguyên để không bao giờ tăng điểm ảo.
        /// </summary>
        internal static int ApplyConfidenceDamping(int rawScore, string confidenceTier)
        {
            const int anchor = 60;
            if (rawScore <= anchor)
            {
                return rawScore;
            }

            double weight = confidenceTier switch
            {
                "High" => 1.0,
                "Medium" => 0.70,
                "Low" => 0.40,
                _ => 0.70
            };

            if (weight >= 1.0)
            {
                return rawScore;
            }

            return (int)Math.Round(anchor + ((rawScore - anchor) * weight), MidpointRounding.AwayFromZero);
        }

        /// <summary>
        /// Quy chiếu điểm 0–100 của từng lượt nói (vốn được chấm theo chuẩn nội bậc của lượt đó)
        /// về mặt bằng chung của Trình độ Đích (targetBand: N5 | N4 | N3) kết hợp trọng số vai trò lượt nói.
        /// </summary>
        public static (int AvgTask, int AvgGrammar, int AvgVocab, int AvgPragmatics, int OverallScore) ComputeAnchoredRubricAverages(
            IReadOnlyList<PlacementTurnEvidence> validTurns,
            string targetBand)
        {
            if (validTurns == null || validTurns.Count == 0)
            {
                return (0, 0, 0, 0, 0);
            }

            int targetRank = GetBandRank(targetBand);
            if (targetRank == 0) targetRank = 1;

            // Xác định bậc cao nhất đạt được ở mỗi sự kiện để nhận diện các lượt chốt ngắn phụ trợ trong cùng sự kiện
            var highestRankPerEvent = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            foreach (var t in validTurns)
            {
                if (string.IsNullOrWhiteSpace(t.EventCode)) continue;
                int r = GetBandRank(t.DemonstratedBand);
                if (!highestRankPerEvent.TryGetValue(t.EventCode, out int cur) || r > cur)
                {
                    highestRankPerEvent[t.EventCode] = r;
                }
            }

            double sumWeights = 0;
            double weightedTask = 0;
            double weightedGrammar = 0;
            double weightedVocab = 0;
            double weightedPragmatics = 0;

            foreach (var turn in validTurns)
            {
                int turnRank = GetBandRank(turn.DemonstratedBand);
                if (turnRank == 0) turnRank = targetRank;

                int delta = turnRank - targetRank;
                bool isAuxiliary = IsAuxiliaryOrShortFollowUpTurn(turn, turnRank, highestRankPerEvent);

                double alpha;
                double weight;

                if (delta >= 2)
                {
                    // Lượt nói vượt 2 bậc so với trình độ chung (VD: xếp N5 nhưng có lượt đạt N3)
                    alpha = 1.20;
                    weight = 1.35;
                }
                else if (delta == 1)
                {
                    // Lượt nói vượt 1 bậc so với trình độ chung (VD: xếp N4 có lượt N3, hoặc xếp N5 có lượt N4)
                    alpha = 1.12;
                    weight = 1.25;
                }
                else if (delta == 0)
                {
                    // Lượt nói khớp đúng trình độ xếp lớp
                    alpha = 1.00;
                    weight = isAuxiliary ? 0.45 : 1.00;
                }
                else if (delta == -1)
                {
                    // Lượt nói thấp hơn 1 bậc so với trình độ chung (VD: xếp N4 nhưng có câu đơn N5)
                    if (isAuxiliary)
                    {
                        alpha = 0.96;
                        weight = 0.35;
                    }
                    else
                    {
                        alpha = 0.85;
                        weight = 0.65;
                    }
                }
                else
                {
                    // Lượt nói thấp hơn 2 bậc so với trình độ chung (VD: xếp N3 nhưng có câu đơn N5)
                    if (isAuxiliary)
                    {
                        alpha = 0.94;
                        weight = 0.30;
                    }
                    else
                    {
                        alpha = 0.75;
                        weight = 0.50;
                    }
                }

                double anchoredTask = Math.Clamp(turn.TaskFulfillmentScore * alpha, 40.0, 98.0);
                double anchoredGrammar = Math.Clamp(turn.GrammarAccuracyScore * alpha, 40.0, 98.0);
                double anchoredVocab = Math.Clamp(turn.VocabularyRangeScore * alpha, 40.0, 98.0);
                double anchoredPragmatics = Math.Clamp(turn.PragmaticsScore * alpha, 40.0, 98.0);

                weightedTask += weight * anchoredTask;
                weightedGrammar += weight * anchoredGrammar;
                weightedVocab += weight * anchoredVocab;
                weightedPragmatics += weight * anchoredPragmatics;
                sumWeights += weight;
            }

            if (sumWeights <= 0)
            {
                return (0, 0, 0, 0, 0);
            }

            int avgTask = (int)Math.Round(weightedTask / sumWeights);
            int avgGrammar = (int)Math.Round(weightedGrammar / sumWeights);
            int avgVocab = (int)Math.Round(weightedVocab / sumWeights);
            int avgPragmatics = (int)Math.Round(weightedPragmatics / sumWeights);
            int overall = ComputeTurnOverallScore(avgTask, avgGrammar, avgVocab, avgPragmatics);

            return (avgTask, avgGrammar, avgVocab, avgPragmatics, overall);
        }

        private static bool IsAuxiliaryOrShortFollowUpTurn(
            PlacementTurnEvidence turn,
            int turnRank,
            IReadOnlyDictionary<string, int> highestRankPerEvent)
        {
            // 1. Lượt kết thúc thủ tục/cảm ơn tại EVT-05
            if (string.Equals(turn.EventCode, "EVT-05", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            // 2. Lượt chỉ mới chào hỏi mở đầu hoặc chiến lược xin nhắc lại/nói chậm lại
            var intent = turn.DetectedIntent ?? string.Empty;
            if (intent.Contains("GreetingOnly", StringComparison.OrdinalIgnoreCase) ||
                intent.Contains("Simplif", StringComparison.OrdinalIgnoreCase) ||
                intent.Contains("Clarif", StringComparison.OrdinalIgnoreCase) ||
                intent.Contains("Repeat", StringComparison.OrdinalIgnoreCase) ||
                intent.Contains("Repetition", StringComparison.OrdinalIgnoreCase) ||
                intent.Equals("CommunicationDifficulty", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            // 3. Trong cùng 1 sự kiện (VD: EVT-03 hoặc EVT-04), người học đã thể hiện bậc cao hơn ở lượt hỏi/thương lượng trước đó,
            // và lượt hiện tại chỉ là câu chốt xác nhận ngắn gọn (VD: "はい、それにします")
            if (!string.IsNullOrWhiteSpace(turn.EventCode) &&
                highestRankPerEvent.TryGetValue(turn.EventCode, out int maxEventRank) &&
                maxEventRank > turnRank)
            {
                return true;
            }

            return false;
        }
    }

    public sealed class EngineTurnOutcome
    {
        public string AiReplyJapanese { get; set; } = string.Empty;
        public string AiReplyVietnamese { get; set; } = string.Empty;
        public string? AiReplyFuriganaHtml { get; set; }
        public string UserVietnameseMeaning { get; set; } = string.Empty;
        public string? UserFuriganaHtml { get; set; }
        public string InputClassification { get; set; } = "Valid";
        public string DetectedIntent { get; set; } = string.Empty;
        public string DemonstratedBand { get; set; } = "Unobserved";
        public bool IsStrikeWarning { get; set; }
        public string? StrikeWarningMessage { get; set; }
        public bool IsConcluded { get; set; }
        public string TerminationReason { get; set; } = "None";
        public int TaskFulfillmentScore { get; set; }
        public int GrammarAccuracyScore { get; set; }
        public int VocabularyRangeScore { get; set; }
        public int PragmaticsScore { get; set; }
        public int OverallTurnScore { get; set; }
        public string EvidenceNote { get; set; } = string.Empty;
    }
}