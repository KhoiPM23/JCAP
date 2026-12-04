using System.Collections.Generic;

namespace JCAP.DTOs.Notification
{
    public class SystemNotificationDto
    {
        public string Id { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        public string Content { get; set; } = string.Empty;
        public string StyleType { get; set; } = "ANNOUNCEMENT";
        public List<string> Placements { get; set; } = new();
        public string? StartAt { get; set; }
        public string? EndAt { get; set; }
        public bool IsEnabled { get; set; } = true;
        public string CreatedAt { get; set; } = string.Empty;
        public string UpdatedAt { get; set; } = string.Empty;
    }

    public class UpsertSystemNotificationDto
    {
        public string? Title { get; set; }
        public string? Content { get; set; }
        public string? StyleType { get; set; }
        public List<string>? Placements { get; set; }
        public string? StartAt { get; set; }
        public string? EndAt { get; set; }
        public bool? IsEnabled { get; set; }
    }

    public class LearnerActiveNotificationsDto
    {
        public List<SystemNotificationDto> Items { get; set; } = new();
        public List<string> ReadIds { get; set; } = new();
    }
}

