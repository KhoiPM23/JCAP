using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace JCAP.Migrations
{
    /// <inheritdoc />
    public partial class AddRecommendedQuizSubmissionId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ClientSubmissionId",
                table: "FlashcardQuizAttempts",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_FlashcardQuizAttempts_UserId_ClientSubmissionId",
                table: "FlashcardQuizAttempts",
                columns: new[] { "UserId", "ClientSubmissionId" },
                unique: true,
                filter: "[ClientSubmissionId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_FlashcardQuizAttempts_UserId_ClientSubmissionId",
                table: "FlashcardQuizAttempts");

            migrationBuilder.DropColumn(
                name: "ClientSubmissionId",
                table: "FlashcardQuizAttempts");
        }
    }
}
