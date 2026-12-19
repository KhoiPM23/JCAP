using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using JCAP.Data;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations
{
    /// <summary>
    /// Filters LearnerSkillMastery records at read time so learners only see review items
    /// whose lowest associated scenario JLPT level is at or below their estimated level.
    /// Error codes (E0x) and items with unresolvable levels are always retained.
    /// </summary>
    public static class MasteryLevelFilter
    {
        public static int GetJlptRank(string? jlptLevel)
        {
            return (jlptLevel ?? string.Empty).Trim().ToUpperInvariant() switch
            {
                "N5" => 1,
                "N4" => 2,
                "N3" => 3,
                "N2" => 4,
                "N1" => 5,
                _ => 0
            };
        }

        public static async Task<List<LearnerSkillMastery>> FilterByEstimatedLevelAsync(
            AppDbContext dbContext,
            IReadOnlyList<LearnerSkillMastery> items,
            string? estimatedLevel,
            CancellationToken cancellationToken = default)
        {
            if (items.Count == 0)
                return new List<LearnerSkillMastery>();

            int maxRank = GetJlptRank(estimatedLevel);
            if (maxRank <= 0)
                return items.ToList();

            var levelMap = await ResolveLowestLevelRanksAsync(dbContext, items, cancellationToken);

            return items
                .Where(m => !levelMap.TryGetValue(m.SkillCode, out int itemRank) || itemRank <= maxRank)
                .ToList();
        }

        public static async Task<Dictionary<string, int>> ResolveLowestLevelRanksAsync(
            AppDbContext dbContext,
            IReadOnlyList<LearnerSkillMastery> items,
            CancellationToken cancellationToken = default)
        {
            var result = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            if (items.Count == 0)
                return result;

            var grammarIds = new HashSet<int>();
            var grammarCodeById = new Dictionary<int, List<string>>();
            var vocabWords = new HashSet<string>(StringComparer.Ordinal);
            var vocabCodeByWord = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);

            foreach (var item in items)
            {
                var code = item.SkillCode?.Trim();
                if (string.IsNullOrEmpty(code)) continue;

                if (code.StartsWith("GRAMMAR_", StringComparison.OrdinalIgnoreCase))
                {
                    var suffix = code["GRAMMAR_".Length..].Trim();
                    if (int.TryParse(suffix, out int gid) && gid > 0)
                    {
                        grammarIds.Add(gid);
                        if (!grammarCodeById.TryGetValue(gid, out var list))
                        {
                            list = new List<string>();
                            grammarCodeById[gid] = list;
                        }
                        list.Add(item.SkillCode!);
                    }
                }
                else if (code.StartsWith("VOCAB_", StringComparison.OrdinalIgnoreCase))
                {
                    var word = code["VOCAB_".Length..].Trim();
                    if (!string.IsNullOrEmpty(word))
                    {
                        vocabWords.Add(word);
                        if (!vocabCodeByWord.TryGetValue(word, out var list))
                        {
                            list = new List<string>();
                            vocabCodeByWord[word] = list;
                        }
                        list.Add(item.SkillCode!);
                    }
                }
            }

            if (grammarIds.Count > 0)
            {
                var grammarRows = await dbContext.TargetGrammars
                    .AsNoTracking()
                    .Where(g => grammarIds.Contains(g.Id))
                    .Select(g => new { g.Id, Level = g.ScenarioLevelConfiguration != null ? g.ScenarioLevelConfiguration.JLPTLevel : null })
                    .ToListAsync(cancellationToken);

                foreach (var row in grammarRows)
                {
                    int rank = GetJlptRank(row.Level);
                    if (rank <= 0 || !grammarCodeById.TryGetValue(row.Id, out var codes)) continue;
                    foreach (var code in codes)
                    {
                        if (!result.TryGetValue(code, out int existing) || rank < existing)
                            result[code] = rank;
                    }
                }
            }

            if (vocabWords.Count > 0)
            {
                var vocabRows = await dbContext.TargetVocabularies
                    .AsNoTracking()
                    .Where(v => vocabWords.Contains(v.Word))
                    .Select(v => new { v.Word, Level = v.ScenarioLevelConfiguration != null ? v.ScenarioLevelConfiguration.JLPTLevel : null })
                    .ToListAsync(cancellationToken);

                foreach (var row in vocabRows)
                {
                    int rank = GetJlptRank(row.Level);
                    if (rank <= 0 || string.IsNullOrEmpty(row.Word)) continue;
                    if (!vocabCodeByWord.TryGetValue(row.Word.Trim(), out var codes)) continue;
                    foreach (var code in codes)
                    {
                        if (!result.TryGetValue(code, out int existing) || rank < existing)
                            result[code] = rank;
                    }
                }
            }

            return result;
        }
    }
}
