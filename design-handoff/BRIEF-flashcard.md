# Brief thiết kế: Flashcard (JCAP)

Tài liệu này mô tả chức năng **Flashcard** của JCAP để thiết kế lại giao diện. Mọi trường dữ liệu, quy tắc và thao tác dưới đây là những gì hệ thống đang có (API `/api/flashcards`, `/api/flashcard-quiz`, `/api/bookmarks`). Chức năng chưa có được gom ở mục 13 và phải ghi rõ là **đề xuất**.

## 1. Bối cảnh

- **Sản phẩm:** JCAP, nền tảng luyện nói tiếng Nhật cho người Việt (JLPT N5–N3).
- **Người dùng:** học viên ôn từ vựng và ngữ pháp.
- **Chức năng gồm hai cách luyện trên cùng một kho thẻ:**
  1. **Học thẻ** theo lặp lại ngắt quãng: lật thẻ, tự đánh giá mức nhớ, hệ thống hẹn ngày ôn lại.
  2. **Kiểm tra** (tự đánh giá): sinh đề từ các thẻ, chấm điểm, xem lại đáp án. Không ảnh hưởng lịch ôn.
- **Việc học viên cần làm nhanh nhất:**
  1. Biết hôm nay có bao nhiêu thẻ cần ôn và ôn ngay.
  2. Chọn một bộ thẻ để học mới.
  3. Kiểm tra lại kiến thức, xem lại câu sai.
- **Nguồn thẻ:** bộ thẻ sinh tự động từ các **chủ đề** do admin quản lý. Mỗi chủ đề cho tối đa hai bộ: một bộ **Từ vựng**, một bộ **Ngữ pháp**. Học viên không tự tạo bộ hay thẻ.
- **Thẻ đã lưu:** học viên đánh dấu thẻ từ màn flashcard, từ phòng Hội thoại AI, trang kết quả hội thoại và thẻ năng lực. Các thẻ này gom thành một kho riêng.

## 2. Ràng buộc thiết kế (bắt buộc)

- **Design system:** theo `design-handoff/` (`HANDOFF.md`, `tokens/tokens.css`, `design-system/`).
  - Màu, font, bo góc, đổ bóng chỉ lấy từ token. Không thêm mã màu mới.
  - Màn hiện tại dùng emoji làm icon và còn vài chỗ dùng màu cứng. Thiết kế lại phải bỏ cả hai.
- **Theme:**
  - Trang thư viện, chi tiết bộ thẻ, lịch sử: đồng bộ với Thư viện Shadowing (mục 9j của `HANDOFF.md`): sáng `kham-pha`, tối `hoc-tap-dem`.
  - Phòng học thẻ và phòng kiểm tra (toàn màn hình): sáng `phong-luyen`, tối `phong-luyen-dem`.
- **Component có sẵn:** `Button`, `IconButton`, `Badge`, `JlptBadge`, `CreditBadge`, `Tabs`, `Stepper`, `SegmentedControl`, `TextField`, `Select`, `Switch`, `ProgressBar`, `QuotaMeter`, `ScoreRing`, `EmptyState`, `Modal`, `Alert`, `Toast`, `JpText`, `AudioPlayer`, khung chờ (`jc-skel`).
- **Font và icon:** Be Vietnam Pro (chữ Việt), Noto Sans JP (chữ Nhật), Noto Serif JP (chữ Hán trang trí). Icon: Material Symbols Rounded.
- **Bố cục:** trang thư viện và lịch sử nằm bên phải thanh bên (240px, thu gọn 72px). Điện thoại dùng thanh điều hướng dưới, Flashcard nằm trong mục "thêm". Phòng học và phòng kiểm tra **không có thanh bên**.
- **Chữ trên giao diện:** tiếng Việt, câu ngắn, không IN HOA nhãn. Dùng "Credit" (không dùng "token", "xu", "point"). Tránh từ kỹ thuật như "SRS", "SM-2", "Leech", "Sandbox"; không dùng tên "Quizlet".
- **Bàn giao:** máy tính (1440px) và điện thoại (390px), sáng và tối.

## 3. Bản đồ màn hình

