using System;
using System.Collections.Generic;

namespace JCAP.DTOs.Roleplay
{
    /// <summary>
    /// DTO bề mặt hồ sơ năng lực và phản xạ giao tiếp ngầm (TikTok-style Linguistic Intelligence Radar)
    /// </summary>
    public class LearnerIntelligenceProfileDto
    {
        public string UserId { get; set; } = string.Empty;

        /// <summary>
        /// Ước lượng năng lực ngôn ngữ theo thuyết IRT (-3.0 đến +3.0)
        /// </summary>
        public double ThetaEstimate { get; set; }

        /// <summary>
        /// Chỉ số phản xạ khởi lời (0-100). NULL nếu chưa đo.
        /// </summary>
        public double? SpeakingReflexIndex { get; set; }

        /// <summary>
        /// Điểm văn phong &amp; ngữ dụng / thể lịch sự (0-100). NULL nếu chưa đo.
        /// </summary>
        public double? KeigoCommandScore { get; set; }

        /// <summary>
        /// Điểm ngữ pháp &amp; trợ từ (0-100%). NULL nếu chưa đo.
        /// </summary>
        public double? ParticleAccuracyRate { get; set; }

        /// <summary>
        /// Điểm vốn từ vựng (0-100). NULL nếu chưa đo.
        /// </summary>
        public double? VocabularyScore { get; set; }

        /// <summary>
        /// Độ rõ phát âm từ Faster-Whisper (40-100). NULL nếu chưa có lượt nói micro.
        /// </summary>
        public double? PronunciationClarityScore { get; set; }

        /// <summary>
        /// Tốc độ phát âm trung bình (Mora/giây, chỉ số phụ tham khảo). NULL nếu chưa nói micro.
        /// </summary>
        public double? AverageMoraRate { get; set; }

        /// <summary>
        /// Tỉ lệ phụ thuộc gợi ý (0-100%). Tự chủ = 100 - HintDependencyRate. NULL nếu chưa đo.
        /// </summary>
        public double? HintDependencyRate { get; set; }

        /// <summary>
        /// Chỉ số thành thạo giao tiếp (0-100)
        /// </summary>
        public double CommunicativeProficiencyIndex { get; set; }

        /// <summary>
        /// Tổng số phiên hội thoại đã hoàn thành
        /// </summary>
        public int TotalSessionsCompleted { get; set; }

        /// <summary>
        /// Tổng số lượt nói đã thực hiện
        /// </summary>
        public int TotalPracticeTurns { get; set; }

        /// <summary>
        /// Tổng số lượt thực sự thu âm giọng nói qua micro (không tính gõ phím)
        /// </summary>
        public int VoicePracticeTurns { get; set; }

        /// <summary>
        /// Đánh dấu học viên đã từng thu âm giọng nói hay chưa (dùng để không hiển thị số mặc định 3.5 âm/s khi mới gõ phím)
        /// </summary>
        public bool HasVoiceData { get; set; }

        /// <summary>
        /// Nguồn khởi tạo hồ sơ khi chưa có phiên hội thoại chuẩn (VD: "PlacementTest"), tự trở về null khi có phiên chuẩn.
        /// </summary>
        public string? SeededFrom { get; set; }

        /// <summary>
        /// Danh sách các trục kỹ năng chưa được đo thực tế (VD: ["reflex", "mora", "autonomy"] hoặc ["mora"]).
        /// </summary>
        public List<string> UnobservedAxes { get; set; } = new();

        /// <summary>
        /// Danh sách điểm mạnh đúc kết
        /// </summary>
        public List<string> Strengths { get; set; } = new();

        /// <summary>
        /// Danh sách điểm cần tôi luyện thêm
        /// </summary>
        public List<string> TargetFocusAreas { get; set; } = new();

        /// <summary>
        /// Xếp hạng quẻ Omikuji hiện tại (Dai-kichi, Chu-kichi, Kichi)
        /// </summary>
        public string OmikujiRank { get; set; } = "Kichi";

        /// <summary>
        /// Câu tục ngữ / Kotowaza truyền cảm hứng
        /// </summary>
        public string KotowazaProverb { get; set; } = "継続は力なり (Kiên trì ắt thành công)";

        public DateTime? LastPracticedAtUtc { get; set; }

        /// <summary>
        /// Tần suất ngập ngừng khi bắt đầu nói (> 4.5s) (0-100%)
        /// </summary>
        public double HesitationRate { get; set; } = 0.0;

        /// <summary>
        /// Thời gian ngập ngừng / suy nghĩ trung bình trước khi phản xạ (giây)
        /// </summary>
        public double AverageHesitationSeconds { get; set; } = 0.0;

        /// <summary>
        /// Cấp độ giàn giáo người học thường phụ thuộc nhất (Tier1_Keywords, Tier2_Cloze, Tier3_FullSentence, Autonomous)
        /// </summary>
        public string ScaffoldTierPreference { get; set; } = "Autonomous";

