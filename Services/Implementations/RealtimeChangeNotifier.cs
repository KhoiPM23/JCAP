using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace JCAP.Services.Implementations;

/// <summary>
/// Kênh thông báo thay đổi nhẹ trong bộ nhớ (Long Polling) cho Hỗ trợ/Góp ý và Diễn đàn.
/// Không cần WebSocket/SignalR hay hạ tầng ngoài; tự phục hồi mượt nếu timeout hoặc khởi động lại server.
/// </summary>
public sealed class RealtimeChangeNotifier
{
    private static readonly TimeSpan DefaultWaitTimeout = TimeSpan.FromSeconds(15);

    private readonly Dictionary<string, ChannelState> _channels = new(StringComparer.Ordinal);
    private readonly object _gate = new();

    private sealed class ChannelState
    {
        public long Version { get; set; } = 1;
        public TaskCompletionSource Signal { get; set; } = CreateSignal();
        public int Waiters { get; set; }
    }

    private static TaskCompletionSource CreateSignal() =>
        new(TaskCreationOptions.RunContinuationsAsynchronously);

    public static string FeedbackAdminChannel => "feedback:admin";
    public static string FeedbackUserChannel(string userId) => $"feedback:user:{userId}";
    public static string CommunityFeedChannel => "community:feed";

    public long GetVersion(string channel)
    {
        if (string.IsNullOrWhiteSpace(channel)) return 1;
        lock (_gate)
        {
            return _channels.TryGetValue(channel, out var state) ? state.Version : 1;
        }
    }

    public void Publish(params string[] channels)
    {
        if (channels == null || channels.Length == 0) return;

        List<TaskCompletionSource>? toRelease = null;

        lock (_gate)
        {
            foreach (var channel in channels)
            {
                if (string.IsNullOrWhiteSpace(channel)) continue;

                if (!_channels.TryGetValue(channel, out var state))
                {
                    state = new ChannelState();
                    _channels[channel] = state;
                }

                state.Version++;
                var prevSignal = state.Signal;
                state.Signal = CreateSignal();

                toRelease ??= new List<TaskCompletionSource>();
                toRelease.Add(prevSignal);
            }
        }

        if (toRelease != null)
        {
            foreach (var signal in toRelease)
            {
                signal.TrySetResult();
            }
        }
    }

    public async Task<(long Version, bool Changed)> WaitForChangeAsync(
        string channel,
        long afterVersion,
        TimeSpan? timeout = null,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(channel))
        {
            return (1, false);
        }

        Task signalTask;
        ChannelState state;

        lock (_gate)
        {
            if (!_channels.TryGetValue(channel, out var existing))
            {
                existing = new ChannelState();
                _channels[channel] = existing;
            }

            state = existing;
            if (afterVersion > 0 && state.Version > afterVersion)
            {
                return (state.Version, true);
            }

            // Nếu client vừa kết nối lần đầu (afterVersion <= 0), dùng phiên bản hiện tại làm mốc chờ
            if (afterVersion <= 0)
            {
                afterVersion = state.Version;
            }

            state.Waiters++;
            signalTask = state.Signal.Task;
        }

        try
        {
            var effectiveTimeout = timeout ?? DefaultWaitTimeout;
            try
            {
                await signalTask.WaitAsync(effectiveTimeout, cancellationToken);
            }
            catch (TimeoutException)
            {
                // Hết thời gian chờ bình thường -> trả về version hiện tại để client nối lại
            }

            var latest = GetVersion(channel);
            return (latest, latest > afterVersion);
        }
        finally
        {
            lock (_gate)
            {
                if (_channels.TryGetValue(channel, out var current) && ReferenceEquals(current, state))
                {
                    current.Waiters = Math.Max(0, current.Waiters - 1);
                }
            }
        }
    }
}