| Đường dẫn | Màn |
|---|---|
| `/flashcards` | Thư viện: tab **Bộ thẻ theo chủ đề** |
| `/flashcards/bookmarks` | Thư viện: tab **Đã lưu** |
| `/flashcards/sets/:chủ-đề/:loại` | Chi tiết một bộ thẻ |
| `/flashcards/study/:chủ-đề/:loại` | Phòng học thẻ (toàn màn) |
| `/flashcards/study/due/:loại` | Phòng học: ôn mọi thẻ đến hạn |
| `/flashcards/test/:chủ-đề/:loại` | Kiểm tra: thiết lập → làm bài → kết quả (toàn màn) |
| `/flashcards/history` | Thư viện: tab **Lịch sử ôn tập** |
| `/flashcards/test/history` | Lịch sử kiểm tra |

`loại` = từ vựng, ngữ pháp hoặc hỗn hợp.

## 4. Quy tắc nghiệp vụ

### 4.1 Trạng thái thẻ (theo từng học viên)

| Trạng thái | Ý nghĩa | Nhãn đang dùng |
|---|---|---|
| Mới (`New`) | Chưa học lần nào | Chưa học / Mới |
| Đang nhớ (`Learning`) | Đã học, chưa tới ngày ôn | Đã nhớ (kèm ngày ôn lại) |
| Đến hạn (`Due`) | Đã tới ngày ôn lại | Đến hạn hôm nay |

Trạng thái phải phân biệt được bằng chữ hoặc icon, không chỉ bằng màu.

### 4.2 Ba mức đánh giá và lịch ôn

| Nút (phím) | Hẹn ôn lại | Trong phiên |
|---|---|---|
| **Cần học lại** (1) | 1 ngày | Thẻ quay lại cuối hàng đợi, tối đa 2 lần. Lần thứ 3 thẻ vào danh sách **Cần chú ý** |
| **Tốt** (2) | 1 ngày → 3 ngày → giãn dần | Xong thẻ |
| **Dễ** (3) | 3 ngày → 6 ngày → giãn nhanh hơn | Xong thẻ |

Nút Tốt và Dễ hiện sẵn số ngày thật của thẻ đó ("Ôn lại sau 8 ngày"). Nút Cần học lại ghi "Lặp lại cuối phiên (1/2)", lần cuối ghi "Ghim vào Cần chú ý".

### 4.3 Hạn mức thẻ mới và Credit

- Mỗi ngày học **miễn phí 20 thẻ mới**, tự làm mới lúc **00:00 giờ Việt Nam**.
- Hết hạn mức thì mua thêm: **+10 thẻ mới giá 5 Credit**, dùng trong ngày, mua được nhiều lần.
- **Ôn thẻ đến hạn luôn miễn phí**, không tính vào hạn mức, không giới hạn số thẻ.
- **Ôn thêm tự do** và **Kiểm tra** cũng miễn phí.
- Các số 20, 10, 5 là cấu hình của hệ thống, giao diện lấy từ dữ liệu, không viết cứng.

### 4.4 Các kiểu phiên học

| Kiểu | Gồm thẻ | Ghi chú |
|---|---|---|
| Học thẻ mới | Thẻ mới của bộ, tối đa bằng hạn mức còn lại | |
| Ôn đến hạn (một bộ) | Thẻ đến hạn của bộ | |
| Ôn tất cả đến hạn | Thẻ đến hạn của mọi chủ đề: chỉ từ vựng, chỉ ngữ pháp, hoặc hỗn hợp | Hỗn hợp được khuyên dùng |
| Luyện thẻ đã lưu | Thẻ đến hạn, rồi thẻ mới theo hạn mức | |
| Ôn thêm tự do | Mọi thẻ trong nguồn, thẻ yếu hơn đứng trước | Chỉ lật và chuyển thẻ, không đổi lịch ôn |

- Thoát giữa chừng sau khi đã đánh giá ít nhất một thẻ: phiên được lưu là **chưa hoàn thành**, vào lại sẽ học tiếp (có nhãn "Tiếp tục phiên dở").
- Thoát khi chưa đánh giá thẻ nào: phiên bị bỏ.

## 5. Dữ liệu

### 5.1 Bộ thẻ

Chủ đề (tên, mô tả), cấp JLPT, loại (từ vựng / ngữ pháp), tên bộ ("Từ vựng – <chủ đề>"), tổng số thẻ, đã học, đến hạn, thẻ mới, ngày đến hạn kế tiếp.

