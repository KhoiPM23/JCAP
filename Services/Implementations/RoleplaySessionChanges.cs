using System.Globalization;

namespace JCAP.Services.Implementations;

public sealed class RoleplaySessionChanges
{
    private static readonly TimeSpan WaitTimeout = TimeSpan.FromSeconds(12);
    private readonly Dictionary<int, Waiters> _sessions = [];
    private readonly object _gate = new();

    private sealed class Waiters
    {
        public TaskCompletionSource Signal { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public int Count { get; set; }
    }

    public static string Revision(DateTime changedAt) => changedAt.Ticks.ToString(CultureInfo.InvariantCulture);

    public async Task WaitAsync(int sessionId, Func<Task<bool>> isCurrent, CancellationToken cancellationToken)
    {
        Waiters waiters;
        lock (_gate)
        {
            if (!_sessions.TryGetValue(sessionId, out var existing))
            {
                existing = new Waiters();
                _sessions.Add(sessionId, existing);
            }
            waiters = existing;
            waiters.Count++;
        }

        try
        {
            // Subscribe before checking SQL so a commit between the check and wait is observed.
            if (await isCurrent())
            {
                try { await waiters.Signal.Task.WaitAsync(WaitTimeout, cancellationToken); }
                catch (TimeoutException)
                {
                    // The caller checks SQL again, including after commits from another process.
                }
            }
        }
        finally
        {
            lock (_gate)
            {
                if (--waiters.Count == 0 && _sessions.GetValueOrDefault(sessionId) == waiters)
                    _sessions.Remove(sessionId);
            }
        }
    }

    public void Publish(int sessionId)
    {
        lock (_gate)
        {
            if (_sessions.Remove(sessionId, out var waiters)) waiters.Signal.TrySetResult();
        }
    }
}
