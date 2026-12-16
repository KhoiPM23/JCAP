using System.Security.Claims;
using JCAP.Data.Static;
using JCAP.DTOs.Common;
using JCAP.DTOs.Learning;
using JCAP.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace JCAP.Controllers;

[ApiController]
[Authorize(Roles = UserRoles.Learner)]
[Route("api/learning/plan")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class LearnerStudyPlanController(LearnerStudyPlanService service) : ControllerBase
{
    [HttpGet]
    public Task<ActionResult<ApiResponse<StudyPlanDashboard>>> Get([FromQuery] DateOnly? week, CancellationToken ct) =>
        ForLearner(userId => service.GetDashboardAsync(userId, week, ct));

    [HttpGet("trajectory")]
    public Task<ActionResult<ApiResponse<StudyPlanTrajectory>>> GetTrajectory([FromQuery] int weeks, CancellationToken ct) =>
        ForLearner(userId => service.GetTrajectoryAsync(userId, weeks, ct));

    [HttpGet("next-week")]
    public Task<ActionResult<ApiResponse<StudyWeekOutlook>>> GetUpcoming(CancellationToken ct) =>
        ForLearner(userId => service.GetUpcomingAsync(userId, ct));

    [HttpPost("next-week/preview")]
    public Task<ActionResult<ApiResponse<StudyWeekOutlook>>> PreviewUpcoming(PrepareStudyWeekRequest request, CancellationToken ct) =>
        ForLearner(userId => service.PrepareUpcomingAsync(userId, request, save: false, ct));

    [HttpPost("next-week")]
    public Task<ActionResult<ApiResponse<StudyWeekOutlook>>> PrepareUpcoming(PrepareStudyWeekRequest request, CancellationToken ct) =>
        ForLearner(userId => service.PrepareUpcomingAsync(userId, request, save: true, ct));

    [HttpPost("sync")]
    public Task<ActionResult<ApiResponse<StudyPlanDashboard>>> Sync(CancellationToken ct) =>
        ForLearner(userId => service.SyncAsync(userId, ct));

    [HttpPut("pause")]
    public Task<ActionResult<ApiResponse<StudyPlanDashboard>>> Pause(StudyPlanPauseRequest request, CancellationToken ct) =>
        ForLearner(userId => service.SetPauseAsync(userId, request, ct));

    [HttpPut("preferences")]
    public Task<ActionResult<ApiResponse<StudyPlanDashboard>>> SavePreferences(SaveStudyPlanRequest request, CancellationToken ct) =>
        ForLearner(userId => service.SavePreferencesAsync(userId, request, ct));

    [HttpGet("activities")]
    public Task<ActionResult<ApiResponse<List<StudyActivityOption>>>> GetActivities(
        [FromQuery] string kind, [FromQuery] string? query, CancellationToken ct) =>
        ForLearner(userId => service.GetActivityOptionsAsync(userId, kind, query, ct));

    [HttpPost("adjustments")]
    public Task<ActionResult<ApiResponse<StudyPlanDashboard>>> ApplyAdjustment(ApplyStudyPlanAdjustmentRequest request, CancellationToken ct) =>
        ForLearner(userId => service.ApplyAdjustmentAsync(userId, request, ct));

    [HttpPost("tasks")]
    public Task<ActionResult<ApiResponse<StudyPlanDashboard>>> AddTask(AddStudyTaskRequest request, CancellationToken ct) =>
        ForLearner(userId => service.AddTaskAsync(userId, request, ct));

    [HttpPost("tasks/{taskId:guid}")]
    public Task<ActionResult<ApiResponse<StudyPlanDashboard>>> ChangeTask(Guid taskId, ChangeStudyTaskRequest request, CancellationToken ct) =>
        ForLearner(userId => service.ChangeTaskAsync(userId, taskId, request, ct));

    [HttpGet("notebook")]
    public Task<ActionResult<ApiResponse<StudyNotebookPage>>> GetNotebook(
        [FromQuery] string? status, [FromQuery] string? kind, [FromQuery] string? query, CancellationToken ct,
        [FromQuery] int page = 1, [FromQuery] string? source = null, [FromQuery] string? level = null) =>
        ForLearner(userId => service.GetNotebookAsync(userId, status, kind, query, page, ct, source, level));

    [HttpGet("notebook/{kind}/{contentId:int}")]
    public Task<ActionResult<ApiResponse<List<StudyNotebookEvent>>>> GetNotebookHistory(string kind, int contentId, CancellationToken ct) =>
        ForLearner(userId => service.GetNotebookHistoryAsync(userId, kind, contentId, ct));

    private async Task<ActionResult<ApiResponse<T>>> ForLearner<T>(Func<string, Task<T>> read)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrWhiteSpace(userId))
            return Unauthorized(ApiResponse<T>.Fail("Phiên đăng nhập không hợp lệ."));

        try
        {
            return Ok(ApiResponse<T>.Ok(await read(userId)));
        }
        catch (StudyPlanError error)
        {
            return StatusCode(error.Status, ApiResponse<T>.Fail(error.Message));
        }
    }
}