### 5.2 Thẻ

| Trường | Từ vựng | Ngữ pháp |
|---|---|---|
| Mặt trước | Từ (Kanji hoặc kana) | Mẫu câu (vd. 〜は〜です) |
| Cách đọc / cấu trúc | Cách đọc | Cách kết hợp |
| Nghĩa tiếng Việt | Có | Có |
| Từ loại | Có thể có | — |
| Giải thích | Có thể có | Có thể có |
| Câu ví dụ | Có thể có | Có thể có (câu Nhật, kèm bản dịch nếu có) |
| Cấp JLPT, đã lưu, trạng thái, ngày ôn, khoảng cách ôn | Có | Có |

Mọi trường "có thể có" phải có bố cục đẹp cả khi trống. Câu và giải thích có thể dài.

**Âm thanh:** đọc bằng giọng tiếng Nhật của trình duyệt (không có file ghi âm). Một số máy không có giọng Nhật.

### 5.3 Hạn mức

Số thẻ mới miễn phí, số mua thêm hôm nay, tổng được học, đã học, còn lại, giá và số thẻ mỗi lần mua, số dư Credit, tổng thẻ đến hạn (tách từ vựng, ngữ pháp), tổng thẻ đã học.

## 6. Thư viện (`/flashcards`)

### 6.1 Đầu trang và tab

Tiêu đề "Flashcard", một dòng mô tả. Ba tab: **Bộ thẻ theo chủ đề (số)**, **Đã lưu (số)**, **Lịch sử ôn tập**.

### 6.2 Khối hôm nay (ở trên cùng)

**a. Thẻ đến hạn**, ba tình huống:

| Tình huống | Tiêu đề đang dùng | Nút |
|---|---|---|
| Có thẻ đến hạn | "Hôm nay bạn có N thẻ đến hạn cần ôn lại" | "Ôn tập tất cả đến hạn (N thẻ)" |
| Đã ôn hết | "Bạn đã hoàn thành hết thẻ đến hạn hôm nay" | — |
| Chưa học thẻ nào | "Bạn chưa có thẻ nào cần ôn lại" (mời chọn bộ để bắt đầu) | — |

**b. Hạn mức thẻ mới:** "Đã học x / y thẻ", thanh tiến độ, "Còn z thẻ mới hôm nay". Khi hết: "Đã hết hạn mức thẻ mới hôm nay" kèm nút "+10 thẻ (5 Credit)" (đang mở; lỗi như không đủ Credit).

**Hộp chọn chế độ ôn đến hạn:** ba lựa chọn kèm số thẻ: Chỉ từ vựng, Chỉ ngữ pháp, Hỗn hợp (khuyên dùng). Lựa chọn 0 thẻ bị khoá. Đóng bằng nút, bấm ngoài hoặc Esc.

### 6.3 Lọc và tìm

Loại (Tất cả, Từ vựng, Ngữ pháp), JLPT (Tất cả, N5, N4, N3), ô tìm theo tên hoặc mô tả chủ đề. Đổi lọc thì về trang 1.

### 6.4 Lưới bộ thẻ

Mỗi thẻ bộ:
- Nhãn JLPT, nhãn loại, nhãn trạng thái: "N đến hạn", "Đang học", "Hoàn thành hôm nay", "Chưa học".
- Tên bộ, mô tả chủ đề.
- Tiến độ "đã học x / y thẻ (%)" và số thẻ đã nhớ / đến hạn / mới. Nếu hoàn thành hôm nay thì hiện "Đến hạn kế tiếp: ngày".
- Nút chính, tuỳ tình huống (có thể có cả hai nút đầu):

| Tình huống | Nút |
|---|---|
| Có thẻ đến hạn | "Ôn đến hạn (N)" |
| Còn thẻ mới, chưa học gì | "Bắt đầu học" |
| Còn thẻ mới, đã học một phần | "Học tiếp (N mới)" |
| Không còn thẻ mới và đến hạn | "Ôn thêm tự do" |

- Nút phụ luôn có: "Xem thẻ", "Kiểm tra".

