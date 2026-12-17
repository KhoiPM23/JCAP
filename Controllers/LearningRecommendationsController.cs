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
        CancellationToken cancellationToken, [FromQuery] uint round = 0) =>
        ForLearner(userId => service.GetPageAsync(userId, clock.GetUtcNow(), cancellationToken, round));

    [HttpPost("refresh")]
    public Task<ActionResult<ApiResponse<LearnerLearningRecommendations>>> Refresh(
        [FromQuery] string mode, CancellationToken cancellationToken, [FromQuery] uint round = 1)
    {
        if (mode is not ("standard" or "consolidate" or "challenge"))
            return Task.FromResult<ActionResult<ApiResponse<LearnerLearningRecommendations>>>(
                BadRequest(ApiResponse<LearnerLearningRecommendations>.Fail("Mức luyện tập không hợp lệ.")));

        return ForLearner(userId => service.RefreshPageAsync(userId, clock.GetUtcNow(), mode, round, cancellationToken));
    }

    [HttpPut("deferred/{key}")]
    public Task<ActionResult<ApiResponse<bool>>> Defer(string key, CancellationToken cancellationToken)
    {
        if (!System.Text.RegularExpressions.Regex.IsMatch(key, @"\A(?:flashcard-resume|(?:scenario|shadowing|grammar|vocabulary)-[1-9][0-9]{0,9})\z"))
            return Task.FromResult<ActionResult<ApiResponse<bool>>>(BadRequest(ApiResponse<bool>.Fail("Mục đề xuất không hợp lệ.")));
        return ForLearner(userId => service.DeferAsync(userId, key, clock.GetUtcNow(), cancellationToken));
    }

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
