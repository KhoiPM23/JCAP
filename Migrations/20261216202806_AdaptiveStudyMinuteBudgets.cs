using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace JCAP.Migrations
{
    /// <inheritdoc />
    public partial class AdaptiveStudyMinuteBudgets : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<decimal>(
                name: "EstimatedMinutes",
                table: "LearnerStudyTasks",
                type: "decimal(5,1)",
                precision: 5,
                scale: 1,
                nullable: false,
                oldClrType: typeof(int),
                oldType: "int");
            migrationBuilder.Sql("""
                UPDATE LearnerStudyTasks SET EstimatedMinutes = CASE Kind
                    WHEN 'vocabulary' THEN 0.5 WHEN 'grammar' THEN 1 WHEN 'flashcard' THEN 5
                    WHEN 'shadowing' THEN 5 WHEN 'conversation' THEN 15 WHEN 'quiz' THEN 10 ELSE EstimatedMinutes END;
                UPDATE LearnerStudyPlans SET MinutesPerDay = 30 WHERE MinutesPerDay NOT IN (15, 30, 60);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("UPDATE LearnerStudyTasks SET EstimatedMinutes = 5 WHERE Kind IN ('vocabulary', 'grammar'); UPDATE LearnerStudyTasks SET EstimatedMinutes = 10 WHERE Kind = 'flashcard'; UPDATE LearnerStudyTasks SET EstimatedMinutes = 12 WHERE Kind = 'shadowing';");
            migrationBuilder.AlterColumn<int>(
                name: "EstimatedMinutes",
                table: "LearnerStudyTasks",
                type: "int",
                nullable: false,
                oldClrType: typeof(decimal),
                oldType: "decimal(5,1)",
                oldPrecision: 5,
                oldScale: 1);
        }
    }
}
