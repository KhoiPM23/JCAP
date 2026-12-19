using Microsoft.EntityFrameworkCore;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace JCAP.Models;

[PrimaryKey(nameof(UserId), nameof(Day))]
public sealed class LearnerDailyRecommendations
{
    [ForeignKey(nameof(User))]
    public string UserId { get; set; } = null!;
    public ApplicationUser User { get; set; } = null!;
    public DateOnly Day { get; set; }
    public string SuggestionsJson { get; set; } = null!;
}

[PrimaryKey(nameof(UserId), nameof(Kind), nameof(ContentId))]
public sealed class LearnerContentStudy
{
    [ForeignKey(nameof(User))]
    public string UserId { get; set; } = null!;
    public ApplicationUser User { get; set; } = null!;
    [MaxLength(16)]
    public string Kind { get; set; } = null!;
    public int ContentId { get; set; }
    public DateTime StudiedAt { get; set; }
}
