using JCAP.Models;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Data
{
    public class AppDbContext : IdentityDbContext<ApplicationUser>
    {
        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
        {
        }

        public DbSet<CreditPackage> CreditPackages { get; set; } = null!;
        public DbSet<CreditTransaction> CreditTransactions { get; set; } = null!;
        public DbSet<RoleplayResult> RoleplayResults { get; set; } = null!;

        // Scenario related DbSets
        public DbSet<Scenario> Scenarios { get; set; } = null!;
        public DbSet<ScenarioLevelConfiguration> ScenarioLevelConfigurations { get; set; } = null!;
        public DbSet<Mission> Missions { get; set; } = null!;
        public DbSet<TargetVocabulary> TargetVocabularies { get; set; } = null!;
        public DbSet<TargetGrammar> TargetGrammars { get; set; } = null!;

        // Shared Master Learning Resources DbSets
        public DbSet<Vocabulary> Vocabularies { get; set; } = null!;
        public DbSet<Grammar> Grammars { get; set; } = null!;

        // Self-study topics, examples and dataset provenance (no cross-module topic links).
        public DbSet<LearningTopic> LearningTopics { get; set; } = null!;
        public DbSet<TopicVocabulary> TopicVocabularies { get; set; } = null!;
        public DbSet<TopicGrammar> TopicGrammars { get; set; } = null!;
        public DbSet<VocabularyExample> VocabularyExamples { get; set; } = null!;
        public DbSet<GrammarExample> GrammarExamples { get; set; } = null!;
        public DbSet<LearningContentSource> LearningContentSources { get; set; } = null!;
        public DbSet<VocabularySource> VocabularySources { get; set; } = null!;
        public DbSet<GrammarSource> GrammarSources { get; set; } = null!;
        public DbSet<LearningContentSeedState> LearningContentSeedStates { get; set; } = null!;

        // Shadowing related DbSets
        public DbSet<ShadowingDialogue> ShadowingDialogues { get; set; } = null!;
        public DbSet<ShadowingSentence> ShadowingSentences { get; set; } = null!;
        public DbSet<ShadowingDialogueVocabulary> ShadowingDialogueVocabularies { get; set; } = null!;
        public DbSet<ShadowingDialogueGrammar> ShadowingDialogueGrammars { get; set; } = null!;
        public DbSet<ShadowingPracticeSession> ShadowingPracticeSessions { get; set; } = null!;
        public DbSet<ShadowingSentenceEvaluation> ShadowingSentenceEvaluations { get; set; } = null!;
        public DbSet<ShadowingPracticeProgress> ShadowingPracticeProgresses { get; set; } = null!;
        public DbSet<ShadowingSentenceAsset> ShadowingSentenceAssets { get; set; } = null!;

        // Roleplay Session related DbSets
        public DbSet<RoleplaySession> RoleplaySessions { get; set; } = null!;
        public DbSet<RoleplayMessage> RoleplayMessages { get; set; } = null!;
        public DbSet<RoleplaySessionMission> RoleplaySessionMissions { get; set; } = null!;

        // Implicit Learner Intelligence & Persona Memory (FE-03 Telemetry)
        public DbSet<LearnerIntelligenceProfile> LearnerIntelligenceProfiles { get; set; } = null!;
        public DbSet<LearnerSkillMastery> LearnerSkillMasteries { get; set; } = null!;
        public DbSet<LearnerBehaviorSignal> LearnerBehaviorSignals { get; set; } = null!;
        public DbSet<UserNpcRelationship> UserNpcRelationships { get; set; } = null!;
        public DbSet<LearnerMemory> LearnerMemories { get; set; } = null!;
        public DbSet<CharacterMemory> CharacterMemories { get; set; } = null!;

        // Explore (bản đồ hành trình học) DbSets - cấu hình ở ExploreModelConfiguration
        public DbSet<ExplorePrefecture> ExplorePrefectures { get; set; } = null!;
        public DbSet<ExploreChapter> ExploreChapters { get; set; } = null!;
        public DbSet<ExploreChapterPrefecture> ExploreChapterPrefectures { get; set; } = null!;
        public DbSet<ExploreSpot> ExploreSpots { get; set; } = null!;
        public DbSet<ExploreSpotLesson> ExploreSpotLessons { get; set; } = null!;
        public DbSet<ExploreSpotLessonGrammar> ExploreSpotLessonGrammars { get; set; } = null!;
        public DbSet<ExploreSpotLessonVocabulary> ExploreSpotLessonVocabularies { get; set; } = null!;
        public DbSet<ExploreSpotActivity> ExploreSpotActivities { get; set; } = null!;
        public DbSet<ExploreProvinceWord> ExploreProvinceWords { get; set; } = null!;

        // Flashcard & Bookmark (FE-05) DbSets - cấu hình ở FlashcardModelConfiguration
        public DbSet<LearnerBookmark> LearnerBookmarks { get; set; } = null!;
        public DbSet<LearnerFlashcardProgress> LearnerFlashcardProgresses { get; set; } = null!;
        public DbSet<FlashcardStudySession> FlashcardStudySessions { get; set; } = null!;
        public DbSet<FlashcardReviewLog> FlashcardReviewLogs { get; set; } = null!;
        public DbSet<LearnerDailyFlashcardQuota> LearnerDailyFlashcardQuotas { get; set; } = null!;

        // Quizlet Self-Assessment Test (độc lập với SRS Flashcard)
        public DbSet<FlashcardQuizAttempt> FlashcardQuizAttempts { get; set; } = null!;
        public DbSet<FlashcardQuizAttemptItem> FlashcardQuizAttemptItems { get; set; } = null!;

        // Anonymous Feedback & Support Box (UC-09 & UC-59) DbSets
        public DbSet<FeedbackTicket> FeedbackTickets { get; set; } = null!;
        public DbSet<FeedbackMessage> FeedbackMessages { get; set; } = null!;
        public DbSet<FeedbackAttachment> FeedbackAttachments { get; set; } = null!;

        // Community Forum (Diễn đàn Thảo luận Cộng đồng) DbSets
        public DbSet<CommunityPost> CommunityPosts { get; set; } = null!;
        public DbSet<CommunityComment> CommunityComments { get; set; } = null!;
        public DbSet<CommunityAttachment> CommunityAttachments { get; set; } = null!;
        public DbSet<CommunityPostUpvote> CommunityPostUpvotes { get; set; } = null!;

        // System Settings (Admin toggles / QA sandbox flags)
        public DbSet<SystemSetting> SystemSettings { get; set; } = null!;

        // System Notifications (Admin -> Learner real-time announcements)
        public DbSet<SystemNotification> SystemNotifications { get; set; } = null!;
        public DbSet<SystemNotificationRead> SystemNotificationReads { get; set; } = null!;

        public DbSet<LearnerDailyRecommendations> DailyRecommendations => Set<LearnerDailyRecommendations>();
        public DbSet<StudyReadingDay> StudyReadingDays => Set<StudyReadingDay>();
        public DbSet<StudyScheduleRule> StudyScheduleRules => Set<StudyScheduleRule>();
        public DbSet<LearnerContentStudy> ContentStudies => Set<LearnerContentStudy>();
        public DbSet<LearnerStudyPlan> LearnerStudyPlans { get; set; } = null!;
        public DbSet<LearnerStudyWeek> LearnerStudyWeeks { get; set; } = null!;
        public DbSet<LearnerStudyTask> LearnerStudyTasks { get; set; } = null!;

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // Explore (bản đồ hành trình học)
            ExploreModelConfiguration.Configure(modelBuilder);

            // Flashcard & Bookmark (FE-05)
            FlashcardModelConfiguration.Configure(modelBuilder);

            // Quizlet Self-Assessment Test
            FlashcardQuizModelConfiguration.Configure(modelBuilder);

            // Anonymous Feedback & Support Box (UC-09 & UC-59)
            FeedbackModelConfiguration.Configure(modelBuilder);

            // ApplicationUser configuration
            modelBuilder.Entity<ApplicationUser>(entity =>
            {
                entity.Property(e => e.JLPTLevel)
                    .IsRequired()
                    .HasMaxLength(10)
                    .HasDefaultValue("N5");

                entity.Property(e => e.PlacementTestStatus)
                    .IsRequired()
                    .HasMaxLength(30)
                    .HasDefaultValue("NotStarted");

                entity.Property(e => e.HasSeenPlacementPrompt)
                    .HasDefaultValue(false);

                entity.Property(e => e.InitialEstimatedLevel)
                    .HasMaxLength(20);

                entity.Property(e => e.InitialConfidenceTier)
                    .HasMaxLength(20);
            });

            // CreditPackage configuration
            modelBuilder.Entity<CreditPackage>(entity =>
            {
                entity.Property(e => e.Name)
                    .IsRequired()
                    .HasMaxLength(100);

                entity.Property(e => e.Price)
                    .HasPrecision(18, 2);
            });

            // CreditTransaction configuration
            modelBuilder.Entity<CreditTransaction>(entity =>
            {
                entity.Property(e => e.Type)
                    .IsRequired()
                    .HasMaxLength(20);

                entity.Property(e => e.Status)
                    .IsRequired()
                    .HasMaxLength(20);

                entity.Property(e => e.Description)
                    .HasMaxLength(500);

                entity.Property(e => e.PayOsOrderCode)
                    .HasMaxLength(100);

                entity.Property(e => e.AmountVnd)
                    .HasPrecision(18, 2);

                entity.Property(e => e.SubscriptionPlanId)
                    .HasMaxLength(50);

                // Truy vấn quota lọc theo UserId + Type + CoveredBySubscription + CreatedAt
                entity.HasIndex(e => new { e.UserId, e.Type, e.CoveredBySubscription, e.CreatedAt })
                    .HasDatabaseName("IX_CreditTransactions_QuotaLookup");

                // Đối soát webhook/verify-order tra theo mã đơn hàng
                entity.HasIndex(e => e.PayOsOrderCode)
                    .HasDatabaseName("IX_CreditTransactions_PayOsOrderCode");

                // ApplicationUser 1 - N CreditTransaction
                entity.HasOne(e => e.User)
                    .WithMany()
                    .HasForeignKey(e => e.UserId)
                    .OnDelete(DeleteBehavior.Restrict);
            });

            // Scenario configuration
            modelBuilder.Entity<Scenario>(entity =>
            {
                entity.Property(e => e.Title)
                    .IsRequired()
                    .HasMaxLength(200);

                entity.Property(e => e.Description)
                    .HasMaxLength(1000);

                entity.Property(e => e.Thumbnail)
                    .HasMaxLength(500);

                entity.Property(e => e.ScenarioCode)
                    .HasMaxLength(50);

                entity.HasMany(e => e.LevelConfigurations)
                    .WithOne(e => e.Scenario)
                    .HasForeignKey(e => e.ScenarioId)
                    .OnDelete(DeleteBehavior.Cascade);

            });

            // ScenarioLevelConfiguration configuration
            modelBuilder.Entity<ScenarioLevelConfiguration>(entity =>
            {
                // Unique Index for ScenarioId + JLPTLevel
                entity.HasIndex(e => new { e.ScenarioId, e.JLPTLevel })
                    .IsUnique();

                entity.Property(e => e.JLPTLevel)
                    .IsRequired()
                    .HasMaxLength(10);

                entity.Property(e => e.Title)
                    .IsRequired()
                    .HasMaxLength(200);

                entity.Property(e => e.Description)
                    .HasMaxLength(1000);

                entity.Property(e => e.AiPersona)
                    .IsRequired()
                    .HasMaxLength(100);

                entity.Property(e => e.Status)
                    .IsRequired()
                    .HasMaxLength(20)
                    .HasDefaultValue("Draft");

                entity.Property(e => e.SpeakRegister)
                    .HasDefaultValue(1);

                entity.Property(e => e.ExpectedLearnerRegister)
                    .HasDefaultValue(1);

                entity.Property(e => e.CompatibleEventsJson)
                    .HasColumnType("nvarchar(max)");

                entity.HasMany(e => e.Missions)
                    .WithOne(e => e.ScenarioLevelConfiguration)
                    .HasForeignKey(e => e.ScenarioLevelConfigurationId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasMany(e => e.TargetVocabularies)
                    .WithOne(e => e.ScenarioLevelConfiguration)
                    .HasForeignKey(e => e.ScenarioLevelConfigurationId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasMany(e => e.TargetGrammars)
                    .WithOne(e => e.ScenarioLevelConfiguration)
                    .HasForeignKey(e => e.ScenarioLevelConfigurationId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            // Mission configuration
            modelBuilder.Entity<Mission>(entity =>
            {
                entity.Property(e => e.Content)
                    .IsRequired()
                    .HasMaxLength(500);

                entity.Property(e => e.CompletionCriteriaJson)
                    .IsRequired();

                entity.Property(e => e.IsActive)
                    .HasDefaultValue(true);
            });

            // TargetVocabulary configuration
            modelBuilder.Entity<TargetVocabulary>(entity =>
            {
                entity.Property(e => e.Word)
                    .IsRequired()
                    .HasMaxLength(100);

                entity.Property(e => e.Reading)
                    .HasMaxLength(100);

                entity.Property(e => e.Meaning)
                    .IsRequired()
                    .HasMaxLength(200);

                entity.HasIndex(e => e.VocabularyId);

                entity.HasOne(e => e.Vocabulary)
                    .WithMany()
                    .HasForeignKey(e => e.VocabularyId)
                    .OnDelete(DeleteBehavior.SetNull);
            });

            // TargetGrammar configuration
            modelBuilder.Entity<TargetGrammar>(entity =>
            {
                entity.Property(e => e.Pattern)
                    .IsRequired()
                    .HasMaxLength(100);

                entity.Property(e => e.Meaning)
                    .IsRequired()
                    .HasMaxLength(200);

                entity.Property(e => e.ExampleSentence)
                    .HasMaxLength(500);

                entity.HasIndex(e => e.GrammarId);

                entity.HasOne(e => e.Grammar)
                    .WithMany()
                    .HasForeignKey(e => e.GrammarId)
                    .OnDelete(DeleteBehavior.SetNull);
            });
// ShadowingDialogue configuration
            modelBuilder.Entity<ShadowingDialogue>(entity =>
            {
                entity.Property(e => e.Title)
                    .IsRequired()
                    .HasMaxLength(200);

                entity.Property(e => e.JLPTLevel)
                    .IsRequired()
                    .HasMaxLength(10);

                entity.Property(e => e.SourceDescription)
                    .HasMaxLength(500);

                entity.Property(e => e.SpeakerRoleA_Name)
                    .IsRequired()
                    .HasMaxLength(100);

                entity.Property(e => e.SpeakerRoleB_Name)
                    .IsRequired()
                    .HasMaxLength(100);

                entity.Property(e => e.SpeakerRolesJson)
                    .HasMaxLength(2000);

                entity.Property(e => e.IsActive)
                    .HasDefaultValue(true);

                entity.Property(e => e.CreatedAt)
                    .HasDefaultValueSql("GETUTCDATE()");

                entity.HasIndex(e => new { e.ScenarioId, e.JLPTLevel });

                entity.HasOne(e => e.Scenario)
                    .WithMany(s => s.ShadowingDialogues)
                    .HasForeignKey(e => e.ScenarioId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasMany(e => e.Sentences)
                    .WithOne(e => e.ShadowingDialogue)
                    .HasForeignKey(e => e.ShadowingDialogueId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasMany(e => e.DialogueVocabularies)
                    .WithOne(e => e.ShadowingDialogue)
                    .HasForeignKey(e => e.ShadowingDialogueId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasMany(e => e.DialogueGrammars)
                    .WithOne(e => e.ShadowingDialogue)
                    .HasForeignKey(e => e.ShadowingDialogueId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            // ShadowingSentence configuration
            modelBuilder.Entity<ShadowingSentence>(entity =>
            {
                entity.Property(e => e.SpeakerRole)
                    .IsRequired()
                    .HasMaxLength(50);

                entity.Property(e => e.JapaneseText)
                    .IsRequired()
                    .HasMaxLength(500);

                entity.Property(e => e.RomajiText)
                    .HasMaxLength(500);

                entity.Property(e => e.VietnameseTranslation)
                    .IsRequired()
                    .HasMaxLength(500);

                entity.Property(e => e.NativeAudioUrl)
                    .IsRequired(false)
                    .HasMaxLength(1000);

                entity.HasIndex(e => new { e.ShadowingDialogueId, e.OrderIndex });
            });

            // Shared Master Vocabulary configuration
            modelBuilder.Entity<Vocabulary>(entity =>
            {
                entity.Property(e => e.Word)
                    .IsRequired()
                    .HasMaxLength(100);

                entity.Property(e => e.Reading)
                    .HasMaxLength(100);

                entity.Property(e => e.Meaning)
                    .IsRequired()
                    .HasMaxLength(200);

                entity.Property(e => e.PartOfSpeech)
                    .HasMaxLength(100);

                entity.Property(e => e.JLPTLevel)
                    .HasMaxLength(10);

                entity.Property(e => e.Explanation)
                    .HasColumnType("nvarchar(max)");

                entity.Property(e => e.AudioUrl)
                    .HasMaxLength(1000);

                entity.Property(e => e.IsActive)
                    .HasDefaultValue(true)
                    .HasSentinel(true);

                entity.Property(e => e.CreatedAt)
                    .HasDefaultValueSql("GETUTCDATE()");

                // Meaning can be long; keep it outside SQL Server's index-key size limit.
                entity.HasIndex(e => e.Word);
            });

            // Shared Master Grammar configuration
            modelBuilder.Entity<Grammar>(entity =>
            {
                entity.Property(e => e.Pattern)
                    .IsRequired()
                    .HasMaxLength(100);

                entity.Property(e => e.Meaning)
                    .IsRequired()
                    .HasMaxLength(200);

                entity.Property(e => e.Formation)
                    .HasMaxLength(1000);

                entity.Property(e => e.Explanation)
                    .HasColumnType("nvarchar(max)");

                entity.Property(e => e.ExampleSentence)
                    .HasMaxLength(500);

                entity.Property(e => e.JLPTLevel)
                    .HasMaxLength(10);

                entity.Property(e => e.IsActive)
                    .HasDefaultValue(true)
                    .HasSentinel(true);

                entity.Property(e => e.CreatedAt)
                    .HasDefaultValueSql("GETUTCDATE()");

                entity.HasIndex(e => e.Pattern);
            });

            // Apply self-study extensions after the legacy master-field mappings.
            LearningContentModelConfiguration.Configure(modelBuilder);
            LearnerStudyPlanModelConfiguration.Configure(modelBuilder);

            // ShadowingDialogueVocabulary join configuration
            modelBuilder.Entity<ShadowingDialogueVocabulary>(entity =>
            {
                entity.HasKey(e => new { e.ShadowingDialogueId, e.VocabularyId });

                entity.Property(e => e.Note)
                    .HasMaxLength(200);

                entity.HasOne(e => e.ShadowingDialogue)
                    .WithMany(d => d.DialogueVocabularies)
                    .HasForeignKey(e => e.ShadowingDialogueId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(e => e.Vocabulary)
                    .WithMany(v => v.ShadowingDialogueVocabularies)
                    .HasForeignKey(e => e.VocabularyId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            // ShadowingDialogueGrammar join configuration
            modelBuilder.Entity<ShadowingDialogueGrammar>(entity =>
            {
                entity.HasKey(e => new { e.ShadowingDialogueId, e.GrammarId });

                entity.Property(e => e.Note)
                    .HasMaxLength(200);

                entity.HasOne(e => e.ShadowingDialogue)
                    .WithMany(d => d.DialogueGrammars)
                    .HasForeignKey(e => e.ShadowingDialogueId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(e => e.Grammar)
                    .WithMany(g => g.ShadowingDialogueGrammars)
                    .HasForeignKey(e => e.GrammarId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            // Roleplay result configuration
            modelBuilder.Entity<RoleplayResult>(entity =>
            {
                entity.HasIndex(e => e.RoleplaySessionId)
                    .IsUnique();

                entity.Property(e => e.ScenarioTitle)
                    .IsRequired()
                    .HasMaxLength(200);

                entity.Property(e => e.JLPTLevel)
                    .IsRequired()
                    .HasMaxLength(10);

                entity.Property(e => e.GeneralFeedbackText)
                    .IsRequired()
                    .HasMaxLength(4000);

                entity.Property(e => e.CompletedMissionsSummaryJson)
                    .IsRequired()
                    .HasColumnType("nvarchar(max)");

                entity.Property(e => e.OmikujiClaimAction)
                    .HasMaxLength(16);

                entity.HasOne(e => e.User)
                    .WithMany()
                    .HasForeignKey(e => e.UserId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(e => e.RoleplaySession)
                    .WithOne(e => e.Result)
                    .HasForeignKey<RoleplayResult>(e => e.RoleplaySessionId)
                    .OnDelete(DeleteBehavior.Restrict);
            });

            // RoleplaySession configuration
            modelBuilder.Entity<RoleplaySession>(entity =>
            {
                entity.Property(e => e.Status)
                    .IsRequired()
                    .HasMaxLength(20)
                    .HasDefaultValue("Active");

                entity.Property(e => e.SessionType)
                    .IsRequired()
                    .HasMaxLength(30)
                    .HasDefaultValue("Standard");

                entity.HasIndex(e => new { e.UserId, e.ScenarioLevelConfigurationId, e.Status });

                entity.HasOne(e => e.User)
                    .WithMany()
                    .HasForeignKey(e => e.UserId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(e => e.ScenarioLevelConfiguration)
                    .WithMany(c => c.RoleplaySessions)
                    .HasForeignKey(e => e.ScenarioLevelConfigurationId)
                    .IsRequired(false)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasMany(e => e.Messages)
                    .WithOne(m => m.RoleplaySession)
                    .HasForeignKey(m => m.RoleplaySessionId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasMany(e => e.SessionMissions)
                    .WithOne(sm => sm.RoleplaySession)
                    .HasForeignKey(sm => sm.RoleplaySessionId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            // RoleplayMessage configuration
            modelBuilder.Entity<RoleplayMessage>(entity =>
            {
                entity.Property(e => e.Sender)
                    .IsRequired()
                    .HasMaxLength(10);

                entity.Property(e => e.JapaneseText)
                    .IsRequired();

                entity.HasIndex(e => new { e.RoleplaySessionId, e.CreatedAt });
            });

            // RoleplaySessionMission configuration
            modelBuilder.Entity<RoleplaySessionMission>(entity =>
            {
                entity.HasIndex(e => new { e.RoleplaySessionId, e.MissionId })
                    .IsUnique();

                entity.HasOne(e => e.Mission)
                    .WithMany(m => m.SessionMissions)
                    .HasForeignKey(e => e.MissionId)
                    .OnDelete(DeleteBehavior.Restrict);
            });

            // Implicit Learner Intelligence & Persona Memory configurations
            modelBuilder.Entity<LearnerIntelligenceProfile>(entity =>
            {
                entity.HasIndex(e => e.UserId).IsUnique();
            });

            modelBuilder.Entity<LearnerSkillMastery>(entity =>
            {
                entity.HasIndex(e => new { e.UserId, e.SkillCode }).IsUnique();
                entity.HasIndex(e => new { e.UserId, e.NextRecommendedReviewUtc });
            });

            modelBuilder.Entity<LearnerBehaviorSignal>(entity =>
            {
                entity.HasIndex(e => new { e.SessionId, e.TurnIndex });
            });

            modelBuilder.Entity<UserNpcRelationship>(entity =>
            {
                entity.HasIndex(e => new { e.UserId, e.NpcCode }).IsUnique();
            });

            // LearnerMemory configuration (FE-03 Cross-session Memory)
            modelBuilder.Entity<LearnerMemory>(entity =>
            {
                entity.HasIndex(e => new { e.UserId, e.Category, e.Key });
                entity.Property(e => e.Category).IsRequired().HasMaxLength(100);
                entity.Property(e => e.Key).IsRequired().HasMaxLength(100);
                entity.Property(e => e.Value).IsRequired().HasMaxLength(500);
                entity.Property(e => e.Visibility).HasMaxLength(50).HasDefaultValue("WorldKnown");
                entity.Property(e => e.Confidence).HasDefaultValue(1.0);
                entity.Property(e => e.CreatedAtUtc).HasDefaultValueSql("GETUTCDATE()");
                entity.Property(e => e.LastConfirmedAtUtc).HasDefaultValueSql("GETUTCDATE()");

                entity.HasOne(e => e.User)
                    .WithMany()
                    .HasForeignKey(e => e.UserId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            // CharacterMemory configuration (FE-03 Persona Encounter Memory)
            modelBuilder.Entity<CharacterMemory>(entity =>
            {
                entity.HasIndex(e => new { e.UserId, e.CharacterPersonaKey });
                entity.Property(e => e.CharacterPersonaKey).IsRequired().HasMaxLength(100);
                entity.Property(e => e.AffinityScore).HasDefaultValue(0);
                entity.Property(e => e.EncounterCount).HasDefaultValue(1);
                entity.Property(e => e.LastInteractionSummary).HasMaxLength(200);
                entity.Property(e => e.LastMetAtUtc).HasDefaultValueSql("GETUTCDATE()");

                entity.HasOne(e => e.User)
                    .WithMany()
                    .HasForeignKey(e => e.UserId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            // ShadowingPracticeSession: lịch sử bất biến, không xóa cứng (Restrict để không mất lịch sử theo dây chuyền)
            modelBuilder.Entity<ShadowingPracticeSession>(entity =>
            {
                entity.HasIndex(e => new { e.UserId, e.CompletedAt });

                entity.Property(e => e.LearnerRole).IsRequired().HasMaxLength(5);
                entity.Property(e => e.ScoringVersion).IsRequired().HasMaxLength(100);
                entity.Property(e => e.AudioQualityStatus).IsRequired().HasMaxLength(20);
                entity.Property(e => e.RankTitle).IsRequired().HasMaxLength(200);

                entity.HasOne(e => e.User)
                    .WithMany()
                    .HasForeignKey(e => e.UserId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(e => e.ShadowingDialogue)
                    .WithMany()
                    .HasForeignKey(e => e.ShadowingDialogueId)
                    .OnDelete(DeleteBehavior.Restrict);
            });

            // ShadowingSentenceEvaluation: kết quả chấm từng câu do backend tạo
            modelBuilder.Entity<ShadowingSentenceEvaluation>(entity =>
            {
                entity.HasIndex(e => new { e.UserId, e.ShadowingSentenceId, e.CreatedAt });
                entity.HasIndex(e => e.ShadowingPracticeSessionId);
                entity.HasIndex(e => e.ShadowingPracticeProgressId);
                // Gửi lại cùng một lần chấm (mất mạng, quá hạn) không tạo dòng thứ hai
                entity.HasIndex(e => new { e.UserId, e.ClientSubmissionId })
                    .IsUnique()
                    .HasFilter("[ClientSubmissionId] IS NOT NULL");

                entity.Property(e => e.RecognizedText).IsRequired().HasMaxLength(1000);
                entity.Property(e => e.Tier).IsRequired().HasMaxLength(10);
                entity.Property(e => e.EvaluationStatus).IsRequired().HasMaxLength(20);
                entity.Property(e => e.ErrorCode).HasMaxLength(50);
                entity.Property(e => e.RecognitionSource).IsRequired().HasMaxLength(20);
                entity.Property(e => e.RecognitionMode).IsRequired().HasMaxLength(20).HasDefaultValue(string.Empty);
                entity.Property(e => e.DimensionsJson).HasColumnType("nvarchar(max)");
                entity.Property(e => e.AsrModel).HasMaxLength(100);
                entity.Property(e => e.ScoringVersion).IsRequired().HasMaxLength(100);
                entity.Property(e => e.ComparisonMethod).IsRequired().HasMaxLength(50);
                entity.Property(e => e.AudioQualityStatus).IsRequired().HasMaxLength(20);
                entity.Property(e => e.Feedback).IsRequired().HasMaxLength(2000);
                entity.Property(e => e.DiffTokensJson).IsRequired().HasColumnType("nvarchar(max)");

                entity.HasOne(e => e.User)
                    .WithMany()
                    .HasForeignKey(e => e.UserId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(e => e.ShadowingSentence)
                    .WithMany()
                    .HasForeignKey(e => e.ShadowingSentenceId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(e => e.ShadowingPracticeSession)
                    .WithMany(s => s.SentenceEvaluations)
                    .HasForeignKey(e => e.ShadowingPracticeSessionId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(e => e.ShadowingPracticeProgress)
                    .WithMany(p => p.SentenceEvaluations)
                    .HasForeignKey(e => e.ShadowingPracticeProgressId)
                    .OnDelete(DeleteBehavior.Restrict);
            });

            // ShadowingSentenceAsset: dữ liệu tham chiếu tính sẵn (cách đọc, giọng mẫu) để lúc chấm không cần VOICEVOX.
            // Một dòng mỗi (câu, nhà cung cấp, giọng); VoiceId null = dòng cách đọc (SQL Server coi NULL là trùng trong index duy nhất).
            modelBuilder.Entity<ShadowingSentenceAsset>(entity =>
            {
                entity.HasIndex(e => new { e.ShadowingSentenceId, e.VoiceProvider, e.VoiceId }).IsUnique();
                entity.HasIndex(e => e.SourceText);

                entity.Property(e => e.SourceText).IsRequired().HasMaxLength(400);
                entity.Property(e => e.NormalizedText).IsRequired().HasMaxLength(400);
                entity.Property(e => e.KanaReading).IsRequired().HasMaxLength(1000);
                entity.Property(e => e.MoraSequence).IsRequired().HasColumnType("nvarchar(max)");
                entity.Property(e => e.WordStartsJson).IsRequired().HasMaxLength(1000);
                entity.Property(e => e.FuriganaJson).HasColumnType("nvarchar(max)");
                entity.Property(e => e.VoiceProvider).IsRequired().HasMaxLength(20);
                entity.Property(e => e.SampleAudioUrl).HasMaxLength(300);
                entity.Property(e => e.MoraTimelineJson).HasColumnType("nvarchar(max)");
                entity.Property(e => e.AudioVersion).IsRequired().HasMaxLength(100);

                // Câu thuộc bảng của thành viên khác: chỉ tham chiếu (khóa ngoại nằm trên bảng này), không sửa bảng đó.
                entity.HasOne(e => e.ShadowingSentence)
                    .WithMany()
                    .HasForeignKey(e => e.ShadowingSentenceId)
                    .OnDelete(DeleteBehavior.Restrict);
            });

            // ShadowingPracticeProgress: phiên đang luyện ở server; tối đa MỘT phiên in_progress cho mỗi người học + bài + vai
            modelBuilder.Entity<ShadowingPracticeProgress>(entity =>
            {
                entity.HasIndex(e => new { e.UserId, e.ShadowingDialogueId, e.LearnerRole })
                    .IsUnique()
                    .HasFilter("[Status] = N'in_progress'")
                    .HasDatabaseName("UX_ShadowingPracticeProgresses_ActivePerRole");
                entity.HasIndex(e => new { e.UserId, e.LastActivityAt });

                entity.Property(e => e.LearnerRole).IsRequired().HasMaxLength(5);
                entity.Property(e => e.Status).IsRequired().HasMaxLength(20);

                entity.HasOne(e => e.User)
                    .WithMany()
                    .HasForeignKey(e => e.UserId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(e => e.ShadowingDialogue)
                    .WithMany()
                    .HasForeignKey(e => e.ShadowingDialogueId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(e => e.ShadowingPracticeSession)
                    .WithMany()
                    .HasForeignKey(e => e.ShadowingPracticeSessionId)
                    .OnDelete(DeleteBehavior.Restrict);
            });

            modelBuilder.Entity<SystemSetting>(entity =>
            {
                entity.HasKey(e => e.Key);
                entity.Property(e => e.Key).IsRequired().HasMaxLength(100);
                entity.Property(e => e.Value).IsRequired().HasMaxLength(500);
                entity.Property(e => e.Description).HasMaxLength(300);
                entity.Property(e => e.UpdatedByUserId).HasMaxLength(450);
            });

            modelBuilder.Entity<SystemNotification>(entity =>
            {
                entity.HasIndex(e => new { e.IsEnabled, e.StartAt, e.EndAt });
                entity.Property(e => e.Title).IsRequired().HasMaxLength(200);
                entity.Property(e => e.Content).IsRequired().HasMaxLength(4000);
                entity.Property(e => e.StyleType).IsRequired().HasMaxLength(30);
                entity.Property(e => e.PlacementsJson).IsRequired().HasMaxLength(500);
            });

            modelBuilder.Entity<SystemNotificationRead>(entity =>
            {
                entity.HasIndex(e => new { e.UserId, e.NotificationId }).IsUnique();
                entity.HasOne(e => e.Notification)
                    .WithMany()
                    .HasForeignKey(e => e.NotificationId)
                    .OnDelete(DeleteBehavior.Cascade);
                entity.HasOne(e => e.User)
                    .WithMany()
                    .HasForeignKey(e => e.UserId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }
    }
}
