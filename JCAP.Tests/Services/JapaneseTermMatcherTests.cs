using JCAP.Services.Implementations;
using Xunit;

namespace JCAP.Tests.Services
{
    public class JapaneseTermMatcherTests
    {
        [Theory]
        // Exact & normalization
        [InlineData("ラーメンを食べる", "食べる", null, true)]
        [InlineData("ラーメンを　食べます", "食べる", null, true)]
        [InlineData("らーめんをたべます", "ラーメン", "らーめん", true)]
        [InlineData("ｺｰﾋｰをください", "コーヒー", null, true)]
        [InlineData("メニューを見ました", "見る (nhìn)", null, true)]
        // Ichidan verbs
        [InlineData("昨日ラーメンを食べました", "食べる", null, true)]
        [InlineData("あまり食べないです", "食べる", null, true)]
        [InlineData("ここで食べていいですか", "食べる", null, true)]
        [InlineData("食べられると思います", "食べる", null, true)]
        [InlineData("食べませんでした", "食べる", null, true)]
        [InlineData("窓を開けてください", "開ける", null, true)]
        [InlineData("映画を見ました", "見る", null, true)]
        // Godan verbs across endings (う/く/ぐ/す/つ/ぬ/ぶ/む/る)
        [InlineData("水を飲みます", "飲む", null, true)]
        [InlineData("コーヒーを飲んだ", "飲む", null, true)]
        [InlineData("お酒は飲まないです", "飲む", null, true)]
        [InlineData("お土産を買いました", "買う", null, true)]
        [InlineData("切符を買って来ます", "買う", null, true)]
        [InlineData("名前を書きます", "書く", null, true)]
        [InlineData("手紙を書いた", "書く", null, true)]
        [InlineData("海で泳ぎました", "泳ぐ", null, true)]
        [InlineData("日本語を話します", "話す", null, true)]
        [InlineData("少し待ってください", "待つ", null, true)]
        [InlineData("友達と遊びました", "遊ぶ", null, true)]
        [InlineData("家に帰ります", "帰る", null, true)]
        [InlineData("家に帰った", "帰る", null, true)]
        [InlineData("駅へ走って行きました", "走る", null, true)]
        [InlineData("店に入ります", "入る", null, true)]
        // Irregulars & Nする
        [InlineData("明日東京へ行きます", "行く", null, true)]
        [InlineData("昨日京都へ行った", "行く", null, true)]
        [InlineData("友達が来ました", "来る", null, true)]
        [InlineData("ラーメンを注文します", "注文する", null, true)]
        [InlineData("注文をお願いします", "注文する", null, true)]
        [InlineData("毎日日本語を勉強しています", "勉強する", null, true)]
        [InlineData("予約できますか", "予約する", null, true)]
        [InlineData("ここにあります", "ある", null, true)]
        [InlineData("駅にいます", "いる", null, true)]
        // I-adjectives & Na-adjectives
        [InlineData("この店は高いです", "高い", null, true)]
        [InlineData("あまり高くないです", "高い", null, true)]
        [InlineData("昨日は高かった", "高い", null, true)]
        [InlineData("とてもおいしかったです", "おいしい", null, true)]
        [InlineData("天気がよかったです", "いい", null, true)]
        [InlineData("ここは静かですね", "静かな", null, true)]
        [InlineData("とても便利だと思います", "便利な", null, true)]
        // Negative / Anti-false-positive cases
        [InlineData("銀行へ行きます", "行く", null, true)] // contains 行きます
        [InlineData("銀行の近くです", "行く", null, false)] // bare 行 in 銀行 must NOT match 行く
        [InlineData("はい、わかりました", "いる", null, false)] // い inside はい must NOT match いる
        [InlineData("あした天気です", "ある", null, false)] // あ inside あした must NOT match ある
        [InlineData("しずかですね", "する", null, false)] // し inside しずか must NOT match する
        [InlineData("きれいな花です", "きれい", null, true)]
        [InlineData("きれくない", "きれい", null, false)] // きれい is NOT an い-adjective
        [InlineData("ラーメンを注文します", "食べる", null, false)]
        [InlineData("すみません、お願いします", "飲む", null, false)]
        [InlineData("", "食べる", null, false)]
        public void MatchesVocabulary_HandlesConjugationsAndGuards(string utterance, string word, string? reading, bool expected)
        {
            Assert.Equal(expected, JapaneseTermMatcher.MatchesVocabulary(utterance, word, reading));
        }

        [Theory]
        // Exact & split patterns
        [InlineData("とんこつラーメンをください", "～をください", true)]
        [InlineData("とんこつラーメンをお願いします", "～をください", true)]
        [InlineData("メニューを見せていただけますか", "～てください", true)]
        [InlineData("写真を撮ってもいいですか", "～てもいいですか / ～てもよろしいですか", true)]
        [InlineData("ここに座ってもよろしいですか", "～てもいいですか", true)]
        [InlineData("日本語を話すことができます", "～ことができます", true)]
        [InlineData("日本語を話すことができる", "～ことができます", true)]
        [InlineData("ラーメンを食べたいです", "～たいです", true)]
        [InlineData("ラーメンを食べたい", "～たいです", true)]
        [InlineData("東京に住んでいます", "～ています", true)]
        [InlineData("東京に住んでいる", "～ています", true)]
        [InlineData("一緒に行きましょう", "～ませんか", true)]
        [InlineData("早く帰らなければいけません", "～なければなりません", true)]
        [InlineData("これはいくらですか", "N + はいくらですか", true)]
        // Negative cases
        [InlineData("こんにちは、元気です", "～をください", false)]
        [InlineData("ラーメンを食べました", "～てもいいですか", false)]
        [InlineData("すみません", "～なければなりません", false)]
        public void MatchesGrammar_HandlesSplitsSynonymsAndInflections(string utterance, string pattern, bool expected)
        {
            Assert.Equal(expected, JapaneseTermMatcher.MatchesGrammar(utterance, pattern));
        }
    }
}
