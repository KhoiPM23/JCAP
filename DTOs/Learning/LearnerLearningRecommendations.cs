namespace JCAP.DTOs.Learning;

public sealed record LearnerLearningRecommendations(
    List<LearnerContentRecommendation> Vocabularies,
    List<LearnerContentRecommendation> Grammars,
    int PendingItemCount);

public sealed record LearnerContentRecommendation(
    int Id,
    string Text,
    string? Reading,
    string Meaning,
    string JlptLevel,
    string? Formation,
    string Reason,
    string? LearnerSentence,
    string? SuggestedSentence,
    int? ConversationResultId);
