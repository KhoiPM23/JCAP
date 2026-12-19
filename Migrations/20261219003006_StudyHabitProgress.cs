using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace JCAP.Migrations
{
    /// <inheritdoc />
    public partial class StudyHabitProgress : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ProfileSignature",
                table: "LearnerStudyPlans",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "StudyReadingDays",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    Day = table.Column<DateOnly>(type: "date", nullable: false),
                    Kind = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    ContentId = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StudyReadingDays", x => new { x.UserId, x.Day, x.Kind, x.ContentId });
                });

            migrationBuilder.CreateTable(
                name: "StudyScheduleRules",
                columns: table => new
                {
                    PlanId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EffectiveOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Minutes = table.Column<int>(type: "int", nullable: false),
                    DayMask = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StudyScheduleRules", x => new { x.PlanId, x.EffectiveOn });
                    table.ForeignKey(
                        name: "FK_StudyScheduleRules_LearnerStudyPlans_PlanId",
                        column: x => x.PlanId,
                        principalTable: "LearnerStudyPlans",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });
            migrationBuilder.Sql("""
                INSERT INTO StudyScheduleRules (PlanId, EffectiveOn, Minutes, DayMask)
                SELECT Id, CONVERT(date, DATEADD(hour, 7, CreatedAt)), MinutesPerDay, WeekdayMask
                FROM LearnerStudyPlans;
                INSERT INTO StudyReadingDays (UserId, Day, Kind, ContentId)
                SELECT UserId, CONVERT(date, DATEADD(hour, 7, StudiedAt)), Kind, ContentId FROM ContentStudies;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "StudyReadingDays");

            migrationBuilder.DropTable(
                name: "StudyScheduleRules");

            migrationBuilder.DropColumn(
                name: "ProfileSignature",
                table: "LearnerStudyPlans");
        }
    }
}
