namespace JCAP.DTOs.Learning;

public sealed record LearnerVocabularyRecommendation(
    int Id,
    string Word,
    string? Reading,
    string Meaning,
    string JlptLevel,
    string Reason,
    string? LearnerSentence,
    string? SuggestedSentence,
    int? ConversationResultId);
