using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace JCAP.Models
{
    public class SystemNotification
    {
        public int Id { get; set; }

        [Required]
        [MaxLength(200)]
        public string Title { get; set; } = string.Empty;

        [Required]
        [MaxLength(4000)]
        public string Content { get; set; } = string.Empty;

        /// <summary>ANNOUNCEMENT | MAINTENANCE | PROMOTION</summary>
        [Required]
        [MaxLength(30)]
        public string StyleType { get; set; } = "ANNOUNCEMENT";

        /// <summary>JSON array of placement keys, e.g. ["HOME_DASHBOARD","SCENARIOS"]</summary>
        [Required]
        [MaxLength(500)]
        public string PlacementsJson { get; set; } = "[\"HOME_DASHBOARD\"]";

        public DateTime? StartAt { get; set; }

        public DateTime? EndAt { get; set; }

        public bool IsEnabled { get; set; } = true;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    public class SystemNotificationRead
    {
        public int Id { get; set; }

        [Required]
        [MaxLength(450)]
        public string UserId { get; set; } = string.Empty;

        [ForeignKey(nameof(UserId))]
        public ApplicationUser? User { get; set; }

        public int NotificationId { get; set; }

        [ForeignKey(nameof(NotificationId))]
        public SystemNotification? Notification { get; set; }

        public DateTime ReadAt { get; set; } = DateTime.UtcNow;
    }
}

