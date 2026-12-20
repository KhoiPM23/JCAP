using JCAP.DTOs.Learning;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;

namespace JCAP.Services.Implementations;

public sealed partial class LearnerStudyPlanService
{
    private async Task<(Dictionary<DateOnly, int> Seconds, int Streak, List<StudyActivityTotal> Activities, HashSet<DateOnly> MetBudget)> HabitActivityAsync(
        LearnerStudyPlan plan, DateOnly week, DateOnly today, CancellationToken ct)
    {
        var firstDay = LocalDate(plan.CreatedAt);
        var from = StartUtc(firstDay < week ? firstDay : week);
        var until = StartUtc(today.AddDays(1));
        var totals = new Dictionary<DateOnly, int>();
        var activities = new Dictionary<string, StudyActivityTotal>();
        var end = week.AddDays(7);
        void Add(DateOnly day, string kind, int units, int secondsPerUnit)
        {
            if (units <= 0) return;
            var seconds = units * secondsPerUnit;
            totals[day] = totals.GetValueOrDefault(day) + seconds;
            if (day < week || day >= end) return;
            activities.TryGetValue(kind, out var previous);
            activities[kind] = new(kind, (previous?.Units ?? 0) + units, (previous?.Seconds ?? 0) + seconds);
        }

        var quizzes = await db.FlashcardQuizAttempts.AsNoTracking()
            .Where(a => a.UserId == plan.UserId && a.CompletedAt >= from && a.CompletedAt < until)
            .Select(a => new { a.CompletedAt, Count = a.CorrectCount + a.WrongCount }).ToListAsync(ct);
        foreach (var a in quizzes) Add(LocalDate(a.CompletedAt), "quiz", a.Count, 30);

        var cards = await db.FlashcardReviewLogs.AsNoTracking()
            .Where(r => r.UserId == plan.UserId && r.Session.EndedAt >= from && r.Session.EndedAt < until)
            .Select(r => new { r.SessionId, r.Session.EndedAt, r.VocabularyId, r.GrammarId,
                Text = r.VocabularyId == null && r.GrammarId == null ? r.FrontTextSnapshot : "" })
            .Distinct().ToListAsync(ct);
        foreach (var r in cards) Add(LocalDate(r.EndedAt!.Value), "flashcard", 1, 30);

        var shadows = await db.ShadowingPracticeSessions.AsNoTracking()
            .Where(a => a.UserId == plan.UserId && a.IsActive && a.CompletedAt >= from && a.CompletedAt < until)
            .Select(a => new { a.CompletedAt, a.ScoredSentenceCount }).ToListAsync(ct);
        foreach (var a in shadows) Add(LocalDate(a.CompletedAt), "shadowing", a.ScoredSentenceCount, 30);

        var conversations = await db.RoleplayResults.AsNoTracking()
            .Where(a => a.UserId == plan.UserId && a.CompletedAt >= from && a.CompletedAt < until &&
                a.RoleplaySession!.Status == "Completed" && a.RoleplaySession.SessionType == "Standard")
            .Select(a => new { a.CompletedAt, Count = a.RoleplaySession!.Messages.Count(m => m.Sender == "User") }).ToListAsync(ct);
        foreach (var a in conversations) Add(LocalDate(a.CompletedAt), "conversation", a.Count, 90);
        var readings = await db.StudyReadingDays.AsNoTracking()
            .Where(r => r.UserId == plan.UserId && r.Day >= LocalDate(from) && r.Day <= today)
            .GroupBy(r => new { r.Day, r.Kind }).Select(g => new { g.Key.Day, g.Key.Kind, Count = g.Count() }).ToListAsync(ct);
        foreach (var r in readings) Add(r.Day, r.Kind, r.Count, r.Kind == "grammar" ? 60 : 30);

        var rules = await db.StudyScheduleRules.AsNoTracking().Where(r => r.PlanId == plan.Id)
            .OrderBy(r => r.EffectiveOn).ToListAsync(ct);
        var metBudget = new HashSet<DateOnly>();
        int streak = 0, index = 0;
        int missedScheduledDays = 0;
        for (var day = firstDay; day <= today; day = day.AddDays(1))
        {
            while (index + 1 < rules.Count && rules[index + 1].EffectiveOn <= day) index++;
            var rule = rules.ElementAtOrDefault(index);
            var minutes = rule?.Minutes ?? plan.MinutesPerDay;
            if (totals.GetValueOrDefault(day) >= minutes * 60) metBudget.Add(day);
            if (totals.GetValueOrDefault(day) >= minutes * 48)
            {
                streak++;
                missedScheduledDays = 0;
            }
            else if (day < today && Preferred(rule?.DayMask ?? plan.WeekdayMask, day))
            {
                missedScheduledDays++;
                if (missedScheduledDays >= 2) streak = 0;
            }
        }
        return (totals.Where(pair => pair.Key >= week && pair.Key < week.AddDays(7)).ToDictionary(p => p.Key, p => p.Value), streak, activities.Values.OrderByDescending(a => a.Seconds).ToList(), metBudget);
    }
}
