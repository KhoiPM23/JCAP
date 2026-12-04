# Brief thiết kế lại: khu vực Kết quả (JCAP), vòng 4

Tài liệu mô tả **đầy đủ chức năng đang có** của khu vực Kết quả để thiết kế lại giao diện. Mọi trường dữ liệu dưới đây là dữ liệu thật hệ thống đang trả về. Không thêm số liệu, biểu đồ hay chức năng ngoài danh sách này, trừ khi ghi rõ là đề xuất.

Phạm vi gồm hai phần:

- **A. Trang danh sách** `/roleplay/results` với hai tab Hội thoại AI và Shadowing. **Đã dựng lại theo vòng 3** (`HANDOFF.md` mục 9f, `prototype/KetQua.dc.html`) cộng các quyết định ở mục "Đã chốt". Chỉ cần rà lại cho cùng nhịp với trang chi tiết mới.
- **B. Trang chi tiết một buổi Hội thoại AI** `/roleplay/results/:id`. **Chưa từng được thiết kế theo design system.** Đây là phần chính của vòng này: trang hiện rất dài, nhiều khối trùng ý, màu tự chọn ngoài token.

---

## 1. Bối cảnh

- **Sản phẩm:** JCAP, luyện nói tiếng Nhật cho người Việt, JLPT N5–N3. Hai cách luyện: **Hội thoại AI** (nói với nhân vật AI theo tình huống, có nhiệm vụ, tốn Credit) và **Shadowing** (nghe câu mẫu rồi nói theo, chấm từng câu, miễn phí).
- **Người dùng:** học viên đã đăng nhập. Mở Kết quả để xem mình làm thế nào và nên luyện gì tiếp. Quản trị viên cũng mở được trang chi tiết (từ Quản lý kịch bản) để xem kết quả của học viên.
- **Đường vào:**
  - Thanh bên "Kết quả" (điện thoại: thanh dưới, nhãn "Kết quả luyện tập") → `/roleplay/results`.
  - Trang Shadowing có liên kết "Lịch sử luyện" → `/roleplay/results?tab=shadowing`.
  - Kết thúc một buổi Hội thoại AI → thẳng vào trang chi tiết của buổi đó (có cờ `justCompleted`).
  - Bản đồ Khám phá (tình huống gắn địa danh) → trang chi tiết, có đường quay lại bản đồ (`returnUrl`).
  - Quản trị viên từ Quản lý kịch bản → trang chi tiết, nút quay lại về `/admin/scenarios`.

## 2. Ràng buộc thiết kế (bắt buộc)

- Theo design system JCAP trong `design-handoff/` (HANDOFF.md, `tokens/tokens.css`, `design-system/`). Màu, font, bo góc, đổ bóng chỉ lấy từ token. Không dùng mã màu mới, không gradient trang trí, không khối nền tối kiểu banner.
- Trang danh sách: `data-theme="hoc-tap"`. Trang chi tiết hiện dùng `phong-luyen`; đề xuất chọn một (khuyến nghị `hoc-tap` vì đây là trang xem lại, không phải phòng luyện) và ghi rõ. Có chế độ tối `hoc-tap-dem`.
- Dùng component có sẵn: `Button`, `IconButton`, `SegmentedControl`, `Tabs`, `Badge`, `JlptBadge`, `ScoreRing`, `ProgressBar`, `EmptyState`, `Alert`, `Skeleton`, `TextField`, `JpText` (furigana), `WordDiff`, `AudioPlayer`, `Toast`. Không vẽ lại nút, badge, thanh tiến độ.
- Font: Be Vietnam Pro, Noto Sans JP, Noto Serif JP; số lớn có thể dùng Lora 600 như vòng 3. Icon: Material Symbols Rounded.
- Chữ: tiếng Việt, câu ngắn, **không IN HOA nhãn**, không ký tự ▲▼→ trong nút (dùng icon). Thuật ngữ: Credit (không "xu", "coin"), Hội thoại AI, Shadowing, buổi luyện, tình huống.
- Bản máy tính 1440px và điện thoại 390px; trạng thái đang tải, lỗi, rỗng.
- Việc thiết kế không đổi API, cách chấm điểm hay công thức điểm.

---

## A. Trang danh sách `/roleplay/results`

### A.1 Hiện trạng (đã theo vòng 3)

