namespace JCAP.DTOs.Learning;

public sealed record LearnerLearningRecommendations(
    List<LearnerContentRecommendation> Vocabularies,
    List<LearnerContentRecommendation> Grammars,
    int PendingItemCount,
    LearnerScenarioRecommendations Scenarios);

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

public sealed record LearnerScenarioRecommendations(
    string BaseLevel,
    LearnerScenarioSuggestionList Consolidate,
    LearnerScenarioSuggestionList Standard,
    LearnerScenarioSuggestionList Challenge);

public sealed record LearnerScenarioSuggestionList(string Level, List<LearnerScenarioRecommendation> Items);

public sealed record LearnerScenarioRecommendation(int ScenarioId, string Title, string JlptLevel,
    string ReasonKind, string Reason);
