using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace JCAP.Models
{
    /// <summary>
    /// Lưu trữ hồ sơ năng lực và thói quen hội thoại ngầm của học viên (TikTok-style implicit profile).
    /// Các chỉ số được cập nhật liên tục sau mỗi lượt nói mà không cần khảo sát người dùng.
    /// </summary>
    public class LearnerIntelligenceProfile
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public string UserId { get; set; } = null!;

        [ForeignKey(nameof(UserId))]
        public virtual ApplicationUser? User { get; set; }

        /// <summary>
        /// Ước lượng năng lực ngôn ngữ theo thuyết IRT (Item Response Theory: -3.0 đến +3.0)
        /// </summary>
        public double ThetaEstimate { get; set; } = 0.0;

        /// <summary>
        /// Chỉ số phản xạ khởi lời (0-100), tính từ độ trễ phản hồi (Response Latency). NULL nếu chưa đo.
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
        /// Độ rõ phát âm từ Faster-Whisper (40-100). NULL nếu chưa có lượt nói micro xác thực.
        /// </summary>
        public double? PronunciationClarityScore { get; set; }

        /// <summary>
        /// Tốc độ nói trung bình (Mora per second: âm/giây — chỉ số phụ tham khảo). NULL nếu chưa nói micro.
        /// </summary>
        public double? AverageMoraRate { get; set; }

        /// <summary>
        /// Tỉ lệ phụ thuộc vào gợi ý (0-100%). Tự chủ = 100 - HintDependencyRate. NULL nếu chưa đo.
        /// </summary>
        public double? HintDependencyRate { get; set; }

        /// <summary>
        /// [Deprecated] Giữ cột nullable để đảm bảo an toàn rollback trên deploy; không ghi mới hoặc hiển thị trên UI/DTO.
        /// </summary>
        [Obsolete("Deprecated: replaced by VocabularyScore and PronunciationClarityScore.")]
        public double? CommunicativeConfidenceScore { get; set; }

        /// <summary>
        /// Điểm thành thạo giao tiếp (Communicative Proficiency Index: 0-100)
        /// </summary>
        public double CommunicativeProficiencyIndex { get; set; } = 50.0;

        /// <summary>
        /// Chuỗi JSON lưu các đặc trưng cá nhân hoá đã suy luận (điểm yếu trợ từ, sở thích, chủ đề ưa thích)
        /// </summary>
        public string InferredTraitsJson { get; set; } = "{}";

        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