**Phân trang:** 10 bộ một trang, có số trang rút gọn và dòng "Hiển thị 1 – 10 trên tổng số N bộ".

### 6.5 Hộp "Hạn mức thẻ mới"

Hiện khi bấm học thẻ mới mà hạn mức không đủ. Luôn có tên bộ, "Hạn mức hôm nay x/y", số dư Credit, thông báo mua thành công hoặc lỗi.

| Trường hợp | Nội dung | Nút |
|---|---|---|
| Hết hạn mức | Đã dùng x/y, bộ còn N thẻ mới, tự làm mới 00:00 | "Mở thêm +10 thẻ (5 Credit)"; "Ôn thêm tự do" (nếu bộ đã có thẻ học); "Đóng" |
| Không đủ cho cả bộ | Ba số: học lượt này, tổng thẻ mới, còn lại sau | "Tiếp tục học N thẻ"; "Mở thêm +10 thẻ"; "Huỷ" |

## 7. Tab Đã lưu (`/flashcards/bookmarks`)

- Dùng chung ô lọc loại, JLPT và ô tìm (tìm theo chữ, nghĩa, cách đọc).
- Đầu mục: "Kho thẻ cá nhân đã lưu", số thẻ, hai nút "Kiểm tra (N thẻ)" và "Luyện tập ngay (N thẻ)".
- Mỗi thẻ: JLPT, loại, trạng thái ("Đến hạn", "Lặp lại (n ngày)", "Mới"), chữ Nhật, cách đọc hoặc cấu trúc, nghĩa, ví dụ, nút "Nghe", nút "Bỏ lưu".
- Trống: "Bạn chưa lưu thẻ nào", giải thích cách lưu từ hội thoại và trang kết quả, liên kết sang tab bộ thẻ.
- Không phân trang.

## 8. Chi tiết bộ thẻ

- Liên kết quay lại danh sách.
- Khối tóm tắt: JLPT, loại, số thẻ, "Chủ đề: <tên>", mô tả; ba con số **Đến hạn / Đã nhớ / Chưa học**.
- Nút: "Ôn đến hạn (N thẻ)", "Bắt đầu học bộ này" hoặc "Học tiếp (N thẻ mới)", "Ôn thêm tự do" (khi đã hoàn thành hôm nay), "Kiểm tra nhanh".
- Lọc kèm số: Tất cả, Đến hạn, Đã nhớ, Chưa học, Đã lưu. Ô tìm (từ, cách đọc, nghĩa, ví dụ).
- Danh sách thẻ (đang là bảng):

| Cột | Từ vựng | Ngữ pháp |
|---|---|---|
| STT | 01, 02… | 01, 02… |
| Chính | Từ và cách đọc | Mẫu câu |
| Phụ | Từ loại | Cách kết hợp |
| Nghĩa | Nghĩa, giải thích | Nghĩa, ví dụ |
| Trạng thái | Đến hạn / Đã nhớ (ngày ôn lại) / Chưa học | như bên trái |
| Thao tác | Nghe, Lưu hoặc Bỏ lưu | như bên trái |

- 7 thẻ một trang. Lọc không ra thẻ nào thì có thông báo.
- Trên điện thoại, bảng cần chuyển thành danh sách.

## 9. Phòng học thẻ (toàn màn hình)

### 9.1 Thanh trên

- Trái: "Thoát phiên".
- Giữa: JLPT, loại của thẻ hiện tại, tên phiên.
- Phải: nhãn chế độ khi có ("Tiếp tục phiên dở", "Ôn tập tự do", "Ôn nhanh thẻ khó"); tình trạng "Ôn lại 1/2", "N chờ ôn" hoặc "N cần chú ý"; bộ đếm "Đã học x/y" (ôn tự do: "Thẻ x/y").
- Sát đáy thanh: thanh tiến độ.

### 9.2 Thẻ lật

- **Mặt trước:** chỉ chữ Nhật (từ hoặc mẫu câu), dấu "đã đánh dấu" nếu có.
- **Mặt sau:** cách đọc hoặc cấu trúc, nghĩa (nổi bật nhất), từ loại, câu ví dụ (từ vựng có nút nghe câu; ngữ pháp tách câu Nhật và bản dịch), giải thích.
- Bấm vào thẻ hoặc phím cách để lật (máy tính). Có hiệu ứng lật.

