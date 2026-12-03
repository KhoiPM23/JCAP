using System.Collections.Generic;

namespace JCAP.DTOs.Scenario;

public class KnowledgeSearchItemDto
{
    public int Id { get; set; }
    public string Type { get; set; } = "vocab"; // "vocab" | "grammar"
    public string PrimaryText { get; set; } = string.Empty;
    public string? Reading { get; set; }
    public string Meaning { get; set; } = string.Empty;
    public string? ExampleSentence { get; set; }
    public string? JlptLevel { get; set; }
    public string? PartOfSpeech { get; set; }
    public bool IsAiGenerated { get; set; }
}

public class SuggestScenarioKnowledgeRequest
{
    public string ScenarioTitle { get; set; } = string.Empty;
    public string? ScenarioDescription { get; set; }
    public string? AiPersona { get; set; }
    public List<string> Missions { get; set; } = [];
    public string? JlptLevel { get; set; }
    public string Type { get; set; } = "vocab"; // "vocab" | "grammar"
    public string? Query { get; set; }
    public int Limit { get; set; } = 4;
    public List<int> ExcludeIds { get; set; } = [];
    public List<string> ExcludeTexts { get; set; } = [];
}

public class SuggestScenarioKnowledgeResponse
{
    public List<KnowledgeSearchItemDto> Items { get; set; } = [];
    public bool UsedAi { get; set; }
    public int FromRepositoryCount { get; set; }
    public int FromAiExternalCount { get; set; }
}
