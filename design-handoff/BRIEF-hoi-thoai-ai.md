# Brief: Phòng Hội thoại AI (phần trò chuyện)

Tài liệu mô tả đầy đủ chức năng phòng trò chuyện của Hội thoại AI, để thiết kế lại giao diện. Nội dung lấy từ code hiện tại (`jcap-web/src/views/RoleplayPracticeView.tsx`, route `/roleplay/practice/...`). Thiết kế mới **giữ nguyên mọi chức năng** dưới đây; chỉ thay cách trình bày.

Phạm vi: chỉ phòng trò chuyện, tức là sau khi học viên bấm bắt đầu ở trang kịch bản. Trang chọn kịch bản và trang Kết quả không thuộc brief này.

---

## 1. Phòng này dùng để làm gì

Học viên (người Việt, JLPT N5–N3) nhập vai trong một tình huống đời thường bằng tiếng Nhật, ví dụ gọi món ở nhà hàng hay hỏi đường. AI đóng vai nhân vật trong tình huống (nhân viên, bạn bè, sếp…). Mỗi kịch bản có một danh sách **nhiệm vụ** cần làm được trong cuộc nói chuyện, ví dụ "Gọi một món chính", "Hỏi giá". Học viên trả lời bằng giọng nói (mic) hoặc gõ phím. Sau mỗi câu, hệ thống chấm và nhận xét câu đó. Xong hết nhiệm vụ thì học viên kết thúc phiên và xem trang Kết quả.

Cảm giác cần có: một **phòng luyện tập yên tĩnh, tập trung**, không phải khung chat hỗ trợ khách hàng. Hội thoại là trung tâm, các công cụ hỗ trợ nằm ở hai bên và có thể gập lại.

## 2. Dữ liệu có sẵn để hiển thị

- **Kịch bản:** tên, cấp JLPT (N5/N4/N3), bối cảnh, chủ đề (dùng để chọn âm thanh nền).
- **Nhân vật AI:** tên vai (`aiPersona`), avatar động, giọng đọc (chọn được trong danh sách giọng VOICEVOX, có giọng được khuyên dùng cho kịch bản).
- **Nhiệm vụ:** danh sách có thứ tự, mỗi cái có trạng thái chưa xong / đã xong.
- **Kiến thức trọng tâm:** từ vựng (chữ, furigana, từ loại, nghĩa) và ngữ pháp (mẫu câu, công thức, nghĩa, ví dụ) của kịch bản theo cấp.
- **Mỗi câu của AI:** tiếng Nhật, furigana, nghĩa tiếng Việt, âm thanh đọc.
- **Mỗi câu của học viên:** tiếng Nhật, nghĩa, bản ghi âm nếu nói bằng mic, độ rõ giọng nói (%), và nhận xét (xem mục 9).
- **Credit:** số dư của học viên. Mỗi lượt nói tốn khoảng 1–4 Credit tuỳ độ dài; admin được miễn.
- **Điểm Tự chủ:** 100 điểm khởi đầu, bị trừ khi dùng gợi ý hoặc xem dịch (xem mục 8).

## 3. Bố cục tổng (máy tính)

```
┌──────────────────────────────────────────────────────────────────────┐
│ THANH TRÊN: Rời phòng · avatar · tên kịch bản · N5 │ chuỗi · Credit · │
│             Rảnh tay · Nhiệm vụ · Cài đặt · Kết thúc sớm             │
├───────────────┬──────────────────────────────────┬───────────────────┤
│ CỘT TRÁI      │ GIỮA: dòng hội thoại             │ CỘT PHẢI          │
│ Sổ tay tình   │  (rộng tối đa ~840px)            │ Đánh giá lượt nói │
│ huống         │                                  │ (mở khi bấm vào   │
│ - Nhiệm vụ    │  bong bóng AI (trái)             │  câu của mình)    │
│ - Kiến thức   │            bong bóng học viên    │                   │
│   trọng tâm   │                         (phải)   │                   │
│ (gập được)    │                                  │ (gập được)        │
│               ├──────────────────────────────────┤                   │
│               │ ĐÁY: thẻ gợi ý / banner trạng    │                   │
│               │ thái / hàng nhập (Gợi ý · Mic ·  │                   │
│               │ ô nhập · Gửi)                    │                   │
└───────────────┴──────────────────────────────────┴───────────────────┘
```

