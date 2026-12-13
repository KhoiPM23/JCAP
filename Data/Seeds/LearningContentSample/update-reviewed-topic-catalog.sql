-- Upgrade existing bundled learning topics to the reviewed catalog.
-- Run inside the learning-content seed transaction after the topic catalog has been seeded.
SET NOCOUNT ON;

DECLARE @ReviewKey nvarchar(150) = N'LearningContent:TopicCatalogReview';
DECLARE @ReviewVersion int = COALESCE((
    SELECT TRY_CONVERT(int, Version) FROM LearningContentSeedStates WHERE [Key] = @ReviewKey), 0) + 1;

DECLARE @LastFullSeed datetime2 = (
    SELECT CompletedAtUtc FROM LearningContentSeedStates WHERE [Key] = N'LearningContent:N5-N3');
DECLARE @UnchangedAffixTopicId int = (
    SELECT t.Id FROM LearningTopics t
    JOIN TopicVocabularies l ON l.TopicId = t.Id AND l.OrderIndex = 0
    JOIN VocabularySources sl ON sl.VocabularyId = l.VocabularyId AND sl.ExternalId = N'41e221bc4d'
    WHERE t.Code = N'GENERAL_V_N3_AFFIX' AND t.JLPTLevel = N'N3'
      AND t.Name = N'Tiền tố và hậu tố thông dụng'
      AND t.Description = N'Các thành tố gắn trước hoặc sau từ để bổ sung nghĩa.'
      AND NOT EXISTS (SELECT 1 FROM TopicVocabularies other WHERE other.TopicId = t.Id AND other.VocabularyId <> l.VocabularyId)
      AND NOT EXISTS (SELECT 1 FROM TopicGrammars g WHERE g.TopicId = t.Id));

DECLARE @Changes table (
    Kind char(1), ExternalId nvarchar(200), Level nvarchar(10),
    PreviousCode nvarchar(80) NULL, TargetCode nvarchar(80), TargetOrder int
);
DECLARE @Renames table (
    Code nvarchar(80), Level nvarchar(10), PreviousName nvarchar(200),
    NewName nvarchar(200), NewDescription nvarchar(500)
);
DECLARE @Retired table (Code nvarchar(80), Level nvarchar(10), PreviousName nvarchar(200));
DECLARE @Eligible table (Kind char(1), ContentId int, PreviousId int NULL, TargetId int, TargetOrder int);

