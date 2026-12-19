using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using JCAP.DTOs.Tts;
using JCAP.Services.Interfaces;

namespace JCAP.Services.Implementations
{
    public class VoiceVoxService : IVoiceVoxService
    {
        private readonly HttpClient _httpClient;
        private readonly ILogger<VoiceVoxService> _logger;
        private readonly string _baseUrl;
        private readonly string _cacheRootPath;

        // In-Memory Audio Cache: Lưu trữ wav bytes đã tổng hợp để tái sử dụng ngay lập tức (0ms)
        private static readonly ConcurrentDictionary<string, byte[]> _audioCache = new(StringComparer.Ordinal);
        // Hàng đợi gộp request đang tổng hợp theo cacheKey để tránh gửi trùng request tới VOICEVOX Engine
        private static readonly ConcurrentDictionary<string, Lazy<Task<byte[]>>> _inFlightSyntheses = new(StringComparer.Ordinal);
        private static readonly TimeSpan SynthesisInternalTimeout = TimeSpan.FromSeconds(45);

        private static readonly Dictionary<string, (string Romaji, string Gender, string Region, string Description)> CharacterMetadata = new(StringComparer.OrdinalIgnoreCase)
        {
            ["四国めたん"] = ("Shikoku Metan", "Female", "Vùng Shikoku (Tứ Quốc)", "Nữ sinh thanh lịch, nhân vật đại diện 4 tỉnh vùng Shikoku (Dự án Tohoku Zunko)"),
            ["ずんだもん"] = ("Zundamon", "Mascot", "Vùng Tohoku (Tỉnh Miyagi / Sendai)", "Linh vật đậu nành Zunda nổi tiếng của vùng Đông Bắc (Tohoku/Sendai)"),
            ["春日部つむぎ"] = ("Kasukabe Tsumugi", "Female", "Tỉnh Saitama (Vùng Kanto)", "Nữ VTuber chính thức đại diện quảng bá du lịch và văn hóa tỉnh Saitama"),
            ["雨晴はう"] = ("Amehare Hau", "Female", "Tỉnh Toyama (Vùng Chubu / Hokuriku)", "Nữ y tá vùng duyên hải Ameharashi (Toyama), quảng bá y tế và du lịch địa phương"),
            ["波音リツ"] = ("Namine Ritsu", "Female", "Toàn quốc (Tokyo / UTAU)", "Ca sĩ ảo UTAU nổi tiếng toàn Nhật Bản, giọng trưởng thành, thanh thoát"),
            ["玄野武宏"] = ("Kurono Takehiro", "Male", "Toàn quốc (Tokyo)", "Giọng nam thanh niên trẻ, chuẩn mực, phát âm tiếng Nhật phổ thông chuẩn"),
            ["白上虎太郎"] = ("Shirakami Kotaro", "Male", "Vùng Tohoku (Dãy núi Shirakami / Aomori)", "Thiếu niên đại diện vùng di sản thiên nhiên Shirakami (Aomori/Akita)"),
            ["青山龍星"] = ("Aoyama Ryusei", "Male", "Tokyo (Kanto)", "Giọng nam trầm ấm, đĩnh đạc, chuẩn phong cách phát thanh viên tin tức đài truyền hình"),
            ["冥鳴ひまり"] = ("Meimei Himari", "Female", "Toàn quốc (VTuber độc lập)", "Nữ VTuber hoạt động trực tuyến, giọng nói ngọt ngào, đáng yêu"),
            ["九州そら"] = ("Kyushu Sora", "Female", "Vùng Kyushu (Cửu Châu)", "Người chị dịu dàng, nhân vật đại diện cho 7 tỉnh vùng Kyushu (Dự án Tohoku Zunko)"),
            ["もち子さん"] = ("Mochiko-san", "Female", "Tỉnh Saitama (Kanto)", "Nữ VTuber kiêm người mẫu ảo của Kaname Production (Saitama)"),
            ["剣崎雌雄"] = ("Kenzaki Mesuo", "Male", "Toàn quốc (Tokyo)", "Giọng nam bác sĩ điềm tĩnh, giọng nói ấm áp và đáng tin cậy"),
            ["WhiteCUL"] = ("WhiteCUL", "Female", "Toàn quốc (CUL Project)", "Nữ VTuber thuộc dự án CUL, giọng nói tươi sáng, giàu cảm xúc"),
            ["後鬼"] = ("Goki", "Mascot", "Vùng Kansai (Tỉnh Nara)", "Nhân vật quỷ thần hộ vệ núi thần thoại vùng Nara/Kansai"),
            ["No.7"] = ("No.7", "Female", "Tokyo (Kanto)", "Phát thanh viên chuyên nghiệp đài truyền hình (SEVEN Project, Tokyo)"),
            ["ちび式じい"] = ("Chibi Shiki-jii", "Male", "Vùng Kansai (Kyoto)", "Ông lão thông thái phong cách Âm Dương Sư (Onmyouji) vùng cố đô Kyoto"),
            ["櫻歌ミコ"] = ("Ouka Miko", "Female", "Toàn quốc (UTAU)", "Ca sĩ ảo UTAU bé gái hoa anh đào, phong cách nhí nhảnh, dễ thương"),
            ["小夜/SAYO"] = ("Sayo", "Female", "Toàn quốc", "Giọng nữ trầm tĩnh, nội tâm sâu lắng"),
            ["ナースロボ＿タイプＴ"] = ("Nurse Robot Type T", "Female", "Không gian / Tương lai", "Robot y tá giọng nhẹ nhàng mang âm hưởng công nghệ tương lai"),
            ["†聖騎士 紅桜†"] = ("Seikishi Benisakura", "Male", "Toàn quốc (Tokyo)", "Nam hiệp sĩ giọng kiêu hãnh, phong cách anime chuunibyou"),
            ["雀松朱司"] = ("Wakamatsu Akashi", "Male", "Tỉnh Fukushima (Vùng Tohoku / Aizu)", "Nam cảnh sát chững chạc, lấy cảm hứng từ vùng thành cổ Aizu-Wakamatsu"),
            ["麒ヶ島宗麟"] = ("Kigashima Sourin", "Male", "Tỉnh Oita (Vùng Kyushu / Bungo)", "Lãnh chúa hào sảng, lấy cảm hứng từ Đại danh Otomo Sorin xứ Bungo (Oita, Kyushu)"),
            ["春歌ナナ"] = ("Haruka Nana", "Female", "Toàn quốc (UTAU)", "Ca sĩ ảo UTAU nữ sinh tươi vui, tràn đầy năng lượng"),
            ["猫使アル"] = ("Nekotsuka Al", "Mascot", "Toàn quốc", "Mèo tai thú chị, giọng nữ dễ thương (Nhóm Hako)"),
            ["猫使ビィ"] = ("Nekotsuka Bi", "Mascot", "Toàn quốc", "Mèo tai thú em, giọng nhỏ nhẹ, rụt rè (Nhóm Hako)"),
            ["中国うさぎ"] = ("Chugoku Usagi", "Mascot", "Vùng Chugoku (Trung Quốc / Hiroshima)", "Thỏ tiên, nhân vật đại diện cho 5 tỉnh vùng Chugoku (Dự án Tohoku Zunko)"),
            ["栗田まろん"] = ("Kurita Maron", "Male", "Tỉnh Nagano (Vùng Chubu)", "Thiếu niên hiền lành, liên quan đến vùng hạt dẻ Obuse (Nagano)"),
            ["あいえるたん"] = ("IL-tan", "Female", "Tokyo & Hokkaido", "Linh vật công nghệ của công ty phần mềm Infinity Loop (Sapporo & Tokyo)"),
            ["満別花丸"] = ("Manbetsu Hanamaru", "Female", "Hokkaido (Vùng Mombetsu)", "Bé gái học sinh tiểu học đại diện cho vùng biển Mombetsu (Hokkaido)"),
            ["琴詠ニア"] = ("Kotoyomi Near", "Female", "Toàn quốc", "Thiếu nữ trí tuệ nhân tạo AI thông minh, hiện đại"),
            ["Voidoll"] = ("Voidoll", "Mascot", "Thế giới ảo (Game #COMPASS)", "Robot trí tuệ nhân tạo quản lý thế giới ảo trong game #COMPASS"),
            ["ぞん子"] = ("Zonko", "Female", "Tokyo (Kanto)", "Nữ VTuber Zombie đại diện thương hiệu ZONe Energy"),
            ["中部つるぎ"] = ("Chubu Tsurugi", "Male", "Vùng Chubu (Trung Bộ / Nagoya)", "Nam sinh nhiệt tình, nhân vật đại diện cho các tỉnh vùng Chubu"),
            ["離途"] = ("Rito", "Male", "Toàn quốc", "Giọng nam nghiêm túc, điềm đạm, cuốn hút"),
            ["黒沢冴白"] = ("Kurosawa Sahaku", "Male", "Toàn quốc", "Giọng nam lịch lãm, phong nhã"),
            ["ユーレイちゃん"] = ("Yurei-chan", "Female", "Toàn quốc", "Ma nữ ngọt ngào, giọng thì thầm nhẹ tênh"),
            ["東北ずん子"] = ("Tohoku Zunko", "Female", "Vùng Tohoku (Tỉnh Miyagi / Sendai)", "Nhân vật trung tâm Dự án Đông Bắc (Tohoku Zunko), phát âm chuẩn Tokyo/Sendai"),
            ["東北きりたん"] = ("Tohoku Kiritan", "Female", "Vùng Tohoku (Tỉnh Akita)", "Em út trong 3 chị em Tohoku, đại diện món đặc sản Kiritanpo tỉnh Akita"),
            ["東北イタコ"] = ("Tohoku Itako", "Female", "Vùng Tohoku (Tỉnh Aomori)", "Chị cả trong 3 chị em Tohoku, lấy cảm hứng từ Itako núi Osorezan (Aomori)"),
            ["あんこもん"] = ("Ankomon", "Mascot", "Vùng Tohoku (Tỉnh Miyagi / Sendai)", "Linh vật đậu đỏ Anko đối trọng với Zundamon ở vùng Tohoku"),
            ["夜語トバリ"] = ("Yogatari Tobari", "Female", "Toàn quốc", "Giọng nữ trầm lắng, huyền bí, phong cách đêm muộn"),
            ["暁記ミタマ"] = ("Akatoki Mitama", "Female", "Vùng Kansai", "Nữ thần linh trang nghiêm, thanh khiết"),
            ["里石ユカ"] = ("Satoishi Yuka", "Female", "Toàn quốc", "Giọng nữ mộc mạc, tự nhiên và thuần khiết")
        };

