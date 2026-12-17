using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace JCAP.Migrations
{
    /// <inheritdoc />
    public partial class ConsolidateAdaptiveStudyPlans : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // A database may already have any prefix of the eight pre-merge migrations.
            ApplyStep(migrationBuilder, "20261216072149_AddRecommendedFlashcardSessionCards", """
                ALTER TABLE [FlashcardStudySessions] ADD [RecommendationCardKeysJson] nvarchar(256) NULL;
                """);
            ApplyStep(migrationBuilder, "20261216073512_AddRecommendedQuizSubmissionId", """
                ALTER TABLE [FlashcardQuizAttempts] ADD [ClientSubmissionId] uniqueidentifier NULL;
                """);
            ApplyStep(migrationBuilder, "20261216073512_AddRecommendedQuizSubmissionId", """
                EXEC(N'CREATE UNIQUE INDEX [IX_FlashcardQuizAttempts_UserId_ClientSubmissionId] ON [FlashcardQuizAttempts] ([UserId], [ClientSubmissionId]) WHERE [ClientSubmissionId] IS NOT NULL');
                """);
            ApplyStep(migrationBuilder, "20261216163908_AddLearnerStudyPlan", """
                CREATE TABLE [LearnerStudyPlans] (
                    [Id] uniqueidentifier NOT NULL,
                    [UserId] nvarchar(450) NOT NULL,
                    [Goal] nvarchar(24) NOT NULL,
                    [TargetLevel] nvarchar(2) NOT NULL,
                    [TargetDate] date NULL,
                    [MinutesPerDay] int NOT NULL,
                    [WeekdayMask] int NOT NULL,
                    [Revision] uniqueidentifier NOT NULL,
                    [CreatedAt] datetime2 NOT NULL,
                    [UpdatedAt] datetime2 NOT NULL,
                    CONSTRAINT [PK_LearnerStudyPlans] PRIMARY KEY ([Id]),
                    CONSTRAINT [FK_LearnerStudyPlans_AspNetUsers_UserId] FOREIGN KEY ([UserId]) REFERENCES [AspNetUsers] ([Id]) ON DELETE CASCADE
                );
                """);
            ApplyStep(migrationBuilder, "20261216163908_AddLearnerStudyPlan", """
                CREATE TABLE [LearnerStudyWeeks] (
                    [Id] uniqueidentifier NOT NULL,
                    [PlanId] uniqueidentifier NOT NULL,
                    [StartsOn] date NOT NULL,
                    [PreferredDayMask] int NOT NULL,
                    [IsClosed] bit NOT NULL,
                    CONSTRAINT [PK_LearnerStudyWeeks] PRIMARY KEY ([Id]),
                    CONSTRAINT [FK_LearnerStudyWeeks_LearnerStudyPlans_PlanId] FOREIGN KEY ([PlanId]) REFERENCES [LearnerStudyPlans] ([Id]) ON DELETE CASCADE
                );
                """);
            ApplyStep(migrationBuilder, "20261216163908_AddLearnerStudyPlan", """
                CREATE TABLE [LearnerStudyTasks] (
                    [Id] uniqueidentifier NOT NULL,
                    [WeekId] uniqueidentifier NOT NULL,
                    [ScheduledOn] date NOT NULL,
                    [OriginallyScheduledOn] date NOT NULL,
                    [Kind] nvarchar(24) NOT NULL,
                    [Title] nvarchar(240) NOT NULL,
                    [Reason] nvarchar(400) NOT NULL,
                    [Level] nvarchar(2) NOT NULL,
                    [ContentId] int NULL,
                    [UsesRecommendation] bit NOT NULL,
                    [EstimatedMinutes] int NOT NULL,
                    [EligibleFrom] datetime2 NOT NULL,
                    [EditedAt] datetime2 NULL,
                    [SkippedAt] datetime2 NULL,
                    [CompletedAt] datetime2 NULL,
                    [EvidenceKey] nvarchar(80) NULL,
                    [Score] int NULL,
                    CONSTRAINT [PK_LearnerStudyTasks] PRIMARY KEY ([Id]),
                    CONSTRAINT [FK_LearnerStudyTasks_LearnerStudyWeeks_WeekId] FOREIGN KEY ([WeekId]) REFERENCES [LearnerStudyWeeks] ([Id]) ON DELETE CASCADE
                );
                """);
            ApplyStep(migrationBuilder, "20261216163908_AddLearnerStudyPlan", """
                CREATE TABLE [LearnerStudyTaskChange] (
                    [Id] uniqueidentifier NOT NULL,
                    [TaskId] uniqueidentifier NOT NULL,
                    [Action] nvarchar(24) NOT NULL,
                    [Detail] nvarchar(300) NOT NULL,
                    [ChangedAt] datetime2 NOT NULL,
                    CONSTRAINT [PK_LearnerStudyTaskChange] PRIMARY KEY ([Id]),
                    CONSTRAINT [FK_LearnerStudyTaskChange_LearnerStudyTasks_TaskId] FOREIGN KEY ([TaskId]) REFERENCES [LearnerStudyTasks] ([Id]) ON DELETE CASCADE
                );
                """);
            ApplyStep(migrationBuilder, "20261216163908_AddLearnerStudyPlan", """
                CREATE UNIQUE INDEX [IX_LearnerStudyPlans_UserId] ON [LearnerStudyPlans] ([UserId]);
                """);
            ApplyStep(migrationBuilder, "20261216163908_AddLearnerStudyPlan", """
                CREATE INDEX [IX_LearnerStudyTaskChange_TaskId] ON [LearnerStudyTaskChange] ([TaskId]);
                """);
            ApplyStep(migrationBuilder, "20261216163908_AddLearnerStudyPlan", """
                EXEC(N'CREATE UNIQUE INDEX [IX_LearnerStudyTasks_WeekId_EvidenceKey] ON [LearnerStudyTasks] ([WeekId], [EvidenceKey]) WHERE [EvidenceKey] IS NOT NULL');
                """);
            ApplyStep(migrationBuilder, "20261216163908_AddLearnerStudyPlan", """
                CREATE INDEX [IX_LearnerStudyTasks_WeekId_ScheduledOn] ON [LearnerStudyTasks] ([WeekId], [ScheduledOn]);
                """);
            ApplyStep(migrationBuilder, "20261216163908_AddLearnerStudyPlan", """
                CREATE UNIQUE INDEX [IX_LearnerStudyWeeks_PlanId_StartsOn] ON [LearnerStudyWeeks] ([PlanId], [StartsOn]);
                """);
            ApplyStep(migrationBuilder, "20261216202806_AdaptiveStudyMinuteBudgets", """
                DECLARE @var0 sysname;
                SELECT @var0 = [d].[name]
                FROM [sys].[default_constraints] [d]
                INNER JOIN [sys].[columns] [c] ON [d].[parent_column_id] = [c].[column_id] AND [d].[parent_object_id] = [c].[object_id]
                WHERE ([d].[parent_object_id] = OBJECT_ID(N'[LearnerStudyTasks]') AND [c].[name] = N'EstimatedMinutes');
                IF @var0 IS NOT NULL EXEC(N'ALTER TABLE [LearnerStudyTasks] DROP CONSTRAINT [' + @var0 + '];');
                ALTER TABLE [LearnerStudyTasks] ALTER COLUMN [EstimatedMinutes] decimal(5,1) NOT NULL;
                """);
            ApplyStep(migrationBuilder, "20261216202806_AdaptiveStudyMinuteBudgets", """
                UPDATE LearnerStudyTasks SET EstimatedMinutes = CASE Kind
                    WHEN 'vocabulary' THEN 0.5 WHEN 'grammar' THEN 1 WHEN 'flashcard' THEN 5
                    WHEN 'shadowing' THEN 5 WHEN 'conversation' THEN 15 WHEN 'quiz' THEN 10 ELSE EstimatedMinutes END;
                UPDATE LearnerStudyPlans SET MinutesPerDay = 30 WHERE MinutesPerDay NOT IN (15, 30, 60);
                """);
            ApplyStep(migrationBuilder, "20261216204907_StudyPlanPauseAndCatchUp", """
                ALTER TABLE [LearnerStudyTasks] ADD [AutoMovedFrom] date NULL;
                """);
            ApplyStep(migrationBuilder, "20261216204907_StudyPlanPauseAndCatchUp", """
                ALTER TABLE [LearnerStudyPlans] ADD [PausedThrough] date NULL;
                """);
            ApplyStep(migrationBuilder, "20261217013837_SaveDailyLearningRecommendations", """
                CREATE TABLE [ContentStudies] (
                    [UserId] nvarchar(450) NOT NULL,
                    [Kind] nvarchar(16) NOT NULL,
                    [ContentId] int NOT NULL,
                    [StudiedAt] datetime2 NOT NULL,
                    CONSTRAINT [PK_ContentStudies] PRIMARY KEY ([UserId], [Kind], [ContentId]),
                    CONSTRAINT [FK_ContentStudies_AspNetUsers_UserId] FOREIGN KEY ([UserId]) REFERENCES [AspNetUsers] ([Id]) ON DELETE CASCADE
                );
                """);
            ApplyStep(migrationBuilder, "20261217013837_SaveDailyLearningRecommendations", """
                CREATE TABLE [DailyRecommendations] (
                    [UserId] nvarchar(450) NOT NULL,
                    [Day] date NOT NULL,
                    [SuggestionsJson] nvarchar(max) NOT NULL,
                    CONSTRAINT [PK_DailyRecommendations] PRIMARY KEY ([UserId], [Day]),
                    CONSTRAINT [FK_DailyRecommendations_AspNetUsers_UserId] FOREIGN KEY ([UserId]) REFERENCES [AspNetUsers] ([Id]) ON DELETE CASCADE
                );
                """);
            ApplyStep(migrationBuilder, "20261217080936_StudyPlanDailyStartTime", """
                ALTER TABLE [LearnerStudyPlans] ADD [StartMinute] int NOT NULL DEFAULT 1200;
                """);
            migrationBuilder.Sql("""
                DROP TABLE IF EXISTS [DeferredRecommendations];
                DELETE FROM [__EFMigrationsHistory] WHERE [MigrationId] IN (
                    N'20261216072149_AddRecommendedFlashcardSessionCards',
                    N'20261216073512_AddRecommendedQuizSubmissionId',
                    N'20261216163908_AddLearnerStudyPlan',
                    N'20261216202806_AdaptiveStudyMinuteBudgets',
                    N'20261216204600_LearnerDeferredRecommendations',
                    N'20261216204907_StudyPlanPauseAndCatchUp',
                    N'20261217013837_SaveDailyLearningRecommendations',
                    N'20261217080936_StudyPlanDailyStartTime');
                """);
        }

        // SQL Server must compile each step only after its prerequisite columns exist.
        private static void ApplyStep(MigrationBuilder builder, string legacyId, string sql)
        {
            var escaped = sql.Replace("'", "''");
            builder.Sql($"IF NOT EXISTS (SELECT 1 FROM [__EFMigrationsHistory] WHERE [MigrationId] = N'{legacyId}') EXEC(N'{escaped}')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ContentStudies");

            migrationBuilder.DropTable(
                name: "DailyRecommendations");

            migrationBuilder.DropTable(
                name: "LearnerStudyTaskChange");

            migrationBuilder.DropTable(
                name: "LearnerStudyTasks");

            migrationBuilder.DropTable(
                name: "LearnerStudyWeeks");

            migrationBuilder.DropTable(
                name: "LearnerStudyPlans");

            migrationBuilder.DropIndex(
                name: "IX_FlashcardQuizAttempts_UserId_ClientSubmissionId",
                table: "FlashcardQuizAttempts");

            migrationBuilder.DropColumn(
                name: "RecommendationCardKeysJson",
                table: "FlashcardStudySessions");

            migrationBuilder.DropColumn(
                name: "ClientSubmissionId",
                table: "FlashcardQuizAttempts");
        }
    }
}