### 9.3 Thanh công cụ dưới thẻ

"Nghe mẫu" (phím A; ngữ pháp đọc câu ví dụ nên **khoá ở mặt trước** để không lộ đáp án), "Đánh dấu / Đã đánh dấu" (B), "Lật thẻ" (Space).

### 9.4 Đánh giá hoặc chuyển thẻ

- Học có lịch ôn: ba nút ở mục 4.2.
- Ôn tự do: "Thẻ trước", "Lật xem nghĩa", "Thẻ tiếp theo", thẻ cuối là "Hoàn thành".
- Khi một thẻ vào Cần chú ý: hiện thông báo ngắn, đóng được.

### 9.5 Phím tắt và điện thoại

- Máy tính có dải gợi ý phím: Space lật; 1/2/3 đánh giá (ôn tự do: ← →); A nghe; B đánh dấu; Esc thoát.
- Điện thoại: không có dải phím; **ba nút đánh giá bị khoá cho tới khi lật thẻ** (kèm dòng "Lật thẻ để xem nghĩa trước khi đánh giá"); thoát phải xác nhận ("Thoát phiên ôn tập?").

### 9.6 Khi không có thẻ để học

| Trường hợp | Tiêu đề | Nội dung và nút |
|---|---|---|
| Hết hạn mức | "Đã hết hạn mức thẻ mới hôm nay" | Đã dùng x/y, còn N thẻ chưa học, số dư Credit; "Mở thêm +10 thẻ", "Ôn thêm tự do" (nếu đã có thẻ học), "Quay lại" |
| Chưa tới hạn | "Hiện chưa có thẻ nào đến hạn ôn tập" | Ngày giờ đến hạn kế tiếp; "Ôn thêm tự do", "Quay lại" |
| Đã học hết | "Bạn đã học hết toàn bộ thẻ trong bộ này" | như trên |
| Bộ trống | "Không có thẻ nào trong phiên học" | "Quay lại" |

### 9.7 Màn kết thúc

| Biến thể | Hiện |
|---|---|
| Hoàn thành | "Đã hoàn thành x/x thẻ"; số lượt Cần học lại / Tốt / Dễ; tổng lượt đánh giá |
| Tạm dừng | Số thẻ đã ghi nhận và số chưa ôn; ba số đánh giá; nút "Tiếp tục ôn tập phiên này" |
| Ôn tự do | Số thẻ đã xem; ghi rõ lịch ôn không đổi |
| Ôn nhanh thẻ khó | Như hoàn thành |

- Có danh sách **Cần chú ý** (chữ Nhật và nghĩa) và nút "Ôn nhanh N thẻ cần chú ý" (miễn phí, không đổi lịch ôn).
- Nút khác: "Quay về danh sách bộ thẻ", "Ôn tập tự do bộ này" (không có khi tạm dừng hoặc khi ôn tất cả đến hạn).

## 10. Kiểm tra (toàn màn hình)

Ba bước: **Thiết lập → Làm bài → Kết quả**. Đề sinh tự động từ thẻ trong bộ (hoặc kho đã lưu), đáp án nhiễu cũng lấy từ thẻ. Làm bao nhiêu lần cũng được, không tốn Credit, không đổi lịch ôn.

### 10.1 Thiết lập

| Mục | Lựa chọn | Mặc định |
|---|---|---|
| Phạm vi thẻ (kèm số) | Tất cả, Đã học, Đến hạn hôm nay, Đã lưu | Tất cả |
| Số câu | Thanh kéo 1 → số thẻ khả dụng, nút nhanh 5 / 10 / 15 / Tất cả | Tối đa 20 |
| Chiều hỏi | Nhật → Việt (khuyên dùng), Việt → Nhật, Kết hợp | Nhật → Việt |
| Dạng câu (chọn nhiều, ít nhất một) | Đúng/Sai, Trắc nghiệm 4 đáp án, Ghép thẻ, Tự gõ đáp án | Ba dạng đầu |
| Chấm ngay sau mỗi câu | Bật/tắt | Tắt |
| Chế độ nghe (ẩn chữ Nhật ở câu Nhật → Việt, trừ câu Đúng/Sai) | Bật/tắt | Tắt |
| Bấm giờ | Không giới hạn, 1, 3, 5 phút | Không giới hạn |

