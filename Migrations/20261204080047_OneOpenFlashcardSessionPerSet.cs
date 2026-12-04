using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace JCAP.Migrations
{
    /// <inheritdoc />
    public partial class OneOpenFlashcardSessionPerSet : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Dọn dữ liệu cũ trước khi thêm index: mỗi bộ thẻ chỉ giữ một phiên đang dở.
            // Giữ phiên đã có thẻ được đánh giá và có hoạt động gần nhất; phiên thừa đã có log thì đóng
            // tại lần đánh giá cuối, phiên thừa rỗng thì xoá (cùng quy tắc với PickOpenSessionAsync).
            migrationBuilder.Sql(@"
;WITH ranked AS (
    SELECT fs.Id, la.LastAt,
        ROW_NUMBER() OVER (
            PARTITION BY fs.UserId, fs.SourceType, fs.TopicId, fs.ContentType
            ORDER BY CASE WHEN la.LastAt IS NULL THEN 0 ELSE 1 END DESC,
                     COALESCE(la.LastAt, fs.StartedAt) DESC, fs.Id DESC) AS rn
    FROM FlashcardStudySessions fs
    OUTER APPLY (SELECT MAX(l.ReviewedAt) AS LastAt FROM FlashcardReviewLogs l WHERE l.SessionId = fs.Id) la
    WHERE fs.EndedAt IS NULL AND fs.IsExtraPractice = 0
)
UPDATE fs
SET EndedAt = r.LastAt,
    TotalCards = (SELECT COUNT(DISTINCT COALESCE('v' + CAST(l.VocabularyId AS nvarchar(20)), 'g' + CAST(l.GrammarId AS nvarchar(20))))
                  FROM FlashcardReviewLogs l WHERE l.SessionId = fs.Id)
FROM FlashcardStudySessions fs
JOIN ranked r ON r.Id = fs.Id
WHERE r.rn > 1 AND r.LastAt IS NOT NULL;

;WITH ranked AS (
    SELECT fs.Id,
        ROW_NUMBER() OVER (
            PARTITION BY fs.UserId, fs.SourceType, fs.TopicId, fs.ContentType
            ORDER BY CASE WHEN EXISTS (SELECT 1 FROM FlashcardReviewLogs l WHERE l.SessionId = fs.Id) THEN 1 ELSE 0 END DESC,
                     fs.StartedAt DESC, fs.Id DESC) AS rn
    FROM FlashcardStudySessions fs
    WHERE fs.EndedAt IS NULL AND fs.IsExtraPractice = 0
)
DELETE fs
FROM FlashcardStudySessions fs
JOIN ranked r ON r.Id = fs.Id
WHERE r.rn > 1
  AND NOT EXISTS (SELECT 1 FROM FlashcardReviewLogs l WHERE l.SessionId = fs.Id);
");

            migrationBuilder.CreateIndex(
                name: "IX_FlashcardStudySessions_OneOpenPerSet",
                table: "FlashcardStudySessions",
                columns: new[] { "UserId", "SourceType", "TopicId", "ContentType" },
                unique: true,
                filter: "[EndedAt] IS NULL AND [IsExtraPractice] = 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_FlashcardStudySessions_OneOpenPerSet",
                table: "FlashcardStudySessions");
        }
    }
}
