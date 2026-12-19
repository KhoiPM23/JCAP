using System.Text.RegularExpressions;
using JCAP.DTOs.Flashcard;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public partial class FlashcardQuizService
{
    internal const int RecommendationQuestionLimit = 15;

    private Task<FlashcardQuizAttempt?> FindSubmittedAttemptAsync(string userId, Guid submissionId) =>
        _db.FlashcardQuizAttempts.AsNoTracking()
            .SingleOrDefaultAsync(attempt => attempt.UserId == userId && attempt.ClientSubmissionId == submissionId);

    private static bool HasUniqueRecommendationItems(List<SubmitFlashcardQuizAttemptItemDto> items)
    {
        var keys = new HashSet<(int Id, bool IsGrammar)>();
        foreach (var item in items)
        {
            bool isGrammar = string.Equals(item.ItemType, FlashcardContentType.Grammar, StringComparison.OrdinalIgnoreCase);
            bool isVocabulary = string.Equals(item.ItemType, FlashcardContentType.Vocabulary, StringComparison.OrdinalIgnoreCase);
            if (item.ItemId <= 0 || !(isGrammar || isVocabulary) || !keys.Add((item.ItemId, isGrammar)))
                return false;
        }
        return true;
    }

    private static (bool IsCorrect, string Prompt, string Answer) GradeRecommendationItem(
        SubmitFlashcardQuizAttemptItemDto item, string type, string direction,
        string japanese, string meaning, string? readingOrFormation)
    {
        bool toJapanese = direction == "vi_to_ja";
        string prompt = toJapanese ? meaning : japanese;
        string answer = toJapanese ? japanese : meaning;
        if (type == "true_false")
        {
            string pairing = item.DisplayedPairing!.Trim();
            string connector = toJapanese ? "trong tiếng Nhật là" : "có nghĩa là";
            answer = string.Equals(answer.Trim(), pairing, StringComparison.Ordinal) ? "TRUE" : "FALSE";
            return (string.Equals(item.UserAnswer, answer, StringComparison.Ordinal),
                $"{prompt} {connector} “{pairing}”", answer);
        }

        if (type != "written")
            return (string.Equals(item.UserAnswer, answer, StringComparison.Ordinal), prompt, answer);

        var entered = NormalizeWrittenAnswer(item.UserAnswer);
        var variants = toJapanese
            ? new[] { answer, readingOrFormation ?? string.Empty }
            : meaning.Split('/', ';').Select(part => part.Trim()).Where(part => part.Length > 1).Prepend(answer);
        bool correct = entered.Length > 0 && variants.Any(variant => NormalizeWrittenAnswer(variant) == entered);
        return (correct, prompt, answer);
    }

    private static string NormalizeWrittenAnswer(string? value) =>
        QuizAnswerPunctuation().Replace(value?.ToLowerInvariant() ?? string.Empty, "").Trim();

    [GeneratedRegex(@"[〜～・、。！？!?,.\s()（）\-+/「」『』]", RegexOptions.CultureInvariant)]
    private static partial Regex QuizAnswerPunctuation();
}