        public VoiceVoxService(
            IHttpClientFactory httpClientFactory,
            IConfiguration configuration,
            IWebHostEnvironment environment,
            ILogger<VoiceVoxService> logger)
        {
            _logger = logger;
            var configuredBaseUrl = configuration["VoiceVox:BaseUrl"];
            _baseUrl = (string.IsNullOrWhiteSpace(configuredBaseUrl) ? "http://127.0.0.1:50021" : configuredBaseUrl)
                .Trim()
                .TrimEnd('/');
            _httpClient = httpClientFactory.CreateClient();
            _httpClient.BaseAddress = new Uri(_baseUrl);
            _httpClient.Timeout = TimeSpan.FromSeconds(50);

            var webRoot = !string.IsNullOrEmpty(environment.WebRootPath)
                ? environment.WebRootPath
                : Path.Combine(environment.ContentRootPath, "wwwroot");

            _cacheRootPath = Path.Combine(webRoot, "audio-cache", "voicevox");
            try
            {
                if (!Directory.Exists(_cacheRootPath))
                {
                    Directory.CreateDirectory(_cacheRootPath);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Không thể khởi tạo thư mục Persistent Audio Cache tại: {Path}", _cacheRootPath);
            }
        }

        // Cache danh sách /speakers từ VOICEVOX Engine để bộ tự gán giọng động phủ toàn bộ kho mà không spam HTTP
        private static readonly SemaphoreSlim _voicesCacheLock = new(1, 1);
        private static List<FlattenedVoiceDto>? _cachedVoices;
        private static DateTime _cachedVoicesExpiresAtUtc = DateTime.MinValue;
        private static DateTime _voicesOfflineUntilUtc = DateTime.MinValue;
        private static readonly TimeSpan VoicesCacheTtl = TimeSpan.FromMinutes(5);
        private static readonly TimeSpan VoicesOfflineCooldown = TimeSpan.FromSeconds(30);

        public async Task<List<FlattenedVoiceDto>> GetAvailableVoicesAsync(CancellationToken cancellationToken = default)
        {
            if (_cachedVoices != null && DateTime.UtcNow < _cachedVoicesExpiresAtUtc)
            {
                return _cachedVoices;
            }

            if (DateTime.UtcNow < _voicesOfflineUntilUtc)
            {
                throw new InvalidOperationException(
                    $"VOICEVOX Engine is not running at {_baseUrl}. Vui lòng đảm bảo VOICEVOX đang chạy và có thể truy cập được.");
            }

            await _voicesCacheLock.WaitAsync(cancellationToken);
            try
            {
                if (_cachedVoices != null && DateTime.UtcNow < _cachedVoicesExpiresAtUtc)
                {
                    return _cachedVoices;
                }

                var response = await _httpClient.GetAsync("/speakers", cancellationToken);
                response.EnsureSuccessStatusCode();

                var json = await response.Content.ReadAsStringAsync(cancellationToken);
                var rawSpeakers = JsonSerializer.Deserialize<List<VoiceSpeakerDto>>(json, new JsonSerializerOptions
                {
                    PropertyNameCaseInsensitive = true
                }) ?? new List<VoiceSpeakerDto>();

                var flattened = new List<FlattenedVoiceDto>();
                foreach (var speaker in rawSpeakers)
                {
                    var hasMeta = CharacterMetadata.TryGetValue(speaker.Name, out var meta);
                    var romaji = hasMeta ? meta.Romaji : speaker.Name;
                    var gender = hasMeta ? meta.Gender : "Female";
                    var region = hasMeta ? meta.Region : "Toàn quốc";
                    var description = hasMeta ? meta.Description : string.Empty;

                    foreach (var style in speaker.Styles)
                    {
                        var viStyle = TranslateStyle(style.Name);
                        flattened.Add(new FlattenedVoiceDto
                        {
                            Id = style.Id,
                            SpeakerName = speaker.Name,
                            RomajiName = romaji,
                            Gender = gender,
                            Region = region,
                            Description = description,
                            StyleName = style.Name,
                            StyleVietnamese = viStyle,
                            SpeakerUuid = speaker.SpeakerUuid
                        });
                    }
                }

                _cachedVoices = flattened;
                _cachedVoicesExpiresAtUtc = DateTime.UtcNow.Add(VoicesCacheTtl);
                _voicesOfflineUntilUtc = DateTime.MinValue;
                return flattened;
            }
            catch (HttpRequestException ex)
            {
                _voicesOfflineUntilUtc = DateTime.UtcNow.Add(VoicesOfflineCooldown);
                _logger.LogWarning("Không thể kết nối đến VOICEVOX Engine tại {BaseUrl}: {Message}", _baseUrl, ex.Message);
                throw new InvalidOperationException(
                    $"VOICEVOX Engine is not running at {_baseUrl}. Vui lòng đảm bảo VOICEVOX đang chạy và có thể truy cập được.",
                    ex);
            }
            catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
            {
                _voicesOfflineUntilUtc = DateTime.UtcNow.Add(VoicesOfflineCooldown);
                throw new InvalidOperationException(
                    $"VOICEVOX Engine timeout at {_baseUrl}.");
            }
            finally
            {
                _voicesCacheLock.Release();
            }
        }

        private static string ComputeTextHash(string text)
        {
            var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(text));
            return Convert.ToHexString(bytes).ToLowerInvariant();
        }