WHILE @ReviewVersion <= 2
BEGIN
    DELETE FROM @Changes;
    DELETE FROM @Renames;
    DELETE FROM @Retired;
    DELETE FROM @Eligible;

    IF @ReviewVersion = 1
    BEGIN
        INSERT INTO @Changes VALUES
            (N'V', N'da1a2f9721', N'N4', N'SHINKANZEN_V_N4_NATURE', N'SHINKANZEN_V_N4_PEOPLE', 93),
            (N'V', N'a174ca4443', N'N4', NULL, N'SHINKANZEN_V_N4_WORK', 31),
            (N'V', N'a174ca4443', N'N4', NULL, N'GENERAL_V_N4_NOUN', 4),
            (N'V', N'5e5a5dfee9', N'N3', N'SHINKANZEN_V_N3_TIME', N'SHINKANZEN_V_N3_FAMILY', 69),
            (N'V', N'41766d271a', N'N3', N'SHINKANZEN_V_N3_QUANTITY', N'SHINKANZEN_V_N3_FAMILY', 70),
            (N'V', N'9c851c43f7', N'N3', NULL, N'GENERAL_V_N3_AFFIX', 1),
            (N'V', N'2a04aa688d', N'N3', NULL, N'SHINKANZEN_V_N3_RELATIONSHIPS', 209),
            (N'V', N'2a04aa688d', N'N3', NULL, N'SHINKANZEN_V_N3_WORK', 86),
            (N'V', N'65dfe9149d', N'N3', NULL, N'SHINKANZEN_V_N3_HEALTH', 39),
            (N'V', N'65dfe9149d', N'N3', NULL, N'GENERAL_V_N3_NOUN', 32),
            (N'V', N'27db6f596b', N'N3', N'SHINKANZEN_V_N3_QUANTITY', N'SHINKANZEN_V_N3_ART_SPORT', 44),
            (N'V', N'242a0bb0ea', N'N3', NULL, N'SHINKANZEN_V_N3_ART_SPORT', 45),
            (N'V', N'242a0bb0ea', N'N3', NULL, N'SHINKANZEN_V_N3_COMMUNICATION', 24),
            (N'V', N'242a0bb0ea', N'N3', NULL, N'SUPPLEMENT_V_N3_COMMERCE', 17),
            (N'V', N'f898b4b8d2', N'N3', NULL, N'SHINKANZEN_V_N3_ART_SPORT', 46),
            (N'V', N'f898b4b8d2', N'N3', NULL, N'SHINKANZEN_V_N3_WILDLIFE', 32),
            (N'V', N'cd42c9314f', N'N3', NULL, N'SHINKANZEN_V_N3_FASHION', 17),
            (N'V', N'cd42c9314f', N'N3', NULL, N'GENERAL_V_N3_NOUN', 33),
            (N'V', N'a4766630c6', N'N3', N'SHINKANZEN_V_N3_TIME', N'SHINKANZEN_V_N3_WORK', 85),
            (N'V', N'd171dfcac5', N'N3', N'SHINKANZEN_V_N3_QUANTITY', N'SHINKANZEN_V_N3_GEOGRAPHY', 50),
            (N'V', N'c8ca17553a', N'N3', N'SHINKANZEN_V_N3_TIME', N'SHINKANZEN_V_N3_GEOGRAPHY', 51),
            (N'V', N'c8ca17553a', N'N3', N'SHINKANZEN_V_N3_TIME', N'GENERAL_V_N3_NOUN', 28),
            (N'V', N'6b3917013d', N'N3', N'SHINKANZEN_V_N3_QUANTITY', N'SHINKANZEN_V_N3_GEOGRAPHY', 52),
            (N'V', N'96bec84032', N'N3', NULL, N'GENERAL_V_N3_AFFIX', 4),
            (N'V', N'4bf6db45d0', N'N3', NULL, N'GENERAL_V_N3_AFFIX', 6),
            (N'V', N'd2a6a01df9', N'N3', NULL, N'GENERAL_V_N3_AFFIX', 5),
            (N'V', N'39eebded13', N'N3', N'SHINKANZEN_V_N3_TIME', N'SHINKANZEN_V_N3_QUANTITY', 92),
            (N'V', N'135ed2fc45', N'N3', NULL, N'GENERAL_V_N3_AFFIX', 2),
            (N'V', N'f6255aa5c5', N'N3', NULL, N'GENERAL_V_N3_AFFIX', 3),
            (N'V', N'379b767ed6', N'N3', NULL, N'GENERAL_V_N3_AFFIX', 7),
            (N'V', N'876713fb67', N'N4', N'SHINKANZEN_V_N4_NATURE', N'SUPPLEMENT_V_N4_PHYSICAL', 10),
            (N'V', N'd2ab60015b', N'N4', NULL, N'SUPPLEMENT_V_N4_PHYSICAL', 11),
            (N'V', N'd2ab60015b', N'N4', NULL, N'SUPPLEMENT_V_N4_MEDIA', 12),
            (N'V', N'12d94456b3', N'N4', NULL, N'GENERAL_V_N4_NUMBER', 3),
            (N'V', N'0f80788417', N'N4', N'SHINKANZEN_V_N4_NATURE', N'SUPPLEMENT_V_N4_STATE', 36),
            (N'V', N'ebe5867327', N'N3', N'SHINKANZEN_V_N3_TIME', N'SUPPLEMENT_V_N3_COMMERCE', 16),
            (N'V', N'458adfb568', N'N3', N'SHINKANZEN_V_N3_TIME', N'SUPPLEMENT_V_N3_ACTIONS', 44),
            (N'V', N'43bc725de0', N'N3', N'SHINKANZEN_V_N3_QUANTITY', N'SUPPLEMENT_V_N3_STATE', 98),
            (N'V', N'cb96f363df', N'N5', N'GENERAL_V_N5_ADJECTIVE', N'GENERAL_V_N5_ADVERB', 3),
            (N'V', N'f271b97de9', N'N4', N'GENERAL_V_N4_ADJECTIVE', N'GENERAL_V_N4_PRONOUN', 2),
            (N'V', N'b7dd1f219b', N'N4', N'GENERAL_V_N4_ADJECTIVE', N'GENERAL_V_N4_NUMBER', 1),
            (N'V', N'44a2bc7c32', N'N4', NULL, N'GENERAL_V_N4_NUMBER', 2),
            (N'V', N'7a0b48d3e5', N'N4', N'SHINKANZEN_V_N4_TIME', N'GENERAL_V_N4_ADVERB', 14),
            (N'V', N'ccfefc657c', N'N4', N'SHINKANZEN_V_N4_NATURE', N'GENERAL_V_N4_ADVERB', 15),
            (N'V', N'2d86d7e0fc', N'N4', N'SHINKANZEN_V_N4_TIME', N'GENERAL_V_N4_NOUN', 3),
            (N'V', N'8b180f444a', N'N3', N'SHINKANZEN_V_N3_TIME', N'GENERAL_V_N3_ADVERB', 17),
            (N'V', N'5750d76e14', N'N3', N'GENERAL_V_N3_NOUN', N'GENERAL_V_N3_ADVERB', 18),
            (N'V', N'abbd37156d', N'N3', N'SHINKANZEN_V_N3_TIME', N'GENERAL_V_N3_ADVERB', 19),
            (N'V', N'39dd361425', N'N3', N'SHINKANZEN_V_N3_QUANTITY', N'GENERAL_V_N3_ADVERB', 20),
            (N'V', N'cf3cbde2a8', N'N3', NULL, N'GENERAL_V_N3_VERB', 8),
            (N'V', N'20b5089feb', N'N3', N'GENERAL_V_N3_NOUN', N'GENERAL_V_N3_EXPRESSION', 4),
            (N'V', N'bd67aff522', N'N3', NULL, N'GENERAL_V_N3_AFFIX', 8),
            (N'V', N'57c650defa', N'N3', N'SHINKANZEN_V_N3_TIME', N'GENERAL_V_N3_NOUN', 27),
            (N'V', N'ef340011e3', N'N3', N'GENERAL_V_N3_ADJECTIVE', N'GENERAL_V_N3_NOUN', 29),
            (N'V', N'7ea8d83553', N'N3', N'SHINKANZEN_V_N3_TIME', N'GENERAL_V_N3_NOUN', 30),
            (N'V', N'b65151eaec', N'N3', N'SHINKANZEN_V_N3_QUANTITY', N'GENERAL_V_N3_NOUN', 31),
            (N'V', N'c7e318382a', N'N3', N'GENERAL_V_N3_PRONOUN', N'GENERAL_V_N3_ADJECTIVE', 2),
            (N'G', N'ta-koto-ga-aru', N'N5', N'HANABIRA_G_N5_EXPERIENCE', N'HANABIRA_G_N5_TIME', 10),
            (N'G', N'darou', N'N5', N'HANABIRA_G_N5_INFERENCE', N'HANABIRA_G_N5_CAUSE', 6),
            (N'G', N'deshou', N'N5', N'HANABIRA_G_N5_INFERENCE', N'HANABIRA_G_N5_CAUSE', 7),
            (N'G', N'douyatte', N'N5', N'HANABIRA_G_N5_FOUNDATION', N'HANABIRA_G_N5_ABILITY', 2),
            (N'G', N'kata', N'N5', N'HANABIRA_G_N5_FOUNDATION', N'HANABIRA_G_N5_ABILITY', 3),
            (N'G', N'naide', N'N5', N'HANABIRA_G_N5_TIME', N'HANABIRA_G_N5_FOUNDATION', 62),
            (N'G', N'koto-ga-aru', N'N4', N'SHINKANZEN_G_N4_EXPERIENCE', N'SHINKANZEN_G_N4_TIME', 24),
            (N'G', N'te-sumimasen', N'N4', N'SHINKANZEN_G_N4_REQUEST', N'SHINKANZEN_G_N4_CAUSE', 5),
            (N'G', N'noni-in-order-to', N'N4', N'SHINKANZEN_G_N4_PURPOSE', N'SHINKANZEN_G_N4_INTENT', 3),
            (N'G', N'you-ni-so-that', N'N4', N'SHINKANZEN_G_N4_PURPOSE', N'SHINKANZEN_G_N4_INTENT', 4),
            (N'G', N'tabi-ni', N'N3', N'SHINKANZEN_G_N3_RELATION', N'SHINKANZEN_G_N3_TIME', 30),
            (N'G', N'wa-to-natteiru', N'N3', N'SHINKANZEN_G_N3_INTENT', N'SHINKANZEN_G_N3_OBLIGATION', 8),
            (N'G', N'sasete-morau', N'N3', N'SHINKANZEN_G_N3_DESIRE', N'SHINKANZEN_G_N3_OBLIGATION', 9);

        INSERT INTO @Renames VALUES
            (N'HANABIRA_G_N5_TIME', N'N5', N'Thời điểm và trình tự', N'Thời điểm, trình tự và trải nghiệm', N'Nói về thời điểm, thứ tự hành động và những việc đã từng làm.'),
            (N'HANABIRA_G_N5_CAUSE', N'N5', N'Nguyên nhân và giải thích', N'Giải thích và suy đoán', N'Hỏi và nêu lý do, giải thích bối cảnh hoặc phỏng đoán.'),
            (N'HANABIRA_G_N5_ABILITY', N'N5', N'Khả năng', N'Khả năng và cách thực hiện', N'Nói về sở trường, sở đoản và cách thực hiện một việc.'),
            (N'SHINKANZEN_G_N4_INTENT', N'N4', N'Dự định', N'Mục đích và dự định', N'Diễn đạt mục đích, ý định và kế hoạch.'),
            (N'GENERAL_V_N4_PRONOUN', N'N4', N'Đại từ và từ chỉ định', N'Từ chỉ định và bổ nghĩa danh từ', N'Các từ chỉ kiểu, loại hoặc phân biệt sự vật khi bổ nghĩa cho danh từ.');

        INSERT INTO @Retired VALUES
            (N'HANABIRA_G_N5_INFERENCE', N'N5', N'Suy đoán'),
            (N'HANABIRA_G_N5_EXPERIENCE', N'N5', N'Kinh nghiệm đã có'),
            (N'SHINKANZEN_G_N4_EXPERIENCE', N'N4', N'Kinh nghiệm và sự việc đôi khi xảy ra'),
            (N'SHINKANZEN_G_N4_PURPOSE', N'N4', N'Mục đích'),
            (N'GENERAL_V_N4_ADJECTIVE', N'N4', N'Tính từ thông dụng');
    END
    ELSE
    BEGIN
        INSERT INTO @Changes VALUES
            (N'V', N'da4198f39c', N'N4', N'GENERAL_V_N4_AFFIX', N'SUPPLEMENT_V_N4_SPACE', 12),
            (N'V', N'9fc5f5ca7f', N'N3', N'GENERAL_V_N3_ADJECTIVE', N'SUPPLEMENT_V_N3_STATE', 99),
            (N'V', N'c3d0c7fa43', N'N3', N'GENERAL_V_N3_ADJECTIVE', N'SUPPLEMENT_V_N3_STATE', 100),
            (N'V', N'c7e318382a', N'N3', N'GENERAL_V_N3_ADJECTIVE', N'SUPPLEMENT_V_N3_STATE', 101),
            (N'V', N'd0fb41651f', N'N5', NULL, N'GENERAL_V_N5_ADVERB', 4),
            (N'V', N'a3679ee665', N'N5', NULL, N'GENERAL_V_N5_ADVERB', 5),
            (N'V', N'6a7163f5f7', N'N5', NULL, N'GENERAL_V_N5_ADVERB', 6),
            (N'V', N'c5b7ad76fd', N'N5', NULL, N'GENERAL_V_N5_ADVERB', 7),
            (N'V', N'a8f5f4c59e', N'N5', NULL, N'GENERAL_V_N5_ADVERB', 8),
            (N'V', N'19db29fbbb', N'N5', NULL, N'GENERAL_V_N5_ADVERB', 9),
            (N'V', N'ce75057c4c', N'N5', NULL, N'GENERAL_V_N5_ADVERB', 10),
            (N'V', N'629362dbfc', N'N4', N'GENERAL_V_N4_AFFIX', N'GENERAL_V_N4_NUMBER', 4),
            (N'V', N'13ab63d79a', N'N4', N'GENERAL_V_N4_AFFIX', N'GENERAL_V_N4_NUMBER', 5),
            (N'V', N'367da027cb', N'N4', N'GENERAL_V_N4_PRONOUN', N'GENERAL_V_N4_NOUN', 5),
            (N'V', N'73688428ee', N'N4', N'GENERAL_V_N4_PRONOUN', N'GENERAL_V_N4_NOUN', 6),
            (N'V', N'f271b97de9', N'N4', N'GENERAL_V_N4_PRONOUN', N'GENERAL_V_N4_NOUN', 7),
            (N'V', N'e731b88993', N'N3', N'GENERAL_V_N3_PRONOUN', N'GENERAL_V_N3_EXPRESSION', 5),
            (N'V', N'7f7ef4abe8', N'N3', N'GENERAL_V_N3_PRONOUN', N'GENERAL_V_N3_EXPRESSION', 6),
            (N'V', N'2def0fe8be', N'N3', N'GENERAL_V_N3_PRONOUN', N'GENERAL_V_N3_EXPRESSION', 7),
            (N'V', N'9d47958486', N'N3', N'GENERAL_V_N3_PRONOUN', N'GENERAL_V_N3_EXPRESSION', 8),
            (N'V', N'08f3d1eb54', N'N3', N'GENERAL_V_N3_PRONOUN', N'GENERAL_V_N3_EXPRESSION', 9),
            (N'G', N'naito-ikenai', N'N5', N'HANABIRA_G_N5_OBLIGATION', N'HANABIRA_G_N5_PERMISSION', 5),
            (N'G', N'nakucha', N'N5', N'HANABIRA_G_N5_OBLIGATION', N'HANABIRA_G_N5_PERMISSION', 6),
            (N'G', N'nakute-wa-ikenai', N'N5', N'HANABIRA_G_N5_OBLIGATION', N'HANABIRA_G_N5_PERMISSION', 7),
            (N'G', N'nakute-wa-naranai', N'N5', N'HANABIRA_G_N5_OBLIGATION', N'HANABIRA_G_N5_PERMISSION', 8),
            (N'G', N'ga-hoshii', N'N5', N'HANABIRA_G_N5_DESIRE', N'HANABIRA_G_N5_ABILITY', 4),
            (N'G', N'tai', N'N5', N'HANABIRA_G_N5_DESIRE', N'HANABIRA_G_N5_ABILITY', 5),
            (N'G', N'tsumori', N'N5', N'HANABIRA_G_N5_DESIRE', N'HANABIRA_G_N5_ABILITY', 6),
            (N'G', N'ni-suru', N'N5', N'HANABIRA_G_N5_DESIRE', N'HANABIRA_G_N5_ABILITY', 7),
            (N'G', N'no-ga-suki', N'N5', N'HANABIRA_G_N5_DESIRE', N'HANABIRA_G_N5_ABILITY', 8),
            (N'G', N'te-shimau-chau', N'N4', N'SHINKANZEN_G_N4_PREPARATION', N'SHINKANZEN_G_N4_TIME', 25),
            (N'G', N'naosu', N'N4', N'SHINKANZEN_G_N4_PREPARATION', N'SHINKANZEN_G_N4_CHANGE', 6),
            (N'G', N'te-oku', N'N4', N'SHINKANZEN_G_N4_PREPARATION', N'SHINKANZEN_G_N4_INTENT', 5),
            (N'G', N'te-miru', N'N4', N'SHINKANZEN_G_N4_PREPARATION', N'SHINKANZEN_G_N4_INTENT', 6),
            (N'G', N'te-ageru', N'N4', N'SHINKANZEN_G_N4_GIVING', N'SHINKANZEN_G_N4_VOICE', 3),
            (N'G', N'te-kureru', N'N4', N'SHINKANZEN_G_N4_GIVING', N'SHINKANZEN_G_N4_VOICE', 4),
            (N'G', N'te-morau', N'N4', N'SHINKANZEN_G_N4_GIVING', N'SHINKANZEN_G_N4_VOICE', 5),
            (N'G', N'te-yaru', N'N4', N'SHINKANZEN_G_N4_GIVING', N'SHINKANZEN_G_N4_VOICE', 6),
            (N'G', N'teiru-baai-janai', N'N3', N'SHINKANZEN_G_N3_DESIRE', N'SHINKANZEN_G_N3_OBLIGATION', 10),
            (N'G', N'te-goran', N'N3', N'SHINKANZEN_G_N3_DESIRE', N'SHINKANZEN_G_N3_OBLIGATION', 11),
            (N'G', N'ba-ii', N'N3', N'SHINKANZEN_G_N3_DESIRE', N'SHINKANZEN_G_N3_OBLIGATION', 12),
            (N'G', N'wazato', N'N3', N'SHINKANZEN_G_N3_FOUNDATION', N'SHINKANZEN_G_N3_PURPOSE', 4),
            (N'G', N'wazawaza', N'N3', N'SHINKANZEN_G_N3_FOUNDATION', N'SHINKANZEN_G_N3_PURPOSE', 5);

        INSERT INTO @Renames VALUES
            (N'HANABIRA_G_N5_PERMISSION', N'N5', N'Cho phép và cấm', N'Cho phép, cấm và nghĩa vụ', N'Xin hoặc cho phép, nêu điều bị cấm, điều cần làm hoặc không bắt buộc.'),
            (N'HANABIRA_G_N5_ABILITY', N'N5', N'Khả năng và cách thực hiện', N'Sở thích, khả năng và ý định', N'Diễn đạt sở thích, sở trường, sở đoản, mong muốn và dự định; hỏi hoặc nói về cách thực hiện.'),
            (N'SHINKANZEN_G_N4_INTENT', N'N4', N'Mục đích và dự định', N'Mục đích, dự định và chuẩn bị', N'Diễn đạt mục đích, ý định, kế hoạch, việc chuẩn bị và hành động làm thử.'),
            (N'SHINKANZEN_G_N4_VOICE', N'N4', N'Bị động và sai khiến', N'Tác động, cho nhận và giúp đỡ', N'Diễn đạt việc chịu tác động, khiến ai làm gì, làm giúp hoặc nhận sự giúp đỡ.'),
            (N'SHINKANZEN_G_N3_PURPOSE', N'N3', N'Mục đích và đối tượng sử dụng', N'Mục đích, chủ ý và đối tượng sử dụng', N'Diễn đạt mục đích, việc cố ý làm và sự phù hợp theo đối tượng sử dụng.'),
            (N'SUPPLEMENT_V_N4_SPACE', N'N4', N'Vị trí và phạm vi', N'Vị trí và phạm vi', N'Vị trí tương đối, khoảng cách, ranh giới, phạm vi và ngoại lệ.'),
            (N'GENERAL_V_N4_NOUN', N'N4', N'Danh từ thông dụng', N'Danh từ và từ bổ nghĩa thông dụng', N'Danh từ dùng rộng và các từ chỉ kiểu, loại hoặc sự khác biệt khi bổ nghĩa cho danh từ.'),
            (N'GENERAL_V_N3_EXPRESSION', N'N3', N'Cách diễn đạt thông dụng', N'Đại từ và cách diễn đạt thông dụng', N'Đại từ, từ chỉ định và các cách nói thường dùng để hỏi, nhắc đến hoặc nhận định.');

        INSERT INTO @Retired VALUES
            (N'HANABIRA_G_N5_DESIRE', N'N5', N'Mong muốn và ý định'),
            (N'HANABIRA_G_N5_OBLIGATION', N'N5', N'Nghĩa vụ'),
            (N'SHINKANZEN_G_N4_PREPARATION', N'N4', N'Thử làm, chuẩn bị và hoàn tất'),
            (N'SHINKANZEN_G_N4_GIVING', N'N4', N'Cho, nhận và giúp đỡ'),
            (N'SHINKANZEN_G_N3_DESIRE', N'N3', N'Mong muốn và đề nghị'),
            (N'GENERAL_V_N4_PRONOUN', N'N4', N'Từ chỉ định và bổ nghĩa danh từ'),
            (N'GENERAL_V_N4_AFFIX', N'N4', N'Tiền tố và hậu tố thông dụng'),
            (N'GENERAL_V_N3_ADJECTIVE', N'N3', N'Tính từ thông dụng'),
            (N'GENERAL_V_N3_PRONOUN', N'N3', N'Đại từ và từ chỉ định');
    END;

    -- Protect administrator edits to topics or their contents and keep transfers at the same level.
    WITH Content AS (
        SELECT 'V' Kind, l.ExternalId, c.JLPTLevel, c.Id
        FROM VocabularySources l
        JOIN LearningContentSources s ON s.Id = l.SourceId
        JOIN Vocabularies c ON c.Id = l.VocabularyId
        WHERE s.Name = N'OpenJLPT' AND s.Version = N'0d1d3410bec90bd4098a7c72de820543cb4f707c'
          AND c.IsActive = 1 AND (c.UpdatedAt IS NULL OR @LastFullSeed IS NULL OR c.UpdatedAt <= @LastFullSeed)
        UNION ALL
        SELECT 'G', l.ExternalId, c.JLPTLevel, c.Id
        FROM GrammarSources l
        JOIN LearningContentSources s ON s.Id = l.SourceId
        JOIN Grammars c ON c.Id = l.GrammarId
        WHERE s.Name = N'Nihongo Mono Grammar' AND s.Version = N'ec0ba4a0ce1611c568b0e4f8a223eb8029249a25'
          AND c.IsActive = 1 AND (c.UpdatedAt IS NULL OR @LastFullSeed IS NULL OR c.UpdatedAt <= @LastFullSeed)
    )
    INSERT INTO @Eligible
    SELECT change.Kind, c.Id, previous.Id, target.Id, change.TargetOrder
    FROM @Changes change
    JOIN Content c ON c.Kind = change.Kind AND c.ExternalId = change.ExternalId AND c.JLPTLevel = change.Level
    JOIN LearningTopics target ON target.Code = change.TargetCode AND target.JLPTLevel = change.Level
        AND target.IsActive = 1 AND (target.UpdatedAt IS NULL OR (@ReviewVersion = 1 AND target.Id = @UnchangedAffixTopicId))
    LEFT JOIN LearningTopics previous ON previous.Code = change.PreviousCode AND previous.JLPTLevel = change.Level
        AND previous.IsActive = 1 AND previous.UpdatedAt IS NULL
    WHERE change.PreviousCode IS NULL
       OR (change.Kind = 'V' AND EXISTS (
           SELECT 1 FROM TopicVocabularies l WHERE l.TopicId = previous.Id AND l.VocabularyId = c.Id))
       OR (change.Kind = 'G' AND EXISTS (
           SELECT 1 FROM TopicGrammars l WHERE l.TopicId = previous.Id AND l.GrammarId = c.Id));

    INSERT INTO TopicVocabularies (TopicId, VocabularyId, OrderIndex)
    SELECT e.TargetId, e.ContentId, COALESCE(existing.LastOrder, -1) +
           ROW_NUMBER() OVER (PARTITION BY e.TargetId ORDER BY e.TargetOrder, e.ContentId)
    FROM @Eligible e
    CROSS APPLY (SELECT MAX(l.OrderIndex) LastOrder FROM TopicVocabularies l WHERE l.TopicId = e.TargetId) existing
    WHERE e.Kind = 'V' AND NOT EXISTS (
        SELECT 1 FROM TopicVocabularies l WHERE l.TopicId = e.TargetId AND l.VocabularyId = e.ContentId);

    INSERT INTO TopicGrammars (TopicId, GrammarId, OrderIndex)
    SELECT e.TargetId, e.ContentId, COALESCE(existing.LastOrder, -1) +
           ROW_NUMBER() OVER (PARTITION BY e.TargetId ORDER BY e.TargetOrder, e.ContentId)
    FROM @Eligible e
    CROSS APPLY (SELECT MAX(l.OrderIndex) LastOrder FROM TopicGrammars l WHERE l.TopicId = e.TargetId) existing
    WHERE e.Kind = 'G' AND NOT EXISTS (
        SELECT 1 FROM TopicGrammars l WHERE l.TopicId = e.TargetId AND l.GrammarId = e.ContentId);

    -- Drop a previous link only after all of its intended target links can be reached.
    DELETE l FROM TopicVocabularies l
    JOIN LearningTopics previous ON previous.Id = l.TopicId
    JOIN VocabularySources sourceLink ON sourceLink.VocabularyId = l.VocabularyId
    JOIN LearningContentSources s ON s.Id = sourceLink.SourceId
        AND s.Name = N'OpenJLPT' AND s.Version = N'0d1d3410bec90bd4098a7c72de820543cb4f707c'
    WHERE EXISTS (
        SELECT 1 FROM @Eligible e WHERE e.Kind = 'V' AND e.PreviousId = l.TopicId AND e.ContentId = l.VocabularyId)
      AND NOT EXISTS (
        SELECT 1 FROM @Changes change
        WHERE change.Kind = 'V' AND change.Level = previous.JLPTLevel
          AND change.PreviousCode = previous.Code AND change.ExternalId = sourceLink.ExternalId
          AND NOT EXISTS (
            SELECT 1 FROM LearningTopics target
            JOIN TopicVocabularies newLink ON newLink.TopicId = target.Id AND newLink.VocabularyId = l.VocabularyId
            WHERE target.Code = change.TargetCode AND target.JLPTLevel = change.Level AND target.IsActive = 1));

    DELETE l FROM TopicGrammars l
    JOIN LearningTopics previous ON previous.Id = l.TopicId
    JOIN GrammarSources sourceLink ON sourceLink.GrammarId = l.GrammarId
    JOIN LearningContentSources s ON s.Id = sourceLink.SourceId
        AND s.Name = N'Nihongo Mono Grammar' AND s.Version = N'ec0ba4a0ce1611c568b0e4f8a223eb8029249a25'
    WHERE EXISTS (
        SELECT 1 FROM @Eligible e WHERE e.Kind = 'G' AND e.PreviousId = l.TopicId AND e.ContentId = l.GrammarId)
      AND NOT EXISTS (
        SELECT 1 FROM @Changes change
        WHERE change.Kind = 'G' AND change.Level = previous.JLPTLevel
          AND change.PreviousCode = previous.Code AND change.ExternalId = sourceLink.ExternalId
          AND NOT EXISTS (
            SELECT 1 FROM LearningTopics target
            JOIN TopicGrammars newLink ON newLink.TopicId = target.Id AND newLink.GrammarId = l.GrammarId
            WHERE target.Code = change.TargetCode AND target.JLPTLevel = change.Level AND target.IsActive = 1));

    UPDATE t SET Name = rename.NewName, Description = rename.NewDescription
    FROM LearningTopics t
    JOIN @Renames rename ON rename.Code = t.Code AND rename.Level = t.JLPTLevel AND rename.PreviousName = t.Name
    WHERE t.IsActive = 1 AND t.UpdatedAt IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM LearningTopics other WHERE other.Id <> t.Id AND other.JLPTLevel = t.JLPTLevel AND other.Name = rename.NewName);

    -- Keep the old topic IDs for saved study sessions, and leave edited topics in place.
    UPDATE t SET IsActive = 0
    FROM LearningTopics t
    JOIN @Retired retired ON retired.Code = t.Code AND retired.Level = t.JLPTLevel AND retired.PreviousName = t.Name
    WHERE t.IsActive = 1 AND t.UpdatedAt IS NULL
      AND NOT EXISTS (SELECT 1 FROM TopicVocabularies l WHERE l.TopicId = t.Id)
      AND NOT EXISTS (SELECT 1 FROM TopicGrammars l WHERE l.TopicId = t.Id);

    UPDATE LearningContentSeedStates SET Version = CONVERT(nvarchar(10), @ReviewVersion), CompletedAtUtc = SYSUTCDATETIME()
    WHERE [Key] = @ReviewKey;
    IF @@ROWCOUNT = 0
        INSERT INTO LearningContentSeedStates ([Key], Version, CompletedAtUtc)
        VALUES (@ReviewKey, CONVERT(nvarchar(10), @ReviewVersion), SYSUTCDATETIME());

    SET @ReviewVersion += 1;
END;
