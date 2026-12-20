using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace JCAP.Migrations
{
    /// <inheritdoc />
    public partial class StudyPlanAssignedCards : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CardKeys",
                table: "LearnerStudyTasks",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "StudyTaskId",
                table: "FlashcardStudySessions",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "StudyTaskId",
                table: "FlashcardQuizAttempts",
                type: "uniqueidentifier",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CardKeys",
                table: "LearnerStudyTasks");

            migrationBuilder.DropColumn(
                name: "StudyTaskId",
                table: "FlashcardStudySessions");

            migrationBuilder.DropColumn(
                name: "StudyTaskId",
                table: "FlashcardQuizAttempts");
        }
    }
}
