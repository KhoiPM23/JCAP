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
public sealed class LearningRecommendationsController(LearningRecommendationService service) : ControllerBase
{
    [HttpGet("vocabularies")]
    public async Task<ActionResult<ApiResponse<List<LearnerVocabularyRecommendation>>>> GetVocabularies(
        CancellationToken cancellationToken)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrWhiteSpace(userId))
            return Unauthorized(ApiResponse<List<LearnerVocabularyRecommendation>>.Fail("Phiên đăng nhập không hợp lệ."));

        Response.Headers.CacheControl = "no-store";
        return Ok(ApiResponse<List<LearnerVocabularyRecommendation>>.Ok(
            await service.GetVocabulariesAsync(userId, cancellationToken)));
    }
}
