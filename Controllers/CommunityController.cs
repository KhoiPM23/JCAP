using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Linq;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using JCAP.Data;
using JCAP.Data.Static;
using JCAP.DTOs.Common;
using JCAP.DTOs.Community;
using JCAP.Models;
using JCAP.Services.Helpers;
using JCAP.Services.Implementations;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace JCAP.Controllers
{
    [ApiController]
    [Route("api/community")]
    [Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme)]
    public class CommunityController : ControllerBase
    {
        private static readonly HashSet<string> AllowedChannels = new(StringComparer.OrdinalIgnoreCase)
        {
            "QA_JAPANESE",
            "SPEAKING_TIPS",
            "STUDY_BUDDY",
            "RESOURCES",
            "LOUNGE"
        };

        private static readonly SemaphoreSlim _auxTableLock = new(1, 1);
        private static bool _auxTablesReady;

        // Fallback lưu trong bộ nhớ chỉ dùng khi chạy unit test với EF InMemory
        private static readonly ConcurrentDictionary<string, HashSet<int>> InMemoryCommentUpvotes = new();
        private static readonly ConcurrentDictionary<int, List<CommunityCommentEditHistoryDto>> InMemoryCommentEdits = new();
        private static readonly ConcurrentDictionary<string, List<CommunityNotificationDto>> InMemoryNotifications = new();
        private static int _inMemoryNotificationSeq;

        private readonly AppDbContext _context;
        private readonly string? _cloudinaryCloudName;
        private readonly string _anonHashSecret;
        private readonly RealtimeChangeNotifier? _changes;

        public CommunityController(
            AppDbContext context,
            IConfiguration? configuration = null,
            RealtimeChangeNotifier? changes = null)
        {
            _context = context;
            _cloudinaryCloudName = configuration?["Cloudinary:CloudName"];
            _anonHashSecret = configuration?["Jwt:Key"] ?? "JCAP_Community_Anon_Salt_v1";
            _changes = changes;
        }

        private void NotifyCommunityChanged()
        {
            _changes?.Publish(RealtimeChangeNotifier.CommunityFeedChannel);
        }

        private sealed class ResolvedActor
        {
            public string UserId { get; set; } = string.Empty;
            public string DisplayName { get; set; } = "Học viên JCAP";
            public string? AvatarUrl { get; set; }
            public string Level { get; set; } = "N5";
            public string Role { get; set; } = "LEARNER";
            public bool IsAdmin { get; set; }
        }

        private string? GetClaimUserId()
        {
            if (User.Identity?.IsAuthenticated != true)
            {
                return null;
            }

            return User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("nameid")
                ?? User.FindFirstValue("sub");
        }

        private async Task<ResolvedActor?> ResolveActorAsync(CancellationToken cancellationToken)
        {
            var userId = GetClaimUserId();
            if (string.IsNullOrWhiteSpace(userId))
            {
                return null;
            }

            var dbUser = await _context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

            if (dbUser == null || !dbUser.IsActive)
            {
                return null;
            }

            var isAdmin = User.IsInRole(UserRoles.Admin)
                || string.Equals(dbUser.Role, UserRoles.Admin, StringComparison.OrdinalIgnoreCase);

            var displayName = !string.IsNullOrWhiteSpace(dbUser.FullName)
                ? dbUser.FullName!
                : !string.IsNullOrWhiteSpace(dbUser.Email)
                ? dbUser.Email!.Split('@')[0]
                : "Học viên JCAP";

            var level = !string.IsNullOrWhiteSpace(dbUser.JLPTLevel)
                ? dbUser.JLPTLevel
                : "N5";
            if (level.Length > 20)
            {
                level = level[..20];
            }

            var avatar = dbUser.ProfilePictureUrl;
            if (avatar != null && avatar.Length > 500)
            {
                avatar = avatar[..500];
            }

            return new ResolvedActor
            {
                UserId = dbUser.Id,
                DisplayName = displayName.Length > 140 ? displayName[..140] : displayName,
                AvatarUrl = avatar,
                Level = isAdmin ? "ADMIN" : level,
                Role = isAdmin ? "ADMIN" : "LEARNER",
                IsAdmin = isAdmin
            };
        }

        private static bool TryParsePostId(string rawId, out int postId)
        {
            if (int.TryParse(rawId, out postId) && postId > 0)
            {
                return true;
            }

            postId = 0;
            return false;
        }

        private int ComputeStableAnonSuffix(string userId)
        {
            using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(_anonHashSecret));
            var hash = hmac.ComputeHash(Encoding.UTF8.GetBytes(userId));
            var value = BitConverter.ToUInt32(hash, 0);
            return (int)(value % 9000) + 1000;
        }

        private async Task EnsureCommentAuxTablesAsync(CancellationToken cancellationToken)
        {
            if (!_context.Database.IsRelational() || _auxTablesReady)
            {
                return;
            }

            await _auxTableLock.WaitAsync(cancellationToken);
            try
            {
                if (_auxTablesReady) return;
                const string sql = @"
IF OBJECT_ID(N'[dbo].[CommunityCommentUpvotes]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[CommunityCommentUpvotes] (
        [Id] int NOT NULL IDENTITY,
        [CommunityCommentId] int NOT NULL,
        [UserId] nvarchar(450) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_CommunityCommentUpvotes] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_CommunityCommentUpvotes_CommunityComments_CommunityCommentId] FOREIGN KEY ([CommunityCommentId]) REFERENCES [dbo].[CommunityComments] ([Id]) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX [IX_CommunityCommentUpvotes_CommentId_UserId] ON [dbo].[CommunityCommentUpvotes] ([CommunityCommentId], [UserId]);
END;
IF OBJECT_ID(N'[dbo].[CommunityCommentEditHistories]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[CommunityCommentEditHistories] (
        [Id] int NOT NULL IDENTITY,
        [CommunityCommentId] int NOT NULL,
        [PreviousContent] nvarchar(max) NOT NULL,
        [EditedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_CommunityCommentEditHistories] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_CommunityCommentEditHistories_CommunityComments_CommunityCommentId] FOREIGN KEY ([CommunityCommentId]) REFERENCES [dbo].[CommunityComments] ([Id]) ON DELETE CASCADE
    );
    CREATE INDEX [IX_CommunityCommentEditHistories_CommentId_EditedAt] ON [dbo].[CommunityCommentEditHistories] ([CommunityCommentId], [EditedAt]);
