using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace JCAP.Services.Implementations
{
    /// <summary>
    /// Rule-based Japanese vocabulary &amp; grammar matcher supporting common verb/adjective conjugations,
    /// kana normalization, and grammar synonym/inflection matching with false-positive guards.
    /// Falls back safely to normalized literal substring matching when word class cannot be inferred.
    /// </summary>
    public static class JapaneseTermMatcher
    {
        private static readonly Regex ParentheticalRegex = new(@"[\(（\[【].*?[\)）\]】]", RegexOptions.Compiled);
        private static readonly Regex WhitespaceRegex = new(@"[\s\u3000]+", RegexOptions.Compiled);
        private static readonly Regex GrammarSplitRegex = new(@"[/／・|]", RegexOptions.Compiled);
        private static readonly Regex GrammarPlaceholderRegex = new(@"(?<![A-Za-z])(?:N|V|A|S|Adj|Verb|Noun)(?:\d)?(?=\s*[+＋のをはがにでて])", RegexOptions.Compiled | RegexOptions.IgnoreCase);

        // Common Godan verbs ending in -eru / -iru that look like Ichidan.
        private static readonly HashSet<string> GodanEruIruExceptions = new(StringComparer.Ordinal)
        {
            "帰る", "かえる", "走る", "はしる", "入る", "はいる", "切る", "きる",
            "知る", "しる", "要る", "いる", "減る", "へる", "喋る", "しゃべる",
            "滑る", "すべる", "限る", "かぎる", "焦る", "あせる", "握る", "にぎる",
            "蹴る", "ける", "参る", "まいる", "返る", "散る", "ちる", "照る", "てる",
            "練る", "ねる", "混じる", "交じる", "まじる", "嘲る", "茂る"
        };

        // Short ambiguous all-kana verbs that must only match via full suffixed forms.
        private static readonly HashSet<string> ShortAmbiguousVerbs = new(StringComparer.Ordinal)
        {
            "いる", "ある", "する", "くる", "いく", "みる", "ねる", "きる", "でる"
        };

        // Words ending in い that are actually な-adjectives or nouns, not い-adjectives.
        private static readonly HashSet<string> NonIAdjectives = new(StringComparer.Ordinal)
        {
            "きれい", "綺麗", "きらい", "嫌い", "ゆうめい", "有名", "ていねい", "丁寧",
            "げんき", "さいわい", "幸い", "あいまい", "曖昧"
        };

        // Kana rows for Ichidan detection (i-row & e-row hiragana).
        private static readonly HashSet<char> IchidanPreRuKana = new()
        {
            'い', 'き', 'ぎ', 'し', 'じ', 'ち', 'ぢ', 'に', 'ひ', 'び', 'ぴ', 'み', 'り',
            'え', 'け', 'げ', 'せ', 'ぜ', 'て', 'で', 'ね', 'へ', 'べ', 'ぺ', 'め', 'れ'
        };

        // Godan conjugation rows: (i-row, a-row, te-stem, te-suffix, ta-suffix, e-row, o-row)
        private static readonly Dictionary<char, (string I, string A, string TeStem, string Te, string Ta, string E, string O)> GodanTable = new()
        {
            ['う'] = ("い", "わ", "っ", "て", "た", "え", "お"),
            ['く'] = ("き", "か", "い", "て", "た", "け", "こ"),
            ['ぐ'] = ("ぎ", "が", "い", "で", "だ", "げ", "ご"),
            ['す'] = ("し", "さ", "し", "て", "た", "せ", "そ"),
            ['つ'] = ("ち", "た", "っ", "て", "た", "て", "と"),
            ['ぬ'] = ("に", "な", "ん", "で", "だ", "ね", "の"),
            ['ぶ'] = ("び", "ば", "ん", "で", "だ", "べ", "ぼ"),
            ['む'] = ("み", "ま", "ん", "で", "だ", "め", "も"),
            ['る'] = ("り", "ら", "っ", "て", "た", "れ", "ろ")
        };

        // Data-driven grammar synonyms (replaces hardcoded をください / をお願いします checks).
        private static readonly Dictionary<string, string[]> GrammarSynonyms = new(StringComparer.Ordinal)
        {
            ["をください"] = new[] { "をお願いします", "をお願いいたします", "をいただけますか", "ていただけますか", "ください" },
            ["をお願いします"] = new[] { "をください", "をお願いいたします", "お願いします" },
            ["てもいいですか"] = new[] { "てもかまいませんか", "てもよろしいですか", "ていいですか", "てもいい", "でもいいですか", "でもよろしいですか", "でいいですか", "でもいい" },
            ["てください"] = new[] { "ていただけますか", "ていただけませんか", "てくれませんか", "て下さい", "でください", "でいただけますか", "で下さい" },
            ["なければなりません"] = new[] { "なければいけません", "なければならない", "なきゃ", "ないと" },
            ["ことができます"] = new[] { "ことができる", "ことができますか", "ことができません", "ことができない" },
            ["ています"] = new[] { "ている", "ていません", "ていました", "ていない", "ていた", "でいます", "でいる", "でいません", "でいました", "でいない", "でいた" },
            ["たいです"] = new[] { "たい", "たくない", "たかった", "たくありません" },
            ["ませんか"] = new[] { "ましょう", "ましょうか" },
            ["ほうがいいです"] = new[] { "ほうがいい", "方がいいです", "方がいい" },
            ["と思います"] = new[] { "と思う", "と思っています", "と思っています" }
        };

        /// <summary>
        /// Checks whether learner utterance text contains the target vocabulary word (or its reading / conjugated form).
        /// </summary>
        public static bool MatchesVocabulary(string? utteranceText, string? word, string? reading = null)
        {
            if (string.IsNullOrWhiteSpace(utteranceText)) return false;

            var normalizedText = NormalizeText(utteranceText);
            if (string.IsNullOrEmpty(normalizedText)) return false;
            var kanaText = KatakanaToHiragana(normalizedText);

            if (!string.IsNullOrWhiteSpace(word))
            {
                if (MatchesSingleTerm(normalizedText, kanaText, word))
                    return true;
            }

            if (!string.IsNullOrWhiteSpace(reading))
            {
                if (MatchesSingleTerm(normalizedText, kanaText, reading, isReading: true))
                    return true;
            }

            return false;
        }

        /// <summary>
        /// Checks whether learner utterance text uses the target grammar pattern (splitting variants,
        /// handling synonyms and basic polite/plain inflections).
        /// </summary>
        public static bool MatchesGrammar(string? utteranceText, string? pattern)
        {
            if (string.IsNullOrWhiteSpace(utteranceText) || string.IsNullOrWhiteSpace(pattern))
                return false;

            var normalizedText = NormalizeText(utteranceText);
            if (string.IsNullOrEmpty(normalizedText)) return false;
            var kanaText = KatakanaToHiragana(normalizedText);

            var segments = GrammarSplitRegex.Split(pattern);
            foreach (var rawSegment in segments)
            {
                var cleaned = CleanGrammarSegment(rawSegment);
                if (string.IsNullOrEmpty(cleaned)) continue;

                if (MatchesNormalizedCandidate(normalizedText, kanaText, cleaned))
                    return true;

                // Check data-driven synonyms
                if (GrammarSynonyms.TryGetValue(cleaned, out var synonyms))
                {
                    foreach (var syn in synonyms)
                    {
                        if (MatchesNormalizedCandidate(normalizedText, kanaText, syn))
                            return true;
                    }
                }

                // Also try inflected variants of the grammar tail (e.g., ～たいです, ～ています, verb-ended patterns)
                foreach (var variant in GenerateGrammarVariants(cleaned))
                {
                    if (MatchesNormalizedCandidate(normalizedText, kanaText, variant))
                        return true;
                }
            }

            return false;
        }

        /// <summary>
        /// General keyword matcher (used by shadowing / adaptive weak-keyword matching).
        /// Handles formatted skill names like "Từ vựng: 食べる (ăn)" or raw Japanese/Vietnamese keywords.
        /// </summary>
        public static bool MatchesKeyword(string? text, string? keyword)
        {
            if (string.IsNullOrWhiteSpace(text) || string.IsNullOrWhiteSpace(keyword))
                return false;

            var clean = CleanTerm(keyword);
            if (string.IsNullOrEmpty(clean)) return false;

            if (ContainsJapanese(clean))
            {
                return MatchesVocabulary(text, clean) || MatchesGrammar(text, clean);
            }

            return text.Contains(clean, StringComparison.OrdinalIgnoreCase);
        }

        private static bool MatchesSingleTerm(string normalizedText, string kanaText, string rawTerm, bool isReading = false)
        {
            var cleaned = CleanTerm(rawTerm);
            if (string.IsNullOrEmpty(cleaned)) return false;

            // Split slash-separated dictionary entries like "食べる/たべる" or "大きい・おおきい"
            var parts = GrammarSplitRegex.Split(cleaned);
            foreach (var part in parts)
            {
                var term = part.Trim();
                if (string.IsNullOrEmpty(term)) continue;

                // Exact normalized match (always safe fallback)
                if (MatchesNormalizedCandidate(normalizedText, kanaText, term, preferKana: isReading))
                    return true;

                // Skip conjugation expansion for non-Japanese terms
                if (!ContainsJapanese(term))
                    continue;

                var variants = GenerateConjugatedVariants(term);
                foreach (var variant in variants)
                {
                    if (MatchesNormalizedCandidate(normalizedText, kanaText, variant, preferKana: isReading))
                        return true;
                }
            }

            return false;
        }

        private static bool MatchesNormalizedCandidate(string normalizedText, string kanaText, string candidate, bool preferKana = false)
        {
            if (string.IsNullOrEmpty(candidate)) return false;

            if (normalizedText.Contains(candidate, StringComparison.OrdinalIgnoreCase))
                return true;

            // For reading / kana comparison, compare katakana-folded hiragana if candidate is safe length
            if (preferKana || !ContainsKanji(candidate))
            {
                var kanaCandidate = KatakanaToHiragana(candidate);
                if (kanaCandidate.Length >= 2 && kanaText.Contains(kanaCandidate, StringComparison.Ordinal))
                    return true;
            }

            return false;
        }

        /// <summary>
        /// Generates safe conjugated surface forms from a Japanese dictionary-form word.
        /// Never emits bare 1-char stems to prevent false positives.
        /// </summary>
        public static IReadOnlyList<string> GenerateConjugatedVariants(string rawTerm)
        {
            var term = CleanTerm(rawTerm);
            var results = new HashSet<string>(StringComparer.Ordinal);
            if (string.IsNullOrEmpty(term) || !ContainsJapanese(term))
                return Array.Empty<string>();

            // 1. Exact irregulars
            if (term is "する")
            {
                AddRange(results, "します", "しません", "しました", "しませんでした", "して", "した", "しない", "しなかった", "しよう", "すれば", "できる", "できます", "できません");
                return results.ToList();
            }

            if (term is "来る" or "くる")
            {
                AddRange(results, "来ます", "来ません", "来ました", "来て", "来た", "来ない", "来なかった", "来られる", "来よう",
                    "きます", "きません", "きました", "きて", "きた", "こない", "こなかった");
                return results.ToList();
            }

            if (term is "行く" or "いく")
            {
                AddRange(results, "行きます", "行きません", "行きました", "行かない", "行かなかった", "行って", "行った", "行け", "行こう", "行きたい",
                    "いきます", "いきません", "いきました", "いかない", "いって", "いった", "いこう", "いきたい");
                return results.ToList();
            }

            if (term is "ある" or "有る")
            {
                AddRange(results, "あります", "ありません", "ありました", "あって", "あった", "あれば");
                return results.ToList();
            }

            if (term is "いる" or "居る")
            {
                AddRange(results, "います", "いません", "いました", "いて", "いた", "いない", "いなかった");
                return results.ToList();
            }

            if (term is "いい" or "よい" or "良い")
            {
                AddRange(results, "いいです", "よい", "よく", "よくない", "よかった", "よければ", "良い", "良く", "良かった");
                return results.ToList();
            }

            // 2. Suru compound verbs: Nする (e.g., 注文する, 勉強する, コピーする)
            if (term.Length >= 3 && term.EndsWith("する", StringComparison.Ordinal))
            {
                var nounPart = term[..^2];
                // Allow nounPart itself if it has Kanji or >= 2 chars (e.g., 注文, コピー, べんきょう)
                if (ContainsKanji(nounPart) || nounPart.Length >= 2)
                {
                    results.Add(nounPart);
                    AddRange(results,
                        nounPart + "します", nounPart + "しません", nounPart + "しました",
                        nounPart + "して", nounPart + "した", nounPart + "しない",
                        nounPart + "しよう", nounPart + "すれば", nounPart + "したい",
                        nounPart + "できる", nounPart + "できます");
                }
                return results.ToList();
            }

            // 3. Na-adjective explicitly ending in な (e.g., 静かな, 便利な)
            if (term.Length >= 3 && term.EndsWith("な", StringComparison.Ordinal))
            {
                var stem = term[..^1];
                if (IsSafeStem(stem))
                {
                    AddRange(results, stem, stem + "な", stem + "に", stem + "で", stem + "だ", stem + "です", stem + "じゃ", stem + "では");
                }
                return results.ToList();
            }

            // 4. I-adjectives (e.g., 高い, おいしい, 暑い)
            if (term.Length >= 2 && term.EndsWith("い", StringComparison.Ordinal) && !NonIAdjectives.Contains(term))
            {
                var stem = term[..^1];
                // Guard: all-kana 2-char words ending in い (e.g., はい, あい) should NOT conjugate as adjectives
                if (IsSafeVerbOrAdjStem(stem, term))
                {
                    AddRange(results,
                        stem + "く", stem + "くない", stem + "くありません",
                        stem + "かった", stem + "かったら", stem + "ければ",
                        stem + "くて", stem + "さ", term + "です");
                }
            }

            // 5. Verbs (Ichidan & Godan)
            char lastChar = term[^1];
            if (term.Length >= 2 && GodanTable.ContainsKey(lastChar))
            {
                var stem = term[..^1];
                if (!IsSafeVerbOrAdjStem(stem, term))
                    return results.ToList();

                // Short all-kana ambiguous verbs must have explicit suffixes (>= 3 chars total)
                bool isShortAmbiguous = ShortAmbiguousVerbs.Contains(term);

                bool looksIchidan = lastChar == 'る'
                    && !GodanEruIruExceptions.Contains(term)
                    && (IsIchidanCandidate(term));

                if (looksIchidan)
                {
                    AddIchidanForms(results, stem, isShortAmbiguous);
                }

                // Also add Godan forms when it's not clearly pure Ichidan (or is in Godan exceptions)
                if (!looksIchidan)
                {
                    AddGodanForms(results, stem, lastChar, isShortAmbiguous);
                }
            }

            return results.ToList();
        }

        private static bool IsIchidanCandidate(string term)
        {
            if (term.Length < 2 || term[^1] != 'る') return false;
            char prev = term[^2];

            // Standard e-row / i-row hiragana before る (e.g., 食べる, 見る -> prev is kanji for 見る, handled below)
            if (IchidanPreRuKana.Contains(prev))
                return true;

            // Common 2-char Kanji+る Ichidan verbs (見る, 寝る, 着る, 出る, 似る, 煮る, 居る)
            return term is "見る" or "寝る" or "着る" or "出る" or "似る" or "煮る";
        }

        private static void AddIchidanForms(HashSet<string> results, string stem, bool requireLongSuffix)
        {
            AddRange(results,
                stem + "ます", stem + "ません", stem + "ました", stem + "ませんでした",
                stem + "ない", stem + "なかった", stem + "られる", stem + "られます",
                stem + "よう", stem + "ましょう", stem + "れば", stem + "たい", stem + "たく");

            if (!requireLongSuffix || stem.Length >= 2 || ContainsKanji(stem))
            {
                AddRange(results, stem + "て", stem + "た", stem + "ろ");
            }
        }

        private static void AddGodanForms(HashSet<string> results, string stem, char lastChar, bool requireLongSuffix)
        {
            if (!GodanTable.TryGetValue(lastChar, out var row)) return;

            AddRange(results,
                stem + row.I + "ます",
                stem + row.I + "ません",
                stem + row.I + "ました",
                stem + row.I + "ませんでした",
                stem + row.I + "たい",
                stem + row.I + "ましょう",
                stem + row.A + "ない",
                stem + row.A + "なかった",
                stem + row.E + "ます",
                stem + row.E + "る",
                stem + row.E + "ば",
                stem + row.O + "う");

            if (!requireLongSuffix || stem.Length >= 2 || ContainsKanji(stem))
            {
                AddRange(results,
                    stem + row.TeStem + row.Te,
                    stem + row.TeStem + row.Ta);
            }
        }

        private static IEnumerable<string> GenerateGrammarVariants(string cleanedGrammar)
        {
            var variants = new HashSet<string>(StringComparer.Ordinal);

            // Voiced te-form counterpart (～て... -> ～で... for ぬ/ぶ/む/ぐ verbs like 住んでいます, 飲んでください)
            if (cleanedGrammar.StartsWith("て", StringComparison.Ordinal) && cleanedGrammar.Length >= 3)
            {
                variants.Add("で" + cleanedGrammar[1..]);
            }

            if (cleanedGrammar.EndsWith("です", StringComparison.Ordinal) && cleanedGrammar.Length > 2)
            {
                variants.Add(cleanedGrammar[..^2]);
            }
            else if (cleanedGrammar.EndsWith("ます", StringComparison.Ordinal) && cleanedGrammar.Length > 2)
            {
                var stem = cleanedGrammar[..^2];
                variants.Add(stem + "ません");
                variants.Add(stem + "ました");
                variants.Add(stem + "ませんでした");
                variants.Add(stem + "ましょう");
            }
            else if (cleanedGrammar.EndsWith("ください", StringComparison.Ordinal) && cleanedGrammar.Length > 4)
            {
                var stem = cleanedGrammar[..^4];
                variants.Add(stem + "下さい");
                variants.Add(stem + "いただけますか");
            }

            return variants;
        }

        private static bool IsSafeStem(string stem)
            => !string.IsNullOrEmpty(stem) && (stem.Length >= 2 || ContainsKanji(stem));

        private static bool IsSafeVerbOrAdjStem(string stem, string fullTerm)
        {
            if (string.IsNullOrEmpty(stem)) return false;
            // All-kana words shorter than 3 chars (e.g., はい, あう, みる): only allow if it's in explicit known verbs, not random 2-char kana nouns/interjections.
            if (!ContainsKanji(fullTerm) && fullTerm.Length < 3)
                return ShortAmbiguousVerbs.Contains(fullTerm);

            return stem.Length >= 2 || ContainsKanji(stem);
        }

        public static string NormalizeText(string? input)
        {
            if (string.IsNullOrWhiteSpace(input)) return string.Empty;
            var nfkc = input.Normalize(NormalizationForm.FormKC);
            return WhitespaceRegex.Replace(nfkc, string.Empty).Trim();
        }

        public static string CleanTerm(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
            var nfkc = raw.Normalize(NormalizationForm.FormKC);
            var noParens = ParentheticalRegex.Replace(nfkc, string.Empty);
            var noTilde = noParens.Replace("～", string.Empty).Replace("~", string.Empty).Replace("〜", string.Empty);
            return WhitespaceRegex.Replace(noTilde, string.Empty).Trim();
        }

        private static string CleanGrammarSegment(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
            var nfkc = raw.Normalize(NormalizationForm.FormKC);
            var noParens = ParentheticalRegex.Replace(nfkc, string.Empty);
            var noPlaceholders = GrammarPlaceholderRegex.Replace(noParens, string.Empty);
            var cleaned = noPlaceholders
                .Replace("～", string.Empty)
                .Replace("~", string.Empty)
                .Replace("〜", string.Empty)
                .Replace("…", string.Empty)
                .Replace("+", string.Empty)
                .Replace("＋", string.Empty);
            return WhitespaceRegex.Replace(cleaned, string.Empty).Trim();
        }

        public static string KatakanaToHiragana(string input)
        {
            if (string.IsNullOrEmpty(input)) return string.Empty;
            var sb = new StringBuilder(input.Length);
            foreach (var c in input)
            {
                if (c >= '\u30A1' && c <= '\u30F6')
                    sb.Append((char)(c - 0x60));
                else
                    sb.Append(c);
            }
            return sb.ToString();
        }

        private static bool ContainsKanji(string s)
        {
            foreach (var c in s)
            {
                if ((c >= '\u4E00' && c <= '\u9FFF') || (c >= '\u3400' && c <= '\u4DBF'))
                    return true;
            }
            return false;
        }

        private static bool ContainsJapanese(string s)
        {
            foreach (var c in s)
            {
                if ((c >= '\u3040' && c <= '\u30FF') || (c >= '\u4E00' && c <= '\u9FFF') || (c >= '\u3400' && c <= '\u4DBF'))
                    return true;
            }
            return false;
        }

        private static void AddRange(HashSet<string> set, params string[] items)
        {
            foreach (var item in items)
            {
                if (!string.IsNullOrEmpty(item))
                    set.Add(item);
            }
        }
    }
}