- Cột trái rộng khoảng 280–320px, mở sẵn. Khi gập lại chỉ còn một nút nhỏ ở mép trái để mở lại.
- Cột phải rộng khoảng 288–320px, đóng sẵn. Mở khi học viên bấm vào một câu của mình hoặc nút "Đánh giá".
- Toàn trang cao đúng một màn hình. Chỉ vùng hội thoại và nội dung hai cột cuộn được.

## 4. Các trạng thái khi vào phòng

| Trạng thái | Nội dung |
|---|---|
| Đang tải | "Chuẩn bị phòng hội thoại..." và dòng phụ "Đang chuẩn bị bối cảnh đàm thoại & nhân vật AI..." |
| Lỗi | "Không thể vào phòng luyện tập", lý do, nút quay lại trang kịch bản |
| Lỗi bất ngờ khi đang dùng | Màn khôi phục "Khôi phục phòng luyện tập", có nút tải lại |
| Phiên đã hoàn thành trước đó | Ô nhập được thay bằng "Phiên luyện tập đã hoàn thành!" và nút "Xem kết quả đánh giá" |
| Bình thường | AI chào trước, có cúi chào (avatar ojigi) và đọc câu mở đầu |

## 5. Thanh trên

**Bên trái**
- **"← Rời phòng":** mở hộp thoại Tạm dừng (mục 10.2), không thoát ngay.
- **Avatar động của nhân vật:** miệng cử động theo giọng đọc, chớp mắt, cúi chào khi mở đầu. Có ba trạng thái cần nhìn ra được: đang nghĩ, đang nói, yên.
- **Tên kịch bản** và badge cấp ("JLPT N5").
- **Dòng phụ:** "Đối thoại cùng: {tên nhân vật}".
- **Badge "10s Phản xạ":** chỉ có ở chế độ phản xạ nhanh, đếm ngược 10 giây mỗi lượt (mục 7.4).

**Bên phải**
- **Chuỗi:** "★ {n}x Chuỗi", hiện khi có từ 2 câu đúng liên tiếp (không lỗi ngữ pháp).
- **Credit:** số dư, bấm vào thì sang trang Credit. Đổi sang màu cảnh báo khi hết.
- **Rảnh tay BẬT/TẮT:** công tắc chế độ rảnh tay (mục 7.3).
- **"Nhiệm vụ (x/y)":** mở hoặc gập cột trái.
- **Cài đặt:** có chấm báo. Mở popover "Cài đặt hỗ trợ luyện tập" gồm:
  - Công tắc "Tự động phát giọng AI".
  - Tốc độ đọc của AI: 0.85x Chậm / 1.0x Chuẩn / 1.15x Nhanh.
  - Nút "Đổi nhân vật & giọng đọc AI", mở hộp thoại chọn giọng (mục 10.3).
- **"Kết thúc sớm":** nút nguy hiểm, mở hộp thoại Kết thúc (mục 10.1). Khi đã xong mọi nhiệm vụ, nút này đổi thành **"✓ Hoàn thành phiên"**: màu thành công, có nhịp nhấp nháy nhẹ để mời bấm.

## 6. Cột trái: Sổ tay tình huống

- **Đầu cột:** "Mốc hoàn thành x/y", nút "Thu gọn".
- **Thanh tiến độ %**, hai đầu ghi "Khởi đầu" và "Đích mốc".
- **Hai tab:**
  1. **Nhiệm vụ (n):** stepper dọc. Mỗi nhiệm vụ có ô số thứ tự, đổi thành ✓ khi xong, kèm nhãn "Đã đạt". Nhiệm vụ vừa xong có nhãn "Vừa đạt!" và hiệu ứng nổi bật một lúc.
  2. **Kiến thức trọng tâm:** hai tab con "Từ vựng (n)" và "Ngữ pháp (n)".
     - **Thẻ từ vựng:** chữ Nhật có furigana, từ loại, nút nghe, nút ☆/★ lưu vào kho Flashcard, nghĩa tiếng Việt.
     - **Thẻ ngữ pháp:** mẫu câu, công thức, nút lưu, nghĩa, "Ví dụ mẫu".
     - **Liên kết:** "Kho Flashcard Đã Lưu – Mở xem" dẫn tới `/flashcards/bookmarks`.
     - **Trống:** "Chưa có từ vựng cho cấp độ này."