        public async Task<byte[]> SynthesizeAsync(string text, int speakerId, CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(text))
            {
                throw new ArgumentException("Nội dung text không được để trống.", nameof(text));
            }

            cancellationToken.ThrowIfCancellationRequested();

            var trimmedText = text.Trim();
            var cacheKey = $"{speakerId}:{trimmedText}";

            // 1. Kiểm tra RAM Cache (0ms latency)
            if (_audioCache.TryGetValue(cacheKey, out var cachedBytes))
            {
                _logger.LogInformation("Phát audio VOICEVOX từ RAM Cache (0ms): speaker={SpeakerId}, text={Text}", speakerId, trimmedText);
                return cachedBytes;
            }

            // 2. Kiểm tra Persistent Disk Cache trên thư mục wwwroot (1-3ms latency, tồn tại vĩnh viễn qua mọi lần restart)
            var textHash = ComputeTextHash(trimmedText);
            var speakerDir = Path.Combine(_cacheRootPath, speakerId.ToString());
            var diskFilePath = Path.Combine(speakerDir, $"{textHash}.wav");
            var visemeDiskPath = Path.Combine(speakerDir, $"{textHash}.visemes.json");

            if (File.Exists(diskFilePath))
            {
                try
                {
                    var diskBytes = await File.ReadAllBytesAsync(diskFilePath, cancellationToken);
                    _audioCache[cacheKey] = diskBytes;

                    if (File.Exists(visemeDiskPath) && !_visemesCache.ContainsKey(cacheKey))
                    {
                        try
                        {
                            var vJson = await File.ReadAllTextAsync(visemeDiskPath, cancellationToken);
                            _visemesCache[cacheKey] = vJson;
                        }
                        catch {}
                    }

                    _logger.LogInformation("Phát audio VOICEVOX từ Persistent Disk Cache (wwwroot): speaker={SpeakerId}, file={File}", speakerId, diskFilePath);
                    return diskBytes;
                }
                catch (Exception ex)
                {
                    if (ex is OperationCanceledException && cancellationToken.IsCancellationRequested) throw;
                    _logger.LogWarning(ex, "Lỗi đọc file disk cache {FilePath}, sẽ chuyển sang tổng hợp lại từ VOICEVOX", diskFilePath);
                }
            }

