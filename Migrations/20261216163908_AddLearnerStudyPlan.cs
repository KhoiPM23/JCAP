using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace JCAP.Migrations
{
    /// <inheritdoc />
    public partial class AddLearnerStudyPlan : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "LearnerStudyPlans",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    Goal = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    TargetLevel = table.Column<string>(type: "nvarchar(2)", maxLength: 2, nullable: false),
                    TargetDate = table.Column<DateOnly>(type: "date", nullable: true),
                    MinutesPerDay = table.Column<int>(type: "int", nullable: false),
                    WeekdayMask = table.Column<int>(type: "int", nullable: false),
                    Revision = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LearnerStudyPlans", x => x.Id);
                    table.ForeignKey(
                        name: "FK_LearnerStudyPlans_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "LearnerStudyWeeks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PlanId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StartsOn = table.Column<DateOnly>(type: "date", nullable: false),
                    PreferredDayMask = table.Column<int>(type: "int", nullable: false),
                    IsClosed = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LearnerStudyWeeks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_LearnerStudyWeeks_LearnerStudyPlans_PlanId",
                        column: x => x.PlanId,
                        principalTable: "LearnerStudyPlans",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "LearnerStudyTasks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    WeekId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ScheduledOn = table.Column<DateOnly>(type: "date", nullable: false),
                    OriginallyScheduledOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Kind = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    Title = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: false),
                    Level = table.Column<string>(type: "nvarchar(2)", maxLength: 2, nullable: false),
                    ContentId = table.Column<int>(type: "int", nullable: true),
                    UsesRecommendation = table.Column<bool>(type: "bit", nullable: false),
                    EstimatedMinutes = table.Column<int>(type: "int", nullable: false),
                    EligibleFrom = table.Column<DateTime>(type: "datetime2", nullable: false),
                    EditedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    SkippedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CompletedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    EvidenceKey = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    Score = table.Column<int>(type: "int", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LearnerStudyTasks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_LearnerStudyTasks_LearnerStudyWeeks_WeekId",
                        column: x => x.WeekId,
                        principalTable: "LearnerStudyWeeks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "LearnerStudyTaskChange",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TaskId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    Detail = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    ChangedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LearnerStudyTaskChange", x => x.Id);
                    table.ForeignKey(
                        name: "FK_LearnerStudyTaskChange_LearnerStudyTasks_TaskId",
                        column: x => x.TaskId,
                        principalTable: "LearnerStudyTasks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_LearnerStudyPlans_UserId",
                table: "LearnerStudyPlans",
                column: "UserId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_LearnerStudyTaskChange_TaskId",
                table: "LearnerStudyTaskChange",
                column: "TaskId");

            migrationBuilder.CreateIndex(
                name: "IX_LearnerStudyTasks_WeekId_EvidenceKey",
                table: "LearnerStudyTasks",
                columns: new[] { "WeekId", "EvidenceKey" },
                unique: true,
                filter: "[EvidenceKey] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_LearnerStudyTasks_WeekId_ScheduledOn",
                table: "LearnerStudyTasks",
                columns: new[] { "WeekId", "ScheduledOn" });

            migrationBuilder.CreateIndex(
                name: "IX_LearnerStudyWeeks_PlanId_StartsOn",
                table: "LearnerStudyWeeks",
                columns: new[] { "PlanId", "StartsOn" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "LearnerStudyTaskChange");

            migrationBuilder.DropTable(
                name: "LearnerStudyTasks");

            migrationBuilder.DropTable(
                name: "LearnerStudyWeeks");

            migrationBuilder.DropTable(
                name: "LearnerStudyPlans");
        }
    }
}