- Lưu một từ thì hiện toast có nút "Xem ngay", dẫn tới kho Flashcard.

## 7. Giữa: dòng hội thoại

### 7.1 Câu của AI (bên trái)

- Avatar nhỏ và tên nhân vật.
- Tiếng Nhật hiện dần từng chữ như đang gõ. Có thể bật furigana.
- **Hàng công cụ:**
  - **"Nghe lại":** có sóng âm. Trạng thái "Đang tạo giọng..." rồi "Đang phát...".
  - **"Dịch" / "Ẩn dịch":** lần đầu miễn phí, các lần sau trừ 5 điểm Tự chủ, tổng trừ tối đa 20. Nghĩa tiếng Việt hiện dưới một đường kẻ mảnh.
  - **"Furi" / "Ẩn Furi":** bật hoặc tắt furigana cho câu đó.

### 7.2 Câu của học viên (bên phải)

- **Nhãn:** "Bạn".
- **Chip trạng thái:** "Lưu ý" khi có điểm nhỏ cần để ý, "Cần sửa" khi sai ngữ pháp. Câu tốt thì không có chip.
- **Nội dung:** tiếng Nhật kèm furigana.
- **Hàng công cụ:**
  - **Nguồn câu:** "Gõ phím", hoặc "85% rõ" (độ rõ giọng nói) khi nói bằng mic.
  - **"Furi".**
  - **"Đánh giá":** mở cột phải cho câu này.
  - **"Giọng bạn":** nghe lại bản ghi âm.
- **Bấm vào bong bóng:** chọn câu đó (viền nổi bật) và cột phải hiện nhận xét của câu đó.
- **Gợi ý sắc thái (Sensei):** khi câu lệch vai vế, ví dụ nói suồng sã với người trên hoặc dùng kính ngữ quá mức, bong bóng có một nút nhỏ: "Lưu ý: Thể văn (Lệch vai vế)" khi lỗi nặng, "Gợi ý: Văn phong (Sắc thái)" khi chỉ là sắc thái. Bấm vào thì mở một bong bóng phụ ngay dưới, tiêu đề "Trợ lý Sensei · Gợi ý điều chỉnh sắc thái". Bong bóng phụ gồm:
  - Lời giải thích.
  - "Mẫu câu chuẩn tự nhiên".
  - Nút "Nạp câu này": đưa câu mẫu vào ô nhập.
  - Nút ✕ để đóng.

### 7.3 Các phần khác trong dòng hội thoại

- **AI đang nghĩ:** avatar ở trạng thái đang nghĩ và dòng "{nhân vật} đang suy nghĩ...".
- **Banner xong nhiệm vụ:** ghim ở đầu vùng hội thoại, ghi "MỤC TIÊU ĐẠT ĐƯỢC! x/y" kèm tên nhiệm vụ, có confetti, tự tắt sau khoảng 4 giây. Khi xong nhiệm vụ cuối thì ghi "HOÀN THÀNH TẤT CẢ MỤC TIÊU!".
- **Nút tròn cuộn xuống lượt mới nhất:** hiện khi học viên đã cuộn lên trên.

### 7.4 Chế độ phản xạ nhanh

- Mỗi lượt chỉ có 10 giây để trả lời; badge đếm ngược nằm ở thanh trên.
- Gợi ý bị khoá. Thay cho thẻ gợi ý là dòng "Chế độ phản xạ nhanh: Gợi ý tạm khóa…".

## 8. Đáy: gợi ý, banner trạng thái và hàng nhập

Từ trên xuống, chỉ một số khối hiện cùng lúc. Khung đáy rộng tối đa khoảng 760px.

### 8.1 Gợi ý 3 cấp (thẻ mở phía trên hàng nhập)