            // 3. Nếu chưa có trên RAM và Ổ đĩa -> Gộp chung 1 luồng tổng hợp cho mỗi cacheKey,
            // cô lập CancellationToken theo từng caller để caller timeout ngắn (ví dụ 3s của Shadowing) không hủy ngang request khác.
            var lazyTask = _inFlightSyntheses.GetOrAdd(
                cacheKey,
                _ => CreateInFlightSynthesisLazy(cacheKey, trimmedText, speakerId, speakerDir, diskFilePath, visemeDiskPath));

            var sharedTask = lazyTask.Value;
            return await sharedTask.WaitAsync(cancellationToken);
        }

        private Lazy<Task<byte[]>> CreateInFlightSynthesisLazy(
            string cacheKey,
            string trimmedText,
            int speakerId,
            string speakerDir,
            string diskFilePath,
            string visemeDiskPath)
        {
            Lazy<Task<byte[]>>? entry = null;
            entry = new Lazy<Task<byte[]>>(() =>
            {
                var task = RunDeduplicatedSynthesisAsync(
                    cacheKey, trimmedText, speakerId, speakerDir, diskFilePath, visemeDiskPath, entry!);

                // Tránh UnobservedTaskException nếu mọi caller đã tự hủy trước khi VOICEVOX trả lỗi
                _ = task.ContinueWith(
                    static t => _ = t.Exception,
                    CancellationToken.None,
                    TaskContinuationOptions.OnlyOnFaulted | TaskContinuationOptions.ExecuteSynchronously,
                    TaskScheduler.Default);

                return task;
            }, LazyThreadSafetyMode.ExecutionAndPublication);
            return entry;
        }

