namespace JCAP.DTOs.Learning;

public sealed record LearnerLearningRecommendations(
    List<LearnerContentRecommendation> Vocabularies,
    List<LearnerContentRecommendation> Grammars,
    int PendingItemCount,
    LearnerPracticeRecommendations<LearnerScenarioRecommendation> Scenarios,
    LearnerPracticeRecommendations<LearnerShadowingRecommendation> Shadowing)
{
    public List<LearnerContentRecommendation> ChallengeVocabularies { get; init; } = [];
    public List<LearnerContentRecommendation> ChallengeGrammars { get; init; } = [];
    public DateOnly? Day { get; init; }
    public string[] CompletedKeys { get; init; } = [];
    public string[] DeferredKeys { get; init; } = [];
    public int RecallItemCount { get; init; }
    public bool ResumeFlashcards { get; init; }
    public string? TopContentKey { get; init; }
}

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
    int OutstandingMistakes)
{
    public string ReasonKind { get; init; } = "review";
    [System.Text.Json.Serialization.JsonIgnore]
    public bool NeedsRecall { get; init; }
}

public sealed record LearnerPracticeRecommendations<T>(
    string BaseLevel,
    LearnerPracticeSuggestionList<T> Consolidate,
    [property: System.Text.Json.Serialization.JsonIgnore] LearnerPracticeSuggestionList<T> Standard,
    LearnerPracticeSuggestionList<T> Challenge);

public sealed record LearnerPracticeSuggestionList<T>(string Level, List<T> Items);

public sealed record LearnerScenarioRecommendation(int ScenarioId, string Title, string JlptLevel,
    string ReasonKind, string Reason, int CreditCost = 0);

public sealed record LearnerShadowingRecommendation(int DialogueId, string Title, string JlptLevel,
    string ReasonKind, string Reason);