| Cấp | Nội dung | Trừ điểm Tự chủ |
|---|---|---|
| 1. Từ khoá | Vài từ khoá nên dùng | Lần đầu 0, sau đó 10 |
| 2. Khung câu | Câu mẫu có chỗ trống để điền | Lần đầu 15, sau đó 30 |
| 3. Câu mẫu | Câu trả lời hoàn chỉnh | Lần đầu 40, sau đó 60 |

- Mỗi cấp có nghĩa tiếng Việt, nút nghe và nút **"Dùng câu này"** để đưa vào ô nhập.
- Học viên mở từng cấp một. Thẻ phải cho thấy rõ cấp tiếp theo sẽ trừ bao nhiêu **trước khi** bấm.
- Khi đang tải gợi ý, hiện khung mờ (shimmer).
- Điểm Tự chủ của phiên không bao giờ xuống dưới 20.

### 8.2 Gợi ý chủ động

Khi học viên im lặng lâu, hiện dòng "{nhân vật} đang chờ bạn — cần gợi ý đối đáp không?" kèm nút "Xem gợi ý (Lần đầu: 0đ / -10đ)".

### 8.3 Banner trạng thái

- **Hỗ trợ đã dùng:** "Gợi ý Cấp n", "Xem dịch: -xđ", "Tự chủ tối đa: x/100đ".
- **Xong hết nhiệm vụ hoặc cuộc nói chuyện đã khép lại tự nhiên:** "Đã hoàn thành 100% mục tiêu kịch bản (x/y)! · Sẵn sàng tổng kết" và nút "Hoàn thành & Xem kết quả". Học viên vẫn nói tiếp được, ví dụ để chào tạm biệt lấy thêm điểm ấn tượng.
- **Hết Credit hoặc hết lượt của gói tháng:** thay hàng nhập bằng "Bạn chưa đủ Credit để trò chuyện với AI (cần tối thiểu 5)" và hai nút "Nạp Credit" / "Gói hội viên".
- **Sắp hết Credit:** dòng cảnh báo nhỏ kèm nút "Nạp thêm".
- **Lỗi mic:** dòng báo lỗi, ví dụ quyền bị từ chối, không có thiết bị hoặc trình duyệt không hỗ trợ.

### 8.4 Hàng nhập

```
[Gợi ý] [● Nói] ( Nhập câu trả lời bằng tiếng Nhật hoặc bấm nút [Nói]...   ✕ 🔊 ) [Gửi →]
```

- **"Gợi ý":** mở thẻ gợi ý (8.1).
- **Mic "Nói":** có chấm nhỏ báo bộ nhận diện đang dùng (xanh = máy chủ Whisper, vàng = nhận diện của trình duyệt). Các trạng thái:
  - Sẵn sàng.
  - Đang thu: màu đỏ, đếm giây, có sóng âm.
  - Đang xử lý: "Nhận diện...".
  - Bị khoá: khi ô nhập đã có chữ hoặc đã có bản thu nháp.
- **Ô nhập** bo tròn, Enter để gửi.
  - Khi có bản thu chưa gửi, hiện chip "Bản thu âm".
  - Nút ✕ xoá nội dung.
  - Nút loa nghe câu mình vừa nhập trước khi gửi.
- **"Gửi →".**
- **Dòng mẹo** nhỏ dưới cùng, kèm badge cấp JLPT.

### 8.5 Rảnh tay

Khi bật, AI nói xong thì mic tự bật. Học viên ngừng nói một lúc thì câu tự gửi; trong nút mic có thanh đếm thời gian im lặng để học viên thấy câu sắp được gửi.

## 9. Cột phải: Đánh giá lượt nói