END;
IF OBJECT_ID(N'[dbo].[CommunityNotifications]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[CommunityNotifications] (
        [Id] int NOT NULL IDENTITY,
        [RecipientUserId] nvarchar(450) NOT NULL,
        [ActorUserId] nvarchar(450) NULL,
        [ActorName] nvarchar(200) NOT NULL,
        [Type] nvarchar(40) NOT NULL,
        [PostId] int NOT NULL,
        [CommentId] int NULL,
        [Message] nvarchar(500) NOT NULL,
        [Excerpt] nvarchar(200) NOT NULL,
        [IsRead] bit NOT NULL DEFAULT 0,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_CommunityNotifications] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_CommunityNotifications_CommunityPosts_PostId] FOREIGN KEY ([PostId]) REFERENCES [dbo].[CommunityPosts] ([Id]) ON DELETE CASCADE
    );
    CREATE INDEX [IX_CommunityNotifications_Recipient_CreatedAt] ON [dbo].[CommunityNotifications] ([RecipientUserId], [IsRead], [CreatedAt] DESC);
END;";
                await _context.Database.ExecuteSqlRawAsync(sql, cancellationToken);
                _auxTablesReady = true;
            }
            finally
            {
                _auxTableLock.Release();
            }
        }

        private async Task<CommunityPostDto> BuildPostDtoAsync(
            CommunityPost post,
            string? currentUserId,
            CancellationToken cancellationToken)
        {
            var commentIds = post.Comments.Select(c => c.Id).Distinct().ToList();
            var upvotedCommentIds = await GetUpvotedCommentIdsAsync(commentIds, currentUserId, cancellationToken);
            var editHistories = await GetCommentEditHistoriesAsync(commentIds, cancellationToken);
            return MapPostToDto(post, currentUserId, upvotedCommentIds, editHistories);
        }

        [HttpGet("posts")]
        [AllowAnonymous]
        public async Task<IActionResult> GetPosts(CancellationToken cancellationToken)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);
            var currentUserId = GetClaimUserId();

            var posts = await _context.CommunityPosts
                .AsNoTracking()
                .Include(p => p.Attachments)
                .Include(p => p.PostUpvotes)
                .Include(p => p.Comments)
                    .ThenInclude(c => c.Attachments)
                .OrderByDescending(p => p.IsPinned)
                .ThenByDescending(p => p.CreatedAt)
                .ToListAsync(cancellationToken);

            var allCommentIds = posts.SelectMany(p => p.Comments).Select(c => c.Id).Distinct().ToList();
            var upvotedCommentIds = await GetUpvotedCommentIdsAsync(allCommentIds, currentUserId, cancellationToken);
            var editHistories = await GetCommentEditHistoriesAsync(allCommentIds, cancellationToken);

            var result = posts.Select(p => MapPostToDto(p, currentUserId, upvotedCommentIds, editHistories)).ToList();
            return Ok(ApiResponse<List<CommunityPostDto>>.Ok(result));
        }

        [HttpGet("posts/updates")]
        [AllowAnonymous]
        public async Task<IActionResult> WaitForPostsUpdate(
            [FromQuery] long afterVersion = 0,
            CancellationToken cancellationToken = default)
        {
            if (_changes == null)
            {
                return Ok(ApiResponse<object>.Ok(new { version = afterVersion, changed = false }));
            }

            var (version, changed) = await _changes.WaitForChangeAsync(
                RealtimeChangeNotifier.CommunityFeedChannel,
                afterVersion,
                cancellationToken: cancellationToken);

            return Ok(ApiResponse<object>.Ok(new { version, changed }));
        }

        [HttpGet("posts/{id}")]
        [AllowAnonymous]
        public async Task<IActionResult> GetPostById(string id, CancellationToken cancellationToken)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);
            if (!TryParsePostId(id, out var postId))
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            var currentUserId = GetClaimUserId();

            var post = await _context.CommunityPosts
                .Include(p => p.Attachments)
                .Include(p => p.PostUpvotes)
                .Include(p => p.Comments)
                    .ThenInclude(c => c.Attachments)
                .FirstOrDefaultAsync(p => p.Id == postId, cancellationToken);

            if (post == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            post.Views += 1;
            await _context.SaveChangesAsync(cancellationToken);

            return Ok(ApiResponse<CommunityPostDto>.Ok(await BuildPostDtoAsync(post, currentUserId, cancellationToken)));
        }

        [HttpPost("posts")]
        [EnableRateLimiting("community-write")]
        public async Task<IActionResult> CreatePost(
            [FromBody] CreateCommunityPostRequest request,
            CancellationToken cancellationToken)
        {
            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại."));
            }

            var cleanTitle = (request.Title ?? string.Empty).Trim();
            var cleanContent = (request.Content ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(cleanTitle) || string.IsNullOrWhiteSpace(cleanContent))
            {
                return BadRequest(ApiResponse<object>.Fail("Vui lòng nhập đầy đủ tiêu đề và nội dung bài thảo luận."));
            }
            if (cleanTitle.Length > 300)
            {
                return BadRequest(ApiResponse<object>.Fail("Tiêu đề bài viết không được vượt quá 300 ký tự."));
            }
            if (cleanContent.Length > AttachmentSecurityHelper.MaxPostContentLength)
            {
                return BadRequest(ApiResponse<object>.Fail(
                    $"Nội dung bài viết không được vượt quá {AttachmentSecurityHelper.MaxPostContentLength} ký tự."));
            }

            var rawChannel = string.IsNullOrWhiteSpace(request.Channel) ? "QA_JAPANESE" : request.Channel.Trim();
            if (!AllowedChannels.Contains(rawChannel))
            {
                return BadRequest(ApiResponse<object>.Fail("Chuyên mục bài viết không hợp lệ."));
            }
            var normalizedChannel = rawChannel.ToUpperInvariant();

            var rawAttachments = request.Attachments ?? new List<CommunityAttachmentDto>();
            if (rawAttachments.Count > AttachmentSecurityHelper.MaxAttachmentsPerItem)
            {
                return BadRequest(ApiResponse<object>.Fail(
                    $"Chỉ được đính kèm tối đa {AttachmentSecurityHelper.MaxAttachmentsPerItem} tệp cho mỗi bài viết."));
            }

            if (rawAttachments.Any(a => !AttachmentSecurityHelper.IsAllowedAttachmentUrl(a.Url, _cloudinaryCloudName)))
            {
                return BadRequest(ApiResponse<object>.Fail("Đường dẫn tệp đính kèm không hợp lệ."));
            }

            var isAnon = request.IsAnonymous && !actor.IsAdmin;
            string displayName;
            string? avatarUrl = null;
            if (isAnon)
            {
                var suffix = ComputeStableAnonSuffix(actor.UserId);
                displayName = $"Thành viên ẩn danh #{suffix}";
            }
            else
            {
                displayName = actor.DisplayName;
                avatarUrl = actor.AvatarUrl;
            }

            var now = DateTime.UtcNow;
            var post = new CommunityPost
            {
                AuthorUserId = actor.UserId,
                AuthorDisplayName = displayName,
                AuthorAvatarUrl = avatarUrl,
                AuthorLevel = actor.Level,
                AuthorRole = actor.Role,
                IsAnonymous = isAnon,
                Channel = normalizedChannel,
                Title = cleanTitle,
                Content = cleanContent,
                IsPinned = false,
                IsSolved = false,
                Upvotes = 1,
                Views = 1,
                CreatedAt = now,
                UpdatedAt = now
            };

            post.PostUpvotes.Add(new CommunityPostUpvote
            {
                UserId = actor.UserId,
                CreatedAt = now
            });

            foreach (var att in rawAttachments)
            {
                var fName = string.IsNullOrWhiteSpace(att.Name) ? "attachment" : att.Name.Trim();
                if (fName.Length > 250) fName = fName[..250];

                post.Attachments.Add(new CommunityAttachment
                {
                    FileName = fName,
                    FileSize = att.Size,
                    FileType = string.Equals(att.Type, "FILE", StringComparison.OrdinalIgnoreCase) ? "FILE" : "IMAGE",
                    Url = att.Url!.Trim(),
                    CreatedAt = now
                });
            }

            _context.CommunityPosts.Add(post);
            await _context.SaveChangesAsync(cancellationToken);
            NotifyCommunityChanged();

            return Ok(ApiResponse<CommunityPostDto>.Ok(
                MapPostToDto(post, actor.UserId, null, null),
                "Đã đăng bài thảo luận lên diễn đàn cộng đồng."));
        }

        [HttpPost("posts/{id}/comments")]
        [EnableRateLimiting("community-write")]
        public async Task<IActionResult> AddComment(
            string id,
            [FromBody] CreateCommunityCommentRequest request,
            CancellationToken cancellationToken)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);
            if (!TryParsePostId(id, out var postId))
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại."));
            }

            var post = await _context.CommunityPosts
                .Include(p => p.Attachments)
                .Include(p => p.PostUpvotes)
                .Include(p => p.Comments)
                    .ThenInclude(c => c.Attachments)
                .FirstOrDefaultAsync(p => p.Id == postId, cancellationToken);

            if (post == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            var rawAttachments = request.Attachments ?? new List<CommunityAttachmentDto>();
            if (rawAttachments.Count > AttachmentSecurityHelper.MaxAttachmentsPerItem)
            {
                return BadRequest(ApiResponse<object>.Fail(
                    $"Chỉ được đính kèm tối đa {AttachmentSecurityHelper.MaxAttachmentsPerItem} tệp cho mỗi bình luận."));
            }

            if (rawAttachments.Any(a => !AttachmentSecurityHelper.IsAllowedAttachmentUrl(a.Url, _cloudinaryCloudName)))
            {
                return BadRequest(ApiResponse<object>.Fail("Đường dẫn tệp đính kèm không hợp lệ."));
            }

            var hasContent = !string.IsNullOrWhiteSpace(request.Content);
            if (!hasContent && rawAttachments.Count == 0)
            {
                return BadRequest(ApiResponse<object>.Fail("Vui lòng nhập nội dung bình luận hoặc đính kèm ít nhất 1 tệp/ảnh."));
            }

            var cleanContent = hasContent ? request.Content.Trim() : "(Đính kèm tệp/ảnh)";
            if (cleanContent.Length > AttachmentSecurityHelper.MaxCommentContentLength)
            {
                return BadRequest(ApiResponse<object>.Fail(
                    $"Nội dung bình luận không được vượt quá {AttachmentSecurityHelper.MaxCommentContentLength} ký tự."));
            }

            int? parentId = null;
            if (!string.IsNullOrWhiteSpace(request.ParentCommentId))
            {
                if (!int.TryParse(request.ParentCommentId, out var parsedParent))
                {
                    return BadRequest(ApiResponse<object>.Fail("Bình luận cha không hợp lệ."));
                }

                var parentComment = post.Comments.FirstOrDefault(c => c.Id == parsedParent);
                if (parentComment == null)
                {
                    return BadRequest(ApiResponse<object>.Fail("Không tìm thấy bình luận cha trong bài viết này."));
                }

                // Giữ cấu trúc tối đa 2 cấp kiểu TikTok để tránh thụt lùi quá sâu
                parentId = parentComment.ParentCommentId ?? parentComment.Id;
            }

            var isAnon = request.IsAnonymous && !actor.IsAdmin;
            string displayName;
            string? avatarUrl = null;
            if (isAnon)
            {
                var suffix = ComputeStableAnonSuffix(actor.UserId);
                displayName = $"Thành viên ẩn danh #{suffix}";
            }
            else
            {
                displayName = actor.DisplayName;
                avatarUrl = actor.AvatarUrl;
            }

            var now = DateTime.UtcNow;
            var comment = new CommunityComment
            {
                CommunityPostId = post.Id,
                ParentCommentId = parentId,
                AuthorUserId = actor.UserId,
                AuthorDisplayName = displayName,
                AuthorAvatarUrl = avatarUrl,
                AuthorLevel = actor.Level,
                AuthorRole = actor.Role,
                IsAnonymous = isAnon,
                Content = cleanContent,
                Upvotes = 0,
                IsAcceptedAnswer = false,
                CreatedAt = now
            };

            foreach (var att in rawAttachments)
            {
                var fName = string.IsNullOrWhiteSpace(att.Name) ? "attachment" : att.Name.Trim();
                if (fName.Length > 250) fName = fName[..250];

                comment.Attachments.Add(new CommunityAttachment
                {
                    FileName = fName,
                    FileSize = att.Size,
                    FileType = string.Equals(att.Type, "FILE", StringComparison.OrdinalIgnoreCase) ? "FILE" : "IMAGE",
                    Url = att.Url!.Trim(),
                    CreatedAt = now
                });
            }

            _context.CommunityComments.Add(comment);
            post.UpdatedAt = now;
            await _context.SaveChangesAsync(cancellationToken);
            NotifyCommunityChanged();

            if (!post.Comments.Any(c => c.Id == comment.Id))
            {
                post.Comments.Add(comment);
            }

            // Tạo thông báo diễn đàn cho chủ bình luận cha (nếu là trả lời) và/hoặc chủ bài viết
            var notifiedUsers = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { actor.UserId };
            var commentSnippet = TruncateExcerpt(
                string.IsNullOrWhiteSpace(cleanContent) ? "Đã gửi một tệp đính kèm" : cleanContent,
                140);

            if (comment.ParentCommentId.HasValue)
            {
                var parentCmt = post.Comments.FirstOrDefault(c => c.Id == comment.ParentCommentId.Value);
                if (parentCmt != null
                    && !string.IsNullOrWhiteSpace(parentCmt.AuthorUserId)
                    && notifiedUsers.Add(parentCmt.AuthorUserId))
                {
                    await CreateNotificationAsync(
                        recipientUserId: parentCmt.AuthorUserId,
                        actorUserId: actor.UserId,
                        actorName: comment.AuthorDisplayName,
                        type: "COMMENT_REPLY",
                        postId: post.Id,
                        commentId: comment.Id,
                        message: "đã trả lời bình luận của bạn",
                        excerpt: commentSnippet,
                        createdAt: now,
                        cancellationToken: cancellationToken);
                }
            }

            if (!string.IsNullOrWhiteSpace(post.AuthorUserId) && notifiedUsers.Add(post.AuthorUserId))
            {
                await CreateNotificationAsync(
                    recipientUserId: post.AuthorUserId,
                    actorUserId: actor.UserId,
                    actorName: comment.AuthorDisplayName,
                    type: "POST_COMMENT",
                    postId: post.Id,
                    commentId: comment.Id,
                    message: "đã bình luận vào bài viết của bạn",
                    excerpt: commentSnippet,
                    createdAt: now,
                    cancellationToken: cancellationToken);
            }

            return Ok(ApiResponse<CommunityPostDto>.Ok(
                await BuildPostDtoAsync(post, actor.UserId, cancellationToken),
                "Đã gửi bình luận."));
        }

        [HttpPost("comments/{commentId:int}/upvote")]
        [EnableRateLimiting("community-write")]
        public async Task<IActionResult> ToggleCommentUpvote(int commentId, CancellationToken cancellationToken)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ."));
            }

            var comment = await _context.CommunityComments
                .FirstOrDefaultAsync(c => c.Id == commentId, cancellationToken);
            if (comment == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bình luận."));
            }

            var wasUpvoted = await ToggleCommentUpvoteStoreAsync(commentId, actor.UserId, cancellationToken);
            comment.Upvotes = wasUpvoted
                ? Math.Max(0, comment.Upvotes - 1)
                : comment.Upvotes + 1;

            await _context.SaveChangesAsync(cancellationToken);
            NotifyCommunityChanged();

            if (!wasUpvoted
                && !string.IsNullOrWhiteSpace(comment.AuthorUserId)
                && !string.Equals(comment.AuthorUserId, actor.UserId, StringComparison.OrdinalIgnoreCase))
            {
                await CreateNotificationAsync(
                    recipientUserId: comment.AuthorUserId,
                    actorUserId: actor.UserId,
                    actorName: actor.DisplayName,
                    type: "COMMENT_UPVOTE",
                    postId: comment.CommunityPostId,
                    commentId: comment.Id,
                    message: "đã thích bình luận của bạn",
                    excerpt: TruncateExcerpt(comment.Content, 140),
                    createdAt: DateTime.UtcNow,
                    cancellationToken: cancellationToken);
            }

            var post = await _context.CommunityPosts
                .AsNoTracking()
                .Include(p => p.Attachments)
                .Include(p => p.PostUpvotes)
                .Include(p => p.Comments)
                    .ThenInclude(c => c.Attachments)
                .FirstOrDefaultAsync(p => p.Id == comment.CommunityPostId, cancellationToken);

            if (post == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            return Ok(ApiResponse<CommunityPostDto>.Ok(await BuildPostDtoAsync(post, actor.UserId, cancellationToken)));
        }

        [HttpPut("comments/{commentId:int}")]
        [EnableRateLimiting("community-write")]
        public async Task<IActionResult> UpdateComment(
            int commentId,
            [FromBody] UpdateCommunityCommentRequest request,
            CancellationToken cancellationToken)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ."));
            }

            var cleanContent = (request?.Content ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(cleanContent))
            {
                return BadRequest(ApiResponse<object>.Fail("Nội dung bình luận không được để trống."));
            }
            if (cleanContent.Length > AttachmentSecurityHelper.MaxCommentContentLength)
            {
                return BadRequest(ApiResponse<object>.Fail(
                    $"Nội dung bình luận không được vượt quá {AttachmentSecurityHelper.MaxCommentContentLength} ký tự."));
            }

            var comment = await _context.CommunityComments
                .FirstOrDefaultAsync(c => c.Id == commentId, cancellationToken);
            if (comment == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bình luận."));
            }

            if (!string.Equals(comment.AuthorUserId, actor.UserId, StringComparison.OrdinalIgnoreCase))
            {
                return StatusCode(403, ApiResponse<object>.Fail("Bạn chỉ có thể chỉnh sửa bình luận của chính mình."));
            }

            if (!string.Equals(comment.Content, cleanContent, StringComparison.Ordinal))
            {
                var now = DateTime.UtcNow;
                await RecordCommentEditHistoryAsync(comment.Id, comment.Content, now, cancellationToken);
                comment.Content = cleanContent;
                await _context.SaveChangesAsync(cancellationToken);
                NotifyCommunityChanged();
            }

            var post = await _context.CommunityPosts
                .AsNoTracking()
                .Include(p => p.Attachments)
                .Include(p => p.PostUpvotes)
                .Include(p => p.Comments)
                    .ThenInclude(c => c.Attachments)
                .FirstOrDefaultAsync(p => p.Id == comment.CommunityPostId, cancellationToken);

            if (post == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            return Ok(ApiResponse<CommunityPostDto>.Ok(
                await BuildPostDtoAsync(post, actor.UserId, cancellationToken),
                "Đã cập nhật bình luận."));
        }

        [HttpPost("posts/{id}/upvote")]
        [EnableRateLimiting("community-write")]
        public async Task<IActionResult> ToggleUpvote(string id, CancellationToken cancellationToken)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);
            if (!TryParsePostId(id, out var postId))
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ."));
            }

            var post = await _context.CommunityPosts
                .Include(p => p.Attachments)
                .Include(p => p.PostUpvotes)
                .Include(p => p.Comments)
                    .ThenInclude(c => c.Attachments)
                .FirstOrDefaultAsync(p => p.Id == postId, cancellationToken);

            if (post == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            var existingUpvote = post.PostUpvotes.FirstOrDefault(
                u => string.Equals(u.UserId, actor.UserId, StringComparison.OrdinalIgnoreCase));
            if (existingUpvote != null)
            {
                _context.CommunityPostUpvotes.Remove(existingUpvote);
                post.PostUpvotes.Remove(existingUpvote);
                post.Upvotes = Math.Max(0, post.Upvotes - 1);
            }
            else
            {
                var upvote = new CommunityPostUpvote
                {
                    CommunityPostId = post.Id,
                    UserId = actor.UserId,
                    CreatedAt = DateTime.UtcNow
                };
                _context.CommunityPostUpvotes.Add(upvote);
                post.PostUpvotes.Add(upvote);
                post.Upvotes += 1;
            }

            await _context.SaveChangesAsync(cancellationToken);
            NotifyCommunityChanged();

            if (existingUpvote == null
                && !string.IsNullOrWhiteSpace(post.AuthorUserId)
                && !string.Equals(post.AuthorUserId, actor.UserId, StringComparison.OrdinalIgnoreCase))
            {
                await CreateNotificationAsync(
                    recipientUserId: post.AuthorUserId,
                    actorUserId: actor.UserId,
                    actorName: actor.DisplayName,
                    type: "POST_UPVOTE",
                    postId: post.Id,
                    commentId: null,
                    message: "đã thích bài viết của bạn",
                    excerpt: TruncateExcerpt(post.Title, 140),
                    createdAt: DateTime.UtcNow,
                    cancellationToken: cancellationToken);
            }

            return Ok(ApiResponse<CommunityPostDto>.Ok(await BuildPostDtoAsync(post, actor.UserId, cancellationToken)));
        }

        [HttpPost("posts/{id}/toggle-solved")]
        [EnableRateLimiting("community-write")]
        public async Task<IActionResult> ToggleSolved(string id, CancellationToken cancellationToken)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);
            if (!TryParsePostId(id, out var postId))
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ."));
            }

            var post = await _context.CommunityPosts
                .Include(p => p.Attachments)
                .Include(p => p.PostUpvotes)
                .Include(p => p.Comments)
                    .ThenInclude(c => c.Attachments)
                .FirstOrDefaultAsync(p => p.Id == postId, cancellationToken);

            if (post == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            if (!string.Equals(post.AuthorUserId, actor.UserId, StringComparison.OrdinalIgnoreCase) && !actor.IsAdmin)
            {
                return StatusCode(403, ApiResponse<object>.Fail("Chỉ tác giả bài viết hoặc Admin mới có quyền cập nhật trạng thái giải đáp."));
            }

            post.IsSolved = !post.IsSolved;
            await _context.SaveChangesAsync(cancellationToken);
            NotifyCommunityChanged();

            return Ok(ApiResponse<CommunityPostDto>.Ok(await BuildPostDtoAsync(post, actor.UserId, cancellationToken)));
        }

        [HttpPost("posts/{id}/toggle-pin")]
        [EnableRateLimiting("community-write")]
        public async Task<IActionResult> TogglePin(string id, CancellationToken cancellationToken)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);
            if (!TryParsePostId(id, out var postId))
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ."));
            }
            if (!actor.IsAdmin)
            {
                return StatusCode(403, ApiResponse<object>.Fail("Chỉ Admin mới có quyền ghim bài viết."));
            }

            var post = await _context.CommunityPosts
                .Include(p => p.Attachments)
                .Include(p => p.PostUpvotes)
                .Include(p => p.Comments)
                    .ThenInclude(c => c.Attachments)
                .FirstOrDefaultAsync(p => p.Id == postId, cancellationToken);

            if (post == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            post.IsPinned = !post.IsPinned;
            await _context.SaveChangesAsync(cancellationToken);
            NotifyCommunityChanged();

            return Ok(ApiResponse<CommunityPostDto>.Ok(await BuildPostDtoAsync(post, actor.UserId, cancellationToken)));
        }

        [HttpDelete("posts/{id}")]
        [EnableRateLimiting("community-write")]
        public async Task<IActionResult> DeletePost(string id, CancellationToken cancellationToken)
        {
            if (!TryParsePostId(id, out var postId))
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ."));
            }

            var post = await _context.CommunityPosts
                .Include(p => p.Attachments)
                .Include(p => p.PostUpvotes)
                .Include(p => p.Comments)
                    .ThenInclude(c => c.Attachments)
                .FirstOrDefaultAsync(p => p.Id == postId, cancellationToken);

            if (post == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            if (!string.Equals(post.AuthorUserId, actor.UserId, StringComparison.OrdinalIgnoreCase) && !actor.IsAdmin)
            {
                return StatusCode(403, ApiResponse<object>.Fail("Bạn không có quyền xóa bài thảo luận này."));
            }

            // FK_CommunityAttachments_CommunityComments_CommunityCommentId dùng ON DELETE NO ACTION,
            // nên cần xóa tệp đính kèm của bình luận trước khi xóa bài viết để tránh lỗi khóa ngoại 500.
            var commentAttachments = post.Comments.SelectMany(c => c.Attachments).ToList();
            if (commentAttachments.Count > 0)
            {
                _context.CommunityAttachments.RemoveRange(commentAttachments);
            }

            _context.CommunityPosts.Remove(post);
            await _context.SaveChangesAsync(cancellationToken);
            NotifyCommunityChanged();

            return Ok(ApiResponse<object>.Ok(new { id = postId }, "Đã xóa bài thảo luận."));
        }

        [HttpDelete("comments/{commentId:int}")]
        [EnableRateLimiting("community-write")]
        public async Task<IActionResult> DeleteComment(int commentId, CancellationToken cancellationToken)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ."));
            }

            var targetComment = await _context.CommunityComments
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == commentId, cancellationToken);
            if (targetComment == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bình luận."));
            }

            var post = await _context.CommunityPosts
                .Include(p => p.Attachments)
                .Include(p => p.PostUpvotes)
                .Include(p => p.Comments)
                    .ThenInclude(c => c.Attachments)
                .FirstOrDefaultAsync(p => p.Id == targetComment.CommunityPostId, cancellationToken);

            if (post == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bài thảo luận."));
            }

            var commentEntity = post.Comments.FirstOrDefault(c => c.Id == commentId);
            if (commentEntity == null)
            {
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy bình luận."));
            }

            if (!string.Equals(commentEntity.AuthorUserId, actor.UserId, StringComparison.OrdinalIgnoreCase) && !actor.IsAdmin)
            {
                return StatusCode(403, ApiResponse<object>.Fail("Bạn không có quyền xóa bình luận này."));
            }

            var toDelete = post.Comments
                .Where(c => c.Id == commentId || c.ParentCommentId == commentId)
                .ToList();

            var commentAttachments = toDelete.SelectMany(c => c.Attachments).ToList();
            if (commentAttachments.Count > 0)
            {
                _context.CommunityAttachments.RemoveRange(commentAttachments);
            }

            _context.CommunityComments.RemoveRange(toDelete);
            foreach (var c in toDelete)
            {
                post.Comments.Remove(c);
            }

            await _context.SaveChangesAsync(cancellationToken);
            NotifyCommunityChanged();

            return Ok(ApiResponse<CommunityPostDto>.Ok(
                await BuildPostDtoAsync(post, actor.UserId, cancellationToken),
                "Đã xóa bình luận."));
        }

        [HttpGet("notifications")]
        public async Task<IActionResult> GetNotifications(
            [FromQuery] int limit = 30,
            CancellationToken cancellationToken = default)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ."));
            }

            var safeLimit = Math.Clamp(limit, 1, 50);
            var response = await GetNotificationsForUserAsync(actor.UserId, safeLimit, cancellationToken);
            return Ok(ApiResponse<CommunityNotificationsResponseDto>.Ok(response));
        }

        [HttpPost("notifications/{notificationId:int}/read")]
        public async Task<IActionResult> MarkNotificationRead(
            int notificationId,
            CancellationToken cancellationToken = default)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ."));
            }

            await MarkNotificationReadStoreAsync(actor.UserId, notificationId, cancellationToken);
            return Ok(ApiResponse<object>.Ok(new { id = notificationId, isRead = true }));
        }

        [HttpPost("notifications/read-all")]
        public async Task<IActionResult> MarkAllNotificationsRead(CancellationToken cancellationToken = default)
        {
            await EnsureCommentAuxTablesAsync(cancellationToken);

            var actor = await ResolveActorAsync(cancellationToken);
            if (actor == null)
            {
                return Unauthorized(ApiResponse<object>.Fail("Phiên đăng nhập không hợp lệ."));
            }

            await MarkAllNotificationsReadStoreAsync(actor.UserId, cancellationToken);
            return Ok(ApiResponse<object>.Ok(new { allRead = true }));
        }

        private static string TruncateExcerpt(string? text, int maxLength)
        {
            if (string.IsNullOrWhiteSpace(text)) return string.Empty;
            var normalized = text.Trim().Replace("\r", " ").Replace("\n", " ");
            return normalized.Length <= maxLength ? normalized : normalized[..maxLength].TrimEnd() + "…";
        }

        private async Task CreateNotificationAsync(
            string recipientUserId,
            string? actorUserId,
            string actorName,
            string type,
            int postId,
            int? commentId,
            string message,
            string excerpt,
            DateTime createdAt,
            CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(recipientUserId)) return;

            var safeActorName = string.IsNullOrWhiteSpace(actorName) ? "Thành viên JCAP" : actorName.Trim();
            if (safeActorName.Length > 190) safeActorName = safeActorName[..190];
            var safeExcerpt = TruncateExcerpt(excerpt, 180);

            if (!_context.Database.IsRelational())
            {
                var list = InMemoryNotifications.GetOrAdd(recipientUserId, _ => new List<CommunityNotificationDto>());
                var id = Interlocked.Increment(ref _inMemoryNotificationSeq);
                lock (list)
                {
                    list.Insert(0, new CommunityNotificationDto
                    {
                        Id = id.ToString(),
                        Type = type,
                        ActorName = safeActorName,
                        Message = message,
                        Excerpt = safeExcerpt,
                        PostId = postId.ToString(),
                        CommentId = commentId?.ToString(),
                        IsRead = false,
                        CreatedAt = SpecifyUtc(createdAt)
                    });
                }
                return;
            }

            var conn = _context.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync(cancellationToken);

            try
            {
                using var cmd = conn.CreateCommand();
                AddParameter(cmd, "@rid", recipientUserId);
                AddParameter(cmd, "@aid", (object?)actorUserId ?? DBNull.Value);
                AddParameter(cmd, "@aname", safeActorName);
                AddParameter(cmd, "@type", type);
                AddParameter(cmd, "@pid", postId);
                AddParameter(cmd, "@cid", (object?)commentId ?? DBNull.Value);
                AddParameter(cmd, "@msg", message);
                AddParameter(cmd, "@exc", safeExcerpt);
                AddParameter(cmd, "@now", createdAt);
                cmd.CommandText = @"
INSERT INTO [dbo].[CommunityNotifications]
    ([RecipientUserId], [ActorUserId], [ActorName], [Type], [PostId], [CommentId], [Message], [Excerpt], [IsRead], [CreatedAt])
VALUES
    (@rid, @aid, @aname, @type, @pid, @cid, @msg, @exc, 0, @now)";
                await cmd.ExecuteNonQueryAsync(cancellationToken);
            }
            catch
            {
                // Không làm gián đoạn thao tác chính nếu ghi thông báo gặp lỗi
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }
        }

        private async Task<CommunityNotificationsResponseDto> GetNotificationsForUserAsync(
            string userId,
            int limit,
            CancellationToken cancellationToken)
        {
            if (!_context.Database.IsRelational())
            {
                if (!InMemoryNotifications.TryGetValue(userId, out var list))
                {
                    return new CommunityNotificationsResponseDto();
                }
                lock (list)
                {
                    var items = list.Take(limit).ToList();
                    var unread = list.Count(n => !n.IsRead);
                    return new CommunityNotificationsResponseDto { Items = items, UnreadCount = unread };
                }
            }

            var result = new CommunityNotificationsResponseDto();
            var conn = _context.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync(cancellationToken);

            try
            {
                using (var cmd = conn.CreateCommand())
                {
                    AddParameter(cmd, "@uid", userId);
                    AddParameter(cmd, "@lim", limit);
                    cmd.CommandText = @"
SELECT TOP (@lim) [Id], [Type], [ActorName], [Message], [Excerpt], [PostId], [CommentId], [IsRead], [CreatedAt]
FROM [dbo].[CommunityNotifications]
WHERE [RecipientUserId] = @uid
ORDER BY [CreatedAt] DESC, [Id] DESC";
                    using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
                    while (await reader.ReadAsync(cancellationToken))
                    {
                        result.Items.Add(new CommunityNotificationDto
                        {
                            Id = reader.GetInt32(0).ToString(),
                            Type = reader.GetString(1),
                            ActorName = reader.GetString(2),
                            Message = reader.GetString(3),
                            Excerpt = reader.GetString(4),
                            PostId = reader.GetInt32(5).ToString(),
                            CommentId = reader.IsDBNull(6) ? null : reader.GetInt32(6).ToString(),
                            IsRead = reader.GetBoolean(7),
                            CreatedAt = SpecifyUtc(reader.GetDateTime(8))
                        });
                    }
                }

                using (var cnt = conn.CreateCommand())
                {
                    AddParameter(cnt, "@uid", userId);
                    cnt.CommandText = "SELECT COUNT(1) FROM [dbo].[CommunityNotifications] WHERE [RecipientUserId] = @uid AND [IsRead] = 0";
                    var scalar = await cnt.ExecuteScalarAsync(cancellationToken);
                    result.UnreadCount = scalar != null && scalar != DBNull.Value ? Convert.ToInt32(scalar) : 0;
                }
            }
            catch
            {
                // Trả rỗng nếu bảng chưa sẵn sàng
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }

            return result;
        }

        private async Task MarkNotificationReadStoreAsync(
            string userId,
            int notificationId,
            CancellationToken cancellationToken)
        {
            if (!_context.Database.IsRelational())
            {
                if (InMemoryNotifications.TryGetValue(userId, out var list))
                {
                    lock (list)
                    {
                        var found = list.FirstOrDefault(n => n.Id == notificationId.ToString());
                        if (found != null) found.IsRead = true;
                    }
                }
                return;
            }

            var conn = _context.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync(cancellationToken);

            try
            {
                using var cmd = conn.CreateCommand();
                AddParameter(cmd, "@uid", userId);
                AddParameter(cmd, "@id", notificationId);
                cmd.CommandText = "UPDATE [dbo].[CommunityNotifications] SET [IsRead] = 1 WHERE [Id] = @id AND [RecipientUserId] = @uid";
                await cmd.ExecuteNonQueryAsync(cancellationToken);
            }
            catch
            {
                // Ignore
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }
        }

        private async Task MarkAllNotificationsReadStoreAsync(
            string userId,
            CancellationToken cancellationToken)
        {
            if (!_context.Database.IsRelational())
            {
                if (InMemoryNotifications.TryGetValue(userId, out var list))
                {
                    lock (list)
                    {
                        foreach (var n in list) n.IsRead = true;
                    }
                }
                return;
            }

            var conn = _context.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync(cancellationToken);

            try
            {
                using var cmd = conn.CreateCommand();
                AddParameter(cmd, "@uid", userId);
                cmd.CommandText = "UPDATE [dbo].[CommunityNotifications] SET [IsRead] = 1 WHERE [RecipientUserId] = @uid AND [IsRead] = 0";
                await cmd.ExecuteNonQueryAsync(cancellationToken);
            }
            catch
            {
                // Ignore
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }
        }

        private async Task<HashSet<int>> GetUpvotedCommentIdsAsync(
            List<int> commentIds,
            string? currentUserId,
            CancellationToken cancellationToken)
        {
            var result = new HashSet<int>();
            if (commentIds.Count == 0 || string.IsNullOrWhiteSpace(currentUserId))
            {
                return result;
            }

            if (!_context.Database.IsRelational())
            {
                if (InMemoryCommentUpvotes.TryGetValue(currentUserId, out var set))
                {
                    lock (set)
                    {
                        foreach (var id in commentIds)
                        {
                            if (set.Contains(id)) result.Add(id);
                        }
                    }
                }
                return result;
            }

            var conn = _context.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync(cancellationToken);

            try
            {
                using var cmd = conn.CreateCommand();
                var paramNames = new List<string>(commentIds.Count);
                for (var i = 0; i < commentIds.Count; i++)
                {
                    var pName = $"@c{i}";
                    paramNames.Add(pName);
                    AddParameter(cmd, pName, commentIds[i]);
                }
                AddParameter(cmd, "@uid", currentUserId);
                cmd.CommandText = $"SELECT [CommunityCommentId] FROM [dbo].[CommunityCommentUpvotes] WHERE [UserId] = @uid AND [CommunityCommentId] IN ({string.Join(",", paramNames)})";

                using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
                while (await reader.ReadAsync(cancellationToken))
                {
                    result.Add(reader.GetInt32(0));
                }
            }
            catch
            {
                // Ignore if table unavailable
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }

            return result;
        }

        private async Task<bool> ToggleCommentUpvoteStoreAsync(
            int commentId,
            string userId,
            CancellationToken cancellationToken)
        {
            if (!_context.Database.IsRelational())
            {
                var set = InMemoryCommentUpvotes.GetOrAdd(userId, _ => new HashSet<int>());
                lock (set)
                {
                    if (set.Contains(commentId))
                    {
                        set.Remove(commentId);
                        return true;
                    }
                    set.Add(commentId);
                    return false;
                }
            }

            var conn = _context.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync(cancellationToken);

            try
            {
                using (var del = conn.CreateCommand())
                {
                    AddParameter(del, "@cid", commentId);
                    AddParameter(del, "@uid", userId);
                    del.CommandText = "DELETE FROM [dbo].[CommunityCommentUpvotes] WHERE [CommunityCommentId] = @cid AND [UserId] = @uid";
                    if (await del.ExecuteNonQueryAsync(cancellationToken) > 0)
                    {
                        return true;
                    }
                }

                using (var ins = conn.CreateCommand())
                {
                    AddParameter(ins, "@cid", commentId);
                    AddParameter(ins, "@uid", userId);
                    AddParameter(ins, "@now", DateTime.UtcNow);
                    ins.CommandText = "INSERT INTO [dbo].[CommunityCommentUpvotes] ([CommunityCommentId], [UserId], [CreatedAt]) VALUES (@cid, @uid, @now)";
                    await ins.ExecuteNonQueryAsync(cancellationToken);
                    return false;
                }
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }
        }

        private async Task<Dictionary<int, List<CommunityCommentEditHistoryDto>>> GetCommentEditHistoriesAsync(
            List<int> commentIds,
            CancellationToken cancellationToken)
        {
            var map = new Dictionary<int, List<CommunityCommentEditHistoryDto>>();
            if (commentIds.Count == 0)
            {
                return map;
            }

            if (!_context.Database.IsRelational())
            {
                foreach (var id in commentIds)
                {
                    if (InMemoryCommentEdits.TryGetValue(id, out var list))
                    {
                        lock (list)
                        {
                            map[id] = list.OrderByDescending(e => e.EditedAt).ToList();
                        }
                    }
                }
                return map;
            }

            var conn = _context.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync(cancellationToken);

            try
            {
                using var cmd = conn.CreateCommand();
                var paramNames = new List<string>(commentIds.Count);
                for (var i = 0; i < commentIds.Count; i++)
                {
                    var pName = $"@c{i}";
                    paramNames.Add(pName);
                    AddParameter(cmd, pName, commentIds[i]);
                }
                cmd.CommandText = $"SELECT [Id], [CommunityCommentId], [PreviousContent], [EditedAt] FROM [dbo].[CommunityCommentEditHistories] WHERE [CommunityCommentId] IN ({string.Join(",", paramNames)}) ORDER BY [EditedAt] DESC, [Id] DESC";

                using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
                while (await reader.ReadAsync(cancellationToken))
                {
                    var editId = reader.GetInt32(0);
                    var cId = reader.GetInt32(1);
                    var prevContent = reader.GetString(2);
                    var editedAt = SpecifyUtc(reader.GetDateTime(3));

                    if (!map.TryGetValue(cId, out var list))
                    {
                        list = new List<CommunityCommentEditHistoryDto>();
                        map[cId] = list;
                    }
                    list.Add(new CommunityCommentEditHistoryDto
                    {
                        Id = editId.ToString(),
                        PreviousContent = prevContent,
                        EditedAt = editedAt
                    });
                }
            }
            catch
            {
                // Ignore if table unavailable
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }

            return map;
        }

        private async Task RecordCommentEditHistoryAsync(
            int commentId,
            string previousContent,
            DateTime editedAt,
            CancellationToken cancellationToken)
        {
            if (!_context.Database.IsRelational())
            {
                var list = InMemoryCommentEdits.GetOrAdd(commentId, _ => new List<CommunityCommentEditHistoryDto>());
                lock (list)
                {
                    list.Add(new CommunityCommentEditHistoryDto
                    {
                        Id = (list.Count + 1).ToString(),
                        PreviousContent = previousContent,
                        EditedAt = SpecifyUtc(editedAt)
                    });
                }
                return;
            }

            var conn = _context.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync(cancellationToken);

            try
            {
                using var cmd = conn.CreateCommand();
                AddParameter(cmd, "@cid", commentId);
                AddParameter(cmd, "@prev", previousContent);
                AddParameter(cmd, "@now", editedAt);
                cmd.CommandText = "INSERT INTO [dbo].[CommunityCommentEditHistories] ([CommunityCommentId], [PreviousContent], [EditedAt]) VALUES (@cid, @prev, @now)";
                await cmd.ExecuteNonQueryAsync(cancellationToken);
            }
            finally
            {
                if (shouldClose) await conn.CloseAsync();
            }
        }

        private static void AddParameter(DbCommand cmd, string name, object value)
        {
            var param = cmd.CreateParameter();
            param.ParameterName = name;
            param.Value = value;
            cmd.Parameters.Add(param);
        }

        private static DateTime SpecifyUtc(DateTime value)
        {
            return value.Kind == DateTimeKind.Local
                ? value.ToUniversalTime()
                : DateTime.SpecifyKind(value, DateTimeKind.Utc);
        }

        private static CommunityPostDto MapPostToDto(
            CommunityPost post,
            string? currentUserId,
            HashSet<int>? upvotedCommentIds,
            Dictionary<int, List<CommunityCommentEditHistoryDto>>? editHistories)
        {
            var isOwnPost = !string.IsNullOrWhiteSpace(currentUserId)
                && string.Equals(post.AuthorUserId, currentUserId, StringComparison.OrdinalIgnoreCase);

            var upvotedByMe = !string.IsNullOrWhiteSpace(currentUserId)
                && post.PostUpvotes.Any(u => string.Equals(u.UserId, currentUserId, StringComparison.OrdinalIgnoreCase));

            return new CommunityPostDto
            {
                Id = post.Id.ToString(),
                Channel = post.Channel,
                Title = post.Title,
                Content = post.Content,
                AuthorId = post.IsAnonymous && !isOwnPost ? $"anon-{post.Id}" : post.AuthorUserId,
                AuthorName = post.AuthorDisplayName,
                AuthorAvatar = post.IsAnonymous ? null : post.AuthorAvatarUrl,
                AuthorLevel = post.AuthorLevel,
                AuthorRole = post.AuthorRole,
                IsAnonymous = post.IsAnonymous,
                IsOwnPost = isOwnPost,
                CreatedAt = SpecifyUtc(post.CreatedAt),
                UpdatedAt = SpecifyUtc(post.UpdatedAt),
                IsPinned = post.IsPinned,
                IsSolved = post.IsSolved,
                Upvotes = post.Upvotes,
                UpvotedByMe = upvotedByMe,
                Views = post.Views,
                Attachments = post.Attachments
                    .GroupBy(a => a.Id)
                    .Select(g => g.First())
                    .OrderBy(a => a.Id)
                    .Select(a => new CommunityAttachmentDto
                    {
                        Id = a.Id.ToString(),
                        Name = a.FileName,
                        Size = a.FileSize,
                        Type = a.FileType,
                        Url = a.Url
                    })
                    .ToList(),
                Comments = post.Comments
                    .GroupBy(c => c.Id)
                    .Select(g => g.First())
                    .OrderBy(c => c.CreatedAt)
                    .Select(c =>
                    {
                        var isOwnComment = !string.IsNullOrWhiteSpace(currentUserId)
                            && string.Equals(c.AuthorUserId, currentUserId, StringComparison.OrdinalIgnoreCase);
                        var history = editHistories != null && editHistories.TryGetValue(c.Id, out var h)
                            ? h
                            : new List<CommunityCommentEditHistoryDto>();

                        return new CommunityCommentDto
                        {
                            Id = c.Id.ToString(),
                            PostId = post.Id.ToString(),
                            ParentCommentId = c.ParentCommentId?.ToString(),
                            AuthorId = c.IsAnonymous && !isOwnComment ? $"anon-cmt-{c.Id}" : c.AuthorUserId,
                            AuthorName = c.AuthorDisplayName,
                            AuthorAvatar = c.IsAnonymous ? null : c.AuthorAvatarUrl,
                            AuthorLevel = c.AuthorLevel,
                            AuthorRole = c.AuthorRole,
                            IsAnonymous = c.IsAnonymous,
                            IsOwnComment = isOwnComment,
                            Content = c.Content,
                            CreatedAt = SpecifyUtc(c.CreatedAt),
                            IsEdited = history.Count > 0,
                            EditedAt = history.Count > 0 ? history[0].EditedAt : null,
                            EditHistory = history,
                            Upvotes = c.Upvotes,
                            UpvotedByMe = upvotedCommentIds != null && upvotedCommentIds.Contains(c.Id),
                            IsAcceptedAnswer = c.IsAcceptedAnswer,
                            Attachments = c.Attachments
                                .OrderBy(a => a.Id)
                                .Select(a => new CommunityAttachmentDto
                                {
                                    Id = a.Id.ToString(),
                                    Name = a.FileName,
                                    Size = a.FileSize,
                                    Type = a.FileType,
                                    Url = a.Url
                                })
                                .ToList()
                        };
                    })
                    .ToList()
            };
        }
    }
}
