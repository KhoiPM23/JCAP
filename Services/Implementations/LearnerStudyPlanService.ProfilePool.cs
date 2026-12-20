using JCAP.Data;
using JCAP.DTOs.Roleplay;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService
{
    private Dictionary<string, List<PlannedActivity>>? profilePool;
    private HashSet<string> focusKinds = [];

    internal static HashSet<string> GetFocusKinds(AdaptiveSkillScoresDto scores)
    {
        var axes = new (string Kind, double? Value)[]
        {
            ("conversation", scores.Style), ("conversation", scores.Reflex ?? scores.Fluency),
            ("conversation", scores.Autonomy), ("shadowing", scores.Pronunciation),
            ("grammar", scores.Grammar), ("vocabulary", scores.Vocabulary)
        };
        var groups = axes.Where(x => x.Value.HasValue).GroupBy(x => x.Kind)
            .Select(g => (Kind: g.Key, Score: g.Min(x => x.Value!.Value))).ToList();
        if (groups.Count < 2) return [];
        var minimum = groups.Min(x => x.Score);
        if (minimum >= 80 || groups.All(x => x.Score <= minimum + 5)) return [];
        var focus = groups.Where(x => x.Score <= minimum + 5).Select(x => x.Kind).ToHashSet();
        if (focus.Contains("grammar") || focus.Contains("vocabulary")) focus.UnionWith(["flashcard", "quiz"]);
        return focus;
    }

    private async Task<Dictionary<string, List<PlannedActivity>>> BuildProfilePoolAsync(
        string userId, string level, CancellationToken ct)
    {
        var pool = Activities.Keys.ToDictionary(kind => kind, _ => new List<PlannedActivity>());
        var profile = adaptive!;
        var scenarioIds = profile.RecommendedScenarios.Select(s => s.ScenarioId).ToArray();
        var versions = await db.ScenarioLevelConfigurations.AsNoTracking()
            .Where(v => v.Status == "Published" && v.Scenario!.IsActive && scenarioIds.Contains(v.ScenarioId))
            .Select(v => new { v.ScenarioId, v.JLPTLevel, v.CreditCost, Title = v.Title == "" ? v.Scenario!.Title : v.Title })
            .ToListAsync(ct);
        pool["conversation"] = (from r in profile.RecommendedScenarios
            join v in versions on new { r.ScenarioId, Level = r.RecommendedLevel } equals new { v.ScenarioId, Level = v.JLPTLevel }
            select new PlannedActivity("conversation", v.Title, $"{r.ReasonVi} · {v.CreditCost} credit", v.JLPTLevel, v.ScenarioId, true))
            .DistinctBy(a => a.ContentId).ToList();

        var now = clock.GetUtcNow().UtcDateTime;
        var dialogues = await db.ShadowingDialogues.AsNoTracking().Where(d => d.IsActive && d.JLPTLevel == level
            && (d.Scenario == null || d.Scenario.IsActive) && d.Sentences.Any(s => s.JapaneseText != ""))
            .Select(d => new { d.Id, d.Title }).ToListAsync(ct);
        var ids = dialogues.Select(d => d.Id).ToArray();
        var history = await db.ShadowingPracticeSessions.AsNoTracking()
            .Where(s => s.UserId == userId && s.IsActive && ids.Contains(s.ShadowingDialogueId))
            .OrderByDescending(s => s.CompletedAt).ThenByDescending(s => s.Id)
            .Select(s => new { s.ShadowingDialogueId, s.WeightedOverallScore, s.CompletedAt }).ToListAsync(ct);
        var latest = history.DistinctBy(s => s.ShadowingDialogueId).ToDictionary(s => s.ShadowingDialogueId);
        var (_, matches, focus) = await recommendations.ShadowingEvidenceAsync(userId, ids, true, ct);
        var ranked = dialogues.Select(d =>
        {
            latest.TryGetValue(d.Id, out var last);
            var recommended = profile.RecommendedShadowings.FindIndex(s => s.DialogueId == d.Id);
            var sound = focus.OrderByDescending(type => matches.GetValueOrDefault((d.Id, type)))
                .FirstOrDefault(type => matches.ContainsKey((d.Id, type)));
            int tier = sound != null ? 0 : last?.WeightedOverallScore < 60 ? 1 : recommended >= 0 ? 2 : 3;
            var reason = tier switch
            {
                0 => $"Luyện {ShadowingSessionInsightsService.FocusLabel(sound!)} sau lỗi lặp lại ở nhiều câu.",
                1 => $"Ôn lại bài đã nộp đạt {last!.WeightedOverallScore}/100.",
                2 => profile.RecommendedShadowings[recommended].ReasonVi,
                _ => $"Bài Shadowing phù hợp trình độ {level}."
            };
            return new { d.Id, d.Title, Tier = tier, Reason = reason, Last = last?.CompletedAt, Rank = recommended,
                Count = sound == null ? 0 : matches[(d.Id, sound)] };
        }).OrderBy(d => d.Tier).ThenByDescending(d => d.Count).ThenBy(d => d.Tier == 2 ? d.Rank : 0)
            .ThenBy(d => d.Last).ThenBy(d => d.Id);
        foreach (var d in ranked)
            pool["shadowing"].Add(new("shadowing", d.Title, d.Reason, level, d.Id, true,
                AvailableOn: FirstAvailableDay(d.Last, now), Priority: d.Tier));

        var (review, _) = await ProfileReviewPool.ReadAsync(db, userId, profile.EstimatedJlptLevel, now, ct);
        var bookmarks = await db.LearnerBookmarks.AsNoTracking().Where(b => b.UserId == userId)
            .OrderByDescending(b => b.CreatedAt).ThenBy(b => b.Id).Select(b => new { b.VocabularyId, b.GrammarId }).ToListAsync(ct);
        var words = review.Where(m => m.SkillCode.StartsWith("VOCAB_", StringComparison.OrdinalIgnoreCase))
            .Select(m => m.SkillCode[6..].Trim()).Distinct().ToArray();
        var targets = review.Select(m => ParseGrammarTarget(m.SkillCode)).OfType<int>().Distinct().ToArray();
        var grammarTargets = await db.TargetGrammars.AsNoTracking().Where(t => targets.Contains(t.Id))
            .Select(t => new { t.Id, t.GrammarId, t.Pattern }).ToDictionaryAsync(t => t.Id, ct);
        var wordTargets = await db.TargetVocabularies.AsNoTracking().Where(t => words.Contains(t.Word) && t.VocabularyId.HasValue)
            .Select(t => new { t.Word, Id = t.VocabularyId!.Value }).Distinct().ToListAsync(ct);
        var wordIds = bookmarks.Select(b => b.VocabularyId).OfType<int>().Concat(wordTargets.Select(t => t.Id)).Distinct().ToArray();
        var grammarIds = bookmarks.Select(b => b.GrammarId).Concat(grammarTargets.Values.Select(t => t.GrammarId)).OfType<int>().ToArray();
        var textPatterns = review.Where(m => m.SkillCode.StartsWith("GRAMMAR_", StringComparison.OrdinalIgnoreCase)
            && ParseGrammarTarget(m.SkillCode) == null).Select(m => m.SkillCode[8..].Trim()).ToArray();
        var patterns = grammarTargets.Values.Where(t => !t.GrammarId.HasValue).Select(t => t.Pattern).Concat(textPatterns).ToArray();
        var vocab = await LearnerLearningService.VisibleVocabulary(db).Where(v => wordIds.Contains(v.Id) || words.Contains(v.Word))
            .OrderBy(v => v.Id).Select(v => new { v.Id, Text = v.Word, Level = v.JLPTLevel ?? level }).ToListAsync(ct);
        var gram = await LearnerLearningService.VisibleGrammar(db).Where(g => grammarIds.Contains(g.Id) || patterns.Contains(g.Pattern))
            .OrderBy(g => g.Id).Select(g => new { g.Id, Text = g.Pattern, Level = g.JLPTLevel ?? level }).ToListAsync(ct);
        var keys = new List<string>();
        var seen = new HashSet<string>();
        void Add(string kind, int id, string title, string jlpt, string reason)
        {
            var key = (kind == "grammar" ? "g_" : "v_") + id;
            if (!seen.Add(key)) return;
            keys.Add(key);
            pool[kind].Add(new(kind, title, reason, jlpt, id, true));
        }
        foreach (var m in review)
        {
            var reason = m.NextRecommendedReviewUtc <= now ? "Đến hạn ôn trong hồ sơ năng lực." : "Ôn lại kiến thức trong hồ sơ năng lực.";
            if (m.SkillCode.StartsWith("VOCAB_", StringComparison.OrdinalIgnoreCase))
            {
                var term = m.SkillCode[6..].Trim();
                var linked = wordTargets.Where(t => t.Word == term).Select(t => t.Id).ToHashSet();
                var items = linked.Count > 0 ? vocab.Where(v => linked.Contains(v.Id)) : vocab.Where(v => v.Text == term).Take(1);
                foreach (var v in items) Add("vocabulary", v.Id, v.Text, v.Level, reason);
            }
            else if (ParseGrammarTarget(m.SkillCode) is int id && grammarTargets.TryGetValue(id, out var t))
            {
                var pattern = gram.FirstOrDefault(g => t.GrammarId.HasValue ? g.Id == t.GrammarId : g.Text == t.Pattern);
                if (pattern != null) Add("grammar", pattern.Id, pattern.Text, pattern.Level, reason);
            }
            else if (m.SkillCode.StartsWith("GRAMMAR_", StringComparison.OrdinalIgnoreCase) &&
                gram.FirstOrDefault(g => g.Text == m.SkillCode[8..].Trim()) is { } pattern)
                Add("grammar", pattern.Id, pattern.Text, pattern.Level, reason);
        }
        foreach (var b in bookmarks)
        {
            if (b.VocabularyId.HasValue && vocab.FirstOrDefault(v => v.Id == b.VocabularyId) is { } v)
                Add("vocabulary", v.Id, v.Text, v.Level, "Từ vựng đã lưu.");
            if (b.GrammarId.HasValue && gram.FirstOrDefault(g => g.Id == b.GrammarId) is { } g)
                Add("grammar", g.Id, g.Text, g.Level, "Ngữ pháp đã lưu.");
        }
        foreach (var batch in keys.Chunk(StudyPlanDeck.Limit))
        {
            foreach (var kind in new[] { "flashcard", "quiz" })
                pool[kind].Add(new(kind, $"{Activities[kind].Title} · {batch.Length} mục", "Ôn học liệu từ hồ sơ năng lực.",
                    level, null, true, string.Join(',', batch)));
        }
        return pool;
    }

    private DateOnly? FirstAvailableDay(DateTime? last, DateTime now)
    {
        if (!last.HasValue || last.Value.AddHours(24) <= now) return null;
        var ready = last.Value.AddHours(24);
        var day = LocalDate(ready);
        // The current day is displayed immediately. Future days use the selected study hour.
        return day == LocalDate(now) || StartUtc(day).AddMinutes(startMinute) < ready ? day.AddDays(1) : day;
    }

    private int startMinute;
    private static int? ParseGrammarTarget(string code) =>
        code.StartsWith("GRAMMAR_", StringComparison.OrdinalIgnoreCase) && int.TryParse(code[8..], out var id) ? id : null;
}

internal static class StudyPlanDeck
{
    internal const int Limit = 20;

    internal static async Task<string[]> ReadAsync(AppDbContext db, string userId, Guid taskId, string kind, CancellationToken ct)
    {
        var keys = await (from t in db.LearnerStudyTasks
            join w in db.LearnerStudyWeeks on t.WeekId equals w.Id
            join p in db.LearnerStudyPlans on w.PlanId equals p.Id
            where t.Id == taskId && t.Kind == kind && p.UserId == userId && t.SkippedAt == null
            select t.CardKeys).SingleOrDefaultAsync(ct);
        return keys?.Split(',', StringSplitOptions.RemoveEmptyEntries) ?? [];
    }
}