- **Đầu cột:** tiêu đề "Đánh giá lượt nói", nút "Thu gọn".
- **Khi đã chọn một câu của mình:**
  1. **"Câu của bạn":** câu tiếng Nhật và nghĩa.
  2. **"So sánh phát âm (A/B)":** badge "Lưu loát: x/100" nếu có.
     - **Trình phát "Giọng bạn":** có dạng sóng, tua được. Nếu câu được gõ phím thì thay bằng dòng "Lượt này nhập phím (không ghi âm). Hãy dùng nút Mic nói để nghe lại & so sánh phát âm."
     - **Trình phát "Mẫu Tokyo":** giọng chuẩn đọc chính câu đó.
     - **Chip nguồn:** "Nói qua micro" hoặc "Nhập bàn phím".
     - **Nhận xét tốc độ và độ trễ:** mỗi cái một dòng.
     - **"Độ rõ giọng nói: x%".**
     - **"Điểm cần chú ý về phát âm":** danh sách, chỉ hiện khi có.
     - **"Nhịp điệu":** Chậm / Vừa phải / Nhanh.
     - **"Độ tự chủ lượt này: x/100":** kèm một câu giải thích.
  3. **Tóm tắt nhận xét:** một câu, màu theo mức tốt / lưu ý / cần sửa.
  4. **"Cách diễn đạt tự nhiên hơn":** câu tiếng Nhật gợi ý, chỉ hiện khi khác câu của học viên. Nếu câu đã tốt thì thay bằng "Câu nói của bạn đã tự nhiên như người bản xứ!".
  5. **Ghi chú:** "Chi tiết phân tích ngữ pháp, trợ từ & từ vựng được lưu giữ đầy đủ tại trang Kết quả phiên." Trong lúc luyện chỉ hiện nhận xét tối giản để không cắt mạch nói.
  6. **Hai nút:**
     - "Nghe câu mẫu", trạng thái đang phát là "Đang đọc...".
     - "Chép câu mẫu", sau khi bấm thành "Đã sao chép" và hiện toast.
- **Khi chưa chọn câu nào:** "Chưa chọn lượt nói", kèm "Nhấp vào một câu nói bất kỳ của bạn trong dòng chat để xem đánh giá ngôn ngữ chi tiết."

## 10. Hộp thoại và lớp phủ

### 10.1 Kết thúc phiên

Có hai biến thể:

| | Chưa xong hết nhiệm vụ | Đã xong hết nhiệm vụ |
|---|---|---|
| Biểu tượng | Cảnh báo | Hoàn thành |
| Tiêu đề | "Kết thúc phiên sớm?" | "Hoàn thành phiên luyện tập" |
| Lời nhắn | Phiên dừng tại đây, Credit đã trừ không được hoàn trả (admin: phiên kiểm thử dừng lại) | Bấm xác nhận để lưu kết quả và xem đánh giá |
| Nút chính | "Xác nhận kết thúc" màu nguy hiểm | "Xác nhận kết thúc" màu thành công |

- **Dòng phụ:** "Kịch bản: {tên} (JLPT N5)".
- **Ô tóm tắt:** "Tiến độ nhiệm vụ: x / y hoàn thành", "Số lượt hội thoại: n lượt".
- **Dòng thêm khi phù hợp:**
  - "Cuộc hội thoại đã kết thúc trọn vẹn và tự nhiên (+Điểm ấn tượng)!"
  - "Bạn đã hoàn thành 100% nhiệm vụ! Có thể nói lời chào tạm biệt…"
- **Nút phụ:** "Tiếp tục nói chuyện".
- **Khi đang xử lý:** nút chính đổi thành "Đang kết thúc...".

### 10.2 Tạm dừng và rời phòng

- **Tiêu đề:** "Tạm dừng phiên luyện tập?", dòng phụ là kịch bản.
- **Ô tóm tắt:** "Tiến độ hiện tại: x / y nhiệm vụ đã xong", "Số lượt đã nói: n lượt".
- **Lời nhắn:** tiến độ và hội thoại đã được **tự động lưu**; học viên quay lại tiếp tục được từ trang kịch bản.
- **Nút:** "Ở lại luyện tiếp" (phụ), "Tạm dừng & Rời phòng" (chính).

### 10.3 Đổi nhân vật và giọng đọc AI

- **Lọc theo vùng:** Kanto, Kansai, Tohoku, Kyushu… hoặc "Tất cả các vùng".
- **Danh sách nhân vật và giọng:** mỗi giọng có nút "Nghe thử" / "Dừng". Giọng hợp với kịch bản có nhãn "⭐ Khuyên dùng cho kịch bản".
- **Nút:** "Áp dụng ngay". Sau khi áp dụng, hiện toast "Đã cập nhật giọng đọc AI thành công!".

