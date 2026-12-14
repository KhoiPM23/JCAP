using JCAP.Services.Implementations;

namespace JCAP.Tests.Services;

public class RoleplaySessionChangesTests
{
    [Fact]
    public async Task PublishWakesBothDevicesAndDoesNotWakeAnotherSession()
    {
        var changes = new RoleplaySessionChanges();
        using var cancellation = new CancellationTokenSource();
        var desktop = changes.WaitAsync(11, () => Task.FromResult(true), cancellation.Token);
        var phone = changes.WaitAsync(11, () => Task.FromResult(true), cancellation.Token);
        var anotherSession = changes.WaitAsync(12, () => Task.FromResult(true), cancellation.Token);

        changes.Publish(11);

        await Task.WhenAll(desktop, phone).WaitAsync(TimeSpan.FromSeconds(2));
        Assert.False(anotherSession.IsCompleted);
        cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => anotherSession);
    }

    [Fact]
    public async Task PublishBetweenCheckingAndWaitingIsObserved()
    {
        var changes = new RoleplaySessionChanges();
        var checkingSql = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var pending = changes.WaitAsync(11, () => checkingSql.Task, CancellationToken.None);

        changes.Publish(11);
        checkingSql.SetResult(true);

        await pending.WaitAsync(TimeSpan.FromSeconds(2));
        using var cancellation = new CancellationTokenSource();
        var next = changes.WaitAsync(11, () => Task.FromResult(true), cancellation.Token);
        Assert.False(next.IsCompleted);
        cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => next);
    }
}
