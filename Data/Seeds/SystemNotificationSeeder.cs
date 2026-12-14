using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace JCAP.Data.Seeds
{
    public static class SystemNotificationSeeder
    {
        public static async Task SeedAsync(IServiceProvider serviceProvider)
        {
            var context = serviceProvider.GetRequiredService<AppDbContext>();

            if (await context.SystemNotifications.AnyAsync())
            {
                return;
            }

            var now = DateTime.UtcNow;

            var seeds = new List<SystemNotification>
            {
                new()
                {
                    Title = "Ra mắt Bản đồ Khám phá Nhật Bản (47 Tỉnh)",
                    Content = "Hành trình học tiếng Nhật qua 47 tỉnh thành Nhật Bản đã chính thức mở cửa! Hãy chinh phục các mốc học để sưu tầm con dấu đặc trưng của từng vùng.",
                    StyleType = "ANNOUNCEMENT",
                    PlacementsJson = "[\"HOME_DASHBOARD\"]",
                    StartAt = now.AddDays(-44),
                    EndAt = now.AddDays(-30),
                    IsEnabled = true,
                    CreatedAt = now.AddDays(-44),
                    UpdatedAt = now.AddDays(-44),
                },
                new()
                {
                    Title = "Bảo trì định kỳ VoiceVox & Shadowing ASR",
                    Content = "Hệ thống tổng hợp giọng nói bản xứ và chấm điểm phát âm Shadowing đã hoàn tất nâng cấp, cải thiện độ trễ phản hồi thêm 30%.",
                    StyleType = "MAINTENANCE",
                    PlacementsJson = "[\"SHADOWING\",\"SCENARIOS\"]",
                    StartAt = now.AddDays(-36),
                    EndAt = now.AddDays(-35),
                    IsEnabled = true,
                    CreatedAt = now.AddDays(-37),
                    UpdatedAt = now.AddDays(-35),
                },
                new()
                {
                    Title = "Ưu đãi nạp Credit đầu tháng (+20% Credit)",
                    Content = "Tặng thêm 20% lượng Credit khi nạp các gói từ 100.000₫ trở lên qua VietQR PayOS. Áp dụng tự động cho mọi tài khoản học viên.",
                    StyleType = "PROMOTION",
                    PlacementsJson = "[\"CREDITS\",\"HOME_DASHBOARD\"]",
                    StartAt = now.AddDays(-28),
                    EndAt = now.AddDays(-21),
                    IsEnabled = true,
                    CreatedAt = now.AddDays(-28),
                    UpdatedAt = now.AddDays(-28),
                },
                new()
                {
                    Title = "Cập nhật kho từ vựng & ngữ pháp JLPT N5–N3",
                    Content = "Bổ sung hơn 1.500 từ vựng và mẫu ngữ pháp kèm ví dụ song ngữ Việt–Nhật vào hệ thống Flashcard ôn tập ngắt quãng (SRS).",
                    StyleType = "ANNOUNCEMENT",
                    PlacementsJson = "[\"FLASHCARDS\",\"HOME_DASHBOARD\"]",
                    StartAt = now.AddDays(-20),
                    EndAt = null,
                    IsEnabled = false,
                    CreatedAt = now.AddDays(-20),
                    UpdatedAt = now.AddDays(-18),
                },
                new()
                {
                    Title = "Chào mừng đến với JCAP — Luyện nói tiếng Nhật AI",
                    Content = "Bạn có thể luyện tập hội thoại Kaiwa theo tình huống thực tế và chấm phát âm Shadowing mỗi ngày. Nếu gặp lỗi, hãy gửi phản hồi tại mục Hỗ trợ & Góp ý.",
                    StyleType = "ANNOUNCEMENT",
                    PlacementsJson = "[\"HOME_DASHBOARD\",\"SCENARIOS\"]",
                    StartAt = null,
                    EndAt = null,
                    IsEnabled = true,
                    CreatedAt = now.AddDays(-14),
                    UpdatedAt = now.AddDays(-14),
                },
                new()
                {
                    Title = "Gói Hội Viên Tháng Pro — Không giới hạn kịch bản",
                    Content = "Nâng cấp Gói Hội Viên Tháng để mở khóa toàn bộ kịch bản Kaiwa N5–N3 và nhận hạn mức Credit hồi phục tự động mỗi 5 giờ.",
                    StyleType = "PROMOTION",
                    PlacementsJson = "[\"CREDITS\",\"HOME_DASHBOARD\"]",
                    StartAt = now.AddDays(-7),
                    EndAt = now.AddDays(14),
                    IsEnabled = true,
                    CreatedAt = now.AddDays(-7),
                    UpdatedAt = now.AddDays(-7),
                },
                new()
                {
                    Title = "Lưu ý khung giờ cao điểm AI Roleplay (20:00 – 22:00)",
                    Content = "Trong khung giờ 20:00 – 22:00 lượng học viên truy cập tăng cao, phản hồi AI có thể chậm hơn 1–2 giây. Hệ thống sẽ tự động chuyển model dự phòng khi cần.",
                    StyleType = "MAINTENANCE",
                    PlacementsJson = "[\"SCENARIOS\",\"SHADOWING\"]",
                    StartAt = now.AddDays(-2),
                    EndAt = now.AddDays(5),
                    IsEnabled = true,
                    CreatedAt = now.AddDays(-2),
                    UpdatedAt = now.AddDays(-2),
                },
                new()
                {
                    Title = "Lịch bảo trì nâng cấp máy chủ cuối tuần",
                    Content = "Hệ thống dự kiến bảo trì nhanh trong 15 phút để tối ưu cơ sở dữ liệu và đồng bộ bảng xếp hạng. Dữ liệu học tập của bạn luôn được bảo toàn.",
                    StyleType = "MAINTENANCE",
                    PlacementsJson = "[\"HOME_DASHBOARD\",\"SCENARIOS\",\"SHADOWING\",\"CREDITS\"]",
                    StartAt = now.AddDays(2),
                    EndAt = now.AddDays(3),
                    IsEnabled = true,
                    CreatedAt = now,
                    UpdatedAt = now,
                },
            };

            await context.SystemNotifications.AddRangeAsync(seeds);
            await context.SaveChangesAsync();
        }
    }
}