Có số thẻ khả dụng, câu tóm tắt "Đề gồm N câu từ M thẻ", nút "Bắt đầu làm bài", liên kết "Lịch sử kiểm tra". Phạm vi không có thẻ nào: cảnh báo, khoá nút bắt đầu.

### 10.2 Làm bài

- **Thanh trên:** quay lại, tên bộ, JLPT; đồng hồ đếm lên hoặc đếm ngược; "Đã làm x/y"; "Tuỳ chỉnh" (về thiết lập); "Nộp bài"; thanh tiến độ.
- **Bảng số câu:** mỗi câu một ô: chưa làm, đã làm, đang xem; khi chấm ngay thì thêm đúng, sai.
- **Danh sách câu** trên một trang cuộn, xếp theo dạng: Đúng/Sai → Trắc nghiệm → Ghép thẻ → Tự gõ. Mỗi câu có số, dạng, chiều hỏi, nút nghe.

| Dạng | Nội dung |
|---|---|
| Đúng / Sai | Một thuật ngữ và một nghĩa được ghép, chọn Đúng hoặc Sai |
| Trắc nghiệm | Đề và 4 đáp án đánh số |
| Ghép thẻ | Mỗi câu chọn một mảnh từ ngân hàng đáp án dùng chung; mảnh đã dùng ở câu khác bị gạch mờ (không kéo thả) |
| Tự gõ | Ô nhập, nút "Xác nhận" và "Không nhớ". Tiếng Nhật chấp nhận Kanji hoặc kana; bỏ qua dấu câu và hoa thường |

- **Chế độ nghe:** thay chữ bằng nút "Nghe câu hỏi", kèm "Hiện gợi ý mặt chữ".
- **Chấm ngay:** dưới câu hiện "Chính xác" hoặc "Chưa chính xác", đáp án đúng và giải thích.
- **Nộp khi còn câu trống:** cảnh báo "Còn N câu chưa trả lời", cho làm tiếp hoặc vẫn nộp. Câu trống tính là bỏ qua.
- Cuối trang có khối nộp bài.
- Hết giờ thì tự nộp.
- Phím tắt: 1–4 chọn đáp án, T/F cho Đúng/Sai, R nghe lại, ↑↓ chuyển câu.
- **Điện thoại:** có nút "Câu tiếp theo"; nộp, về thiết lập và thoát đều phải xác nhận (cảnh báo câu trả lời không được lưu khi thoát).

### 10.3 Kết quả

