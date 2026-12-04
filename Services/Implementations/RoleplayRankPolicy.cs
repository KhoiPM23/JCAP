namespace JCAP.Services.Implementations
{
    /// <summary>
    /// Một nguồn duy nhất cho hạng, dấu triện và quẻ Omikuji của kết quả Hội thoại AI.
    /// Trang danh sách và trang chi tiết đều lấy từ đây để không lệch nhau.
    /// </summary>
    public static class RoleplayRankPolicy
    {
        /// <summary>
        /// Hạng theo điểm: 極 ≥ 95, 優 ≥ 90, 良 ≥ 80, 可 ≥ 60, 研 &lt; 60.
        /// Hạng chỉ nói về điểm; đạt/chưa đạt là điều kiện riêng (xong hết nhiệm vụ và từ 60 điểm).
        /// </summary>
        public static string KanjiRank(int score) => score switch
        {
            >= 95 => "極",
            >= 90 => "優",
            >= 80 => "良",
            >= 60 => "可",
            _ => "研"
        };

        /// <summary>
        /// Dấu triện đi theo đạt/chưa đạt, không theo điểm: buổi 85 điểm còn thiếu nhiệm vụ
        /// vẫn là 精進 (cố gắng thêm), không được ghi 合格.
        /// </summary>
        public static (string Type, string Text) HankoStamp(bool passStatus, int score)
        {
            if (!passStatus) return ("Improve", "精進");
            return score >= 90 ? ("Master", "大変よくできました") : ("Pass", "合格");
        }

        /// <summary>Quẻ Omikuji theo điểm buổi luyện và số Credit thưởng tương ứng.</summary>
        public static (string Rank, int Credits) Omikuji(int score) => score switch
        {
            >= 90 => ("大吉", 15),
            >= 78 => ("中吉", 10),
            >= 68 => ("小吉", 5),
            >= 55 => ("吉", 5),
            >= 40 => ("末吉", 3),
            _ => ("凶", 3)
        };
    }
}