- Khung trang, khối tóm tắt "Bạn đã hoàn thành N buổi… Buổi tiếp theo nên luyện", "Kỹ năng của bạn", danh sách một tờ, triện, phân trang, các trạng thái: như mục 9f.
- Khác vòng 3 theo quyết định của nhóm:
  - Tab Hội thoại AI có thêm ô tìm theo tên tình huống và lọc cấp JLPT (Mọi cấp / N5 / N4 / N3). Cả hai lọc ở server trên toàn bộ lịch sử. Không còn tìm theo "#phiên".
  - Lọc kết quả: Tất cả / Đạt / Chưa đạt (không có số đếm từng nhóm).
  - Tên hạng theo thang chung (xem "Đã chốt"), không dùng chữ "đạt". Buổi chưa đạt ghi thêm "· Chưa đạt" dưới điểm; triện là ô nét đứt.
- Tab Shadowing: đúng mục 9f (đã bỏ lọc và hai cột Giáo trình, Bài học; có tìm và lọc JLPT).

---

## B. Trang chi tiết một buổi Hội thoại AI `/roleplay/results/:id`

### B.1 Hiện trang có gì (theo thứ tự từ trên xuống)

**Thanh trên cùng**
- Nút quay lại: "Quay lại lịch sử" (hoặc "Quay lại Bản đồ Khám phá" khi đến từ bản đồ, "Quay lại Quản lý kịch bản" với quản trị viên).
- "Sao chép tóm tắt" (chép một đoạn chữ: tình huống, điểm tổng, đạt/chưa, các điểm thành phần, số nhiệm vụ… và hiện toast).
- "In / PDF" (in trang).
- "Năng lực cá nhân" → `/profile/competency`.
- Dòng nhỏ: "JCAP · Phòng Luyện", "Kết quả #{id} · Giờ Việt Nam".

**Hero (khối nền tối)**
- JLPT {cấp}, nhãn "Đạt"/"Chưa đạt", nhãn hạng "{chữ Hán} · {tên hạng}" (ví dụ "良 · Tốt"), dòng nhỏ "Tổng kết phiên hội thoại", tên tình huống (tiêu đề lớn).
- Huy hiệu năng lực `competencyBadges` (ví dụ "Phản xạ Tức thì"), đã lọc bớt huy hiệu không đúng (dùng gợi ý thì không có "Phản xạ Độc lập").
- "Hoàn thành lúc {thời điểm}".
- Con dấu triện lớn "Đạt chuẩn"/"Chưa đạt" (có hiệu ứng đóng dấu) và vòng điểm `overallScore` chạy số, dưới số là tên hạng.
- Khi vừa xong buổi (`justCompleted`) mà đạt và ≥ 80 điểm hoặc phá kỷ lục cá nhân: pháo hoa 2,8 giây với chữ "Hoàn thành xuất sắc!" hoặc "Kỷ lục cá nhân mới!".

**Nhắc nhở** (chỉ khi chưa đạt hoặc hồ sơ có cảnh báo `coachingAlerts`): dải màu theo mức (tích cực / cảnh báo / nguy hiểm). Chưa đạt thì tiêu đề là lý do: "Chưa đạt: còn n nhiệm vụ chưa xong", "Chưa đạt: còn n nhiệm vụ chưa xong và điểm dưới 60", "Chưa đạt: điểm x/100, cần từ 60". Nội dung là lời nhắc của hồ sơ, mặc định "Xem lại các lượt cần lưu ý bên dưới rồi luyện lại tình huống này." Nút "Xem Năng lực cá nhân".

**Bản đồ Khám phá** (khi tình huống gắn địa danh): nhãn "Bản đồ Khám phá", tên con dấu ga nhận được (`awardedEkiStampName`), câu giải thích, nút "Quay lại Bản đồ".

**"Điểm theo từng phần"** + câu "Bốn phần cộng lại thành điểm tổng của buổi này." (buổi gõ phím: "Buổi gõ phím không chấm Trôi chảy, ba phần còn lại được tính lại theo tỉ lệ."). Bốn ô có trọng số:

| Phần | Trọng số (buổi gõ phím) | Số hiện | Dòng phụ |
|---|---|---|---|
| Nhiệm vụ bối cảnh | 40% (50%) | % nhiệm vụ đạt | "x/y đạt" |
| Ngôn ngữ & Văn phong | 30% (37,5%) | Ngữ pháp × 0,4 + Từ vựng × 0,3 + Văn phong × 0,3 | "Ngữ pháp a · Từ vựng b · Văn phong c" |
| Phát âm & Trôi chảy | 20% (Không tính) | `fluencyScore` | "Trôi chảy a · Rõ âm b"; buổi gõ phím: "Buổi gõ phím, không chấm phần này" |
| Tự chủ đàm thoại | 10% (12,5%) | `autonomyScore` | Tự lực hoàn toàn (≥ 95) / Có hỗ trợ nhẹ (≥ 75) / Dựa gợi ý nhiều |