        private async Task<byte[]> RunDeduplicatedSynthesisAsync(
            string cacheKey,
            string trimmedText,
            int speakerId,
            string speakerDir,
            string diskFilePath,
            string visemeDiskPath,
            Lazy<Task<byte[]>> entry)
        {
            using var internalCts = new CancellationTokenSource(SynthesisInternalTimeout);
            try
            {
                if (_audioCache.TryGetValue(cacheKey, out var cachedBytes))
                {
                    return cachedBytes;
                }

                return await SynthesizeFromEngineAsync(
                    cacheKey, trimmedText, speakerId, speakerDir, diskFilePath, visemeDiskPath, internalCts.Token);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogWarning(
                    ex,
                    "VOICEVOX tổng hợp vượt quá thời gian chờ ({TimeoutSec}s) cho speaker={SpeakerId}, text={Text}",
                    SynthesisInternalTimeout.TotalSeconds,
                    speakerId,
                    trimmedText);
                throw new TimeoutException($"VOICEVOX synthesis timed out after {SynthesisInternalTimeout.TotalSeconds:0}s.", ex);
            }
            finally
            {
                _inFlightSyntheses.TryRemove(new KeyValuePair<string, Lazy<Task<byte[]>>>(cacheKey, entry));
            }
        }

        private async Task<byte[]> SynthesizeFromEngineAsync(
            string cacheKey,
            string trimmedText,
            int speakerId,
            string speakerDir,
            string diskFilePath,
            string visemeDiskPath,
            CancellationToken ct)
        {
            try
            {
                // Bước 1: Gọi audio_query
                var escapedText = Uri.EscapeDataString(trimmedText);
                var queryUrl = $"/audio_query?text={escapedText}&speaker={speakerId}";
                var queryResponse = await _httpClient.PostAsync(queryUrl, null, ct);
                if (!queryResponse.IsSuccessStatusCode)
                {
                    var errorDetail = await queryResponse.Content.ReadAsStringAsync(ct);
                    _logger.LogError("VOICEVOX audio_query failed ({StatusCode}): {Detail}", queryResponse.StatusCode, errorDetail);
                    throw new InvalidOperationException($"VOICEVOX audio_query thất bại ({queryResponse.StatusCode}): {errorDetail}");
                }

                var queryJson = await queryResponse.Content.ReadAsStringAsync(ct);

                // Tính toán và lưu trước timeline visemes khẩu hình miệng
                var timeline = ParseTimeline(queryJson);
                if (timeline != null)
                {
                    _timelineCache[cacheKey] = timeline;
                    var visemeList = ConvertTimelineToVisemes(timeline);
                    var visemesJson = JsonSerializer.Serialize(visemeList);
                    _visemesCache[cacheKey] = visemesJson;
                    try
                    {
                        if (!Directory.Exists(speakerDir)) Directory.CreateDirectory(speakerDir);
                        await File.WriteAllTextAsync(visemeDiskPath, visemesJson, ct);
                    }
                    catch {}
                }

                // Bước 2: Gọi synthesis tạo âm thanh WAV
                var synthesisUrl = $"/synthesis?speaker={speakerId}";
                using var content = new StringContent(queryJson, Encoding.UTF8, "application/json");
                var synthesisResponse = await _httpClient.PostAsync(synthesisUrl, content, ct);
                if (!synthesisResponse.IsSuccessStatusCode)
                {
                    var errorDetail = await synthesisResponse.Content.ReadAsStringAsync(ct);
                    _logger.LogError("VOICEVOX synthesis failed ({StatusCode}): {Detail}", synthesisResponse.StatusCode, errorDetail);
                    throw new InvalidOperationException($"VOICEVOX synthesis thất bại ({synthesisResponse.StatusCode}): {errorDetail}");
                }

                var wavBytes = await synthesisResponse.Content.ReadAsByteArrayAsync(ct);

                // 4. Lưu đồng thời vào RAM Cache và Persistent Disk Cache
                _audioCache[cacheKey] = wavBytes;

                try
                {
                    if (!Directory.Exists(speakerDir))
                    {
                        Directory.CreateDirectory(speakerDir);
                    }
                    await File.WriteAllBytesAsync(diskFilePath, wavBytes, ct);
                    _logger.LogInformation("Đã lưu audio VOICEVOX vào Persistent Disk Cache: {FilePath}", diskFilePath);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Không thể lưu audio vào disk cache: {FilePath}", diskFilePath);
                }

                return wavBytes;
            }
            catch (HttpRequestException ex)
            {
                _logger.LogWarning("Mất kết nối tới VOICEVOX Engine tại {BaseUrl}: {Message}", _baseUrl, ex.Message);
                throw new InvalidOperationException(
                    $"VOICEVOX Engine is not running at {_baseUrl}. Vui lòng đảm bảo VOICEVOX đang chạy và có thể truy cập được.",
                    ex);
            }
        }

