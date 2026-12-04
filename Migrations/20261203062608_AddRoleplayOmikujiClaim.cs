using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace JCAP.Migrations
{
    /// <inheritdoc />
    public partial class AddRoleplayOmikujiClaim : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "OmikujiClaimAction",
                table: "RoleplayResults",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "OmikujiClaimedAt",
                table: "RoleplayResults",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "OmikujiRewardCredits",
                table: "RoleplayResults",
                type: "int",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "OmikujiClaimAction",
                table: "RoleplayResults");

            migrationBuilder.DropColumn(
                name: "OmikujiClaimedAt",
                table: "RoleplayResults");

            migrationBuilder.DropColumn(
                name: "OmikujiRewardCredits",
                table: "RoleplayResults");
        }
    }
}