**"Cách tính điểm tổng"** (mở/đóng, chỉ hiện khi server gửi `scoreBreakdown.adjustments`): dòng quy tắc theo loại buổi ("40% Nhiệm vụ + 30% Ngôn ngữ & Văn phong + 20% Trôi chảy & Phản xạ + 10% Tự chủ", hoặc bản 50 / 37,5 / 12,5 cho buổi gõ phím), nút "Xem chi tiết"/"Thu gọn". Mở ra: từng dòng điều chỉnh (hạng mục, mô tả, ±điểm); các dòng cộng lại đúng điểm tổng.

**Ba tab nội dung:** "Tổng quan & Nhận xét", "Lời thoại · n lượt cần lưu ý" (không có lượt cần lưu ý thì chỉ "Lời thoại"), "Luyện tiếp" (kèm số điểm cần ôn khi có).

**Tab 1. Tổng quan & Nhận xét**
- Hàng ba ô:
  1. *Tiến độ kịch bản:* "Lần #n", "So với lần trước (x điểm)" + chênh lệch (+x / Bằng / −x) hoặc "Lần đầu luyện tình huống này", "Kỷ lục cá nhân mới!", câu tóm tắt tiến bộ (`attemptComparison`). Không lặp điểm tổng.
  2. *Quẻ Omikuji:* lá quẻ theo điểm (大吉 ≥ 90, 中吉 ≥ 78, 小吉, 吉, 末吉, 凶) với lời khuyên, có nghi thức mở quẻ và thưởng Credit thật (mỗi buổi một lần). Xem mục B.3.
  3. *Quan hệ với nhân vật:* tên nhân vật AI (`aiPersona`), danh xưng quan hệ (`npcRelationshipTitle`, ví dụ "Khách quen"), câu "Mỗi buổi đạt với nhân vật này tăng thêm 10 điểm thân thiết.", thanh "Mức thân thiết" `npcAffinityScore`/100.
- Cột trái:
  - *Nhận xét tổng quan* (tách từ `generalFeedbackText`): đoạn tóm tắt; "Điểm nhấn theo lượt (n)" với nhãn từng lượt, hiện 2 dòng, "Xem thêm (+k)".
  - *Điểm làm tốt* và *Cần cải thiện*: hai danh sách gạch đầu dòng.
  - *Độ trôi chảy & Phát âm*: một đoạn chữ (khi có).
  - *Đối chiếu câu bạn nói & cách diễn đạt tự nhiên của người bản xứ*: mỗi lượt có "Lượt #n", "Bạn đã nói: …", "✓ Đã chuẩn tự nhiên" hoặc "Cách nói tự nhiên hơn: …", nút nghe câu bản xứ.
  - Ghi chú nhỏ: nhận xét chỉ hỗ trợ học, không thay kết quả JLPT.
- Cột phải *Nhiệm vụ kịch bản*: "x/y mục tiêu", "✓ Hoàn thành xuất sắc"/"Chưa hoàn tất hết", thanh tiến độ, từng nhiệm vụ (`allMissions`: thứ tự, nội dung, Đã đạt/Chưa đạt).

**Tab 2. Lời thoại** (hiện sẵn khi mở tab; các lượt cần lưu ý mở sẵn phần đánh giá)
- Đầu khối: "n lượt thoại", "Mở tất cả đánh giá", "Thu gọn tất cả".
- Lọc: Tất cả / ✓ Đạt chuẩn / ⚠ Cần lưu ý (mỗi nút có số đếm), câu giải thích bộ lọc.
- Mỗi lượt (thẻ "Bạn" hoặc "AI"):
  - "Lượt #n · Bạn nói" / "AI phản hồi"; với câu của bạn: nhãn Rất tốt / Cần chú ý / Cần sửa, điểm tự chủ của lượt khi có dùng gợi ý ("72đ Cấp 2"), "% rõ" khi nói qua micro.
  - Công cụ: "Xem đánh giá", "Dịch", "Furi"/"Ẩn Furi", "Nghe", "Chép".
  - Câu tiếng Nhật (furigana bật mặc định), nghĩa tiếng Việt khi bấm Dịch.
  - Phần đánh giá (khi mở): tóm tắt; cách nhập (Nói qua micro / Nhập bàn phím), Độ rõ âm %, Phản xạ (giây), Nhịp điệu Chậm/Vừa phải/Nhanh; "Phân tích ngôn ngữ chi tiết" (mỗi mục: đúng/cảnh báo/lỗi, khía cạnh, nhận xét); "Mẹo văn hóa bản xứ"; "Lưu ý văn phong & thể văn" + "Gợi ý thay thế"; "Diễn đạt bản xứ" + "Nghe câu mẫu" + "Sao chép"; hai trình phát sóng âm "Bản thu của bạn" và "Mẫu bản xứ Tokyo".