### 10.4 Lớp phủ khi kết thúc

Phủ toàn màn, có vòng xoay, ghi "Đang hoàn tất phiên luyện tập..." và dòng phụ "Hệ thống đang tổng hợp điểm số và phân tích năng lực Kaiwa của bạn". Sau đó chuyển sang trang Kết quả.

## 11. Phản hồi nhỏ

- **Toast góc trên bên phải:** lưu Flashcard (có nút "Xem ngay"), đã sao chép, đổi giọng, nhắc "Bạn đã hoàn thành toàn bộ nhiệm vụ! Hãy bấm 'Hoàn thành phiên'…".
- **Thông báo nhận diện giọng nói:** "Chưa nhận diện được giọng nói…", "Âm thanh bị nhiễu… Chưa trừ lượt thoại".
- **Điểm bị trừ:** một viên nhỏ bay lên giữa màn hình ("-10đ Tự chủ") mỗi khi dùng gợi ý hoặc xem dịch.
- **Câu hoàn hảo hoặc chuỗi cao:** hiệu ứng pháo hoa nhỏ kèm một chữ ngắn.
- **Âm thanh nền:** nhạc nền nhẹ theo chủ đề kịch bản.

## 12. Điện thoại

- Dùng cùng một phòng. Cột trái (Nhiệm vụ) và cột phải (Đánh giá lượt nói) trở thành **ngăn trượt dạng hộp thoại**: mở bằng nút trên thanh trên hoặc nút "Đánh giá", đóng bằng chạm ra ngoài hay nút Back.
- Chiều cao phòng bám theo vùng nhìn thấy khi bàn phím bật lên, để hàng nhập luôn nằm ngay trên bàn phím.
- Thanh trên phải gọn: giữ Rời phòng, tên kịch bản, Credit, Nhiệm vụ, Kết thúc. Rảnh tay và Cài đặt có thể dồn vào một menu.

## 13. Quy tắc thiết kế cần theo

- Có cả sáng và tối. Sáng dùng bảng giấy ấm của `ket-qua-theme.css` (`kq-theme` + `data-theme="hoc-tap"`), tối đặt `data-theme="phong-luyen-dem"` (quyết định 12/2026, thay `phong-luyen` xanh lạnh).
- **Màu, font, bo góc, đổ bóng chỉ lấy từ token** (`tokens.css`). Không dùng mã màu hex mới. Code hiện tại còn nhiều màu Tailwind rời (indigo, amber, emerald, rose, `#FFFDF7` ở bong bóng Sensei); thiết kế mới nên đưa hết về token.
- Dùng component có sẵn trong `components/jcap/` (Button, Badge, ProgressBar, Stepper, JpText, CreditBadge, JlptBadge…), không vẽ lại.
- Icon: Material Symbols Rounded. Font: Be Vietnam Pro (Việt), Noto Sans JP / Noto Serif JP (Nhật).
- Thuật ngữ: **Credit** (code cũ có chỗ ghi "xu", cần đổi), **RoleplaySession** gọi trên giao diện là "phiên luyện tập".

## 14. Ghi chú cho người thiết kế

- **Phần code có tính nhưng chưa hiện ra:** nhịp sinh học theo giờ trong ngày, đà hội thoại, đạo cụ sân khấu thay đổi theo lượt. Có thể đưa vào nếu hợp, nhưng không bắt buộc.
- **Component cũ không còn dùng:** `RoleplayStageHeader`, `RoleplayConversationStream`, `EvaluationDrawer`. Không cần tham khảo.
- **Màn hiện tại khá nhiều thứ cùng lúc:** chuỗi, confetti, pháo hoa, viên trừ điểm, toast. Nên sắp lại thứ bậc để hội thoại vẫn là trung tâm và các hiệu ứng không tranh nhau.
- **Brief liên quan:** bản hội thoại mở từ mốc bản đồ nằm ở `BRIEF-hoi-thoai-tai-moc.md` (bản nháp, có màn chuẩn bị và quy tắc dấu son riêng).
