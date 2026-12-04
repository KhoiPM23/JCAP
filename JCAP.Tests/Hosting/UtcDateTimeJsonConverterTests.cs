using System;
using System.Text.Json;
using Xunit;

namespace JCAP.Tests.Hosting
{
    public class UtcDateTimeJsonConverterTests
    {
        private static JsonSerializerOptions CreateOptions()
        {
            var options = new JsonSerializerOptions();
            options.Converters.Add(new UtcDateTimeJsonConverter());
            options.Converters.Add(new NullableUtcDateTimeJsonConverter());
            return options;
        }

        private sealed class DatePayload
        {
            public DateTime RequiredAt { get; set; }
            public DateTime? OptionalAt { get; set; }
        }

        [Fact]
        public void Write_PreservesUtcWallClock_ForUnspecifiedAndUtcKinds()
        {
            var options = CreateOptions();
            var unspecified = new DateTime(2026, 12, 4, 16, 12, 0, DateTimeKind.Unspecified);
            var utc = new DateTime(2026, 12, 4, 16, 12, 0, DateTimeKind.Utc);

            var jsonUnspecified = JsonSerializer.Serialize(new DatePayload
            {
                RequiredAt = unspecified,
                OptionalAt = unspecified
            }, options);

            var jsonUtc = JsonSerializer.Serialize(new DatePayload
            {
                RequiredAt = utc,
                OptionalAt = utc
            }, options);

            const string expected = "{\"RequiredAt\":\"2026-12-04T16:12:00.0000000Z\",\"OptionalAt\":\"2026-12-04T16:12:00.0000000Z\"}";
            Assert.Equal(expected, jsonUnspecified);
            Assert.Equal(expected, jsonUtc);
        }

        [Fact]
        public void Write_ConvertsLocalKindToUtc_AndHandlesNull()
        {
            var options = CreateOptions();
            var local = new DateTime(2026, 12, 4, 23, 12, 0, DateTimeKind.Local);
            var expectedUtcStr = local.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ");

            var json = JsonSerializer.Serialize(new DatePayload
            {
                RequiredAt = local,
                OptionalAt = null
            }, options);

            Assert.Equal($"{{\"RequiredAt\":\"{expectedUtcStr}\",\"OptionalAt\":null}}", json);
        }

        [Fact]
        public void Read_NormalizesUtcOffsetAndOffsetlessStringsToUtcKind()
        {
            var options = CreateOptions();
            var expected = new DateTime(2026, 12, 4, 16, 12, 0, DateTimeKind.Utc);

            var fromZ = JsonSerializer.Deserialize<DatePayload>(
                "{\"RequiredAt\":\"2026-12-04T16:12:00Z\",\"OptionalAt\":\"2026-12-04T16:12:00Z\"}", options);
            Assert.NotNull(fromZ);
            Assert.Equal(DateTimeKind.Utc, fromZ!.RequiredAt.Kind);
            Assert.Equal(expected, fromZ.RequiredAt);
            Assert.Equal(DateTimeKind.Utc, fromZ.OptionalAt!.Value.Kind);
            Assert.Equal(expected, fromZ.OptionalAt.Value);

            var fromOffset = JsonSerializer.Deserialize<DatePayload>(
                "{\"RequiredAt\":\"2026-12-04T23:12:00+07:00\",\"OptionalAt\":\"2026-12-04T23:12:00+07:00\"}", options);
            Assert.NotNull(fromOffset);
            Assert.Equal(DateTimeKind.Utc, fromOffset!.RequiredAt.Kind);
            Assert.Equal(expected, fromOffset.RequiredAt);
            Assert.Equal(DateTimeKind.Utc, fromOffset.OptionalAt!.Value.Kind);
            Assert.Equal(expected, fromOffset.OptionalAt.Value);

            var fromOffsetless = JsonSerializer.Deserialize<DatePayload>(
                "{\"RequiredAt\":\"2026-12-04T16:12:00\",\"OptionalAt\":null}", options);
            Assert.NotNull(fromOffsetless);
            Assert.Equal(DateTimeKind.Utc, fromOffsetless!.RequiredAt.Kind);
            Assert.Equal(expected, fromOffsetless.RequiredAt);
            Assert.Null(fromOffsetless.OptionalAt);
        }
    }
}