- **Điểm %** (vòng điểm) kèm lời nhận xét theo mức: 100, từ 80, từ 50, dưới 50. Thời gian làm, tổng số câu, số **Đúng / Sai / Bỏ qua**.
- Nút: "Kiểm tra lại N câu chưa đúng", "Lưu tất cả câu sai", "Làm đề mới", "Đổi cấu hình", "Lịch sử kiểm tra", "Học lại bằng thẻ lật".
- Thông báo: hết giờ nên tự nộp; đã lưu thẻ sai; đang lưu kết quả; đã lưu (#mã) kèm liên kết lịch sử; lưu lỗi kèm "Thử lại".
- **Xem lại từng câu:** đúng / sai / bỏ qua, dạng câu, nút nghe, nút lưu thẻ; thẻ gốc (từ, cách đọc, nghĩa, ví dụ); câu trả lời của bạn và đáp án đúng; câu Đúng/Sai hiện cả mệnh đề đã hỏi.

## 11. Lịch sử

### 11.1 Lịch sử ôn tập (tab thứ ba)

- **Bốn số tổng:** Tổng thẻ đã ôn; Phiên hoàn thành (x / y); Tỷ lệ nhớ tốt (% lượt Tốt và Dễ); Số ngày có ôn.
- **Lọc:** thời gian (7 ngày, 30 ngày, Tất cả), nội dung (Tất cả, Từ vựng, Ngữ pháp, Hỗn hợp). Lọc thời gian đã có nút nhưng chưa lọc thật, lập trình viên sẽ bổ sung khi dựng.
- **Mỗi phiên:** tên; nguồn (Theo chủ đề, Thẻ đến hạn, Thẻ đã lưu); Đã hoàn thành hoặc Chưa hoàn thành; nhãn Ôn thêm; thời điểm; thời lượng; số thẻ (phiên dở: đã ôn x/y, còn z); số lượt Cần học lại / Tốt / Dễ kèm thanh tỷ lệ (ôn tự do: ghi "không tính lịch ôn"). Nút "Tiếp tục ôn" (phiên dở) và "Xem chi tiết".
- **Hộp chi tiết phiên:** tóm tắt; mỗi thẻ một dòng: chữ, nghĩa, số lượt học lại, khoảng cách ôn "trước → sau" (ngày), đánh giá cuối. Phiên dở có nút tiếp tục.
- Tối đa 100 phiên gần nhất, không phân trang.

### 11.2 Lịch sử kiểm tra

- **Bốn số tổng:** Số bài đã làm, Điểm trung bình, Tỷ lệ trả lời đúng, Điểm cao nhất.
- Lọc thời gian và nội dung.
- **Mỗi bài:** tên bộ, nguồn, điểm, thời điểm, thời lượng, số câu, đúng / sai / bỏ qua kèm thanh tỷ lệ; nút "Làm lại", "Xem chi tiết".
- **Hộp chi tiết:** mỗi câu: chữ, nghĩa, dạng, đúng / sai / bỏ qua, bạn trả lời, đáp án đúng; nút "Làm lại bài".
- Không phân trang.

## 12. Trạng thái cần vẽ

- Đang tải: thư viện, chi tiết bộ, chuẩn bị phiên học, chuẩn bị đề, hộp chi tiết lịch sử.
- Lỗi tải: thông báo kèm "Thử lại" (hiện mới có thông báo lỗi).
- Chưa có bộ thẻ nào trong hệ thống (admin chưa nhập học liệu). Hiện tại có thêm hai bộ mẫu để học thử, không lưu kết quả.
- Không tìm thấy bộ thẻ; lọc hoặc tìm không ra.
- Chưa lưu thẻ nào; chưa có lịch sử ôn; chưa có bài kiểm tra.
- Mua thêm thẻ: đang xử lý, thành công, không đủ Credit.
- Mọi biến thể ở mục 6.2, 6.5, 9.6, 9.7, 10.3.
- Thẻ có nội dung rất dài và thẻ thiếu cách đọc, ví dụ, giải thích.

## 13. Chưa có trong hệ thống (chỉ vẽ nếu ghi rõ "đề xuất")

- Học viên tự tạo, sửa, xoá, chia sẻ bộ thẻ hoặc thẻ.
- Hình ảnh trên thẻ, file âm thanh ghi sẵn, chấm phát âm.
- Chọn số thẻ mỗi phiên, trộn thứ tự, hoàn tác lượt đánh giá.
- Ghép thẻ bằng kéo thả.
- Chuỗi ngày học liên tiếp, lịch nhiệt, mục tiêu ngày, huy hiệu, bảng xếp hạng.
- Nhắc ôn qua thông báo đẩy hoặc email.
- Sắp xếp danh sách bộ thẻ.

## 14. Không làm

- Không thêm số liệu không có trong mục 5, 9, 10, 11.
- Không dùng emoji làm icon, không dùng màu ngoài token.
- Không vẽ các nút công cụ kiểm thử đang có ở đầu thư viện (giả lập qua ngày, đặt lại tiến độ). Đó là công cụ của lập trình viên.

## 15. Cần bàn giao

- **1440px:** thư viện (có thẻ đến hạn; đã hết hạn mức), tab Đã lưu, chi tiết bộ (từ vựng và ngữ pháp), hộp chọn chế độ ôn, hộp hạn mức, phòng học (mặt trước, mặt sau, ôn tự do, bốn màn kết thúc), kiểm tra (thiết lập, làm bài với đủ bốn dạng, kết quả), hai trang lịch sử và hộp chi tiết.
- **390px:** thư viện, chi tiết bộ, phòng học (trước và sau khi lật), kiểm tra (ba bước), một trang lịch sử.
- **Trạng thái:** các trạng thái ở mục 12.
- **Chế độ:** sáng và tối.
- **Ghi chú component:** ghi rõ component dùng ở từng phần, để dựng lại trong `jcap-web/src/components/`.