**Tab 3. Luyện tiếp** (thứ tự: ôn thẻ → Shadowing → tình huống kế → kho học liệu)
- *Lộ trình củng cố thích ứng*, hai phần:
  - **Điểm cần ôn tập (n)** + lời khuyên ôn thẻ (`flashcardAdviceVi`), nút "Lưu tất cả (n)" vào Flashcard, liên kết "Kho thẻ". Hai tab Từ vựng (n) / Ngữ pháp (n):
    - Từ vựng (`weakVocabularies`): chữ + furigana, nghĩa, nhãn "Cần ôn · 40đ" / "Chưa dùng · 0đ", nút nghe, "Lưu thẻ"/"Đã lưu". Hiện 4, "Xem tất cả (+k)".
    - Ngữ pháp (`weakGrammars`): mẫu câu, nhãn như trên, nghĩa, "Lưu thẻ", "Xem ví dụ & phát âm" (câu ví dụ, lý do, "Nghe mẫu"). Hiện 3.
    - Không có điểm yếu: "Xuất sắc! Không phát hiện điểm yếu từ vựng hoặc ngữ pháp".
    - Lưu xong hiện toast có nút "Xem trực tiếp trong Flashcard".
  - **Luyện phát âm bổ trợ · Shadowing (n)** (`recommendedShadowingDialogues`): mỗi bài có JLPT, số câu, "% tương thích", tên, lý do gợi ý, nút "Luyện Shadowing ngay" và nút xem chi tiết bài. Không có thì "Khám phá thư viện Shadowing".
- *Lộ trình Kịch bản Thích ứng Tiếp theo*: nhãn "Gợi ý nâng tầm phản xạ" (đạt) hoặc "Luyện tập khắc phục điểm yếu" (chưa đạt), câu tóm tắt điểm yếu, nút **"Thử thách phản xạ 10s"** (mở lại tình huống này ở chế độ không gợi ý, trả lời trong 10 giây). Ba thẻ tình huống gợi ý: nhãn ("Củng cố · N5", "Đề xuất · N4", "Nâng cao · N3"…), "% phù hợp", ảnh, cấp + chủ đề, tên, mô tả 2 dòng, "Trọng tâm rèn luyện", nút "Vào kịch bản này"; một thẻ được làm nổi là lựa chọn hàng đầu.
- *Kho học liệu chủ đề:* "Củng cố kiến thức theo chủ đề: {chủ đề}", nút "Mở kho học liệu chủ đề" → `/learning/topics?topic=…`.

**Thanh cuối trang:** "Luyện lại kịch bản này" (chính), "Kho Flashcards", "Thư viện kịch bản", "Quay lại Bản đồ" (khi có), "Xem toàn bộ lịch sử".

**Trạng thái:** đang tải ("Đang tải chi tiết kết quả hội thoại…" + 3 khối xám), lỗi ("Không thể mở kết quả" + lý do + nút quay lại). Chưa có trạng thái riêng cho buổi không có lời thoại hoặc không có nhận xét.

### B.2 Dữ liệu của một buổi (`RoleplayResultDetail`)

