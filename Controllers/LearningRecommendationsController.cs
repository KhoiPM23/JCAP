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
[Route("api/learning/recommendations")]
public sealed class LearningRecommendationsController(LearningRecommendationService service, TimeProvider clock) : ControllerBase
{
    [HttpGet]
    public Task<ActionResult<ApiResponse<LearnerLearningRecommendations>>> GetRecommendations(
        CancellationToken cancellationToken) =>
        ForLearner(userId => service.GetDailyAsync(userId, clock.GetUtcNow(), cancellationToken));

    [HttpGet("study/{kind}/{id:int:min(1)}")]
    [ResponseCache(NoStore = true)]
    public Task<ActionResult<ApiResponse<bool>>> ReadingStatus(string kind, int id, CancellationToken ct, [FromQuery] Guid? taskId = null, [FromQuery] bool daily = false) =>
        ForLearner(userId => service.IsContentStudiedAsync(userId, kind, id, taskId, daily, clock.GetUtcNow(), ct));

    [HttpPost("study/{kind}/{id:int:min(1)}")]
    public Task<ActionResult<ApiResponse<bool>>> Study(string kind, int id, CancellationToken ct, [FromQuery] Guid? taskId = null) =>
        ForLearner(userId => service.CompleteContentAsync(userId, kind, id, clock.GetUtcNow(), ct, taskId));

    [HttpGet("vocabularies")]
    public Task<ActionResult<ApiResponse<List<LearnerVocabularyRecommendation>>>> GetVocabularies(
        CancellationToken cancellationToken) =>
        ForLearner(userId => service.GetVocabulariesAsync(userId, cancellationToken));

    private async Task<ActionResult<ApiResponse<T>>> ForLearner<T>(Func<string, Task<T>> get)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrWhiteSpace(userId))
            return Unauthorized(ApiResponse<T>.Fail("Phiên đăng nhập không hợp lệ."));

        Response.Headers.CacheControl = "no-store";
        return Ok(ApiResponse<T>.Ok(await get(userId)));
    }
}
