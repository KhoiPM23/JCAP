using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using JCAP.DTOs.Tts;

namespace JCAP.Services.Implementations;

/// <summary>
/// Bộ điều phối gán giọng VOICEVOX thông minh dựa trên Persona, ngữ cảnh và vai trò trong kịch bản.
/// Ưu tiên đối chiếu ĐỘNG toàn bộ kho giọng thực tế từ VOICEVOX Engine (/speakers), tránh gán cứng 1 giọng.
/// </summary>
public static class VoiceVoxPersonaResolver
{
    public record PersonaVoiceResolution(
        int RecommendedAiVoiceId,
        string RecommendedAiVoiceName,
        int RecommendedLearnerVoiceId,
        string RecommendedLearnerVoiceName,
        Dictionary<string, int> RoleVoiceMappings
    );

    private enum PersonaArchetype
    {
        Neutral,
        Elderly,
        Medical,
        Business,
        Transit,
        CafeBarista,
        HospitalityManager,
        ServiceStaff,
        Friend,
        MascotChild
    }

    // Bảng ID dự phòng khi VOICEVOX Engine chưa online (offline fallback)
    public const int VoiceChibiShikiJii = 42;      // ちび式じい (Ông lão thông thái/cao tuổi)
    public const int VoiceNurseRoboTypeT = 47;     // ナースロボ＿タイプＴ (Giọng nhẹ nhàng, dịu dàng, y tế/chăm sóc)
    public const int VoiceSayo = 46;               // 小夜/SAYO (Phụ nữ trưởng thành, trầm tĩnh)
    public const int VoiceKenzakiMesuo = 11;       // 剣崎雌雄 (Bác sĩ nam điềm tĩnh, ấm áp)
    public const int VoiceAmehareHau = 10;         // 雨晴はう (Y tá nữ duyên hải Toyama, nhẹ nhàng)
    public const int VoiceAoyamaRyusei = 13;       // 青山龍星 (Nam phát thanh viên, cấp trên, phỏng vấn, đĩnh đạc)
    public const int VoiceNo7 = 29;                // No.7 (Nữ phát thanh viên chuyên nghiệp, doanh nghiệp)
    public const int VoiceShikokuMetan = 2;        // 四国めたん (Nữ sinh thanh lịch, nhân viên lịch sự, chuẩn Tokyo)
    public const int VoiceKuronoTakehiro = 5;      // 玄野武宏 (Nam thanh niên Tokyo, chuẩn mực, tự nhiên)
    public const int VoiceKasukabeTsumugi = 8;     // 春日部つむぎ (Nữ VTuber Saitama, trẻ trung, bạn bè)
    public const int VoiceZundamon = 3;            // ずんだもん (Linh vật dễ thương, thiếu nhi)
    public const int VoiceShirakamiKotaro = 28;    // 白上虎太郎 (Thiếu niên năng động)
    public const int VoiceTohokuKiritan = 59;      // 東北きりたん (Nữ sinh nhỏ tuổi)

    /// <summary>
    /// Phân tích bối cảnh (bản tương thích ngược / fallback khi chưa lấy được /speakers từ VOICEVOX).
    /// </summary>
    public static PersonaVoiceResolution Resolve(
        string? aiPersona,
        string? scenarioTitle,
        string? scenarioContext,
        string? jlptLevel = null)
    {
        return ResolveOfflineFallback(aiPersona, scenarioTitle, scenarioContext, jlptLevel);
    }