        private static readonly ConcurrentDictionary<string, IReadOnlyList<MoraTiming>> _timelineCache = new(StringComparer.Ordinal);
        private static readonly ConcurrentDictionary<string, string> _visemesCache = new(StringComparer.Ordinal);

        public sealed record VisemeTimelineEntry(double t, string v);

        public static List<VisemeTimelineEntry> ConvertTimelineToVisemes(IReadOnlyList<MoraTiming> timeline)
        {
            var visemes = new List<VisemeTimelineEntry>();
            foreach (var mora in timeline)
            {
                if (mora.IsPause || string.IsNullOrEmpty(mora.Vowel) || mora.Vowel.Equals("closed", StringComparison.OrdinalIgnoreCase))
                {
                    visemes.Add(new VisemeTimelineEntry(Math.Round(mora.StartSec, 3), "closed"));
                }
                else
                {
                    // Chuyển khẩu hình miệng đồng bộ tự nhiên trước khi nguyên âm phát ra
                    var triggerTime = Math.Max(0, mora.StartSec + (mora.ConsonantSec * 0.35));
                    visemes.Add(new VisemeTimelineEntry(Math.Round(triggerTime, 3), mora.Vowel));
                }
            }
            if (timeline.Count > 0)
            {
                var last = timeline[^1];
                visemes.Add(new VisemeTimelineEntry(Math.Round(last.EndSec, 3), "closed"));
            }
            return visemes;
        }