        /// <summary>
        /// Phong cách đàm thoại nổi trội (Polite_Teineigo, Business_Keigo, Casual_Friendly)
        /// </summary>
        public string PreferredTone { get; set; } = "Polite_Teineigo";

        /// <summary>
        /// Độ nhất quán văn phong và kính ngữ (0-100%)
        /// </summary>
        public double ToneConsistencyScore { get; set; } = 80.0;

        /// <summary>
        /// Vùng ma sát lớn nhất cản trở người học (Particles, Keigo, Reflex_Latency, Vocabulary)
        /// </summary>
        public string DominantWeaknessCategory { get; set; } = "Particles";

        /// <summary>
        /// ID kịch bản tiếp theo AI đề xuất dựa trên điểm yếu vừa phát hiện (TikTok-style Next Best Trajectory)
        /// </summary>
        public int? NextRecommendedScenarioId { get; set; }

        /// <summary>
        /// Mã code kịch bản tiếp theo AI đề xuất
        /// </summary>
        public string? NextRecommendedScenarioCode { get; set; }

        /// <summary>
        /// Tên kịch bản tiếp theo AI đề xuất
        /// </summary>
        public string? NextRecommendedScenarioTitle { get; set; }

        /// <summary>
        /// Lý do AI đề xuất kịch bản này (chiều chuộng và định hướng mục tiêu cá nhân)
        /// </summary>
        public string? NextRecommendedReason { get; set; }

        /// <summary>
        /// Xác suất thành công dự báo cho kịch bản tiếp theo (0-100%)
        /// </summary>
        public double PredictedSuccessRateNextScenario { get; set; } = 85.0;

        /// <summary>
        /// Trạng thái giàn giáo thích ứng hiện tại (Scaffold_Active, Fading_Assistance, Mastery_Autonomous)
        /// </summary>
        public string AdaptiveLearningPathStatus { get; set; } = "Fading_Assistance";

        /// <summary>
        /// Danh sách kỹ năng / từ vựng cần ôn tập hoặc vừa củng cố theo thuật toán FSRS
        /// </summary>
        public List<LearnerSkillMasteryItemDto> DueReviewItems { get; set; } = new();

        /// <summary>
        /// Trình độ thực lực ước lượng động liên tục theo lịch sử hành vi (N5 / N4 / N3)
        /// </summary>
        public string EstimatedJlptLevel { get; set; } = "N5";

        /// <summary>
        /// Nhãn hiển thị trình độ thực lực tiếng Việt gọn gàng
        /// </summary>
        public string EstimatedJlptLabel { get; set; } = "N5 (Cơ bản)";

        /// <summary>
        /// Xu hướng phong độ gần đây: "Improving" | "Stable" | "Declining"
        /// </summary>
        public string ProficiencyTrend { get; set; } = "Stable";

        /// <summary>
        /// Số phiên Chưa đạt liên tiếp tính từ phiên gần nhất
        /// </summary>
        public int ConsecutiveFailCount { get; set; }

        /// <summary>
        /// Các lỗi hay lặp lại nhiều lần (>= 2 lần) để cảnh báo cho người học
        /// </summary>
        public List<RecurringMistakeDto> RecurringMistakes { get; set; } = new();

        /// <summary>
        /// Thông điệp nhắc nhở / cảnh báo học tập dựa trên fail liên tiếp và lỗi lặp lại
        /// </summary>
        public List<LearnerCoachingAlertDto> CoachingAlerts { get; set; } = new();
    }

    /// <summary>
    /// Lỗi ngữ pháp / kỹ năng lặp lại nhiều lần của học viên
    /// </summary>
    public class RecurringMistakeDto
    {
        public string SkillCode { get; set; } = string.Empty;
        public string SkillName { get; set; } = string.Empty;
        public int Lapses { get; set; }
    }

    /// <summary>
    /// Cảnh báo & nhắc nhở định hướng học tập dựa trên hành vi gần đây
    /// </summary>
    public class LearnerCoachingAlertDto
    {
        /// <summary>"danger" | "warning" | "positive"</summary>
        public string Severity { get; set; } = "warning";
        public string Title { get; set; } = string.Empty;
        public string Message { get; set; } = string.Empty;
        public string? SuggestedAction { get; set; }
    }

    /// <summary>
    /// Bản ghi đo lường FSRS của một kỹ năng hoặc từ vựng
    /// </summary>
    public class LearnerSkillMasteryItemDto
    {
        public string SkillCode { get; set; } = string.Empty;
        public string SkillName { get; set; } = string.Empty;
        public string Category { get; set; } = "Grammar";
        public double Stability { get; set; }
        public double Difficulty { get; set; }
        public int Repetitions { get; set; }
        public int Lapses { get; set; }
        public DateTime NextRecommendedReviewUtc { get; set; }
        public bool IsDueForReview { get; set; }
    }
}
