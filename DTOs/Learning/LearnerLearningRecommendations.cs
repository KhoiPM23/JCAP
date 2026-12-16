namespace JCAP.DTOs.Learning;

public sealed record LearnerLearningRecommendations(
    List<LearnerContentRecommendation> Vocabularies,
    List<LearnerContentRecommendation> Grammars,
    int PendingItemCount,
    LearnerPracticeRecommendations<LearnerScenarioRecommendation> Scenarios,
    LearnerPracticeRecommendations<LearnerShadowingRecommendation> Shadowing);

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
    int? ConversationResultId,
    List<string> MistakeSources,
    int OutstandingMistakes);

public sealed record LearnerPracticeRecommendations<T>(
    string BaseLevel,
    LearnerPracticeSuggestionList<T> Consolidate,
    LearnerPracticeSuggestionList<T> Standard,
    LearnerPracticeSuggestionList<T> Challenge);

public sealed record LearnerPracticeSuggestionList<T>(string Level, List<T> Items);

public sealed record LearnerScenarioRecommendation(int ScenarioId, string Title, string JlptLevel,
    string ReasonKind, string Reason);

public sealed record LearnerShadowingRecommendation(int DialogueId, string Title, string JlptLevel,
    string ReasonKind, string Reason);
