namespace JCAP.Services.Implementations;

public sealed partial class LearningRecommendationService
{
    internal async Task<List<NotebookConversationMistake>> GetNotebookConversationMistakesAsync(string userId, CancellationToken ct)
    {
        return (await ReadConversationMistakesAsync(userId, ct)).Select(entry =>
            new NotebookConversationMistake(entry.Key.GrammarId.HasValue, (entry.Key.GrammarId ?? entry.Key.VocabularyId)!.Value,
                entry.Mistake.At, entry.Mistake.LearnerSentence, entry.Mistake.SuggestedSentence, entry.Mistake.ConversationResultId))
            .Distinct().ToList();
    }

    internal sealed record NotebookConversationMistake(
        bool IsGrammar, int ContentId, DateTime At, string? LearnerSentence, string? SuggestedSentence, int? ConversationResultId);
}