    /// <summary>
    /// Phân tích bối cảnh và tự động chọn giọng phù hợp từ TOÀN BỘ kho /speakers thực tế của VOICEVOX Engine.
    /// Cùng nhóm vai trò vẫn được phân bổ đa dạng một cách tất định theo seedKey (ScenarioId/Level/Persona).
    /// </summary>
    public static PersonaVoiceResolution Resolve(
        string? aiPersona,
        string? scenarioTitle,
        string? scenarioContext,
        string? jlptLevel,
        IReadOnlyList<FlattenedVoiceDto>? availableVoices,
        string? seedKey = null)
    {
        if (availableVoices == null || availableVoices.Count == 0)
        {
            return ResolveOfflineFallback(aiPersona, scenarioTitle, scenarioContext, jlptLevel);
        }

        var combinedText = $"{aiPersona} {scenarioTitle} {scenarioContext}".ToLowerInvariant();
        var (archetype, preferredGender, roleKeys) = DetectPersonaProfile(combinedText, aiPersona);

        // Chấm điểm từng giọng theo (style sạch cho hội thoại + giới tính + độ hợp ngữ cảnh/archetype)
        // Mỗi speaker (SpeakerUuid / SpeakerName) chỉ giữ 1 style tốt nhất để không bị thiên vị speaker có nhiều style.
        var bestPerSpeaker = availableVoices
            .Where(v => v.Id >= 0)
            .GroupBy(v => !string.IsNullOrWhiteSpace(v.SpeakerUuid) ? v.SpeakerUuid : v.SpeakerName, StringComparer.OrdinalIgnoreCase)
            .Select(g =>
            {
                var best = g
                    .Select(v => new { Voice = v, Score = ScoreVoice(v, archetype, preferredGender) })
                    .OrderByDescending(x => x.Score)
                    .ThenBy(x => x.Voice.Id)
                    .First();
                return best;
            })
            .Where(x => x.Score > -50)
            .OrderByDescending(x => x.Score)
            .ThenBy(x => x.Voice.Id)
            .ToList();

        if (bestPerSpeaker.Count == 0)
        {
            return ResolveOfflineFallback(aiPersona, scenarioTitle, scenarioContext, jlptLevel);
        }

        var maxScore = bestPerSpeaker[0].Score;
        // Giữ toàn bộ các ứng viên top-tier (chênh tối đa 15 điểm so với giọng tốt nhất) để phủ đa dạng toàn bộ kho VOICEVOX
        var candidatePool = bestPerSpeaker
            .Where(x => x.Score >= maxScore - 15)
            .ToList();

        var effectiveSeed = !string.IsNullOrWhiteSpace(seedKey)
            ? seedKey.Trim().ToLowerInvariant()
            : $"{aiPersona}|{scenarioTitle}|{jlptLevel}".ToLowerInvariant();

        var chosenIndex = StableHashIndex(effectiveSeed, candidatePool.Count);
        var chosen = candidatePool[chosenIndex].Voice;

        var aiVoiceName = FormatVoiceDisplayName(chosen);

        // Giọng phát âm mẫu chuẩn cho học viên: ưu tiên Shikoku Metan nếu có trong engine, fallback giọng chuẩn đầu tiên
        var learnerVoice = availableVoices.FirstOrDefault(v =>
                v.Id == VoiceShikokuMetan &&
                (v.StyleName.Contains("ノーマル") || v.StyleName.Contains("ふつう")))
            ?? availableVoices.FirstOrDefault(v => v.Id == VoiceShikokuMetan)
            ?? bestPerSpeaker[0].Voice;

        var learnerVoiceName = learnerVoice.Id == VoiceShikokuMetan
            ? "Shikoku Metan (Phát âm mẫu chuẩn Tokyo)"
            : $"{FormatVoiceDisplayName(learnerVoice)} (Phát âm mẫu)";

        var roleMappings = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var roleKey in roleKeys)
        {
            roleMappings[roleKey] = chosen.Id;
        }
        // Gợi ý riêng cho các vai phụ y tế nếu cả bác sĩ/y tá cùng có mặt trong engine
        if (archetype == PersonaArchetype.Medical)
        {
            var maleDoc = bestPerSpeaker.FirstOrDefault(x => string.Equals(x.Voice.Gender, "Male", StringComparison.OrdinalIgnoreCase))?.Voice;
            var femaleNurse = bestPerSpeaker.FirstOrDefault(x => string.Equals(x.Voice.Gender, "Female", StringComparison.OrdinalIgnoreCase))?.Voice;
            if (maleDoc != null) roleMappings["Bác sĩ"] = maleDoc.Id;
            if (femaleNurse != null) roleMappings["Y tá"] = femaleNurse.Id;
        }
        roleMappings["Học viên (Đọc mẫu)"] = learnerVoice.Id;

