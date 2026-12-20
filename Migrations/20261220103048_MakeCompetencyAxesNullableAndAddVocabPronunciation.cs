using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace JCAP.Migrations
{
    /// <inheritdoc />
    public partial class MakeCompetencyAxesNullableAndAddVocabPronunciation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<double>(
                name: "SpeakingReflexIndex",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "float");

            migrationBuilder.AlterColumn<double>(
                name: "ParticleAccuracyRate",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "float");

            migrationBuilder.AlterColumn<double>(
                name: "KeigoCommandScore",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "float");

            migrationBuilder.AlterColumn<double>(
                name: "HintDependencyRate",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "float");

            migrationBuilder.AlterColumn<double>(
                name: "CommunicativeConfidenceScore",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "float");

            migrationBuilder.AlterColumn<double>(
                name: "AverageMoraRate",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: true,
                oldClrType: typeof(double),
                oldType: "float");

            migrationBuilder.AddColumn<double>(
                name: "PronunciationClarityScore",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "VocabularyScore",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "PronunciationClarityScore",
                table: "LearnerBehaviorSignals",
                type: "float",
                nullable: true);

            // Backfill trung thực dữ liệu cũ trên deploy:
            // 1. Tính lại VocabularyScore từ trung bình các phiên Roleplay chuẩn đã hoàn thành.
            migrationBuilder.Sql(@"
UPDATE p
SET p.VocabularyScore = stats.AvgVocab
FROM LearnerIntelligenceProfiles p
INNER JOIN (
    SELECT r.UserId, ROUND(AVG(CAST(r.VocabularyScore AS float)), 1) AS AvgVocab
    FROM RoleplayResults r
    LEFT JOIN RoleplaySessions s ON s.Id = r.RoleplaySessionId
    WHERE r.VocabularyScore > 0
      AND (s.Id IS NULL OR s.SessionType <> 'PlacementTest')
    GROUP BY r.UserId
) stats ON stats.UserId = p.UserId;
");

            // 2. Đặt AverageMoraRate = NULL nếu học viên chưa có bất kỳ lượt nói micro thực nào.
            migrationBuilder.Sql(@"
UPDATE p
SET p.AverageMoraRate = NULL
FROM LearnerIntelligenceProfiles p
WHERE NOT EXISTS (
    SELECT 1
    FROM LearnerBehaviorSignals sig
    INNER JOIN RoleplaySessions s ON s.Id = sig.SessionId
    WHERE s.UserId = p.UserId
      AND s.SessionType <> 'PlacementTest'
      AND sig.FallbackToTextInput = 0
      AND sig.MoraRate > 0
);
");

            // 3. Với tài khoản chỉ mới làm Placement Test (0 phiên Roleplay chuẩn), xóa các số mặc định giả về NULL.
            migrationBuilder.Sql(@"
UPDATE p
SET p.SpeakingReflexIndex = NULL,
    p.AverageMoraRate = NULL,
    p.HintDependencyRate = NULL,
    p.PronunciationClarityScore = NULL
FROM LearnerIntelligenceProfiles p
WHERE (
        p.InferredTraitsJson LIKE '%""PlacementTest""%'
        OR p.InferredTraitsJson LIKE '%""placement_seed""%'
      )
  AND NOT EXISTS (
      SELECT 1
      FROM RoleplaySessions s
      WHERE s.UserId = p.UserId
        AND s.SessionType <> 'PlacementTest'
        AND s.CompletedAt IS NOT NULL
  );
");

            // 4. Ngừng dùng cột cũ CommunicativeConfidenceScore (giữ cột nullable cho rollback an toàn).
            migrationBuilder.Sql(@"
UPDATE LearnerIntelligenceProfiles
SET CommunicativeConfidenceScore = NULL;
");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PronunciationClarityScore",
                table: "LearnerIntelligenceProfiles");

            migrationBuilder.DropColumn(
                name: "VocabularyScore",
                table: "LearnerIntelligenceProfiles");

            migrationBuilder.DropColumn(
                name: "PronunciationClarityScore",
                table: "LearnerBehaviorSignals");

            migrationBuilder.AlterColumn<double>(
                name: "SpeakingReflexIndex",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: false,
                defaultValue: 0.0,
                oldClrType: typeof(double),
                oldType: "float",
                oldNullable: true);

            migrationBuilder.AlterColumn<double>(
                name: "ParticleAccuracyRate",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: false,
                defaultValue: 0.0,
                oldClrType: typeof(double),
                oldType: "float",
                oldNullable: true);

            migrationBuilder.AlterColumn<double>(
                name: "KeigoCommandScore",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: false,
                defaultValue: 0.0,
                oldClrType: typeof(double),
                oldType: "float",
                oldNullable: true);

            migrationBuilder.AlterColumn<double>(
                name: "HintDependencyRate",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: false,
                defaultValue: 0.0,
                oldClrType: typeof(double),
                oldType: "float",
                oldNullable: true);

            migrationBuilder.AlterColumn<double>(
                name: "CommunicativeConfidenceScore",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: false,
                defaultValue: 0.0,
                oldClrType: typeof(double),
                oldType: "float",
                oldNullable: true);

            migrationBuilder.AlterColumn<double>(
                name: "AverageMoraRate",
                table: "LearnerIntelligenceProfiles",
                type: "float",
                nullable: false,
                defaultValue: 0.0,
                oldClrType: typeof(double),
                oldType: "float",
                oldNullable: true);
        }
    }
}
