using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using JCAP.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace JCAP.Data.Seeds
{
    public static class FeedbackSeeder
    {
        private static readonly HashSet<string> DemoLearnerEmails = new(StringComparer.OrdinalIgnoreCase)
        {
            "learner1@jcap.com",
            "learner2@jcap.com",
            "learner3@jcap.com"
        };

        private static readonly HashSet<string> DemoAdminEmails = new(StringComparer.OrdinalIgnoreCase)
        {
            "admin1@jcap.com",
            "admin2@jcap.com",
            "admin3@jcap.com"
        };

        /// <summary>
        /// Chỉ nạp dữ liệu mẫu cho môi trường Development và chỉ gắn vào các tài khoản mẫu trong AccountSeedData.
        /// Không tạo bảng bằng SQL ngoài migration và không chèn dữ liệu mẫu vào tài khoản người dùng thật.
        /// </summary>
        public static async Task SeedAsync(IServiceProvider serviceProvider)
        {
            var context = serviceProvider.GetRequiredService<AppDbContext>();
            await SeedFeedbackTicketsIfEmptyAsync(context);
            await SeedCommunityPostsIfEmptyAsync(context);
        }

        private static async Task SeedFeedbackTicketsIfEmptyAsync(AppDbContext context)
        {
            var existingTickets = await context.FeedbackTickets
                .Select(t => new { t.UserId, t.AnonymousCode, t.Title })
                .ToListAsync();
            var existingCodeSet = new HashSet<string>(
                existingTickets.Select(t => t.AnonymousCode),
                StringComparer.OrdinalIgnoreCase);
            var existingTitleSet = new HashSet<string>(
                existingTickets.Select(t => $"{t.UserId}|{t.Title}"),
                StringComparer.OrdinalIgnoreCase);

            var demoLearners = await context.Users
                .Where(u => u.Email != null && DemoLearnerEmails.Contains(u.Email))
                .OrderBy(u => u.CreatedAt)
                .ToListAsync();

            if (demoLearners.Count == 0)
            {
                return;
            }

            var learner1 = demoLearners.FirstOrDefault(u =>
                string.Equals(u.Email, "learner1@jcap.com", StringComparison.OrdinalIgnoreCase));
            var learner2 = demoLearners.FirstOrDefault(u =>
                string.Equals(u.Email, "learner2@jcap.com", StringComparison.OrdinalIgnoreCase));
            var learner3 = demoLearners.FirstOrDefault(u =>
                string.Equals(u.Email, "learner3@jcap.com", StringComparison.OrdinalIgnoreCase));

            // Đặt mốc gốc lùi 3 ngày để dữ liệu mẫu khi khởi tạo DB trông tự nhiên hơn (không dồn vào "1 giờ trước")
            var now = DateTime.UtcNow.AddDays(-3);
            var candidates = new List<FeedbackTicket>();

            if (learner1 != null)
            {
                candidates.AddRange(new[]
                {
                    new FeedbackTicket
                    {
                        UserId = learner1.Id,
                        AnonymousCode = "#SUP-8492",
                        Title = "AI chấm sót từ vựng mục tiêu 「予約 (yoyaku)」 dù phát âm đã nhận diện đúng",
                        Category = "AI_ASSESSMENT",
                        Status = "IN_PROGRESS",
                        AdminSeenAt = now.AddHours(-5),
                        CreatedAt = now.AddHours(-6),
                        UpdatedAt = now.AddHours(-1),
                        Messages = new List<FeedbackMessage>
                        {
                            new FeedbackMessage
                            {
                                SenderRole = "LEARNER",
                                Content = "Chào Admin, khi mình luyện kịch bản \"Đặt bàn nhà hàng Izakaya (N4)\", ở lượt nói thứ 2 mình nói câu 「金曜日の夜七時に予約をお願いします」. Hệ thống STT nhận diện đúng chữ 予約 nhưng nhiệm vụ số 1 vẫn chưa được tính hoàn thành.",
                                CreatedAt = now.AddHours(-6)
                            },
                            new FeedbackMessage
                            {
                                SenderRole = "ADMIN",
                                Content = "Chào bạn! Admin đã kiểm tra lại cấu hình kịch bản Izakaya N4. Đội ngũ đã cập nhật lại điều kiện chấm nhiệm vụ chấp nhận cả cấu trúc danh từ 「予約をお願いします」. Bạn thử tạo lượt hội thoại mới rồi phản hồi lại giúp Admin nhé!",
                                CreatedAt = now.AddHours(-4)
                            }
                        }
                    },
                    new FeedbackTicket
                    {
                        UserId = learner1.Id,
                        AnonymousCode = "#SUG-5194",
                        Title = "Đề xuất thêm tốc độ đọc mẫu 0.75x cho các bài luyện Shadowing cấp độ N3",
                        Category = "SUGGESTION",
                        Status = "PENDING",
                        AdminSeenAt = null,
                        CreatedAt = now.AddMinutes(-35),
                        UpdatedAt = now.AddMinutes(-35),
                        Messages = new List<FeedbackMessage>
                        {
                            new FeedbackMessage
                            {
                                SenderRole = "LEARNER",
                                Content = "Ở các bài hội thoại Shadowing N3, tốc độ nói tự nhiên của nhân vật AI khá nhanh với người mới lên N3. Mong đội ngũ phát triển bổ sung thêm nút nghe mẫu tốc độ 0.75x trước khi bấm thu âm.",
                                CreatedAt = now.AddMinutes(-35)
                            }
                        }
                    },
                    new FeedbackTicket
                    {
                        UserId = learner1.Id,
                        AnonymousCode = "#SUP-1108",
                        Title = "Đã thanh toán gói Credit qua QR PayOS nhưng chờ 2 phút mới cộng vào ví",
                        Category = "PAYMENT_CREDIT",
                        Status = "CLOSED",
                        AdminSeenAt = now.AddDays(-2),
                        CreatedAt = now.AddDays(-2).AddHours(-2),
                        UpdatedAt = now.AddDays(-1),
                        ClosedAt = now.AddDays(-1),
                        Messages = new List<FeedbackMessage>
                        {
                            new FeedbackMessage
                            {
                                SenderRole = "LEARNER",
                                Content = "Mình vừa quét mã VietQR mua gói Credit, ngân hàng báo trừ tiền thành công nhưng số dư chưa nhảy ngay.",
                                CreatedAt = now.AddDays(-2).AddHours(-2)
                            },
                            new FeedbackMessage
                            {
                                SenderRole = "ADMIN",
                                Content = "Admin đã đối soát mã đơn PayOS và cộng bù đủ Credit vào ví của bạn, đồng thời nâng cấp cơ chế đồng bộ tự động ngay khi thanh toán.",
                                CreatedAt = now.AddDays(-1)
                            }
                        }
                    }
                });
            }

            if (learner2 != null)
            {
                candidates.AddRange(new[]
                {
                    new FeedbackTicket
                    {
                        UserId = learner2.Id,
                        AnonymousCode = "#SUP-6310",
                        Title = "File âm thanh câu số 4 trong bài Shadowing Ga Tokyo không phát được trên Safari",
                        Category = "SYSTEM_BUG",
                        Status = "PENDING",
                        AdminSeenAt = null,
                        CreatedAt = now.AddHours(-2),
                        UpdatedAt = now.AddHours(-2),
                        Messages = new List<FeedbackMessage>
                        {
                            new FeedbackMessage
                            {
                                SenderRole = "LEARNER",
                                Content = "Khi mình mở bài Shadowing trên Safari iOS, câu số 4 bấm nghe mẫu bị đứng ở 00:00. Nhờ Admin kiểm tra giúp ạ.",
                                CreatedAt = now.AddHours(-2)
                            }
                        }
                    },
                    new FeedbackTicket
                    {
                        UserId = learner2.Id,
                        AnonymousCode = "#ANON-7412",
                        Title = "Ảnh chụp màn hình AI bắt lỗi câu 「予約をお願いします」 trong kịch bản Izakaya N4",
                        Category = "AI_ASSESSMENT",
                        Status = "IN_PROGRESS",
                        AdminSeenAt = now.AddHours(-4),
                        CreatedAt = now.AddHours(-5),
                        UpdatedAt = now.AddMinutes(-45),
                        Messages = new List<FeedbackMessage>
                        {
                            new FeedbackMessage
                            {
                                SenderRole = "LEARNER",
                                Content = "Chào Admin, mình gửi kèm ảnh chụp màn hình lúc luyện kịch bản Nhà hàng Izakaya N4. Mình nói 「金曜日の夜七時に予約をお願いします」 nhưng hệ thống vẫn báo chưa khớp nhiệm vụ số 1 ạ.",
                                CreatedAt = now.AddHours(-5),
                                Attachments = new List<FeedbackAttachment>
                                {
                                    new FeedbackAttachment
                                    {
                                        FileName = "screenshot_yoyaku_n4.png",
                                        FileSize = 95925,
                                        FileType = "IMAGE",
                                        MimeType = "image/png",
                                        CloudinaryUrl = "https://res.cloudinary.com/xtg9q855/image/upload/v1796377219/issues/screenshot_yoyaku_n4_xrrg1y.png",
                                        CloudinaryPublicId = "issues/screenshot_yoyaku_n4",
                                        CreatedAt = now.AddHours(-5)
                                    }
                                }
                            },
                            new FeedbackMessage
                            {
                                SenderRole = "ADMIN",
                                Content = "Cảm ơn bạn đã gửi ảnh chụp rất chi tiết! Admin đã kiểm tra log chấm điểm và mở rộng mẫu câu chấp nhận cả 「予約をお願いします」 lẫn 「予約したいです」. Bạn thử lại một lượt mới giúp mình nhé.",
                                CreatedAt = now.AddHours(-3)
                            },
                            new FeedbackMessage
                            {
                                SenderRole = "LEARNER",
                                Content = "Mình vừa thử lại xong, hệ thống nhận nhiệm vụ và chấm 94/100 điểm rồi ạ. Cảm ơn Admin xử lý nhanh!",
                                CreatedAt = now.AddMinutes(-45)
                            }
                        }
                    },
                    new FeedbackTicket
                    {
                        UserId = learner2.Id,
                        AnonymousCode = "#ANON-7589",
                        Title = "Lệch furigana ở câu thoại số 3 trong kịch bản Đặt phòng khách sạn Kyoto (N4)",
                        Category = "SCENARIO_BUG",
                        Status = "IN_PROGRESS",
                        AdminSeenAt = now.AddHours(-8),
                        CreatedAt = now.AddDays(-1),
                        UpdatedAt = now.AddHours(-6),
                        Messages = new List<FeedbackMessage>
                        {
                            new FeedbackMessage
                            {
                                SenderRole = "LEARNER",
                                Content = "Ở lượt thoại thứ 3, chữ 領収書 (hóa đơn) hiện furigana bị thiếu âm trường ở cuối ạ.",
                                CreatedAt = now.AddDays(-1)
                            },
                            new FeedbackMessage
                            {
                                SenderRole = "ADMIN",
                                Content = "Admin đã ghi nhận và chuyển cho team nội dung sửa lại furigana thành りょうしゅうしょ. Dự kiến cập nhật trong tối nay bạn nhé!",
                                CreatedAt = now.AddHours(-6)
                            }
                        }
                    },
                    new FeedbackTicket
                    {
                        UserId = learner2.Id,
                        AnonymousCode = "#ANON-7604",
                        Title = "Gửi file mẫu CSV cấu trúc hội thoại Shadowing bị lỗi mã hóa tiếng Nhật khi tải xuống",
                        Category = "SYSTEM_BUG",
                        Status = "CLOSED",
                        AdminSeenAt = now.AddDays(-3),
                        CreatedAt = now.AddDays(-3).AddHours(-2),
                        UpdatedAt = now.AddDays(-2),
                        ClosedAt = now.AddDays(-2),
                        Messages = new List<FeedbackMessage>
                        {
                            new FeedbackMessage
                            {
                                SenderRole = "LEARNER",
                                Content = "Khi mình mở file CSV mẫu bằng Excel bị lỗi font chữ Kanji, nhờ Admin kiểm tra giúp ạ.",
                                CreatedAt = now.AddDays(-3).AddHours(-2),
                                Attachments = new List<FeedbackAttachment>
                                {
                                    new FeedbackAttachment
                                    {
                                        FileName = "shadowing_dialogue_template.csv",
                                        FileSize = 4096,
                                        FileType = "FILE",
                                        MimeType = "text/csv",
                                        CloudinaryUrl = "/templates/shadowing_dialogue_template.csv",
                                        CloudinaryPublicId = "issues/shadowing_dialogue_template",
                                        CreatedAt = now.AddDays(-3).AddHours(-2)
                                    }
                                }
                            },
                            new FeedbackMessage
                            {
                                SenderRole = "ADMIN",
                                Content = "Team kỹ thuật đã thêm UTF-8 BOM vào file CSV xuất ra để Excel hiển thị chuẩn tiếng Nhật và tiếng Việt. Mình xin phép đóng phiếu hỗ trợ này nhé!",
                                CreatedAt = now.AddDays(-2)
                            }
                        }
                    },
                    new FeedbackTicket
                    {
                        UserId = learner2.Id,
                        AnonymousCode = "#ANON-7801",
                        Title = "Đề xuất thêm tốc độ nghe mẫu 0.75x cho phần luyện Shadowing cấp độ N4-N3",
                        Category = "SUGGESTION",
                        Status = "PENDING",
                        AdminSeenAt = null,
                        CreatedAt = now.AddHours(-3),
                        UpdatedAt = now.AddHours(-3),
                        Messages = new List<FeedbackMessage>
                        {
                            new FeedbackMessage
                            {
                                SenderRole = "LEARNER",
                                Content = "Một số câu dài ở mức N3 có tốc độ nói khá nhanh với người mới luyện. Nếu có thêm nút chỉnh tốc độ 0.75x khi nghe mẫu trước lúc thu âm thì sẽ dễ bắt nhịp hơn rất nhiều.",
                                CreatedAt = now.AddHours(-3)
                            }
                        }
                    },
                    new FeedbackTicket
                    {
                        UserId = learner2.Id,
                        AnonymousCode = "#ANON-7845",
                        Title = "Hiển thị chuỗi ngày học liên tiếp (Streak) ngay trên thanh điều hướng Bản đồ Khám phá",
                        Category = "SUGGESTION",
                        Status = "IN_PROGRESS",
                        AdminSeenAt = now.AddDays(-1),
                        CreatedAt = now.AddDays(-2),
                        UpdatedAt = now.AddDays(-1),
                        Messages = new List<FeedbackMessage>
                        {
                            new FeedbackMessage
                            {
                                SenderRole = "LEARNER",
                                Content = "Mình rất thích phần Bản đồ 47 tỉnh. Nếu có thêm huy hiệu Streak nhỏ ở góc trên để nhắc giữ chuỗi mỗi ngày thì sẽ có thêm động lực vào học đều đặn ạ!",
                                CreatedAt = now.AddDays(-2)
                            }
                        }
                    }
                });
            }

            if (learner3 != null)
            {
                candidates.Add(new FeedbackTicket
                {
                    UserId = learner3.Id,
                    AnonymousCode = "#ANON-9120",
                    Title = "Không bật được micro trên Chrome sau khi đổi tai nghe Bluetooth",
                    Category = "SYSTEM_BUG",
                    Status = "IN_PROGRESS",
                    AdminSeenAt = now.AddHours(-3),
                    CreatedAt = now.AddHours(-4),
                    UpdatedAt = now.AddHours(-2),
                    Messages = new List<FeedbackMessage>
                    {
                        new FeedbackMessage
                        {
                            SenderRole = "LEARNER",
                            Content = "Mình đổi từ mic laptop sang tai nghe Bluetooth thì phòng Roleplay vẫn thu từ mic cũ.",
                            CreatedAt = now.AddHours(-4)
                        },
                        new FeedbackMessage
                        {
                            SenderRole = "ADMIN",
                            Content = "Bạn vào mục Cài đặt > Thiết bị âm thanh để chọn lại đúng thiết bị đầu vào và bấm Thử micro nhé!",
                            CreatedAt = now.AddHours(-2)
                        }
                    }
                });
            }

            var ticketsToAdd = candidates
                .Where(t => !existingCodeSet.Contains(t.AnonymousCode)
                    && !existingTitleSet.Contains($"{t.UserId}|{t.Title}"))
                .ToList();

            if (ticketsToAdd.Count == 0)
            {
                return;
            }

            context.FeedbackTickets.AddRange(ticketsToAdd);
            await context.SaveChangesAsync();
        }

        private static async Task SeedCommunityPostsIfEmptyAsync(AppDbContext context)
        {
            var existingTitles = await context.CommunityPosts
                .Select(p => p.Title)
                .ToListAsync();
            var existingTitleSet = new HashSet<string>(existingTitles, StringComparer.OrdinalIgnoreCase);

            var demoEmails = DemoLearnerEmails.Concat(DemoAdminEmails).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var demoUsers = await context.Users
                .Where(u => u.Email != null && demoEmails.Contains(u.Email))
                .OrderBy(u => u.CreatedAt)
                .ToListAsync();

            if (demoUsers.Count == 0) return;

            var admin = demoUsers.FirstOrDefault(u => u.Email != null && DemoAdminEmails.Contains(u.Email)) ?? demoUsers[0];
            var admin2 = demoUsers.FirstOrDefault(u => string.Equals(u.Email, "admin2@jcap.com", StringComparison.OrdinalIgnoreCase))
                ?? admin;
            var learners = demoUsers.Where(u => u.Email != null && DemoLearnerEmails.Contains(u.Email)).ToList();
            var learner1 = learners.FirstOrDefault(u => string.Equals(u.Email, "learner1@jcap.com", StringComparison.OrdinalIgnoreCase))
                ?? learners.FirstOrDefault() ?? demoUsers[0];
            var learner2 = learners.FirstOrDefault(u => string.Equals(u.Email, "learner2@jcap.com", StringComparison.OrdinalIgnoreCase))
                ?? (learners.Count > 1 ? learners[1] : learner1);
            var learner3 = learners.FirstOrDefault(u => string.Equals(u.Email, "learner3@jcap.com", StringComparison.OrdinalIgnoreCase))
                ?? (learners.Count > 2 ? learners[2] : learner2);

            // Đặt mốc gốc lùi 3 ngày để dữ liệu mẫu khi khởi tạo DB trông tự nhiên hơn (không dồn vào "1 giờ trước")
            var now = DateTime.UtcNow.AddDays(-3);

            var post1 = new CommunityPost
            {
                AuthorUserId = learner2.Id,
                AuthorDisplayName = string.IsNullOrWhiteSpace(learner2.FullName) ? "Học Viên Luyện Nói 2" : learner2.FullName,
                AuthorLevel = "N3",
                AuthorRole = "LEARNER",
                IsAnonymous = false,
                Channel = "RESOURCES",
                Title = "Tổng hợp bảng Kính ngữ (Sonkeigo & Kenjougo) giúp vượt qua mọi kịch bản Nhà hàng & Khách sạn N4-N3",
                Content = "Chào mọi người! Khi luyện Hội thoại AI ở các kịch bản Nhà hàng, Khách sạn hay Phỏng vấn N3, mình thấy nhiều bạn hay nhầm giữa Tôn kính ngữ (dùng cho khách/đối phương) và Khiêm nhường ngữ (dùng cho bản thân).\n\nVí dụ:\n• 行く / 来る → いらっしゃる (Tôn kính) / 伺う・参る (Khiêm nhường)\n• 食べる / 飲む → 召し上がる (Tôn kính) / いただく (Khiêm nhường)\n• 言う → おっしゃる (Tôn kính) / 申し上げる (Khiêm nhường)\n\nMọi người lưu lại để áp dụng khi vào phòng Roleplay AI nhé!",
                IsPinned = true,
                IsSolved = false,
                Upvotes = 24,
                Views = 142,
                CreatedAt = now.AddHours(-8),
                UpdatedAt = now.AddHours(-6)
            };

            var post2 = new CommunityPost
            {
                AuthorUserId = learner3.Id,
                AuthorDisplayName = "Thành viên ẩn danh #409",
                AuthorLevel = "N5",
                AuthorRole = "LEARNER",
                IsAnonymous = true,
                Channel = "QA_JAPANESE",
                Title = "Khi gọi món ở quán Ramen, phân biệt 「〜にします」 và 「〜をお願いします」 thế nào ạ?",
                Content = "Mình mới học N5, lúc vào kịch bản Quán mì Ramen thấy nhân viên hỏi gọi món gì. Mình nghe bạn mình bảo nói 「とんこつラーメンにします」 cũng được mà 「とんこつラーメンをお願いします」 cũng đúng. Hai câu này khác sắc thái nhau thế nào vậy mọi người?",
                IsPinned = false,
                IsSolved = true,
                Upvotes = 15,
                Views = 88,
                CreatedAt = now.AddHours(-5),
                UpdatedAt = now.AddHours(-3)
            };

            var post3 = new CommunityPost
            {
                AuthorUserId = learner1.Id,
                AuthorDisplayName = string.IsNullOrWhiteSpace(learner1.FullName) ? "Học Viên Luyện Nói 1" : learner1.FullName,
                AuthorLevel = "N4",
                AuthorRole = "LEARNER",
                IsAnonymous = false,
                Channel = "SPEAKING_TIPS",
                Title = "Mẹo kéo điểm Fluency từ 70 lên 92 khi luyện Shadowing cho người hay bị hụt hơi cuối câu",
                Content = "Trước đây mình đọc đuổi theo audio VOICEVOX toàn bị dính chữ cuối câu và điểm Fluency chỉ tầm 68-72. Sau 1 tuần thử cách nghe mẫu 2 lần để bắt nhịp ngắt nghỉ sau trợ từ は / を / に trước khi bấm thu âm, điểm của mình đã lên 92! Bạn nào đang luyện Shadowing thử áp dụng xem sao nhé.",
                IsPinned = false,
                IsSolved = false,
                Upvotes = 19,
                Views = 95,
                CreatedAt = now.AddHours(-2),
                UpdatedAt = now.AddHours(-1)
            };

            // 4. Bài đăng công khai có kèm ảnh chụp màn hình + thảo luận lẫn ẩn danh/công khai + ảnh trong bình luận
            var post4 = new CommunityPost
            {
                AuthorUserId = learner1.Id,
                AuthorDisplayName = string.IsNullOrWhiteSpace(learner1.FullName) ? "Học Viên Luyện Nói 1" : learner1.FullName,
                AuthorLevel = "N4",
                AuthorRole = "LEARNER",
                IsAnonymous = false,
                Channel = "QA_JAPANESE",
                Title = "Chụp màn hình lúc AI bắt lỗi câu đặt bàn Izakaya N4 — chỗ 「予約をお願いします」 bị gạch đỏ là sao ạ?",
                Content = "Mình gửi kèm ảnh chụp màn hình bài luyện tối nay. Mình nói 「金曜日の夜七時に予約をお願いします」 nhưng hệ thống chấm còn hơi lấn cấn chỗ cuối câu. Có bạn nào từng gặp giống mình không, sửa thế nào để đạt 95+ điểm ạ?",
                IsPinned = false,
                IsSolved = true,
                Upvotes = 11,
                Views = 64,
                CreatedAt = now.AddHours(-4),
                UpdatedAt = now.AddMinutes(-50),
                Attachments = new List<CommunityAttachment>
                {
                    new CommunityAttachment
                    {
                        FileName = "screenshot_yoyaku_n4.png",
                        FileSize = 184320,
                        FileType = "IMAGE",
                        Url = "https://res.cloudinary.com/xtg9q855/image/upload/v1796377219/issues/screenshot_yoyaku_n4_xrrg1y.png",
                        CreatedAt = now.AddHours(-4)
                    }
                }
            };

            // 5. Bài đăng ẩn danh hoàn toàn tìm bạn học (STUDY_BUDDY)
            var post5 = new CommunityPost
            {
                AuthorUserId = learner2.Id,
                AuthorDisplayName = "Thành viên ẩn danh #721",
                AuthorLevel = "N4",
                AuthorRole = "LEARNER",
                IsAnonymous = true,
                Channel = "STUDY_BUDDY",
                Title = "Có bạn nào đang ôn N4 muốn ghép cặp luyện Shadowing & Kaiwa mỗi tối 21h không?",
                Content = "Mình hơi ngại nói tiếng Nhật nên xin phép đăng ẩn danh tìm bạn đồng hành cùng trình độ N4. Mục tiêu mỗi ngày 2 bài trên bản đồ Khám phá và 15 phút ôn Flashcard. Bạn nào chung lịch thì bình luận bên dưới nhé!",
                IsPinned = false,
                IsSolved = false,
                Upvotes = 9,
                Views = 53,
                CreatedAt = now.AddHours(-3),
                UpdatedAt = now.AddMinutes(-35)
            };

            // 6. Bài đăng chia sẻ tài liệu mẫu (FILE attachment) + Admin trả lời công khai
            var post6 = new CommunityPost
            {
                AuthorUserId = learner3.Id,
                AuthorDisplayName = string.IsNullOrWhiteSpace(learner3.FullName) ? "Học Viên Luyện Nói 3" : learner3.FullName,
                AuthorLevel = "N5",
                AuthorRole = "LEARNER",
                IsAnonymous = false,
                Channel = "RESOURCES",
                Title = "Chia sẻ file CSV mẫu cấu trúc hội thoại Shadowing cho bạn nào muốn tự ghi chép câu mẫu",
                Content = "Mình xuất thử file mẫu hội thoại theo định dạng CSV để tự note lại nghĩa tiếng Việt và cách ngắt nghỉ. Gửi kèm file bên dưới cho mọi người tải về tham khảo nhé.",
                IsPinned = false,
                IsSolved = false,
                Upvotes = 14,
                Views = 71,
                CreatedAt = now.AddHours(-7),
                UpdatedAt = now.AddHours(-2),
                Attachments = new List<CommunityAttachment>
                {
                    new CommunityAttachment
                    {
                        FileName = "shadowing_dialogue_template.csv",
                        FileSize = 4096,
                        FileType = "FILE",
                        Url = "/templates/shadowing_dialogue_template.csv",
                        CreatedAt = now.AddHours(-7)
                    }
                }
            };

            // 7. Bài đăng tán gẫu (LOUNGE) ở chế độ ẩn danh hỏi về mẹo giữ streak
            var post7 = new CommunityPost
            {
                AuthorUserId = learner1.Id,
                AuthorDisplayName = "Thành viên ẩn danh #184",
                AuthorLevel = "N4",
                AuthorRole = "LEARNER",
                IsAnonymous = true,
                Channel = "LOUNGE",
                Title = "Làm sao để không bị tụt hứng khi nói sai ngữ pháp liên tục trong Roleplay AI?",
                Content = "Hôm qua mình vào kịch bản Phỏng vấn Baito bị AI nhắc lỗi kính ngữ 3 lượt liền hơi nản. Mọi người thường xử lý tâm lý sao để duy trì chuỗi luyện tập đều đặn vậy?",
                IsPinned = false,
                IsSolved = false,
                Upvotes = 22,
                Views = 110,
                CreatedAt = now.AddHours(-1),
                UpdatedAt = now.AddMinutes(-15)
            };

            var seedPosts = new[] { post1, post2, post3, post4, post5, post6, post7 }
                .Where(p => !existingTitleSet.Contains(p.Title))
                .ToList();

            if (seedPosts.Count == 0)
            {
                return;
            }

            context.CommunityPosts.AddRange(seedPosts);
            await context.SaveChangesAsync();

            var commentsToAdd = new List<CommunityComment>();
            var repliesToAdd = new List<(CommunityComment Parent, CommunityComment Reply)>();

            if (seedPosts.Contains(post1))
            {
                var c1 = new CommunityComment
                {
                    CommunityPostId = post1.Id,
                    AuthorUserId = learner1.Id,
                    AuthorDisplayName = string.IsNullOrWhiteSpace(learner1.FullName) ? "Học Viên Luyện Nói 1" : learner1.FullName,
                    AuthorLevel = "N4",
                    AuthorRole = "LEARNER",
                    IsAnonymous = false,
                    Content = "Cảm ơn bạn nhiều lắm! Hôm qua mình vào kịch bản Đặt phòng khách sạn cứ quen miệng nói 食べます thay vì いただきます, bảng này đúng thứ mình đang cần.",
                    Upvotes = 6,
                    CreatedAt = now.AddHours(-7)
                };
                var c2 = new CommunityComment
                {
                    CommunityPostId = post1.Id,
                    AuthorUserId = admin.Id,
                    AuthorDisplayName = "Ban Quản trị JCAP",
                    AuthorLevel = "ADMIN",
                    AuthorRole = "ADMIN",
                    IsAnonymous = false,
                    Content = "Bài tổng hợp rất trực quan cho các bạn đang luyện Roleplay! Admin đã ghim bài viết này lên đầu diễn đàn để mọi học viên dễ tra cứu.",
                    Upvotes = 9,
                    CreatedAt = now.AddHours(-6)
                };
                commentsToAdd.AddRange(new[] { c1, c2 });
                repliesToAdd.Add((c1, new CommunityComment
                {
                    CommunityPostId = post1.Id,
                    AuthorUserId = learner3.Id,
                    AuthorDisplayName = "Thành viên ẩn danh #409",
                    AuthorLevel = "N5",
                    AuthorRole = "LEARNER",
                    IsAnonymous = true,
                    Content = "Mình cũng hay nhầm cặp 行く / 参る giống bạn, đọc xong bảng này dễ nhớ hẳn!",
                    Upvotes = 2,
                    CreatedAt = now.AddHours(-6).AddMinutes(20)
                }));
            }

            if (seedPosts.Contains(post2))
            {
                var c3 = new CommunityComment
                {
                    CommunityPostId = post2.Id,
                    AuthorUserId = learner2.Id,
                    AuthorDisplayName = string.IsNullOrWhiteSpace(learner2.FullName) ? "Học Viên Luyện Nói 2" : learner2.FullName,
                    AuthorLevel = "N3",
                    AuthorRole = "LEARNER",
                    IsAnonymous = false,
                    IsAcceptedAnswer = true,
                    Content = "Giải thích ngắn gọn cho bạn dễ nhớ nhé:\n• 「A にします」 nhấn mạnh vào QUYẾT ĐỊNH CHỌN sau khi xem thực đơn (\"Tôi chốt chọn món A nhé\").\n• 「A をお願いします」 là câu YÊU CẦU / GỌI MÓN trực tiếp với nhân viên (\"Cho tôi món A làm ơn\").\nTrong quán ăn người Nhật dùng cả 2 đều rất tự nhiên!",
                    Upvotes = 12,
                    CreatedAt = now.AddHours(-4)
                };
                commentsToAdd.Add(c3);
                repliesToAdd.Add((c3, new CommunityComment
                {
                    CommunityPostId = post2.Id,
                    AuthorUserId = learner3.Id,
                    AuthorDisplayName = "Thành viên ẩn danh #409",
                    AuthorLevel = "N5",
                    AuthorRole = "LEARNER",
                    IsAnonymous = true,
                    Content = "Dạ mình hiểu rõ sự khác biệt rồi, cảm ơn bạn đã giải thích chi tiết ạ!",
                    Upvotes = 3,
                    CreatedAt = now.AddHours(-3).AddMinutes(40)
                }));
            }

            if (seedPosts.Contains(post4))
            {
                // Bình luận ẩn danh có kèm ảnh minh họa
                var c4AnonImg = new CommunityComment
                {
                    CommunityPostId = post4.Id,
                    AuthorUserId = learner2.Id,
                    AuthorDisplayName = "Thành viên ẩn danh #721",
                    AuthorLevel = "N4",
                    AuthorRole = "LEARNER",
                    IsAnonymous = true,
                    Content = "Bạn thử ngắt hơi nhẹ trước 「お願いします」 và đọc rõ chữ よやく (yoyaku) nhé, mình test lại trên màn hình tương tự thì pass 96 điểm luôn.",
                    Upvotes = 5,
                    CreatedAt = now.AddHours(-3),
                    Attachments = new List<CommunityAttachment>
                    {
                        new CommunityAttachment
                        {
                            FileName = "screenshot_yoyaku_n4.png",
                            FileSize = 184320,
                            FileType = "IMAGE",
                            Url = "https://res.cloudinary.com/xtg9q855/image/upload/v1796377219/issues/screenshot_yoyaku_n4_xrrg1y.png",
                            CreatedAt = now.AddHours(-3)
                        }
                    }
                };
                // Bình luận công khai từ Admin
                var c4Admin = new CommunityComment
                {
                    CommunityPostId = post4.Id,
                    AuthorUserId = admin2.Id,
                    AuthorDisplayName = string.IsNullOrWhiteSpace(admin2.FullName) ? "Ban Quản trị JCAP" : admin2.FullName,
                    AuthorLevel = "ADMIN",
                    AuthorRole = "ADMIN",
                    IsAnonymous = false,
                    IsAcceptedAnswer = true,
                    Content = "Admin đã kiểm tra lại log nhận diện của câu này. Bạn bật thêm chế độ Nghe mẫu 0.85x trước khi nói để giữ nhịp trường âm ở 「予約」 là đạt điểm tối đa nhé!",
                    Upvotes = 7,
                    CreatedAt = now.AddHours(-2)
                };
                commentsToAdd.AddRange(new[] { c4AnonImg, c4Admin });
                repliesToAdd.Add((c4AnonImg, new CommunityComment
                {
                    CommunityPostId = post4.Id,
                    AuthorUserId = learner1.Id,
                    AuthorDisplayName = string.IsNullOrWhiteSpace(learner1.FullName) ? "Học Viên Luyện Nói 1" : learner1.FullName,
                    AuthorLevel = "N4",
                    AuthorRole = "LEARNER",
                    IsAnonymous = false,
                    Content = "Mình vừa thử ngắt nhịp lại theo hướng dẫn của bạn và đã qua nhiệm vụ rồi, cảm ơn nhiều nhé!",
                    Upvotes = 2,
                    CreatedAt = now.AddMinutes(-50)
                }));
            }

            if (seedPosts.Contains(post5))
            {
                var c5Public = new CommunityComment
                {
                    CommunityPostId = post5.Id,
                    AuthorUserId = learner1.Id,
                    AuthorDisplayName = string.IsNullOrWhiteSpace(learner1.FullName) ? "Học Viên Luyện Nói 1" : learner1.FullName,
                    AuthorLevel = "N4",
                    AuthorRole = "LEARNER",
                    IsAnonymous = false,
                    Content = "Mình cũng đang học N4 và rảnh khung 21h tối nè! Tụi mình lập nhóm cùng luyện mấy mốc ở Tokyo nhé.",
                    Upvotes = 4,
                    CreatedAt = now.AddHours(-2)
                };
                var c5Anon = new CommunityComment
                {
                    CommunityPostId = post5.Id,
                    AuthorUserId = learner3.Id,
                    AuthorDisplayName = "Thành viên ẩn danh #409",
                    AuthorLevel = "N5",
                    AuthorRole = "LEARNER",
                    IsAnonymous = true,
                    Content = "Mình mới N5 cuối tuần này lên N4 có xin ké nhóm được không ạ?",
                    Upvotes = 2,
                    CreatedAt = now.AddHours(-1)
                };
                commentsToAdd.AddRange(new[] { c5Public, c5Anon });
                repliesToAdd.Add((c5Public, new CommunityComment
                {
                    CommunityPostId = post5.Id,
                    AuthorUserId = learner2.Id,
                    AuthorDisplayName = "Thành viên ẩn danh #721",
                    AuthorLevel = "N4",
                    AuthorRole = "LEARNER",
                    IsAnonymous = true,
                    Content = "Ok luôn bạn ơi, tối nay 21h mình vào ôn phần Nhà hàng & Ga tàu trước nhé!",
                    Upvotes = 2,
                    CreatedAt = now.AddMinutes(-35)
                }));
            }

            if (seedPosts.Contains(post6))
            {
                commentsToAdd.Add(new CommunityComment
                {
                    CommunityPostId = post6.Id,
                    AuthorUserId = learner2.Id,
                    AuthorDisplayName = string.IsNullOrWhiteSpace(learner2.FullName) ? "Học Viên Luyện Nói 2" : learner2.FullName,
                    AuthorLevel = "N3",
                    AuthorRole = "LEARNER",
                    IsAnonymous = false,
                    Content = "File CSV này sạch và dễ nhìn quá, mình tải về để ghi chú thêm phần Pitch Accent cho từng câu luôn.",
                    Upvotes = 5,
                    CreatedAt = now.AddHours(-5),
                    Attachments = new List<CommunityAttachment>
                    {
                        new CommunityAttachment
                        {
                            FileName = "shadowing_dialogue_template.csv",
                            FileSize = 4096,
                            FileType = "FILE",
                            Url = "/templates/shadowing_dialogue_template.csv",
                            CreatedAt = now.AddHours(-5)
                        }
                    }
                });
            }

            if (seedPosts.Contains(post7))
            {
                var c7Public = new CommunityComment
                {
                    CommunityPostId = post7.Id,
                    AuthorUserId = learner2.Id,
                    AuthorDisplayName = string.IsNullOrWhiteSpace(learner2.FullName) ? "Học Viên Luyện Nói 2" : learner2.FullName,
                    AuthorLevel = "N3",
                    AuthorRole = "LEARNER",
                    IsAnonymous = false,
                    Content = "Đừng ngại sai nha bạn! Bạn thử bật chế độ Gợi ý bậc 1 (chỉ xem từ khóa) trước khi nói, quen nhịp rồi hãy tắt gợi ý.",
                    Upvotes = 8,
                    CreatedAt = now.AddMinutes(-40)
                };
                commentsToAdd.Add(c7Public);
                repliesToAdd.Add((c7Public, new CommunityComment
                {
                    CommunityPostId = post7.Id,
                    AuthorUserId = learner1.Id,
                    AuthorDisplayName = "Thành viên ẩn danh #184",
                    AuthorLevel = "N4",
                    AuthorRole = "LEARNER",
                    IsAnonymous = true,
                    Content = "Cảm ơn bạn động viên, tối nay mình thử dùng gợi ý từ khóa xem đỡ khớp hơn không!",
                    Upvotes = 3,
                    CreatedAt = now.AddMinutes(-15)
                }));
            }

            if (commentsToAdd.Count > 0)
            {
                context.CommunityComments.AddRange(commentsToAdd);
                await context.SaveChangesAsync();

                if (repliesToAdd.Count > 0)
                {
                    foreach (var (parent, reply) in repliesToAdd)
                    {
                        reply.ParentCommentId = parent.Id;
                        context.CommunityComments.Add(reply);
                    }
                    await context.SaveChangesAsync();
                }
            }
        }
    }
}
