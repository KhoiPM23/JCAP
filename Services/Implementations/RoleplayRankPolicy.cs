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

        /// <summary>Quẻ Omikuji mặc định theo điểm buổi luyện (giữ tương thích ngược).</summary>
        public static (string Rank, int Credits) Omikuji(int score) => score switch
        {
            >= 90 => ("大吉", 15),
            >= 78 => ("中吉", 10),
            >= 68 => ("小吉", 5),
            >= 55 => ("吉", 5),
            >= 40 => ("末吉", 3),
            _ => ("凶", 3)
        };

        /// <summary>
        /// Xóc quẻ Omikuji kiểu gacha có trọng số theo điểm buổi luyện:
        /// điểm càng cao tỷ lệ 大吉/中吉 càng lớn; số Credit random trong dải của từng loại quẻ.
        /// </summary>
        public static (string Rank, int Credits) RollOmikuji(int score, Random? rng = null)
        {
            var r = rng ?? Random.Shared;
            // Trọng số (大吉, 中吉, 小吉, 吉, 末吉, 凶) theo từng mức điểm
            var weights = score switch
            {
                >= 90 => new[] { 40, 35, 15, 7, 2, 1 },
                >= 78 => new[] { 20, 38, 25, 12, 4, 1 },
                >= 68 => new[] { 10, 25, 35, 20, 8, 2 },
                >= 55 => new[] { 5, 15, 28, 30, 16, 6 },
                >= 40 => new[] { 2, 8, 18, 28, 30, 14 },
                _ => new[] { 1, 4, 10, 20, 35, 30 }
            };

            var pool = new (string Rank, int Min, int Max)[]
            {
                ("大吉", 12, 18),
                ("中吉", 8, 12),
                ("小吉", 5, 8),
                ("吉", 3, 6),
                ("末吉", 2, 4),
                ("凶", 1, 3),
            };

            var totalWeight = weights.Sum();
            var roll = r.Next(0, totalWeight);
            var cumulative = 0;
            for (var i = 0; i < pool.Length; i++)
            {
                cumulative += weights[i];
                if (roll < cumulative)
                {
                    var picked = pool[i];
                    var credits = r.Next(picked.Min, picked.Max + 1);
                    return (picked.Rank, credits);
                }
            }

            return ("吉", 4);
        }
    }
}