        return new PersonaVoiceResolution(
            chosen.Id,
            aiVoiceName,
            learnerVoice.Id,
            learnerVoiceName,
            roleMappings
        );
    }

    private static (PersonaArchetype Archetype, string? PreferredGender, List<string> RoleKeys) DetectPersonaProfile(
        string combinedText,
        string? aiPersona)
    {
        var personaOnly = (aiPersona ?? string.Empty).ToLowerInvariant();
        var genderText = !string.IsNullOrWhiteSpace(personaOnly) ? personaOnly : combinedText;

        string? preferredGender = null;
        if (Regex.IsMatch(genderText, @"\b(nam|anh|ông|bác trai|chú|cậu|male|man|mr|boy)\b|おじい|おじさん|男性|男"))
        {
            preferredGender = "Male";
        }
        else if (Regex.IsMatch(genderText, @"\b(nữ|chị|cô|bà|gái|female|woman|lady|ms|mrs|girl)\b|おばあ|おばさん|女性|女"))
        {
            preferredGender = "Female";
        }

        var roleKeys = new List<string>();

        if (Regex.IsMatch(combinedText, @"(cụ già|người già|ông lão|bà lão|bác lớn tuổi|cao tuổi|hưu trí|お年寄り|高齢者|おじい|おばあ|elderly|grandpa|grandma)"))
        {
            roleKeys.Add("Cụ già");
            roleKeys.Add("Người già");
            return (PersonaArchetype.Elderly, preferredGender, roleKeys);
        }

        if (Regex.IsMatch(combinedText, @"(bác sĩ|bác sỹ|khám bệnh|phòng khám|bệnh viện|y tế|toa thuốc|bệnh nhân|y tá|điều dưỡng|医師|医者|病院|看護師|clinic|doctor|hospital|nurse)"))
        {
            roleKeys.Add("Bác sĩ");
            roleKeys.Add("Y tá");
            return (PersonaArchetype.Medical, preferredGender, roleKeys);
        }

        if (Regex.IsMatch(combinedText, @"(phỏng vấn|xin việc|nhà tuyển dụng|tuyển dụng|giám đốc|trưởng phòng|trưởng nhóm|cấp trên|sếp|doanh nghiệp|đối tác|khách hàng đối tác|tiền bối|họp|báo cáo|面接|上司|部長|社長|面接官|採用担当者|チームリーダー|取引先|先輩社員|interview|boss|manager|recruiter)"))
        {
            roleKeys.Add("Người phỏng vấn");
            roleKeys.Add("Cấp trên");
            return (PersonaArchetype.Business, preferredGender, roleKeys);
        }

        if (Regex.IsMatch(combinedText, @"(nhân viên ga|trưởng ga|trung tâm thông tin ga|ga tàu|nhà ga|tàu điện|bến xe|sân bay|駅員|駅長|案内係|station|conductor|ticket)"))
        {
            roleKeys.Add("Nhân viên ga");
            roleKeys.Add("Trưởng ga");
            return (PersonaArchetype.Transit, preferredGender, roleKeys);
        }

        if (Regex.IsMatch(combinedText, @"(quán cafe|cà phê|cafe|coffee|barista|バリスタ|tiệm bánh|カフェ店員)"))
        {
            roleKeys.Add("Barista");
            roleKeys.Add("バリスタ");
            roleKeys.Add("Nhân viên");
            return (PersonaArchetype.CafeBarista, preferredGender, roleKeys);
        }

        if (Regex.IsMatch(combinedText, @"(chủ cửa hàng|chủ tiệm|chủ quán|quản lý nhà hàng|trưởng ca|nhượng quyền|オーナー|店長|店主|バイトリーダー|owner|shop owner)"))
        {
            roleKeys.Add("Chủ cửa hàng");
            roleKeys.Add("Quản lý");
            return (PersonaArchetype.HospitalityManager, preferredGender, roleKeys);
        }

        if (Regex.IsMatch(combinedText, @"(nhân viên|phục vụ|bán hàng|quán ăn|quán mì|nhà hàng|tiệm|siêu thị|combini|konbini|quầy vé|khách sạn|thu ngân|店員|接客|レジ|waiter|staff|clerk)"))
        {
            roleKeys.Add("Nhân viên");
            roleKeys.Add("Phục vụ");
            return (PersonaArchetype.ServiceStaff, preferredGender, roleKeys);
        }

        if (Regex.IsMatch(combinedText, @"(bạn bè|bạn thân|đồng nghiệp|bạn cùng lớp|bạn học|rủ rê|tiệc tùng|hẹn hò|友達|同僚|クラスメイト|friend|classmate|coworker)"))
        {
            roleKeys.Add("Bạn bè");
            roleKeys.Add("Đồng nghiệp");
            return (PersonaArchetype.Friend, preferredGender, roleKeys);
        }

        if (Regex.IsMatch(combinedText, @"(linh vật|đậu nành|hoạt hình|trẻ em|bé trai|bé gái|tiểu học|zundamon|mascot|kid|child)"))
        {
            roleKeys.Add("Linh vật");
            return (PersonaArchetype.MascotChild, "Mascot", roleKeys);
        }

        roleKeys.Add("Nhân vật chính");
        return (PersonaArchetype.Neutral, preferredGender, roleKeys);
    }

    private static int ScoreVoice(FlattenedVoiceDto voice, PersonaArchetype archetype, string? preferredGender)
    {
        var score = 0;
        var style = (voice.StyleName ?? string.Empty).Trim();
        var desc = $"{voice.RomajiName} {voice.SpeakerName} {voice.Description}".ToLowerInvariant();
        var gender = (voice.Gender ?? string.Empty).Trim();

        // 1. Chất lượng style cho hội thoại tự nhiên
        if (style is "ノーマル" or "ふつう")
        {
            score += 35;
        }
        else if (style is "おちつき" or "しっとり" or "アナウンス" or "明るい" or "元気" or "のんびり" or "楽々")
        {
            score += 24;
        }
        else if (style is "喜び" or "うきうき" or "シリアス" or "実況風" or "つよつよ")
        {
            score += 12;
        }
        else if (style is "ささやき" or "ヒソヒソ" or "囁き" or "ヘロヘロ" or "へろへろ" or "よわよわ"
                 or "なみだめ" or "びえーん" or "泣き" or "悲しみ" or "かなしみ" or "哀しみ"
                 or "怒り" or "おこ" or "絶望と敗北" or "恐怖" or "びくびく" or "こわがり"
                 or "呆れ" or "不機嫌" or "ツンギレ" or "セクシー" or "セクシー／あん子" or "ぶりっ子"
                 or "ロリ" or "低血圧" or "けだるげ" or "おどおど")
        {
            // Tránh các style cảm xúc cực đoan cho hội thoại bình thường
            score -= 60;
        }
        else
        {
            score += 8;
        }

        // 2. Không gán Mascot/nhân vật hoạt hình cho vai người lớn đời thực
        var isMascot = string.Equals(gender, "Mascot", StringComparison.OrdinalIgnoreCase);
        if (archetype == PersonaArchetype.MascotChild)
        {
            if (isMascot) score += 35;
            if (Regex.IsMatch(desc, @"(bé|trẻ|tiểu học|đậu|linh vật|mèo|thỏ|đáng yêu|em út|nhí nhảnh|mascot)")) score += 20;
        }
        else
        {
            if (isMascot) score -= 50;
            if (Regex.IsMatch(desc, @"(chuunibyou|quỷ thần|ma nữ|robot|thế giới ảo|zombie|linh vật|đậu|mèo tai thú|thỏ tiên)")) score -= 25;
        }

        // 3. Khớp giới tính nếu kịch bản CÓ nêu rõ; nếu không nêu rõ thì mở cả Nam & Nữ để kho giọng đa dạng
        if (!string.IsNullOrEmpty(preferredGender))
        {
            if (string.Equals(gender, preferredGender, StringComparison.OrdinalIgnoreCase))
            {
                score += 28;
            }
            else if (!isMascot)
            {
                score -= 22;
            }
        }
        else if (!isMascot)
        {
            // Không chỉ định giới tính -> cho điểm đồng đều để hash phân bổ đều cả nam và nữ
            score += 10;
        }

        // 4. Điểm phù hợp ngữ nghĩa theo Archetype
        switch (archetype)
        {
            case PersonaArchetype.Elderly:
                if (Regex.IsMatch(desc, @"(ông lão|lớn tuổi|cao tuổi|thông thái|trầm lắng|trầm tĩnh|điềm đạm|chững chạc|lãnh chúa)")) score += 45;
                if (Regex.IsMatch(desc, @"(thiếu niên|nữ sinh|bé gái|tiểu học|năng động|trẻ trung|vtuber)")) score -= 25;
                break;

            case PersonaArchetype.Medical:
                if (Regex.IsMatch(desc, @"(bác sĩ|y tá|y tế|điềm tĩnh|ấm áp|đáng tin cậy|dịu dàng|nhẹ nhàng)")) score += 40;
                break;

            case PersonaArchetype.Business:
                if (Regex.IsMatch(desc, @"(phát thanh viên|chững chạc|lịch lãm|đĩnh đạc|trầm ấm|nghiêm túc|điềm đạm|trưởng thành|cảnh sát|thanh thoát)")) score += 32;
                if (style is "アナウンス" or "おちつき" or "シリアス") score += 12;
                if (Regex.IsMatch(desc, @"(bé gái|tiểu học|nhí nhảnh|ngọt ngào|nũng nịu)")) score -= 25;
                break;

            case PersonaArchetype.Transit:
                if (Regex.IsMatch(desc, @"(phát thanh viên|chuẩn mực|chững chạc|lịch lãm|đĩnh đạc|cảnh sát|điềm đạm|phổ thông chuẩn)")) score += 30;
                if (style is "アナウンス" or "ノーマル" or "ふつう") score += 12;
                break;

            case PersonaArchetype.CafeBarista:
                if (Regex.IsMatch(desc, @"(thanh lịch|dịu dàng|tươi sáng|ngọt ngào|tự nhiên|mộc mạc|trẻ trung|thanh thoát|chuẩn mực|vtuber)")) score += 22;
                if (Regex.IsMatch(desc, @"(ông lão|lãnh chúa)")) score -= 25;
                break;

            case PersonaArchetype.HospitalityManager:
                if (Regex.IsMatch(desc, @"(trưởng thành|chững chạc|lịch lãm|điềm đạm|trầm ấm|người chị|ấm áp|chuẩn mực|đĩnh đạc|lãnh chúa)")) score += 24;
                if (Regex.IsMatch(desc, @"(bé gái|tiểu học)")) score -= 25;
                break;

            case PersonaArchetype.ServiceStaff:
                if (Regex.IsMatch(desc, @"(chuẩn mực|phổ thông chuẩn|thanh lịch|tươi sáng|tự nhiên|trẻ|nhiệt tình|mộc mạc|dịu dàng)")) score += 20;
                if (Regex.IsMatch(desc, @"(ông lão|lãnh chúa)")) score -= 20;
                break;

            case PersonaArchetype.Friend:
                if (Regex.IsMatch(desc, @"(trẻ|tươi vui|tươi sáng|năng lượng|nhiệt tình|thiếu niên|nữ sinh|hiền lành|vtuber|tự nhiên|mộc mạc)")) score += 24;
                if (Regex.IsMatch(desc, @"(ông lão|phát thanh viên|cảnh sát)")) score -= 20;
                break;

            case PersonaArchetype.Neutral:
                if (Regex.IsMatch(desc, @"(chuẩn|tự nhiên|mộc mạc|thanh lịch|điềm đạm|ấm áp|trẻ|tươi sáng|dịu dàng)")) score += 16;
                break;
        }

        return score;
    }

    private static int StableHashIndex(string input, int modulus)
    {
        if (modulus <= 1) return 0;
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(input));
        var value = BitConverter.ToUInt32(hash, 0);
        return (int)(value % (uint)modulus);
    }

    private static string FormatVoiceDisplayName(FlattenedVoiceDto v)
    {
        var baseName = !string.IsNullOrWhiteSpace(v.RomajiName) ? v.RomajiName : v.SpeakerName;
        var style = !string.IsNullOrWhiteSpace(v.StyleVietnamese) ? v.StyleVietnamese : v.StyleName;
        return string.IsNullOrWhiteSpace(style) ? baseName : $"{baseName} ({style})";
    }

    /// <summary>
    /// Fallback tất định khi VOICEVOX Engine chưa chạy hoặc unit test gọi trực tiếp không truyền danh sách giọng.
    /// </summary>
    private static PersonaVoiceResolution ResolveOfflineFallback(
        string? aiPersona,
        string? scenarioTitle,
        string? scenarioContext,
        string? jlptLevel = null)
    {
        var combinedText = $"{aiPersona} {scenarioTitle} {scenarioContext}".ToLowerInvariant();

        int aiVoiceId;
        string aiVoiceName;
        var roleMappings = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

        // 1. Nhóm Người cao tuổi (Elderly: cụ già, ông lão, bà lão, お年寄り)
        if (Regex.IsMatch(combinedText, @"(cụ già|người già|ông lão|bà lão|bác lớn tuổi|cao tuổi|hưu trí|お年寄り|高齢者|おじい|おばあ|elderly|grandpa|grandma)"))
        {
            if (Regex.IsMatch(combinedText, @"(bà|cụ bà|nữ|woman|lady|おばあ)"))
            {
                aiVoiceId = VoiceSayo;
                aiVoiceName = "Sayo (Bà lão / Phụ nữ lớn tuổi điềm đạm)";
            }
            else
            {
                aiVoiceId = VoiceChibiShikiJii;
                aiVoiceName = "Chibi Shiki-jii (Cụ già / Ông lão trầm ấm)";
            }
            roleMappings["Cụ già"] = aiVoiceId;
            roleMappings["Người già"] = aiVoiceId;
        }
        // 2. Nhóm Y tế, Bệnh viện, Bác sĩ (Medical / Doctor / Clinic)
        else if (Regex.IsMatch(combinedText, @"(bác sĩ|bác sỹ|khám bệnh|phòng khám|bệnh viện|y tế|toa thuốc|bệnh nhân|医師|医者|病院|clinic|doctor|hospital)"))
        {
            if (Regex.IsMatch(combinedText, @"(y tá|điều dưỡng|nữ|nurse)"))
            {
                aiVoiceId = VoiceAmehareHau;
                aiVoiceName = "Amehare Hau (Y tá nữ ân cần)";
            }
            else
            {
                aiVoiceId = VoiceKenzakiMesuo;
                aiVoiceName = "Kenzaki Mesuo (Bác sĩ nam điềm tĩnh, ấm áp)";
            }
            roleMappings["Bác sĩ"] = VoiceKenzakiMesuo;
            roleMappings["Y tá"] = VoiceAmehareHau;
        }
        // 3. Nhóm Công sở, Phỏng vấn xin việc, Cấp trên (Business / Corporate / Interview)
        else if (Regex.IsMatch(combinedText, @"(phỏng vấn|xin việc|nhà tuyển dụng|giám đốc|trưởng phòng|cấp trên|sếp|doanh nghiệp|họp|báo cáo|面接|上司|部長|社長|面接官|interview|boss|manager)"))
        {
            if (Regex.IsMatch(combinedText, @"(nữ|chị|cô|woman|female)"))
            {
                aiVoiceId = VoiceNo7;
                aiVoiceName = "No.7 (Phát thanh viên / Nhà tuyển dụng nữ chuyên nghiệp)";
            }
            else
            {
                aiVoiceId = VoiceAoyamaRyusei;
                aiVoiceName = "Aoyama Ryusei (Cấp trên / Phỏng vấn viên nam đĩnh đạc)";
            }
            roleMappings["Người phỏng vấn"] = aiVoiceId;
            roleMappings["Cấp trên"] = aiVoiceId;
        }
        // 4. Nhóm Dịch vụ, Quán ăn, Cửa hàng, Nhà ga (Service / Retail / Hospitality)
        else if (Regex.IsMatch(combinedText, @"(nhân viên|phục vụ|bán hàng|quán ăn|nhà hàng|tiệm|siêu thị|combini|konbini|quầy vé|khách sạn|thu ngân|quán cafe|cà phê|cafe|barista|バリスタ|店員|接客|レジ|waiter|staff|clerk)"))
        {
            if (Regex.IsMatch(combinedText, @"(nam|anh|male)"))
            {
                aiVoiceId = VoiceKuronoTakehiro;
                aiVoiceName = "Kurono Takehiro (Nhân viên nam lịch sự)";
            }
            else
            {
                aiVoiceId = VoiceShikokuMetan;
                aiVoiceName = "Shikoku Metan (Nhân viên nữ thanh lịch, lịch sự)";
            }
            roleMappings["Nhân viên"] = aiVoiceId;
            roleMappings["Phục vụ"] = aiVoiceId;
            roleMappings["Barista"] = aiVoiceId;
            roleMappings["バリスタ"] = aiVoiceId;
        }
        // 5. Nhóm Bạn bè, Đồng nghiệp ngang hàng, Bạn cùng lớp (Friends / Casual)
        else if (Regex.IsMatch(combinedText, @"(bạn bè|bạn thân|đồng nghiệp|bạn cùng lớp|bạn học|rủ rê|tiệc tùng|hẹn hò|友達|同僚|クラスメイト|friend|classmate|coworker)"))
        {
            if (Regex.IsMatch(combinedText, @"(nam|cậu|ông bạn|anh bạn|male)"))
            {
                aiVoiceId = VoiceKuronoTakehiro;
                aiVoiceName = "Kurono Takehiro (Bạn nam thân thiện)";
            }
            else
            {
                aiVoiceId = VoiceKasukabeTsumugi;
                aiVoiceName = "Kasukabe Tsumugi (Bạn nữ năng động, vui vẻ)";
            }
            roleMappings["Bạn bè"] = aiVoiceId;
            roleMappings["Đồng nghiệp"] = aiVoiceId;
        }
        // 6. Nhóm Thiếu nhi / Linh vật hoạt hình (Mascot / Anime / Kids)
        else if (Regex.IsMatch(combinedText, @"(linh vật|đậu nành|hoạt hình|trẻ em|bé|bé gái|zundamon|mascot|kid|child)"))
        {
            aiVoiceId = VoiceZundamon;
            aiVoiceName = "Zundamon (Linh vật đậu nành đáng yêu)";
            roleMappings["Linh vật"] = aiVoiceId;
        }
        // 7. Nhóm Mặc định (Default Neutral fallback theo giới tính persona)
        else
        {
            if (Regex.IsMatch(combinedText, @"(nam|ông|anh|bác trai|chú|male|mr)"))
            {
                aiVoiceId = VoiceKuronoTakehiro;
                aiVoiceName = "Kurono Takehiro (Giọng nam chuẩn Tokyo)";
            }
            else
            {
                aiVoiceId = VoiceShikokuMetan;
                aiVoiceName = "Shikoku Metan (Giọng nữ chuẩn mực, lịch sự)";
            }
            roleMappings["Nhân vật chính"] = aiVoiceId;
        }

        // Giọng đọc phát âm mẫu chuẩn cho Người học:
        // Sử dụng Shikoku Metan (ID 2 - Chuẩn Tokyo, phát âm rõ từng âm tiết tiếng Nhật)
        const int learnerVoiceId = VoiceShikokuMetan;
        const string learnerVoiceName = "Shikoku Metan (Phát âm mẫu chuẩn Tokyo)";

        roleMappings["Học viên (Đọc mẫu)"] = learnerVoiceId;

        return new PersonaVoiceResolution(
            aiVoiceId,
            aiVoiceName,
            learnerVoiceId,
            learnerVoiceName,
            roleMappings
        );
    }
}
