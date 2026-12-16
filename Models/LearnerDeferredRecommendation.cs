using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Models;

[PrimaryKey(nameof(UserId), nameof(Day), nameof(ItemKey))]
public sealed class LearnerDeferredRecommendation
{
    [ForeignKey(nameof(User))]
    public string UserId { get; set; } = null!;
    public ApplicationUser User { get; set; } = null!;
    public DateOnly Day { get; set; }
    [MaxLength(64)]
    public string ItemKey { get; set; } = null!;
}
