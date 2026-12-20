using System;
using System.Threading;
using System.Threading.Tasks;
using JCAP.Data;
using JCAP.DTOs.Feedback;
using JCAP.Services.Implementations;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace JCAP.Tests.Services;

public class RealtimeChangeNotifierTests
{
    [Fact]
    public async Task WaitForChangeAsync_WakesImmediately_WhenChannelIsPublished()
    {
        var notifier = new RealtimeChangeNotifier();
        var channel = RealtimeChangeNotifier.FeedbackAdminChannel;
        var initialVersion = notifier.GetVersion(channel);

        var waitTask = notifier.WaitForChangeAsync(channel, initialVersion, TimeSpan.FromSeconds(5));

        await Task.Delay(30);
        Assert.False(waitTask.IsCompleted);

        notifier.Publish(channel);

        var (version, changed) = await waitTask;
        Assert.True(changed);
        Assert.Equal(initialVersion + 1, version);
    }

    [Fact]
    public async Task WaitForChangeAsync_ReturnsImmediately_WhenVersionAlreadyAdvanced()
    {
        var notifier = new RealtimeChangeNotifier();
        var channel = RealtimeChangeNotifier.CommunityFeedChannel;
        var initialVersion = notifier.GetVersion(channel);

        notifier.Publish(channel);

        var (version, changed) = await notifier.WaitForChangeAsync(channel, initialVersion, TimeSpan.FromSeconds(5));
        Assert.True(changed);
        Assert.Equal(initialVersion + 1, version);
    }

    [Fact]
    public async Task WaitForChangeAsync_ReturnsUnchanged_OnTimeoutWithoutThrowing()
    {
        var notifier = new RealtimeChangeNotifier();
        var channel = RealtimeChangeNotifier.FeedbackUserChannel("user-timeout");
        var initialVersion = notifier.GetVersion(channel);

        var (version, changed) = await notifier.WaitForChangeAsync(channel, initialVersion, TimeSpan.FromMilliseconds(50));
        Assert.False(changed);
        Assert.Equal(initialVersion, version);
    }

    [Fact]
    public async Task FeedbackService_CreateAndReply_PublishesToBothAdminAndUserChannels()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"JCAP_RealtimeFeedback_{Guid.NewGuid()}")
            .Options;

        using var db = new AppDbContext(options);
        var notifier = new RealtimeChangeNotifier();
        var service = new FeedbackService(db, configuration: null, changes: notifier);

        var adminV0 = notifier.GetVersion(RealtimeChangeNotifier.FeedbackAdminChannel);
        var userV0 = notifier.GetVersion(RealtimeChangeNotifier.FeedbackUserChannel("learner-1"));

        var createRes = await service.CreateTicketAsync("learner-1", new CreateFeedbackTicketDto
        {
            Category = "SYSTEM_BUG",
            Title = "Lỗi âm thanh",
            Content = "Không nghe thấy audio"
        });

        Assert.True(createRes.Success);
        var adminV1 = notifier.GetVersion(RealtimeChangeNotifier.FeedbackAdminChannel);
        var userV1 = notifier.GetVersion(RealtimeChangeNotifier.FeedbackUserChannel("learner-1"));
        Assert.True(adminV1 > adminV0);
        Assert.True(userV1 > userV0);

        // Admin trả lời -> đánh thức ngay tab của learner-1
        var learnerWait = notifier.WaitForChangeAsync(
            RealtimeChangeNotifier.FeedbackUserChannel("learner-1"),
            userV1,
            TimeSpan.FromSeconds(5));

        var replyRes = await service.ReplyAsAdminAsync(createRes.Data!.Id, new ReplyFeedbackTicketDto
        {
            Content = "Admin đã tiếp nhận và đang kiểm tra."
        });

        Assert.True(replyRes.Success);
        var (wokeVersion, wokeChanged) = await learnerWait;
        Assert.True(wokeChanged);
        Assert.True(wokeVersion > userV1);
    }
}
