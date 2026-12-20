using System.Text.Json;

using JCAP.Data;

using JCAP.DTOs.Common;

using JCAP.DTOs.Roleplay;

using JCAP.DTOs.Scenario;

using JCAP.Models;

using JCAP.Services.Interfaces;

using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations

{

    public partial class RoleplayResultService : IRoleplayResultService

    {
        private static DateTime AsUtc(DateTime value)

        {

            // SQL Server datetime2 does not preserve DateTime.Kind. Roleplay timestamps are

            // stored in UTC, so restore the kind before JSON serialization to emit the "Z"

            // suffix and prevent browsers from interpreting UTC values as local time.

            return value.Kind == DateTimeKind.Utc

                ? value

                : DateTime.SpecifyKind(value, DateTimeKind.Utc);

        }

        private static string ExtractMissionTarget(string? criteriaJson)

        {

            if (string.IsNullOrWhiteSpace(criteriaJson)) return string.Empty;

            try

            {

                using var doc = JsonDocument.Parse(criteriaJson);

                if (doc.RootElement.TryGetProperty("target", out var targetProp))

                {

                    return targetProp.GetString() ?? string.Empty;

                }

            }

            catch

            {

                // Safe fallback

            }

            return string.Empty;

        }

        private static ApiResponse<CompleteRoleplaySessionResponseDto> BuildCompleteResponse(

            int resultId,

            bool isExistingResult,

            bool isMockEvaluation)

        {

            var message = isExistingResult

                ? "Phiên luyện tập đã được hoàn tất trước đó."

                : "Hoàn tất và lưu kết quả luyện tập thành công.";

            return ApiResponse<CompleteRoleplaySessionResponseDto>.Ok(new CompleteRoleplaySessionResponseDto

            {

                ResultId = resultId,

                IsExistingResult = isExistingResult,

                IsMockEvaluation = isMockEvaluation

            }, message);

        }

        private static bool IsLegacyMockResult(RoleplayResult result)

        {

            return result.OverallScore == 80

                && result.GrammarScore == 80

                && result.VocabularyScore == 80

                && result.ImpressionScore == 80

                && string.Equals(

                    result.GeneralFeedbackText,

                    LegacyMockFeedback,

                    StringComparison.Ordinal);

        }

        private static string NormalizeGrammarPattern(string? pattern)
        {
            if (string.IsNullOrWhiteSpace(pattern)) return string.Empty;
            var cleaned = pattern;
            cleaned = cleaned.Replace("～", "").Replace("~", "").Replace("〜", "");
            cleaned = System.Text.RegularExpressions.Regex.Replace(cleaned, @"\[.*?\]|［.*?］|\(.*?\)|（.*?）", "");
            cleaned = cleaned.Replace("+", "").Replace("＋", "");
            cleaned = cleaned.Trim(' ', '\t', '　', '。', '、', '?', '？', '.', ',');
            return string.IsNullOrWhiteSpace(cleaned) ? pattern.Trim() : cleaned;
        }

        private static int GetJlptNumericRank(string? level)
        {
            if (string.IsNullOrWhiteSpace(level)) return 5;
            var upper = level.Trim().ToUpperInvariant();
            if (upper.Contains("N1")) return 1;
            if (upper.Contains("N2")) return 2;
            if (upper.Contains("N3")) return 3;
            if (upper.Contains("N4")) return 4;
            return 5;
        }

        private static string StripRubyTags(string? input)
        {
            if (string.IsNullOrEmpty(input)) return string.Empty;
            var text = System.Text.RegularExpressions.Regex.Replace(input, @"<rt>.*?</rt>|<rp>.*?</rp>", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Singleline);
            text = System.Text.RegularExpressions.Regex.Replace(text, @"</?ruby[^>]*>", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
            return text;
        }

        private static string ToHiragana(string? s)
        {
            if (string.IsNullOrEmpty(s)) return string.Empty;
            var sb = new System.Text.StringBuilder(s.Length);
            foreach (var c in s)
            {
                sb.Append(c >= '\u30A1' && c <= '\u30F6' ? (char)(c - 0x60) : c);
            }
            return sb.ToString();
        }

        private static string CleanTargetVocabulary(string word)
        {
            var cleaned = System.Text.RegularExpressions.Regex.Replace(word, @"[\(（\[［].*?[\)）\]］]", "").Trim();
            cleaned = cleaned.Replace("～", "").Replace("~", "").Replace("〜", "").Trim();
            return cleaned;
        }

        private static bool IsKanji(char c) => c >= '\u4E00' && c <= '\u9FFF';

        private static bool IsEorIRowKana(char c)
        {
            const string eiRow = "いしちにひみりぎじぢびぴえけせてねへめれげぜでべぺ";
            return eiRow.IndexOf(c) >= 0;
        }

        private static (bool Matched, string? MatchedExpression) MatchConjugatedTerm(string text, string term)
        {
            if (string.IsNullOrWhiteSpace(text) || string.IsNullOrWhiteSpace(term))
                return (false, null);

            // 1. Khớp trực tiếp (ưu tiên từ dài >= 2 hoặc kanji)
            if ((term.Length >= 2 || IsKanji(term[0])) && text.Contains(term, StringComparison.OrdinalIgnoreCase))
            {
                return (true, term);
            }

            // 2. Động từ する (VD: 注文する -> 注文し / 注文さ / 注文せ / 注文)
            if ((term.EndsWith("する") || term.EndsWith("します")) && term.Length >= 4)
            {
                var stem = term.EndsWith("します") ? term[..^3] : term[..^2];
                if (stem.Length >= 2)
                {
                    var m = System.Text.RegularExpressions.Regex.Match(
                        text,
                        System.Text.RegularExpressions.Regex.Escape(stem) + @"(?:し(?:ます|ました|ません|て|た|たい|ない|よう)?|さ(?:れる|れた|せる)|せ(?:る|ます)|でき(?:る|ます)|いたし(?:ます|ました))?");
                    if (m.Success) return (true, m.Value);
                }
            }

            // 3. Động từ bất quy tắc phổ biến
            if (term is "行く" or "いく")
            {
                var m = System.Text.RegularExpressions.Regex.Match(text, @"(?:行|い)(?:き|っ|か|け|こ|く)(?:ます|ました|ません|て|た|たい|ない|ば)?");
                if (m.Success) return (true, m.Value);
            }
            if (term is "来る" or "くる")
            {
                var m = System.Text.RegularExpressions.Regex.Match(text, @"(?:来|き|こ)(?:ます|ました|ません|て|た|たい|ない|られ(?:る|ます))");
                if (m.Success) return (true, m.Value);
            }

            // 4. Động từ nhóm 2 (Ichidan) & nhóm 1 (Godan)
            if (term.Length >= 2)
            {
                var last = term[^1];
                var stem = term[..^1];

                // Ichidan (VD: 食べる -> 食べ / 食べました / 食べて / 食べたい)
                if (last == 'る' && stem.Length >= 2 && IsEorIRowKana(stem[^1]))
                {
                    var m = System.Text.RegularExpressions.Regex.Match(
                        text,
                        System.Text.RegularExpressions.Regex.Escape(stem) + @"(?:ます|ました|ません|ませんでした|て|た|ない|なかった|たい|たく|られ|させ|よう|れば|る)?");
                    if (m.Success && m.Value.Length >= 2) return (true, m.Value);
                }

                // Godan endings (an toàn cả khi stem là 1 kanji nhờ bắt buộc đi kèm đuôi chia thể)
                string? godanClass = last switch
                {
                    'う' => "い|っ|わ|え|お|う",
                    'く' => "き|い|か|け|こ|く",
                    'ぐ' => "ぎ|い|が|げ|ご|ぐ",
                    'す' => "し|さ|せ|そ|す",
                    'つ' => "ち|っ|た|て|と|つ",
                    'ぬ' => "に|ん|な|ね|の|ぬ",
                    'ぶ' => "び|ん|ば|べ|ぼ|ぶ",
                    'む' => "み|ん|ま|め|も|む",
                    'る' => "り|っ|ら|れ|ろ|る",
                    _ => null
                };
                if (godanClass != null && stem.Length >= 1 && (stem.Length >= 2 || IsKanji(stem[0])))
                {
                    var suffixPattern = stem.Length == 1
                        ? $"(?:{godanClass})(?:ます|ました|ません|て|で|た|だ|ない|なかった|たい|れる|られる|れば|よう)?"
                        : $"(?:{godanClass})(?:ます|ました|ません|て|で|た|だ|ない|なかった|たい|れる|られる|れば|よう)?";
                    var m = System.Text.RegularExpressions.Regex.Match(
                        text,
                        System.Text.RegularExpressions.Regex.Escape(stem) + suffixPattern);
                    if (m.Success && m.Value.Length >= 2) return (true, m.Value);
                }

                // 5. Tính từ đuôi い (VD: 高い -> 高く / 高かった / 安い -> 安くない)
                if (last == 'い' && stem.Length >= 1 && (stem.Length >= 2 || IsKanji(stem[0])))
                {
                    var m = System.Text.RegularExpressions.Regex.Match(
                        text,
                        System.Text.RegularExpressions.Regex.Escape(stem) + @"(?:い|く(?:ない|なかった|て)?|かっ(?:た|たら)|けれ(?:ば)?|そう|さ)");
                    if (m.Success && m.Value.Length >= 2) return (true, m.Value);
                }

                // 6. Tính từ đuôi な / だ (VD: 静かな -> 静か / 便利な -> 便利)
                if ((last == 'な' || last == 'だ') && stem.Length >= 2)
                {
                    var m = System.Text.RegularExpressions.Regex.Match(
                        text,
                        System.Text.RegularExpressions.Regex.Escape(stem) + @"(?:な|に|だ|です|でした|じゃ|では)?");
                    if (m.Success) return (true, m.Value);
                }
            }

            return (false, null);
        }

        private static (bool Matched, string? MatchedExpression) MatchVocabularyInMessage(TargetVocabularyDto vocab, string rawMessage)
        {
            var msgText = StripRubyTags(rawMessage);
            if (string.IsNullOrWhiteSpace(msgText) || string.IsNullOrWhiteSpace(vocab.Word))
                return (false, null);

            var cleanWord = CleanTargetVocabulary(vocab.Word);
            var hiraMsg = ToHiragana(msgText);

            // Thử dạng gốc + chia thể trên Kanji/Kana nguyên bản
            foreach (var candidate in new[] { vocab.Word.Trim(), cleanWord })
            {
                if (string.IsNullOrWhiteSpace(candidate)) continue;
                var hit = MatchConjugatedTerm(msgText, candidate);
                if (hit.Matched) return hit;
            }

            // Thử dạng reading / katakana->hiragana (chặn stem quá ngắn < 2)
            var hiraCandidates = new[]
            {
                ToHiragana(cleanWord),
                ToHiragana(CleanTargetVocabulary(vocab.Reading ?? string.Empty))
            }.Where(x => x.Length >= 2).Distinct(StringComparer.Ordinal);

            foreach (var hiraTerm in hiraCandidates)
            {
                var hit = MatchConjugatedTerm(hiraMsg, hiraTerm);
                if (hit.Matched) return hit;
            }

            return (false, null);
        }

        private sealed record GrammarEquivalenceGroup(string GroupName, string[] Expressions);

        // Nhóm ngữ pháp tương đương giao tiếp phổ biến JLPT N5–N3 (tất định, 0 token LLM)
        private static readonly GrammarEquivalenceGroup[] GrammarEquivalenceGroups =
        [
            new("yêu cầu / gọi món lịch sự", ["をください", "をお願いします", "をひとつお願いします", "を一つお願いします", "おねがいします", "をいただけますか", "ていただけますか", "てもらえますか", "てくれますか", "いただけますか"]),
            new("xin phép lịch sự", ["てもいいですか", "てもよろしいですか", "ても構いませんか", "てもかまいませんか", "ていいですか", "てもいい"]),
            new("cấm đoán / không được phép", ["てはいけません", "てはだめです", "てはいけませんか", "ちゃだめ", "てはならない", "てはだめ"]),
            new("bắt buộc / phải làm", ["なければならない", "なければなりません", "なくてはいけない", "なくてはいけません", "なきゃ", "ないといけない", "なければいけない"]),
            new("đề xuất / rủ rê", ["ませんか", "ましょうか", "ましょう", "どうですか", "いかがですか"]),
            new("lời khuyên", ["たほうがいい", "た方がいい", "たらどうですか", "ないほうがいい", "ない方がいい"]),
            new("giải thích lý do", ["からです", "ので", "ためです", "ために"]),
            new("so sánh / ưu tiên", ["のほうが", "の方が", "より", "がいちばん", "が一番"]),
            new("mong muốn", ["たいです", "たい", "ほしいです", "欲しいです", "たいと思います"]),
            new("kinh nghiệm", ["たことがある", "たことがあります", "たことがない", "たことがありません"]),
            new("nêu ý kiến / suy nghĩ", ["と思います", "と思う", "と思いますか", "と考えています", "と思っています"]),
            new("khả năng", ["ことができます", "ことができる", "ことができますか"]),
            new("dự định / kế hoạch", ["つもりです", "つもり", "予定です", "予定", "ようと思います", "ようと思っています"]),
            new("chào hỏi / cảm ơn / xin lỗi lịch sự", ["よろしくお願いします", "よろしくお願いいたします", "ありがとうございます", "ありがとうございました", "失礼します", "失礼いたします", "申し訳ございません", "申し訳ありません"]),
        ];

        private static (bool Matched, bool IsEquivalent, string? MatchedExpression) MatchGrammarInMessage(TargetGrammarDto grammar, string rawMessage)
        {
            var msgText = StripRubyTags(rawMessage);
            if (string.IsNullOrWhiteSpace(msgText) || string.IsNullOrWhiteSpace(grammar.Pattern))
                return (false, false, null);

            var hiraMsg = ToHiragana(msgText);
            var rawPattern = grammar.Pattern.Trim();
            var corePattern = NormalizeGrammarPattern(rawPattern);
            var hiraCore = ToHiragana(corePattern);

            // 1. Khớp trực tiếp pattern hoặc core pattern
            if (!string.IsNullOrWhiteSpace(corePattern) && corePattern.Length >= 2 && msgText.Contains(corePattern, StringComparison.OrdinalIgnoreCase))
            {
                return (true, false, corePattern);
            }
            if (!string.IsNullOrWhiteSpace(rawPattern) && rawPattern.Length >= 2 && msgText.Contains(rawPattern, StringComparison.OrdinalIgnoreCase))
            {
                return (true, false, rawPattern);
            }
            if (!string.IsNullOrWhiteSpace(hiraCore) && hiraCore.Length >= 2 && hiraMsg.Contains(hiraCore, StringComparison.Ordinal))
            {
                return (true, false, corePattern);
            }

            // 2. Khớp mẫu chia đôi / có khoảng trống (VD: ～から～まで, ～たり～たり, ～より～のほうが, ～てもいい)
            var parts = System.Text.RegularExpressions.Regex
                .Split(rawPattern, @"[～~〜]+")
                .Select(p => NormalizeGrammarPattern(p))
                .Where(p => p.Length >= 1)
                .ToList();

            if (parts.Count >= 2 && parts.All(p => p.Length >= 1))
            {
                var splitRegex = string.Join(@".{1,16}", parts.Select(System.Text.RegularExpressions.Regex.Escape));
                var m = System.Text.RegularExpressions.Regex.Match(msgText, splitRegex);
                if (m.Success && m.Value.Length >= 3)
                {
                    return (true, false, m.Value);
                }
            }

            // 3. Khớp dạng chia thể phổ biến cho đuôi ～てみる / ～ておく / ～てしまう / ～てください / ～たい
            if (!string.IsNullOrWhiteSpace(corePattern))
            {
                if (corePattern.Contains("てください") && System.Text.RegularExpressions.Regex.IsMatch(msgText, @"[てで](?:ください|下さい)"))
                    return (true, false, System.Text.RegularExpressions.Regex.Match(msgText, @"[てで](?:ください|下さい)").Value);
                if (corePattern.Contains("てみる") && System.Text.RegularExpressions.Regex.IsMatch(msgText, @"[てで]み(?:る|ます|ました|た|たい|ませんか|ましょう|よう)"))
                    return (true, false, System.Text.RegularExpressions.Regex.Match(msgText, @"[てで]み(?:る|ます|ました|た|たい|ませんか|ましょう|よう)").Value);
                if (corePattern.Contains("ておく") && System.Text.RegularExpressions.Regex.IsMatch(msgText, @"[てで]おき(?:ます|ました)|[てで]おい(?:て|た)|とく"))
                    return (true, false, System.Text.RegularExpressions.Regex.Match(msgText, @"[てで]おき(?:ます|ました)|[てで]おい(?:て|た)|とく").Value);
                if (corePattern.Contains("てしまう") && System.Text.RegularExpressions.Regex.IsMatch(msgText, @"[てで]しまい(?:ます|ました)|[てで]しまった|ちゃった|じゃった"))
                    return (true, false, System.Text.RegularExpressions.Regex.Match(msgText, @"[てで]しまい(?:ます|ました)|[てで]しまった|ちゃった|じゃった").Value);
            }

            // 4. Khớp nhóm ngữ pháp tương đương giao tiếp (UsedEquivalent)
            foreach (var group in GrammarEquivalenceGroups)
            {
                bool targetInGroup = group.Expressions.Any(expr =>
                    (!string.IsNullOrWhiteSpace(corePattern) && (corePattern.Contains(expr, StringComparison.OrdinalIgnoreCase) || expr.Contains(corePattern, StringComparison.OrdinalIgnoreCase) && corePattern.Length >= 2)) ||
                    (!string.IsNullOrWhiteSpace(hiraCore) && hiraCore.Length >= 2 && ToHiragana(expr).Contains(hiraCore, StringComparison.Ordinal)));

                if (!targetInGroup) continue;

                foreach (var alt in group.Expressions)
                {
                    if (string.Equals(alt, corePattern, StringComparison.OrdinalIgnoreCase)) continue;
                    var hiraAlt = ToHiragana(alt);
                    if (alt.Length >= 2 && msgText.Contains(alt, StringComparison.OrdinalIgnoreCase))
                        return (true, true, alt);
                    if (hiraAlt.Length >= 2 && hiraMsg.Contains(hiraAlt, StringComparison.Ordinal))
                        return (true, true, alt);
                }
            }

            return (false, false, null);
        }

        private static Dictionary<RoleplayMessageDto, LearnerBehaviorSignal> PairUserSignals(
            IReadOnlyList<RoleplayMessageDto> userMessages,
            IReadOnlyList<LearnerBehaviorSignal>? signals)
        {
            var pairedSignals = new Dictionary<RoleplayMessageDto, LearnerBehaviorSignal>();
            if (signals != null && signals.Count > 0)
            {
                for (int i = 0; i < userMessages.Count; i++)
                {
                    var sig = signals.FirstOrDefault(s => s.TurnIndex == i + 1) ?? (i < signals.Count ? signals[i] : null);
                    if (sig != null)
                    {
                        pairedSignals[userMessages[i]] = sig;
                    }
                }
            }
            return pairedSignals;
        }

        internal static List<TargetVocabularyEvaluationDto> EvaluateTargetVocabularies(
            IReadOnlyList<TargetVocabularyDto> targetVocabularies,
            IReadOnlyList<RoleplayMessageDto> messages,
            IReadOnlyList<LearnerBehaviorSignal> signals,
            IReadOnlyList<LearnerSkillMastery>? masteries = null)
        {
            if (targetVocabularies == null || targetVocabularies.Count == 0)
            {
                return [];
            }

            var userMessages = (messages ?? Array.Empty<RoleplayMessageDto>())
                .Where(m => string.Equals(m.Sender, "User", StringComparison.OrdinalIgnoreCase))
                .ToList();
            var pairedSignals = PairUserSignals(userMessages, signals);
            var evaluations = new List<(TargetVocabularyEvaluationDto Item, int SortOrder)>();

            foreach (var vocab in targetVocabularies)
            {
                if (string.IsNullOrWhiteSpace(vocab.Word)) continue;

                var chronicMastery = masteries?.FirstOrDefault(m =>
                    (!string.IsNullOrWhiteSpace(m.SkillName) && m.SkillName.Contains(vocab.Word, StringComparison.OrdinalIgnoreCase)) ||
                    (!string.IsNullOrWhiteSpace(m.SkillCode) && m.SkillCode.Contains(vocab.Word, StringComparison.OrdinalIgnoreCase)));
                bool hasHistoricalLapse = chronicMastery != null && (chronicMastery.Lapses > 0 || chronicMastery.Stability < 2.0);
                string historySuffix = hasHistoricalLapse ? " (Hồ sơ ghi nhận từng nhầm hoặc cần ôn lại)" : string.Empty;
                var cleanWord = CleanTargetVocabulary(vocab.Word);

                var matches = new List<(RoleplayMessageDto Msg, string MatchedExpr, bool HasIssue, bool HintDependent)>();

                foreach (var m in userMessages)
                {
                    var match = MatchVocabularyInMessage(vocab, m.JapaneseText ?? string.Empty);
                    if (!match.Matched) continue;

                    var matchedExpr = match.MatchedExpression ?? cleanWord;
                    bool hasFeedbackIssue = false;
                    if (m.LinguisticFeedback != null)
                    {
                        var details = m.LinguisticFeedback.Details;
                        bool hasTargetedLexicalDetail = details != null && details.Any(d =>
                            (string.Equals(d.Type, "error", StringComparison.OrdinalIgnoreCase) ||
                             string.Equals(d.Type, "warning", StringComparison.OrdinalIgnoreCase)) &&
                            (d.Aspect.Contains("từ vựng", StringComparison.OrdinalIgnoreCase) ||
                             d.Aspect.Contains("dùng từ", StringComparison.OrdinalIgnoreCase) ||
                             d.Aspect.Contains("chọn từ", StringComparison.OrdinalIgnoreCase) ||
                             d.Aspect.Contains("ngữ cảnh", StringComparison.OrdinalIgnoreCase) ||
                             d.Comment.Contains("từ vựng", StringComparison.OrdinalIgnoreCase) ||
                             d.Comment.Contains("cách dùng", StringComparison.OrdinalIgnoreCase) ||
                             (!string.IsNullOrWhiteSpace(cleanWord) && d.Comment.Contains(cleanWord, StringComparison.OrdinalIgnoreCase)) ||
                             (!string.IsNullOrWhiteSpace(matchedExpr) && d.Comment.Contains(matchedExpr, StringComparison.OrdinalIgnoreCase))));

                        if (hasTargetedLexicalDetail)
                        {
                            hasFeedbackIssue = true;
                        }
                        else if ((details == null || details.Count == 0) &&
                                 (string.Equals(m.LinguisticFeedback.Status, "Error", StringComparison.OrdinalIgnoreCase) ||
                                  string.Equals(m.LinguisticFeedback.Status, "Warning", StringComparison.OrdinalIgnoreCase)))
                        {
                            // Chỉ gắn lỗi khi không có chi tiết phân rã lỗi cụ thể ở phần khác (giảm báo sai)
                            hasFeedbackIssue = true;
                        }
                    }

                    bool isHintDependent =
                        (m.LinguisticFeedback?.SpeechDelivery?.HintLevelUsed >= 2) ||
                        (m.LinguisticFeedback?.SpeechDelivery?.TurnAutonomyScore != null &&
                         m.LinguisticFeedback.SpeechDelivery.TurnAutonomyScore < 70) ||
                        (pairedSignals.TryGetValue(m, out var sig) && sig.HintLevelUsed >= 2);

                    matches.Add((m, matchedExpr, hasFeedbackIssue, isHintDependent));
                }

                if (matches.Count == 0)
                {
                    evaluations.Add((new TargetVocabularyEvaluationDto
                    {
                        Id = vocab.Id,
                        Word = vocab.Word,
                        Reading = vocab.Reading,
                        Meaning = vocab.Meaning,
                        MasteryScore = 30,
                        Status = "NotAttempted",
                        Reason = "Chưa chủ động vận dụng từ vựng này trong tình huống hội thoại (gợi ý không bắt buộc — không tính lỗi)." + historySuffix
                    }, hasHistoricalLapse ? 2 : 1));
                    continue;
                }

                var cleanAutonomous = matches.FirstOrDefault(x => !x.HasIssue && !x.HintDependent);
                if (cleanAutonomous.Msg != null)
                {
                    evaluations.Add((new TargetVocabularyEvaluationDto
                    {
                        Id = vocab.Id,
                        Word = vocab.Word,
                        Reading = vocab.Reading,
                        Meaning = vocab.Meaning,
                        MasteryScore = 90,
                        Status = "UsedWell",
                        MatchedExpression = cleanAutonomous.MatchedExpr,
                        Reason = $"Đã vận dụng tốt và tự chủ trong hội thoại ({cleanAutonomous.MatchedExpr})."
                    }, 0));
                    continue;
                }

                bool anyIssue = matches.Any(x => x.HasIssue);
                var firstMatch = matches[0];
                var issueReason = anyIssue
                    ? "Đã sử dụng nhưng còn gặp lỗi dùng từ/ngữ cảnh cần lưu ý."
                    : "Đã sử dụng nhưng phụ thuộc gợi ý mức cao — nên luyện phản xạ tự chủ thêm.";

                evaluations.Add((new TargetVocabularyEvaluationDto
                {
                    Id = vocab.Id,
                    Word = vocab.Word,
                    Reading = vocab.Reading,
                    Meaning = vocab.Meaning,
                    MasteryScore = 50,
                    Status = "NeedsPractice",
                    MatchedExpression = firstMatch.MatchedExpr,
                    Reason = issueReason + historySuffix
                }, hasHistoricalLapse ? 4 : 3));
            }

            return evaluations
                .OrderByDescending(x => x.SortOrder)
                .Select(x => x.Item)
                .ToList();
        }

        internal static List<TargetGrammarEvaluationDto> EvaluateTargetGrammars(
            IReadOnlyList<TargetGrammarDto> targetGrammars,
            IReadOnlyList<RoleplayMessageDto> messages,
            IReadOnlyList<LearnerBehaviorSignal> signals,
            IReadOnlyList<LearnerSkillMastery>? masteries = null)
        {
            if (targetGrammars == null || targetGrammars.Count == 0)
            {
                return [];
            }

            var userMessages = (messages ?? Array.Empty<RoleplayMessageDto>())
                .Where(m => string.Equals(m.Sender, "User", StringComparison.OrdinalIgnoreCase))
                .ToList();
            var pairedSignals = PairUserSignals(userMessages, signals);
            var evaluations = new List<(TargetGrammarEvaluationDto Item, int SortOrder)>();

            foreach (var grammar in targetGrammars)
            {
                if (string.IsNullOrWhiteSpace(grammar.Pattern)) continue;

                var corePattern = NormalizeGrammarPattern(grammar.Pattern);
                var chronicMastery = masteries?.FirstOrDefault(m =>
                    (!string.IsNullOrWhiteSpace(m.SkillName) &&
                        (m.SkillName.Contains(grammar.Pattern, StringComparison.OrdinalIgnoreCase) ||
                         (!string.IsNullOrWhiteSpace(corePattern) && m.SkillName.Contains(corePattern, StringComparison.OrdinalIgnoreCase)))) ||
                    (!string.IsNullOrWhiteSpace(m.SkillCode) && m.SkillCode.Contains(grammar.Pattern, StringComparison.OrdinalIgnoreCase)));
                bool hasHistoricalLapse = chronicMastery != null && (chronicMastery.Lapses > 0 || chronicMastery.Stability < 2.0);
                string historySuffix = hasHistoricalLapse ? " (Hồ sơ ghi nhận từng nhầm hoặc cần ôn lại)" : string.Empty;

                var matches = new List<(RoleplayMessageDto Msg, string MatchedExpr, bool IsEquivalent, bool HasIssue, bool HintDependent)>();

                foreach (var m in userMessages)
                {
                    var match = MatchGrammarInMessage(grammar, m.JapaneseText ?? string.Empty);
                    if (!match.Matched) continue;

                    var matchedExpr = match.MatchedExpression ?? corePattern;
                    bool hasGrammarIssue = false;
                    if (m.LinguisticFeedback != null)
                    {
                        var details = m.LinguisticFeedback.Details;
                        bool hasTargetedGrammarDetail = details != null && details.Any(d =>
                            (string.Equals(d.Type, "error", StringComparison.OrdinalIgnoreCase) ||
                             string.Equals(d.Type, "warning", StringComparison.OrdinalIgnoreCase)) &&
                            (d.Aspect.Contains("ngữ pháp", StringComparison.OrdinalIgnoreCase) ||
                             d.Aspect.Contains("trợ từ", StringComparison.OrdinalIgnoreCase) ||
                             d.Aspect.Contains("cấu trúc", StringComparison.OrdinalIgnoreCase) ||
                             d.Aspect.Contains("chia thể", StringComparison.OrdinalIgnoreCase) ||
                             (!string.IsNullOrWhiteSpace(corePattern) && d.Comment.Contains(corePattern, StringComparison.OrdinalIgnoreCase)) ||
                             (!string.IsNullOrWhiteSpace(matchedExpr) && d.Comment.Contains(matchedExpr, StringComparison.OrdinalIgnoreCase))));

                        if (hasTargetedGrammarDetail)
                        {
                            hasGrammarIssue = true;
                        }
                        else if ((details == null || details.Count == 0) &&
                                 string.Equals(m.LinguisticFeedback.Status, "Error", StringComparison.OrdinalIgnoreCase))
                        {
                            hasGrammarIssue = true;
                        }
                    }

                    bool hasRuleError = pairedSignals.TryGetValue(m, out var sig) && !string.IsNullOrWhiteSpace(sig.DetectedRuleErrorCodes);
                    bool isHintDependent =
                        (m.LinguisticFeedback?.SpeechDelivery?.HintLevelUsed >= 2) ||
                        (m.LinguisticFeedback?.SpeechDelivery?.TurnAutonomyScore != null &&
                         m.LinguisticFeedback.SpeechDelivery.TurnAutonomyScore < 70) ||
                        (sig != null && sig.HintLevelUsed >= 2);

                    matches.Add((m, matchedExpr, match.IsEquivalent, hasGrammarIssue || hasRuleError, isHintDependent));
                }

                if (matches.Count == 0)
                {
                    evaluations.Add((new TargetGrammarEvaluationDto
                    {
                        Id = grammar.Id,
                        Pattern = grammar.Pattern,
                        Meaning = grammar.Meaning,
                        ExampleSentence = grammar.ExampleSentence,
                        MasteryScore = 30,
                        Status = "NotAttempted",
                        Reason = "Chưa vận dụng mẫu câu ngữ pháp này trong phiên đối thoại (gợi ý không bắt buộc — không tính lỗi)." + historySuffix
                    }, hasHistoricalLapse ? 2 : 1));
                    continue;
                }

                var cleanLiteral = matches.FirstOrDefault(x => !x.IsEquivalent && !x.HasIssue && !x.HintDependent);
                if (cleanLiteral.Msg != null)
                {
                    evaluations.Add((new TargetGrammarEvaluationDto
                    {
                        Id = grammar.Id,
                        Pattern = grammar.Pattern,
                        Meaning = grammar.Meaning,
                        ExampleSentence = grammar.ExampleSentence,
                        MasteryScore = 90,
                        Status = "UsedWell",
                        MatchedExpression = cleanLiteral.MatchedExpr,
                        Reason = $"Đã vận dụng đúng và tự chủ mẫu câu này ({cleanLiteral.MatchedExpr})."
                    }, 0));
                    continue;
                }

                var cleanEquiv = matches.FirstOrDefault(x => x.IsEquivalent && !x.HasIssue && !x.HintDependent);
                if (cleanEquiv.Msg != null)
                {
                    evaluations.Add((new TargetGrammarEvaluationDto
                    {
                        Id = grammar.Id,
                        Pattern = grammar.Pattern,
                        Meaning = grammar.Meaning,
                        ExampleSentence = grammar.ExampleSentence,
                        MasteryScore = 88,
                        Status = "UsedEquivalent",
                        MatchedExpression = cleanEquiv.MatchedExpr,
                        Reason = $"Đáng khen! Bạn đã diễn đạt tự nhiên bằng cách nói tương đương: 「{cleanEquiv.MatchedExpr}」."
                    }, 0));
                    continue;
                }

                bool anyIssue = matches.Any(x => x.HasIssue);
                var firstMatch = matches[0];
                var issueReason = anyIssue
                    ? "Đã vận dụng nhưng còn sai sót về trợ từ/chia thể cần lưu ý."
                    : "Đã vận dụng nhưng phụ thuộc gợi ý mức cao — nên luyện phản xạ tự chủ thêm.";

                evaluations.Add((new TargetGrammarEvaluationDto
                {
                    Id = grammar.Id,
                    Pattern = grammar.Pattern,
                    Meaning = grammar.Meaning,
                    ExampleSentence = grammar.ExampleSentence,
                    MasteryScore = 50,
                    Status = "NeedsPractice",
                    MatchedExpression = firstMatch.MatchedExpr,
                    Reason = issueReason + historySuffix
                }, hasHistoricalLapse ? 4 : 3));
            }

            return evaluations
                .OrderByDescending(x => x.SortOrder)
                .Select(x => x.Item)
                .ToList();
        }

        private static List<WeakVocabularyDto> DetectWeakVocabularies(
            IReadOnlyList<TargetVocabularyDto> targetVocabularies,
            IReadOnlyList<RoleplayMessageDto> messages,
            IReadOnlyList<LearnerBehaviorSignal> signals,
            IReadOnlyList<LearnerSkillMastery>? masteries = null)
        {
            return EvaluateTargetVocabularies(targetVocabularies, messages, signals, masteries)
                .Where(e => e.Status is "NeedsPractice" or "NotAttempted")
                .Select(e => new WeakVocabularyDto
                {
                    Id = e.Id,
                    Word = e.Word,
                    Reading = e.Reading,
                    Meaning = e.Meaning,
                    MasteryScore = e.MasteryScore,
                    Status = e.Status,
                    Reason = e.Reason
                })
                .ToList();
        }

        private static List<WeakGrammarDto> DetectWeakGrammars(
            IReadOnlyList<TargetGrammarDto> targetGrammars,
            IReadOnlyList<RoleplayMessageDto> messages,
            IReadOnlyList<LearnerBehaviorSignal> signals,
            IReadOnlyList<LearnerSkillMastery>? masteries = null)
        {
            return EvaluateTargetGrammars(targetGrammars, messages, signals, masteries)
                .Where(e => e.Status is "NeedsPractice" or "NotAttempted")
                .Select(e => new WeakGrammarDto
                {
                    Id = e.Id,
                    Pattern = e.Pattern,
                    Meaning = e.Meaning,
                    ExampleSentence = e.ExampleSentence,
                    MasteryScore = e.MasteryScore,
                    Status = e.Status,
                    Reason = e.Reason
                })
                .ToList();
        }

        private async Task<List<RecommendedShadowingDialogueDto>> RecommendShadowingDialoguesAsync(
            int scenarioId,
            string scenarioTitle,
            string jlptLevel,
            IReadOnlyList<WeakVocabularyDto> weakVocabs,
            IReadOnlyList<WeakGrammarDto> weakGrammars,
            IReadOnlyList<LearnerSkillMastery>? masteries = null)
        {
            var activeDialogues = await _dbContext.ShadowingDialogues
                .AsNoTracking()
                .Include(d => d.Sentences)
                .Where(d => d.IsActive)
                .ToListAsync();

            var cleanDialogues = activeDialogues
                .Where(d => d.Title == null ||
                            (!d.Title.Contains("Master Data", StringComparison.OrdinalIgnoreCase) &&
                             !d.Title.Contains("Shared Test", StringComparison.OrdinalIgnoreCase)))
                .ToList();
            if (cleanDialogues.Count > 0)
            {
                activeDialogues = cleanDialogues;
            }

            if (activeDialogues.Count == 0)
            {
                return [];
            }

            var scoredList = new List<(ShadowingDialogue Dialogue, int Score, string MatchReason)>();
            var targetTitle = !string.IsNullOrWhiteSpace(scenarioTitle) ? scenarioTitle : "tình huống hiện tại";

            foreach (var dialogue in activeDialogues)
            {
                int scenarioScore = 0;
                if (scenarioId > 0 && dialogue.ScenarioId.HasValue && dialogue.ScenarioId.Value == scenarioId)
                {
                    scenarioScore = 40;
                }

                int levelScore = 0;
                if (string.Equals(dialogue.JLPTLevel, jlptLevel, StringComparison.OrdinalIgnoreCase))
                {
                    levelScore = 30;
                }
                else if (Math.Abs(GetJlptNumericRank(dialogue.JLPTLevel) - GetJlptNumericRank(jlptLevel)) == 1)
                {
                    levelScore = 10;
                }

                var sentencesText = dialogue.Sentences != null
                    ? string.Join(" ", dialogue.Sentences.Select(s => s.JapaneseText ?? string.Empty))
                    : string.Empty;
                var corpus = (dialogue.Title ?? string.Empty) + " " + sentencesText;

                var matchedItems = new List<string>();
                int vocabPoints = 0;
                foreach (var v in weakVocabs)
                {
                    if (!string.IsNullOrWhiteSpace(v.Word) && corpus.Contains(v.Word, StringComparison.OrdinalIgnoreCase))
                    {
                        if (vocabPoints < 20)
                        {
                            vocabPoints += 10;
                        }
                        if (!matchedItems.Contains(v.Word))
                        {
                            matchedItems.Add(v.Word);
                        }
                    }
                }

                int grammarPoints = 0;
                foreach (var g in weakGrammars)
                {
                    var core = NormalizeGrammarPattern(g.Pattern);
                    if (!string.IsNullOrWhiteSpace(core) && corpus.Contains(core, StringComparison.OrdinalIgnoreCase))
                    {
                        if (grammarPoints < 20)
                        {
                            grammarPoints += 10;
                        }
                        var label = !string.IsNullOrWhiteSpace(g.Pattern) ? g.Pattern : core;
                        if (!matchedItems.Contains(label))
                        {
                            matchedItems.Add(label);
                        }
                    }
                }

                int historyPoints = 0;
                if (masteries != null && masteries.Count > 0)
                {
                    foreach (var m in masteries.Where(m => m.Lapses > 0 || m.Stability < 2.0))
                    {
                        var skillCore = NormalizeGrammarPattern(m.SkillName ?? string.Empty);
                        var candidate = !string.IsNullOrWhiteSpace(skillCore) ? skillCore : (m.SkillName ?? string.Empty);
                        if (!string.IsNullOrWhiteSpace(candidate) && candidate.Length >= 2 && corpus.Contains(candidate, StringComparison.OrdinalIgnoreCase))
                        {
                            historyPoints = 5;
                            if (!matchedItems.Contains(m.SkillName ?? candidate))
                            {
                                matchedItems.Add(m.SkillName ?? candidate);
                            }
                            break;
                        }
                    }
                }

                int weakScore = Math.Min(vocabPoints + grammarPoints, 30);
                int totalScore = Math.Min(scenarioScore + levelScore + weakScore + historyPoints, 100);

                string matchReason;
                var itemsText = matchedItems.Count > 0 ? string.Join(", ", matchedItems) : string.Empty;

                if (scenarioScore > 0 && matchedItems.Count > 0)
                {
                    matchReason = $"Bài Shadowing cùng tình huống '{targetTitle}' ({dialogue.JLPTLevel}), giúp củng cố trực tiếp các từ/mẫu câu cần lưu ý: {itemsText}.";
                }
                else if (scenarioScore > 0)
                {
                    matchReason = $"Bài Shadowing trực tiếp cho tình huống '{targetTitle}' ({dialogue.JLPTLevel}) giúp bạn hoàn thiện ngữ điệu tự nhiên và phản xạ phát âm chuẩn.";
                }
                else if (levelScore >= 30 && matchedItems.Count > 0)
                {
                    matchReason = $"Bài Shadowing cùng cấp độ {dialogue.JLPTLevel} chứa từ vựng/mẫu câu bạn cần rèn luyện thêm ({itemsText}).";
                }
                else
                {
                    matchReason = $"Bài Shadowing chuẩn cấp độ {dialogue.JLPTLevel} giúp bạn cải thiện nhịp điệu Mora và sự tự tin khi nói.";
                }

                scoredList.Add((dialogue, totalScore, matchReason));
            }

            return scoredList
                .OrderByDescending(x => x.Score)
                .ThenBy(x => x.Dialogue.Id)
                .Take(2)
                .Select(x => new RecommendedShadowingDialogueDto
                {
                    Id = x.Dialogue.Id,
                    Title = x.Dialogue.Title,
                    JLPTLevel = x.Dialogue.JLPTLevel,
                    ScenarioId = x.Dialogue.ScenarioId,
                    MatchReason = x.MatchReason,
                    Score = x.Score,
                    SentencesCount = x.Dialogue.Sentences?.Count ?? 0
                })
                .ToList();
        }
    }

}

