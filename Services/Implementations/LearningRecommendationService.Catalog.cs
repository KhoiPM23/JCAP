using JCAP.DTOs.Learning;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearningRecommendationService
{
    private sealed record CatalogCandidate(int Id, string Level, bool Direct, bool Related);
    private sealed record CatalogPick(int Id, string ReasonKind, string Reason);

    // Supplement the page only. These items never become mistakes or enter a remedial quiz.
    private async Task FillCatalogSuggestionsAsync(string userId, PracticeHistory history,
        RecommendationWindow window, LearnerLearningRecommendations page, CancellationToken ct)
    {
        var needWords = page.Vocabularies.Count < VocabularyLimit || page.ChallengeVocabularies.Count < VocabularyLimit;
        var needPatterns = page.Grammars.Count < GrammarLimit || page.ChallengeGrammars.Count < GrammarLimit;
        if (!needWords && !needPatterns) return;

        var current = PracticeLevel(history.BaseRank);
        var challenge = PracticeLevel(Math.Min(history.BaseRank + 1, 3));
        var levels = new[] { current, challenge }.Distinct().ToArray();
        var lastPractice = await GetLastContentPracticeAsync(userId, ct);
        var configurations = history.RecentConfigurations;
        var dialogues = history.RecentDialogues;
        var recent = lastPractice.OrderByDescending(pair => pair.Value).ThenBy(pair => pair.Key.VocabularyId)
            .ThenBy(pair => pair.Key.GrammarId).Take(30).Select(pair => pair.Key).ToArray();
        var wordIds = recent.Where(k => k.VocabularyId.HasValue).Select(k => k.VocabularyId!.Value)
            .Concat(page.Vocabularies.Concat(page.ChallengeVocabularies).Select(w => w.Id)).Distinct().ToArray();
        var patternIds = recent.Where(k => k.GrammarId.HasValue).Select(k => k.GrammarId!.Value)
            .Concat(page.Grammars.Concat(page.ChallengeGrammars).Select(g => g.Id)).Distinct().ToArray();
        var topics = db.TopicVocabularies.Where(t => wordIds.Contains(t.VocabularyId)).Select(t => t.TopicId)
            .Union(db.TopicGrammars.Where(t => patternIds.Contains(t.GrammarId)).Select(t => t.TopicId));

        if (needWords)
        {
            var targets = db.TargetVocabularies.Where(t => configurations.Contains(t.ScenarioLevelConfigurationId)
                && t.VocabularyId != null).Select(t => t.VocabularyId!.Value)
                .Union(db.ShadowingDialogueVocabularies.Where(t => dialogues.Contains(t.ShadowingDialogueId))
                    .Select(t => t.VocabularyId));
            var related = topics.Union(db.TopicVocabularies.Where(t => targets.Contains(t.VocabularyId)).Select(t => t.TopicId));
            var words = LearnerLearningService.VisibleVocabulary(db);
            var candidates = await words.Where(w => levels.Contains(w.JLPTLevel ?? "N5"))
                .Select(w => new CatalogCandidate(w.Id, w.JLPTLevel ?? "N5", targets.Contains(w.Id),
                    w.TopicVocabularies.Any(t => t.Topic.IsActive && t.Topic.JLPTLevel == (w.JLPTLevel ?? "N5")
                        && related.Contains(t.TopicId)))).ToArrayAsync(ct);
            await FillAsync("vocabulary", candidates, VocabularyLimit, page.Vocabularies, page.ChallengeVocabularies,
                ids => words.Where(w => ids.Contains(w.Id))
                    .Select(w => new CatalogItem(w.Id, w.Word, w.Reading, w.Meaning, w.JLPTLevel, null)).ToListAsync(ct));
        }
        if (needPatterns)
        {
            var targets = db.TargetGrammars.Where(t => configurations.Contains(t.ScenarioLevelConfigurationId)
                && t.GrammarId != null).Select(t => t.GrammarId!.Value)
                .Union(db.ShadowingDialogueGrammars.Where(t => dialogues.Contains(t.ShadowingDialogueId))
                    .Select(t => t.GrammarId));
            var related = topics.Union(db.TopicGrammars.Where(t => targets.Contains(t.GrammarId)).Select(t => t.TopicId));
            var patterns = LearnerLearningService.VisibleGrammar(db);
            var candidates = await patterns.Where(g => levels.Contains(g.JLPTLevel ?? "N5"))
                .Select(g => new CatalogCandidate(g.Id, g.JLPTLevel ?? "N5", targets.Contains(g.Id),
                    g.TopicGrammars.Any(t => t.Topic.IsActive && t.Topic.JLPTLevel == (g.JLPTLevel ?? "N5")
                        && related.Contains(t.TopicId)))).ToArrayAsync(ct);
            await FillAsync("grammar", candidates, GrammarLimit, page.Grammars, page.ChallengeGrammars,
                ids => patterns.Where(g => ids.Contains(g.Id))
                    .Select(g => new CatalogItem(g.Id, g.Pattern, g.Reading, g.Meaning, g.JLPTLevel, g.Formation)).ToListAsync(ct));
        }

        async Task FillAsync(string kind, CatalogCandidate[] candidates, int limit,
            List<LearnerContentRecommendation> basic, List<LearnerContentRecommendation> harder,
            Func<int[], Task<List<CatalogItem>>> load)
        {
            // A stable daily shuffle makes focus reloads predictable. Refresh advances within the same order.
            Array.Sort(candidates, (a, b) => a.Id.CompareTo(b.Id));
            var random = new Random(RecommendationDay(window.Now).DayNumber);
            random.Shuffle(candidates);
            var basicPicks = Pick(current, basic);
            var harderPicks = Pick(challenge, harder, current == challenge ? basic.Select(b => b.Id).Concat(basicPicks.Select(b => b.Id)).ToHashSet() : null);
            var ids = basicPicks.Concat(harderPicks).Select(p => p.Id).Distinct().ToArray();
            if (ids.Length == 0) return;
            var details = (await load(ids)).ToDictionary(row => row.Id);
            Append(basic, basicPicks);
            Append(harder, harderPicks);

            List<CatalogPick> Pick(string level, List<LearnerContentRecommendation> pending, HashSet<int>? excluded = null)
            {
                var slots = limit - pending.Count;
                if (slots <= 0) return [];
                var fresh = new List<CatalogCandidate>();
                var older = new List<(int Id, DateTime Last)>();
                var cutoff = window.Now.UtcDateTime.AddDays(-7);
                foreach (var item in candidates)
                {
                    if (excluded?.Contains(item.Id) == true || item.Level != level || !window.IsVisible(kind, item.Id) || pending.Any(p => p.Id == item.Id))
                        continue;
                    var key = kind == "grammar" ? new ContentKey(null, item.Id) : new ContentKey(item.Id, null);
                    if (!lastPractice.TryGetValue(key, out var last)) fresh.Add(item);
                    else if (last <= cutoff) older.Add((item.Id, last));
                }

                if (level == challenge && current == challenge && excluded == null)
                    slots = Math.Min(slots, Math.Max(0, (fresh.Count + older.Count + 1) / 2));
                var ordered = fresh.OrderByDescending(i => i.Direct).ThenByDescending(i => i.Related);
                var picks = window.SelectPage(ordered, slots).Select(i => i.Direct
                    ? new CatalogPick(i.Id, "related", "Có trong tình huống hoặc bài Shadowing bạn đã luyện.")
                    : i.Related ? new CatalogPick(i.Id, "related", "Cùng chủ đề với nội dung bạn đã luyện.")
                    : new CatalogPick(i.Id, "new", $"Học thêm kiến thức ở trình độ {level}.")).ToList();
                if (picks.Count < slots)
                    picks.AddRange(window.SelectPage(older.OrderBy(i => i.Last), slots - picks.Count)
                        .Select(i => new CatalogPick(i.Id, "revision", "Bạn đã luyện mục này cách đây ít nhất 7 ngày.")));
                return picks;
            }

            void Append(List<LearnerContentRecommendation> items, List<CatalogPick> picks)
            {
                foreach (var pick in picks)
                    if (details.TryGetValue(pick.Id, out var item))
                        items.Add(new(item.Id, item.Text, item.Reading, item.Meaning, item.JlptLevel ?? "N5",
                            item.Formation, pick.Reason, null, null, null, [], 0) { ReasonKind = pick.ReasonKind });
            }
        }
    }

    private async Task<Dictionary<ContentKey, DateTime>> GetLastContentPracticeAsync(string userId, CancellationToken ct)
    {
        var quizzes = db.FlashcardQuizAttemptItems.Where(q => q.UserId == userId && !q.IsSkipped)
            .Select(q => new { q.VocabularyId, q.GrammarId, At = q.AnsweredAt });
        var cards = db.FlashcardReviewLogs.Where(r => r.UserId == userId)
            .Select(r => new { r.VocabularyId, r.GrammarId, At = r.ReviewedAt });
        var tasks = db.LearnerStudyPlans.Where(p => p.UserId == userId)
            .SelectMany(p => p.Weeks).SelectMany(w => w.Tasks)
            .Where(t => t.CompletedAt != null && t.ContentId != null && (t.Kind == "vocabulary" || t.Kind == "grammar"))
            .Select(t => new { VocabularyId = t.Kind == "vocabulary" ? t.ContentId : null,
                GrammarId = t.Kind == "grammar" ? t.ContentId : null, At = t.CompletedAt!.Value });
        var read = db.ContentStudies.Where(s => s.UserId == userId)
            .Select(s => new { VocabularyId = s.Kind == "vocabulary" ? (int?)s.ContentId : null,
                GrammarId = s.Kind == "grammar" ? (int?)s.ContentId : null, At = s.StudiedAt });
        return await quizzes.Concat(cards).Concat(tasks).Concat(read)
            .GroupBy(x => new { x.VocabularyId, x.GrammarId })
            .Select(g => new { g.Key.VocabularyId, g.Key.GrammarId, Last = g.Max(x => x.At) })
            .ToDictionaryAsync(x => new ContentKey(x.VocabularyId, x.GrammarId), x => x.Last, ct);
    }
}