| Nhóm | Trường |
|---|---|
| Chung | `scenarioTitle`, `jlptLevel`, `overallScore`, `passStatus`, `completedAt`, `aiPersona`, `kanjiRank` (極 優 良 可 研), `hankoStampType` (Master/Pass/Improve, theo `passStatus`), `hankoStampText` (大変よくできました / 合格 / 精進), `competencyBadges[]` |
| Nhân vật | `npcRelationshipTitle`, `npcAffinityScore` (0–100) |
| Quẻ Omikuji | `omikujiRank` (大吉 中吉 小吉 吉 末吉 凶), `omikujiRewardCredits`, `omikujiClaimedAt` (null = chưa nhận), `omikujiClaimAction` (tied/saved) |
| Điểm thành phần /100 | `grammarScore`, `vocabularyScore`, `impressionScore` (văn phong), `fluencyScore`, `pronunciationScore`, `speechConfidenceScore`, `autonomyScore`; trung bình `averageResponseLatencySeconds`, `averageSpeechPace` |
| Cách tính | `scoreBreakdown`: `isVoiceExempt` (buổi gõ phím), điểm nhiệm vụ, số nhiệm vụ, điểm ngữ pháp/từ vựng/văn phong, thưởng kết thúc tự nhiên, bị khoá trần do chưa xong, điểm cuối, `adjustments[]` (hạng mục, mô tả, ±điểm) |
| Nhiệm vụ | `allMissions[]` (thứ tự, nội dung, đạt chưa), `completedMissions[]` |
| Nhận xét | `generalFeedbackText` (tách thành tóm tắt, điểm nhấn theo lượt, làm tốt, cần cải thiện, phát âm/trôi chảy, câu tự nhiên hơn) |
| Lần thử | `attemptComparison`: lần thứ mấy, điểm lần trước, chênh lệch, kỷ lục, phản xạ và nhịp nói lần này/lần trước, câu tóm tắt |
| Lời thoại | `messages[]`: người nói, câu Nhật, nghĩa Việt, furigana, audio AI, bản thu của bạn, `linguisticFeedback` (trạng thái, tóm tắt, chi tiết từng khía cạnh, câu bản xứ, mẹo văn hoá, lưu ý văn phong, số liệu giọng nói: độ rõ, phản xạ, nhịp, tự chủ lượt, mức gợi ý đã dùng, nói hay gõ) |
| Củng cố | `weakVocabularies[]`, `weakGrammars[]` (điểm thành thạo, trạng thái, lý do), `recommendedShadowingDialogues[]`, `targetVocabularies[]`, `targetGrammars[]` (chưa hiện) |
| Gợi ý tiếp | `nextRecommendedScenarioTitle`, `nextRecommendedReason`, `predictedSuccessRateNextScenario` (chưa hiện); ba tình huống thích ứng tính ở client |
| Khám phá | `exploreSpotId`, `explorePrefectureId`, `awardedEkiStampName` |
| Hồ sơ học viên | `coachingAlerts` (nhắc nhở), lời khuyên ôn thẻ và lý do gợi ý Shadowing |

### B.3 Đã chốt (nhóm duyệt 03/12/2026, code đã làm)

1. **Cách tính điểm:** server tính 40% Nhiệm vụ, 30% Ngôn ngữ (Ngữ pháp 12, Từ vựng 9, Văn phong 9), 20% Trôi chảy, 10% Tự chủ. Chỉ hiện cách tính từ server (`scoreBreakdown.adjustments`, các dòng cộng lại đúng điểm tổng), ẩn khi server không gửi; bảng dự phòng 50/20/20/10 đã bỏ.
2. **Buổi gõ phím** (`scoreBreakdown.isVoiceExempt`): không chấm Trôi chảy, ba phần còn lại tính lại 50% / 37,5% / 12,5%. Ô Trôi chảy ghi "Không tính".
3. **Thang hạng chung** cho danh sách và trang chi tiết (server trả `kanjiRank`): 極 Xuất sắc ≥ 95, 優 Rất tốt ≥ 90, 良 Tốt ≥ 80, 可 Khá ≥ 60, 研 Cần luyện thêm < 60. Tên hạng không có chữ "đạt".
4. **Đạt / chưa đạt là điều kiện riêng:** xong hết nhiệm vụ và từ 60 điểm. Triện và nhãn đạt đi theo `passStatus`, không theo hạng. Chưa đạt thì ghi rõ lý do, ví dụ "Chưa đạt: còn 1 nhiệm vụ chưa xong".
5. **Quẻ Omikuji: giữ, thưởng Credit thật.** Server tính quẻ và số Credit theo điểm (大吉 15, 中吉 10, 小吉 5, 吉 5, 末吉 3, 凶 3), cộng vào số dư và ghi giao dịch "Thưởng quẻ Omikuji"; mỗi buổi nhận một lần (`omikujiRank`, `omikujiRewardCredits`, `omikujiClaimedAt`, `omikujiClaimAction`; `POST /api/roleplay/results/{id}/omikuji`). Chữ "Xu" đã đổi thành "Credit".
6. **Ô "Ấn tượng đối thoại" → "Quan hệ với nhân vật":** chỉ dữ liệu thật `npcRelationshipTitle` và `npcAffinityScore` (mỗi buổi đạt +10, tối đa 100). Câu nhận xét chọn theo tên nhân vật đã bỏ.
7. **Trùng lặp:** điểm tổng chỉ ở đầu trang (ô Tiến độ chỉ so với lần trước); liên kết trang năng lực một tên "Năng lực cá nhân", đặt ở thanh trên cùng và trong nhắc nhở khi chưa đạt.
8. **Lời thoại:** hiện sẵn khi mở tab, các lượt cần lưu ý mở sẵn phần đánh giá; tab ghi "Lời thoại · N lượt cần lưu ý".
9. **Luyện tiếp:** thứ tự ôn thẻ → Shadowing → tình huống kế → kho học liệu chủ đề.

