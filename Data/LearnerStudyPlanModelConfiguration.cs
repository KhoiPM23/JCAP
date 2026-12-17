using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Data;

internal static class LearnerStudyPlanModelConfiguration
{
    public static void Configure(ModelBuilder builder)
    {
        var plan = builder.Entity<LearnerStudyPlan>();
        plan.Property(entry => entry.StartMinute).HasDefaultValue(1200).HasSentinel(-1);
        plan.HasIndex(entry => entry.UserId).IsUnique();
        plan.HasOne<ApplicationUser>().WithMany().HasForeignKey(entry => entry.UserId).OnDelete(DeleteBehavior.Cascade);
        plan.Property(entry => entry.Goal).HasMaxLength(24);
        plan.Property(entry => entry.TargetLevel).HasMaxLength(2);
        plan.Property(entry => entry.Revision).IsConcurrencyToken();

        var week = builder.Entity<LearnerStudyWeek>();
        week.HasIndex(entry => new { entry.PlanId, entry.StartsOn }).IsUnique();
        plan.HasMany(entry => entry.Weeks).WithOne().HasForeignKey(entry => entry.PlanId).OnDelete(DeleteBehavior.Cascade);

        var task = builder.Entity<LearnerStudyTask>();
        task.Property(entry => entry.EstimatedMinutes).HasPrecision(5, 1);
        task.HasIndex(entry => new { entry.WeekId, entry.ScheduledOn });
        task.HasIndex(entry => new { entry.WeekId, entry.EvidenceKey }).IsUnique().HasFilter("[EvidenceKey] IS NOT NULL");
        task.Property(entry => entry.Kind).HasMaxLength(24);
        task.Property(entry => entry.Title).HasMaxLength(240);
        task.Property(entry => entry.Reason).HasMaxLength(400);
        task.Property(entry => entry.Level).HasMaxLength(2);
        task.Property(entry => entry.EvidenceKey).HasMaxLength(80);
        week.HasMany(entry => entry.Tasks).WithOne().HasForeignKey(entry => entry.WeekId).OnDelete(DeleteBehavior.Cascade);

        var change = builder.Entity<LearnerStudyTaskChange>();
        change.Property(entry => entry.Action).HasMaxLength(24);
        change.Property(entry => entry.Detail).HasMaxLength(300);
        task.HasMany(entry => entry.Changes).WithOne().HasForeignKey(entry => entry.TaskId).OnDelete(DeleteBehavior.Cascade);
    }
}