        public string? GetVisemesJson(string text, int speakerId)
        {
            if (string.IsNullOrWhiteSpace(text)) return null;
            var key = $"{speakerId}:{text.Trim()}";
            return _visemesCache.TryGetValue(key, out var json) ? json : null;
        }
        private const int MaxTimelineCacheEntries = 2000;

        public async Task<IReadOnlyList<MoraTiming>?> GetMoraTimelineAsync(string text, int speakerId, CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(text)) return null;

            var trimmed = text.Trim();
            var key = $"{speakerId}:{trimmed}";
            if (_timelineCache.TryGetValue(key, out var cached)) return cached;

            try
            {
                var url = $"/audio_query?text={Uri.EscapeDataString(trimmed)}&speaker={speakerId}";
                using var response = await _httpClient.PostAsync(url, null, cancellationToken);
                if (!response.IsSuccessStatusCode) return null;

                var timeline = ParseTimeline(await response.Content.ReadAsStringAsync(cancellationToken));
                if (timeline == null) return null;

                if (_timelineCache.Count >= MaxTimelineCacheEntries) _timelineCache.Clear();
                _timelineCache[key] = timeline;
                return timeline;
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex) when (ex is HttpRequestException or JsonException or OperationCanceledException)
            {
                _logger.LogWarning("Không lấy được mốc mora từ VOICEVOX (speaker {Speaker}): {Message}", speakerId, ex.Message);
                return null;
            }
        }

        /// <summary>
        /// Dựng mốc thời gian từ audio_query: prePhonemeLength, rồi lần lượt từng mora (phụ âm + nguyên âm) và pause_mora.
        /// Độ dài trong query là giá trị ước lượng của engine nên tổng có thể lệch vài % so với audio thật.
        /// </summary>
        internal static IReadOnlyList<MoraTiming>? ParseTimeline(string json)
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (!root.TryGetProperty("accent_phrases", out var phrases) || phrases.ValueKind != JsonValueKind.Array) return null;

            double Num(JsonElement e, string name) =>
                e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDouble() : 0;

            var cursor = Num(root, "prePhonemeLength");
            var list = new List<MoraTiming>();
            foreach (var phrase in phrases.EnumerateArray())
            {
                if (phrase.TryGetProperty("moras", out var moras) && moras.ValueKind == JsonValueKind.Array)
                {
                    foreach (var mora in moras.EnumerateArray())
                    {
                        var text = mora.TryGetProperty("text", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() ?? "" : "";
                        var consonant = Num(mora, "consonant_length");
                        var vowel = Num(mora, "vowel_length");
                        var rawVowel = mora.TryGetProperty("vowel", out var vProp) && vProp.ValueKind == JsonValueKind.String ? vProp.GetString() ?? "" : "";
                        var mappedVowel = rawVowel.ToUpperInvariant() switch
                        {
                            "A" => "A",
                            "I" => "I",
                            "U" => "U",
                            "E" => "E",
                            "O" => "O",
                            "N" => "N",
                            _ => "closed"
                        };
                        list.Add(new MoraTiming(text, cursor, consonant, vowel, IsPause: false, Vowel: mappedVowel));
                        cursor += consonant + vowel;
                    }
                }

                if (phrase.TryGetProperty("pause_mora", out var pause) && pause.ValueKind == JsonValueKind.Object)
                {
                    var length = Num(pause, "vowel_length") * Math.Max(0.0, root.TryGetProperty("pauseLengthScale", out var s) && s.ValueKind == JsonValueKind.Number ? s.GetDouble() : 1.0);
                    list.Add(new MoraTiming("", cursor, 0, length, IsPause: true, Vowel: "closed"));
                    cursor += length;
                }
            }

            return list.Count(m => !m.IsPause) == 0 ? null : list;
        }

        private static string TranslateStyle(string styleName)
        {
            return styleName switch
            {
                "ノーマル" => "Tiêu chuẩn (Normal)",
                "あまあま" => "Ngọt ngào (Sweet)",
                "ツンツン" => "Sắc sảo (Tsuntsun)",
                "セクシー" => "Quyến rũ (Sexy)",
                "ささやき" => "Thì thầm (Whisper)",
                "ヒソヒソ" => "Nói nhỏ (Murmur)",
                "ヘロヘロ" => "Mệt mỏi (Exhausted)",
                "なみだめ" => "Rưng rưng (Tearful)",
                "クイーン" => "Quý phái (Queen)",
                "喜び" => "Vui tươi (Joyful)",
                "ツンギレ" => "Hờn dỗi (Tsundere)",
                "悲しみ" or "かなしみ" => "U buồn (Sad)",
                "ふつう" => "Bình thường (Normal)",
                "わーい" => "Reo vui (Excited)",
                "びくびく" => "Rụt rè (Timid)",
                "おこ" or "怒り" => "Bực tức (Angry)",
                "びえーん" or "泣き" => "Khóc mếu (Crying)",
                "熱血" => "Nhiệt huyết (Passionate)",
                "不機嫌" => "Khó chịu (Displeased)",
                "しっとり" => "Trầm lắng (Calm)",
                "囁き" => "Thì thầm (Whisper)",
                "セクシー／あん子" => "Trầm ấm (Sexy)",
                "のんびり" => "Thư thái (Relaxed)",
                "アナウンス" => "Phát thanh (Announcer)",
                "読み聞かせ" => "Kể chuyện (Storytelling)",
                "人間ver." => "Người thật (Human)",
                "ぬいぐるみver." => "Gấu bông (Plushie)",
                "第二形態" => "Biến hình 2 (Form 2)",
                "ロリ" => "Trẻ con (Loli)",
                "楽々" => "Thoải mái (Comfortable)",
                "恐怖" => "Lo sợ (Fearful)",
                "内緒話" => "Tâm sự kín (Secret)",
                "おちつき" => "Điềm đạm (Calm)",
                "うきうき" => "Phấn khởi (Cheerful)",
                "つよつよ" => "Mạnh mẽ (Strong)",
                "へろへろ" or "よわよわ" => "Yếu ớt (Weak)",
                "人見知り" => "E dè (Shy)",
                "おどろき" => "Ngạc nhiên (Surprised)",
                "こわがり" => "Nhút nhát (Frightened)",
                "元気" => "Khỏe khoắn (Energetic)",
                "ぶりっ子" => "Nũng nịu (Coquettish)",
                "ボーイ" => "Bé trai (Boy)",
                "低血圧" => "Uể oải (Low Energy)",
                "覚醒" => "Thức tỉnh (Awakened)",
                "実況風" => "Bình luận (Caster)",
                "おどおど" => "Lúng túng (Nervous)",
                "絶望と敗北" => "Tuyệt vọng (Despair)",
                "シリアス" => "Nghiêm túc (Serious)",
                "甘々" => "Ngọt ngào (Sweet)",
                "哀しみ" => "Bi thương (Sorrowful)",
                "ツクモちゃん" => "Tsukumo-chan (Cute)",
                "けだるげ" => "Uể oải (Languid)",
                "明るい" => "Tươi sáng (Bright)",
                "呆れ" => "Ngán ngẩm (Apathetic)",
                "つぼみ" => "Chớm nở (Bud)",
                _ => styleName
            };
        }
    }
}