**Còn lại cho thiết kế vòng 4:** đưa trang về design system (bỏ banner tối, gradient, màu Tailwind rời, nhãn IN HOA, ký tự ▲▼ trong nút, nhiều cỡ bo góc), sắp lại thứ tự để trả lời "mình làm thế nào, sai ở đâu, luyện gì tiếp", và thiết kế lại thẻ quẻ Omikuji theo token.

### B.4 Phải giữ (chức năng)

- Quay lại đúng nơi đến (lịch sử, bản đồ, quản trị).
- Điểm tổng, đạt/chưa, hạng; điểm thành phần; cách tính từ server.
- Nhiệm vụ đạt/chưa.
- Nhận xét tổng quan, làm tốt, cần cải thiện, câu nói tự nhiên hơn kèm nghe.
- Toàn bộ lời thoại với lọc theo mức, dịch, furigana, nghe, chép, đánh giá từng lượt, bản thu của bạn và câu mẫu.
- Lưu từ vựng/ngữ pháp cần ôn vào Flashcard (từng thẻ và lưu tất cả).
- Gợi ý Shadowing và tình huống tiếp theo; "Luyện lại kịch bản này"; "Thử thách phản xạ 10s".
- Sao chép tóm tắt, In/PDF.
- Liên kết Bản đồ Khám phá và con dấu ga khi có.
- Nhắc nhở khi chưa đạt; hiệu ứng chúc mừng khi vừa xong và đạt cao (có thể đổi hình thức, giữ ngắn, tôn trọng `prefers-reduced-motion`).

### B.5 Đề xuất hướng (không bắt buộc)

- Đầu trang một khối tóm tắt duy nhất: tên tình huống, điểm, hạng, đạt/chưa, so với lần trước, một câu nhận xét, nút "Luyện lại" và "Thử thách phản xạ 10s".
- Tiếp theo "Bạn làm thế nào": điểm thành phần + nhiệm vụ trong cùng một khối; cách tính là phần mở thêm.
- "Sửa ở đâu": các lượt cần lưu ý hiện sẵn (không phải bấm mở), toàn bộ lời thoại là phần xem thêm.
- "Luyện gì tiếp": một danh sách có thứ tự (ôn thẻ → Shadowing → tình huống kế), mỗi mục một nút.

---

## Không làm

- Không bịa số liệu hay biểu đồ theo thời gian (API không trả chuỗi điểm theo ngày).
- Không hiện điểm Phát âm hay Ngữ điệu cho Shadowing (chưa chấm).
- Không thêm chức năng xoá kết quả.
- Không đổi API, công thức điểm, cách chấm.

## Cần bàn giao

- Trang danh sách: hai tab, 1440px và 390px, sáng và tối; tab Shadowing có một buổi đang mở.
- Trang chi tiết: 1440px và 390px, sáng và tối, với ba trường hợp: **đạt cao** (vừa xong, có kỷ lục), **chưa đạt** (có nhắc nhở, nhiều lượt cần lưu ý), **gõ bàn phím** (không có số liệu giọng nói). Một biến thể có liên kết Bản đồ Khám phá. Góc nhìn quản trị viên (chỉ khác nút quay lại).
- Trạng thái: đang tải, lỗi, rỗng (học viên mới), rỗng theo bộ lọc, buổi không có lời thoại.
- Ghi chú component dùng ở từng phần, cập nhật `HANDOFF.md` (mục 9f cho danh sách, thêm mục mới cho trang chi tiết) và prototype.
