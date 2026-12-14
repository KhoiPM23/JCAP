# JCAP – Bàn giao UI/UX cho jcap-web

Tài liệu này mô tả giao diện mới của phía **học viên** để dựng lại trong `jcap-web/` (React 19 + TS + Vite + Tailwind CDN).
Nguồn sự thật về hình ảnh và hành vi là bản tương tác trong `prototype/AppPrototype.dc.html`
(đã chia sẻ cho team trên claude.ai, tên "JCAP – Bản tương tác"). Khi tài liệu này và prototype lệch nhau, theo prototype.

## 0. Nguyên tắc chung (đọc trước mọi bước)

- **Chỉ đổi UI.** Không đổi API, service, type, logic chấm điểm hay luồng dữ liệu. Dữ liệu thật lấy từ `src/services/*` như hiện tại; số liệu trong prototype là dữ liệu mẫu.
- **Dùng token, không dùng mã màu tự chế.** Mọi màu, font, bo góc, đổ bóng lấy từ `tokens/tokens.css` (CSS variables). Không viết `#0878EE`, `bg-[#F4F9FE]`… mới.
- **Direction theo khu vực** (đặt `data-theme` ở phần tử gốc của route/khu vực):
  | Khu vực | `data-theme` |
  |---|---|
  | Trang học viên: thư viện, kết quả, hồ sơ, cài đặt, Gói & Credit | `hoc-tap` |
  | Phòng luyện Shadowing, phòng Hội thoại AI | `phong-luyen` (kèm lớp nền trung tính, xem mục 8) |
  | Bản đồ Hành trình (trang chủ) | `kham-pha` |
  | Admin | `quan-tri` |
- **Dùng component của design system.** `design-system/bundle.js` là bản tham chiếu (React, global `window.JCAP`). Không nhúng file này nguyên xi; hãy **port sang TSX** vào `src/components/jcap/` và dùng chung `bundle.css` (tên class `jc-*`). Props xem `design-system/index.d.ts` và `design-system/COMPONENTS.md`.
- **Thuật ngữ** theo `GLOSSARY.md` (Credit, RoleplaySession, ShadowingDialogue…). Chữ trên UI viết tiếng Việt, câu ngắn, không IN HOA nhãn.
- **Font**: Be Vietnam Pro (chữ Việt), Noto Sans JP (tiếng Nhật), Noto Serif JP (chữ trang trí, nhãn vùng). **Icon**: Material Symbols **Rounded**.
- **Truy cập**: nút thật là `<button>`/`<a>`, nút chỉ có icon phải có `aria-label`, focus nhìn thấy được, tôn trọng `prefers-reduced-motion`.

## 1. Nền tảng (làm đầu tiên)

1. Copy `tokens/tokens.css` → `jcap-web/src/styles/tokens.css`, `design-system/bundle.css` → `jcap-web/src/styles/jcap.css`; import cả hai trong `src/main.tsx` (tokens trước).
2. `index.html`: thay link font Inter/Plus Jakarta bằng 3 font ở trên; đổi `Material Symbols Outlined` → `Material Symbols Rounded`; thêm cấu hình Tailwind theo `tokens/tailwind-config-snippet.html` để dùng được `bg-paper-100`, `text-sumi`, `text-ai`… trỏ vào CSS variables.
3. Port các component cần dùng (đủ cho mọi màn bên dưới): `Icon, Logo, Button, IconButton, Badge, JlptBadge, CreditBadge, SegmentedControl, Tabs, Switch, TextField, Select, ProgressBar, QuotaMeter, ScoreRing, Stepper, EmptyState, JpText, ChatBubble, MicButton, AudioPlayer, WordDiff, FeedbackItem`.
   - `Logo`: truyền `src` bằng file của dự án (`assets/jcap-logo-mark.svg`), không dùng đường dẫn `/_blob/…` trong bundle.
   - **Sửa lỗi đã biết của `ChatBubble`**: CSS gốc đổi nền mọi bóng thoại sang `--ai-hover` khi hover, làm bóng của AI mất chữ. Chỉ bóng của học viên khi bấm được mới đổi nền.
   - `ChatBubble` nhận prop `from: 'ai' | 'me'` (trong prototype có lớp bọc `JCAPX.Bubble` với prop `side` chỉ vì công cụ canvas, code thật không cần).
4. Trang `/dev/ui-foundation` (`DevShowcaseView`) có thể dùng để bày các component vừa port cho dễ kiểm tra.

## 2. Khung ứng dụng: thanh bên mới (thay `Header` + `Navbar`)

Prototype: phần `<aside class="side">` trong `AppPrototype.dc.html`.

- Bỏ thanh header ngang trên cùng. Chỉ còn **một thanh bên trái**: rộng 240px, thu gọn 72px. Trạng thái thu gọn lưu `localStorage`.
- **Trên trang chủ (bản đồ)** thanh bên **nổi** trên bản đồ (cách mép 12px, bo 20px, đổ bóng). **Các trang khác** thanh bên **áp sát mép trái** (không bo, chỉ có đường kẻ phải), nền `--paper-50`. Có chuyển động khi đổi giữa hai kiểu (~300ms).
- **Hàng thương hiệu**: logo + chữ "JCAP" + nút thu gọn (icon `left_panel_close`, tooltip "Đóng thanh bên").
  - Đang mở rộng: bấm logo hoặc chữ JCAP → về trang chủ (bản đồ toàn quốc).
  - Đang thu gọn: chỉ còn logo; rê vào logo đổi thành icon `left_panel_open` + tooltip "Mở thanh bên"; bấm để mở rộng.
- **Nhóm "Đang học"** (nhãn màu `--shu`), 3 mục lấy từ tiến độ thật:
  1. Chương hiện tại của Hành trình (vd "Chương 1 · 3/10" dấu).
  2. Bài Shadowing đang dở (vd "Makuhari Messe · 3/6").
  3. RoleplaySession đang dở (vd "Mua vé tàu ở ga · 2/4").
  - Rê chuột vào một mục: một **viên dài (pill)** trượt ra bên phải thanh bên (clip-path, ~260ms) với thông tin + nút ▶ (tiếp tục học ngay) + nút mũi tên xuống.
  - Bấm mũi tên xuống: thả xuống **thẻ chi tiết** dưới viên (chương: thanh tiến độ + danh sách tỉnh; Shadowing: câu đang luyện + tiến độ; hội thoại: các nhiệm vụ dạng Stepper).
  - Viên chỉ hiện khi rê/ focus/ mở; khi không thì ẩn hẳn (`visibility: hidden`).
- **Nhóm "Học"**: Hành trình (`/`), Hội thoại AI (`/scenarios`), Shadowing (`/shadowing`), Kết quả (`/roleplay/results`), Sổ con dấu (chưa có route: để mục mờ hoặc trỏ tạm về `/explore`). **Flashcard** (`/flashcards`) có trong code nhưng không có trong prototype: giữ, đặt dưới Shadowing cùng kiểu. Mục đang mở nền `--shu-soft`, icon màu `--shu`.
- **Đáy thanh bên**: dòng "Số dư · 3.800" (bấm → `/subscription`) và **nút tài khoản** (avatar, tên, "Mục tiêu JLPT N5"). Bấm nút tài khoản → **menu bật lên phía trên**: đầu menu (avatar, tên, email), Gói & Credit (kèm số dư) → `/subscription`, Hồ sơ → `/profile`, Cài đặt → `/settings`, đường kẻ, Đăng xuất (màu `--danger`). Khi đang ở một trong ba trang đó, nút tài khoản và mục tương ứng được tô sáng.
- Bỏ các mục "Gói & Hạn mức", "Hồ sơ", "Cài đặt" khỏi danh sách nav (đã vào menu tài khoản). "Lịch học", "Trợ giúp" chưa có trong thiết kế: hỏi lại trước khi bỏ.
- `MainLayout`: bỏ `Header`, `Footer`; nội dung trang nằm bên phải thanh bên, nền `--paper-100`, cuộn riêng.

## 3. Trang chủ = Bản đồ Hành trình (`/`, hiện là `/explore` + `JapanMapView`)

Prototype: phần `.mapfull`, `.natl`, `.zoomL`, `.ppanel` trong `AppPrototype.dc.html`. Giữ toàn bộ dữ liệu/logic bản đồ hiện có (`JapanMap.tsx`, `exploreStore`, `learnRoute`…), chỉ đổi lớp trình bày.

- `data-theme="kham-pha"`; thay màu trong `exploreTheme.ts` (đang dùng `#0878EE`) bằng token của `kham-pha`.
- Bản đồ chiếm toàn màn hình, thanh bên nổi bên trái. Nhãn vùng chữ dọc (北海道, 関東…) khung viền đôi, font mincho.
- **Cụm điều khiển góc dưới phải**: nút "Chú giải" (mở bảng chú giải phía trên: Tỉnh đã mở, Tỉnh đang khoá, Con dấu son, Chấm đỏ = mốc đang học, Nhãn vùng, Lộ trình nét đứt), cạnh đó là cột nút: [ふ bật/tắt furigana · tìm tỉnh] rồi [+ · − · về toàn quốc]. Không đặt nút nào ở góc trên phải.
- Bấm tỉnh đang khoá → popover nhỏ cạnh tỉnh: lý do khoá + nút gợi ý học tiếp ở tỉnh đang mở.
- **Vào tỉnh** (bấm tỉnh đã mở): chuỗi chuyển động: thanh bên trượt ra (200ms) → camera phóng vào tỉnh (600ms) → lớp bản đồ chi tiết hiện (250ms) → panel tỉnh trượt vào từ phải (280ms) → nút "← Toàn quốc" hiện. Thoát thì ngược lại, nhanh hơn. `prefers-reduced-motion`: chỉ đổi mờ.
- **Đã thay bằng mục 9k:** phần ghim, nhãn, panel tỉnh và đường về toàn quốc khi đang xem một tỉnh.
- **Panel tỉnh** (phải, 360px): tên tỉnh có furigana, tiến độ x/5 mốc, từ đặc trưng, mốc đang học mở rộng (câu tiếng Nhật, Stepper 4 bước Hiểu → Shadowing → Kiểm tra → Hội thoại AI, nút tiếp tục), danh sách các mốc còn lại.

## 4. Gói & Credit (`/subscription`, `SubscriptionQuotaView`)

Prototype: trang `pgPlan` (lớp `.um-*`). Bố cục **tối giản dạng danh sách** (một cột ~760px giữa trang, ngăn bằng đường kẻ, không thẻ, không nền màu):

1. Tiêu đề "Mức dùng của bạn" + tên gói nhạt bên cạnh.
2. Câu trạng thái đậm (vd "Ổn định. Bạn còn dư hạn mức tới lần hồi phục tiếp theo."), tính từ số liệu thật.
3. Hai hàng thanh mảnh: **Chu kỳ 5 giờ** (dòng phụ: giờ hồi đầy, vd "Hồi đầy lúc 15:23 hôm nay") và **Tuần này** (dòng phụ: thời điểm làm mới). Bên phải "x% đã dùng".
4. **Gói**: tên gói + "Cơ bản", bên phải "Còn N ngày"; dòng phụ ngày hết hạn + hạn mức; liên kết "Xem quyền lợi của gói" (mở/đóng danh sách quyền lợi) + nút "Đổi gói" → `/credits`.
5. **Credit nạp thêm**: số dư bên phải; mô tả "Không hết hạn. Chỉ dùng khi bạn chạm giới hạn của gói."; công tắc tự dùng credit khi hết hạn mức (nối với cài đặt thật nếu backend có, nếu chưa có thì ghi chú TODO); nút "Nạp thêm credit" → `/credits`.
6. **Mức dùng tuần này theo kỹ năng**: Hội thoại AI, Shadowing (thanh + số credit).
7. Chân trang: mô hình AI, thời điểm cập nhật, "Làm mới", "Lịch sử giao dịch" → `/credits/history`.

## 5. Hồ sơ (`/profile`, `LearnerProfileView`) và 6. Cài đặt (`/settings`, `SettingsView`)

Prototype: trang `pgProfile`, `pgSettings`.

- **Hồ sơ**: cột trái thẻ danh tính (avatar lớn + nút đổi ảnh, tên, email, JlptBadge + "Học viên", ngày tham gia, "Chỉnh sửa hồ sơ" → `/profile/edit`). Cột phải: Mục tiêu JLPT (SegmentedControl N5/N4/N3) + 3 số liệu (phiên Hội thoại AI, buổi Shadowing, con dấu); Thông tin tài khoản (dòng có icon, "Đã xác minh", "Thêm số điện thoại"); Bảo mật (Đổi mật khẩu → `/profile/change-password`, Liên kết Google); thẻ Gói và Credit; Đăng xuất (Button danger).
- **Cài đặt**: menu mục con bên trái (Giọng đọc AI, Micro và loa, Khi luyện tập, Giao diện; cuộn tới mục). Giọng đọc AI: thẻ "Đang dùng" + nghe thử, chọn nhóm giọng (Chuẩn / Vùng miền / Hoạt hình và khác) và lưới 3 cột thẻ giọng. Micro và loa: chọn thiết bị + đo mức âm + nói thử / phát thử. Khi luyện tập: các Switch (furigana, nghĩa tiếng Việt, tự phát giọng AI) + tốc độ đọc. Giao diện: Sáng / Tối / Theo máy. Giữ nguyên logic hiện có (`AiVoiceSettingsModal`, `AudioDeviceSettingsModal` có thể tái dùng phần xử lý).

## 7. Thư viện: Shadowing (`/shadowing`) và Hội thoại AI (`/scenarios`)

Prototype: trang `pgShadow`, `pgRole`.

- **Shadowing** (`LearnerShadowingListView`): **đã thay bằng mục 9j**, phần dưới chỉ để tham khảo.
  - Tiêu đề + mô tả 1 dòng.
  - Khối "Đang học dở" (nền `--nami-soft`): tên bài, câu đang dừng (JpText), ProgressBar, nút "Tiếp tục từ câu N".
  - **Thanh lọc một hàng** trên đường kẻ mảnh: tab chữ Tất cả / Đang học / Chưa học / Đã lưu (gạch chân `--ai` trượt, số đếm trong viên nhỏ); bên phải chip cấp độ Mọi cấp / N5 / N4 / N3 (chip đang chọn mang màu của cấp, bấm lại để bỏ); ô tìm kiếm thu thành icon, bấm giãn ra. Lọc thật và số đếm cập nhật theo nhau; không có kết quả → EmptyState.
  - Danh sách nhóm theo kịch bản (thẻ có tiêu đề nhóm + "x/y bài xong"), mỗi bài: icon trạng thái, tên + JlptBadge, thông tin phụ, điểm cao nhất, nút lưu, nút Bắt đầu/Tiếp tục/Luyện lại.
  - Cột phải: Buổi luyện gần đây (ScoreRing + tên + thời gian, nút "Xem toàn bộ lịch sử"), thẻ mẹo tai nghe.
- **Hội thoại AI** (`ScenarioListView` + chi tiết): bên trái tìm kiếm + SegmentedControl chủ đề + lọc trình độ, danh sách tình huống nhóm theo chủ đề (icon, tên, mục tiêu, JlptBadge, thời lượng, nhãn "Đang dở x/y", chi phí credit). Bên phải panel xem trước tình huống đang chọn: nhân vật AI, chọn cấp độ, nhiệm vụ trong phiên, từ sẽ gặp (JpText), chi phí và số dư sau khi bắt đầu, nút "Bắt đầu hội thoại" hoặc "Tiếp tục" + "Làm lại từ đầu".

## 8. Phòng luyện Shadowing (`/shadowing/:id/practice`, `LearnerShadowingPracticeView`)

Prototype: `prototype/ShadowingRoom.dc.html` (cũng có trong AppPrototype, trang `rm-pg`).

- Toàn màn hình, không thanh bên. `data-theme="phong-luyen"` + **ghi đè nền trung tính** cho phòng: `--paper-100:#f4f6f8; --paper-200:#e9edf1; --paper-300:#dde3e9; --line:#dce2e8`, nền chấm `radial-gradient(rgba(15,37,56,.10) 1px)` 22px.
- **Thanh trên** (56px, trắng hơi trong): logo, đường dẫn "Đi máy bay › Lần đầu tiên đi máy bay", nhãn cấp nhỏ "N4 ⌄" (đổi cấp), bên phải icon "Cài đặt âm thanh".
- **Thẻ trái** (380px): Quay lại / Kết thúc (Button danger), ảnh bối cảnh + avatar nhân vật đè góc + tên vai, dòng vai của học viên + "Đổi vai", mục mở/thu "Tình huống" và "Nội dung bài học" (Cả hội thoại / Từ vựng / Ngữ pháp).
- **Hội thoại** (ChatBubble): câu của AI bên trái (trắng), câu của học viên bên phải, **nền `--sumi` (xanh than đậm), chữ trắng, to hơn bóng AI một bậc** (JpText ~21px, đậm 600, khung rộng tới 660px). Avatar học viên bên phải, **điểm của câu là viên nhỏ đặt trên avatar** (màu theo mức điểm). Dưới mỗi câu: mic (thu lại câu này), Nghe mẫu, Dịch. Câu đang tới lượt nói: viền nét đứt `--ai`, nhãn "Lượt của bạn". Vùng hội thoại cuộn được và tự cuộn xuống câu mới nhất khi có câu mới.
- **Khung thu âm** (viền nét đứt, đáy): chờ = MicButton giữa; đang thu = sóng âm + nút dừng + nút gửi; **chưa đánh giá được** = icon cảnh báo, "Chưa thể đánh giá bản ghi" + "Lần thử #n", lời khuyên, chú thích không tính điểm, hộp "Câu mẫu cần luyện", nút Nghe lại bản thu / Bỏ qua câu / Thu âm lại; **có điểm** = ScoreRing + WordDiff + FeedbackItem + Nghe lại bản thu / Thu âm lại / Câu tiếp; **xong bài** = điểm trung bình + Luyện lại / Bài tiếp theo. Dùng kết quả chấm thật từ backend (`ShadowingEvaluationService`), giữ nguyên `RecordingBar`/logic thu âm hiện có.

## 9. Phòng Hội thoại AI (`/scenarios/practice/:sessionId`, `RoleplayPracticeView`)

> **Đã thay bằng mục 9o (Sổ hai trang).** Phần dưới là bản cũ, chỉ để tham khảo, không làm theo.

Prototype: `prototype/ConversationRoom.dc.html` (cũng có trong AppPrototype, trang `cv`).

- Cùng nền trung tính và kiểu bóng thoại với phòng Shadowing.
- **Thanh trên**: ← Rời phòng, logo, đường dẫn "Hội thoại AI › <tên tình huống>" + JlptBadge; bên phải: nút "Nhiệm vụ x/3" (bật/tắt cột trái), "Đánh giá" (bật/tắt cột phải), CreditBadge số dư, icon cài đặt (popover: Furigana, Hiện nghĩa tiếng Việt, Tự phát giọng AI, Tốc độ giọng; chấm xanh khi khác mặc định), "Kết thúc sớm" (Button danger sm).
- **Cột trái** (320px, thu được): nhân vật (avatar, tên vai, mô tả ngắn), Tiến độ x/3 + ProgressBar, Tabs "Nhiệm vụ" (Stepper dọc: done/current/todo) / "Mẫu câu" (cheat sheet: JpText + nghĩa + nút nghe).
- **Giữa**: thẻ bối cảnh ngắn ở đầu; ChatBubble AI (có nghĩa + Nghe) và của học viên (nền `--sumi`, kèm điểm; **bấm vào câu của mình → mở cột Đánh giá** với câu đó). Tự cuộn xuống câu mới.
- **Ô trả lời (một thanh bo tròn)**: nút Gợi ý (mở thẻ vàng nhạt: câu gợi ý cho nhiệm vụ hiện tại + Nghe + "Dùng câu này" điền vào ô) · ô nhập (Enter gửi) · nút Gửi (chỉ hiện khi có chữ) · nút mic tròn. Đang thu: sóng âm, Huỷ, Gửi. Dòng nhắc nhỏ dưới thanh: "Bấm vào câu của bạn để xem nhận xét chi tiết".
- **Cột phải "Đánh giá"** (360px, mở khi cần): ScoreRing + verdict, WordDiff, FeedbackItem (kèm câu gợi ý tự nhiên hơn), danh sách các câu của bạn với điểm, điểm trung bình. Chưa có câu → EmptyState.
- **Xong 3 nhiệm vụ**: thẻ "Hoàn thành" trong hội thoại; ô trả lời đổi thành Luyện lại / Xem đánh giá.
- Giữ nguyên logic RoleplaySession, trừ credit, gọi AI hiện có.

## 9b. Chế độ tối (Cài đặt › Giao diện)

Prototype: SegmentedControl "Chế độ màu" trong trang `pgSettings`, giá trị `themeMode` và khối CSS "Chế độ tối" trong `AppPrototype.dc.html`.

- Ba lựa chọn: **Sáng / Tối / Theo máy**. Lưu vào `localStorage` (và cài đặt người dùng nếu backend có). "Theo máy" đọc `matchMedia('(prefers-color-scheme: dark)')` và lắng nghe thay đổi.
- Cách hoạt động: chỉ đổi giá trị `data-theme` ở gốc mỗi khu vực, mọi token tự đổi theo:
  | Sáng | Tối |
  |---|---|
  | `hoc-tap` (trang học viên, thanh bên) | `hoc-tap-dem` |
  | `phong-luyen` (hai phòng luyện) | `phong-luyen-dem` |
  | `kham-pha` (bản đồ) | giữ `kham-pha` cho bản đồ (tranh minh hoạ), riêng thanh bên nổi dùng `hoc-tap-dem` |
- Nên làm một `ThemeProvider` (context) trả về `isDark` và hàm `themeFor('learn' | 'room' | 'map')`, các layout gọi hàm này để đặt `data-theme`.
- Tông nền tối là **mực sumi** (nâu đen ấm, không dùng navy). Giá trị đã nằm sẵn trong `tokens.css` cho `hoc-tap-dem` (`--paper-50:#232220; --paper-100:#1a1917; --paper-200:#2c2a27; --paper-300:#37342f; --line:#38352f`) và `phong-luyen-dem` (sâu hơn một nấc: `#201f1c / #141311 / #2a2825 / #34312d`). Chữ `--sumi:#efe9dc`, màu nhấn `--ai:#a9b8f0`. Chấm nền phòng luyện `rgba(255,255,255,.06)`.
- Câu của học viên trong phòng tối: nền `--ai-soft`, viền `#3d4668`, chữ `--sumi` (không dùng nền `--sumi` như bản sáng vì sẽ thành màu sáng).
- Không còn mã màu cứng nào được phép phụ thuộc chế độ sáng: rà các `bg-white`, `text-slate-*`, `#...` cũ trong các view khi chuyển sang token.
- Logo trên nền tối tự nằm trên tấm `--logo-plate` (component Logo đã xử lý).

## 9c. Sổ con dấu (`/stamps`, `views/explore/StampBookView.tsx`)

Prototype: `prototype/StampBook.dc.html` (bấm Play để thử tab vùng, lật trang, Tổng quan, Mục lục). `prototype/StampKit.dc.html` chỉ để tham khảo trạng thái tải, lỗi và hoạt ảnh đóng dấu.

Chỉ đổi giao diện. Dữ liệu giữ nguyên: `useExploreJourney()` (chương, tỉnh) và `exploreService.getStampBook()` (mốc đã có dấu). Trang vẫn chỉ đọc, không cấp dấu.

**Con dấu: dùng lại `SpotStampMark` và `PrefectureStampMark` trong `ExploreStamp.tsx`.** Con dấu trong prototype chỉ là bản vẽ minh hoạ. Bản thật đã có biểu tượng NDC và hình tỉnh lấy từ dữ liệu bản đồ, lại giống hệt con dấu trên bản đồ. Cỡ: dấu mốc 72px (ô rộng 84px), dấu tỉnh 80px.

Bố cục, từ trên xuống, cột rộng 1000px căn giữa:

- **Nền trang:** cả trang (kể cả thanh bên) đặt `data-theme="kham-pha"`. `main` có nền `--paper-100` và hoa văn sóng biển (seigaiha) rất nhạt, vẽ bằng `radial-gradient` màu `--paper-300` 55%. Lấy nguyên CSS của `main` trong prototype.
- **Dòng đầu (một hàng):** bên trái là dấu 旅 nhỏ (khung đỏ son, nghiêng −6°) và tiêu đề "Sổ con dấu". Bên phải có ba nút:
  - "Về chương đang học": chỉ hiện khi đang xem chương khác.
  - "Tổng quan": bật/tắt một bảng nổi, `aria-expanded`.
  - "Mục lục": mở ngăn kéo bên phải.
  - Không có dòng mô tả và 4 ô số liệu ở đầu trang nữa, các thứ này nằm trong bảng Tổng quan.
- **Bảng Tổng quan** (rộng 440px, neo dưới nút, bấm ra ngoài hoặc Esc để đóng). Có ba phần:
  - 4 số liệu xếp 2×2, số dùng font Mincho.
  - Bản đồ nhỏ: các tỉnh vẽ từ `PREFECTURES` (khung `HOME_VIEWBOX`). Vùng đang xem tô `--ai` 32%. Tỉnh có dấu tỉnh: vòng đỏ son. Tỉnh chỉ có dấu mốc: chấm `--ai`. Đường đã đi: nét đứt đỏ son. Có nút "Mở bản đồ" dẫn về `/`.
  - "Cách đọc sổ": ba dòng, mỗi dòng có một con dấu thật cỡ 40px (mực xanh, dấu son, ô trống).
- **Thông tin chương (nằm ngoài cuốn sổ, ngay trên sổ):** chia hai cột.
  - Cột trái: dòng "Chương N · Vùng" kèm JlptBadge (và Badge "Đang học" nếu là chương đang học), tên chương, mô tả, rồi ProgressBar nhỏ "Con dấu trong chương" (`stampCount/spotCount`).
  - Cột phải, rộng 380px: mỗi tỉnh một dòng gồm tên Việt + Nhật, "x/y địa điểm có con dấu · z dấu son" và link "Mở" dẫn tới `/explore?tinh=slug`.
  - Chương chưa mở: Badge "Chưa mở" ở cột trái. Cột phải là khung ổ khoá ghi điều kiện mở, kèm chip tên các tỉnh.
- **Cuốn sổ chỉ chứa con dấu, không có chữ nội dung:**
  - Bìa màu `--sumi`, bo 12px 22px 22px 12px, có đường chỉ đứt nét `--sora` 55% chạy cách mép 4px, và hai lớp giấy chồng ở góc dưới phải. Mỗi lần chỉ hiện một chương, dạng trang đôi.
  - Trang trái: con dấu tỉnh của chương ở cỡ lớn 116px, nghiêng xen kẽ −5° và 4°, căn giữa trang. Dưới mỗi dấu là "x/y" và tên tỉnh.
  - Trang phải: theo từng tỉnh, trước hết là tên tỉnh tiếng Nhật nhỏ, rồi lưới con dấu mốc đã đóng kèm tên tiếng Việt, rồi `spotCount − stampCount` ô trống tròn nét đứt, không ghi tên.
  - Số chương in mờ bằng chữ kanji (零 一 二 … 十 十一 … 四十九), viết dọc ở góc dưới phải trang trái, màu `--paper-200`. Cỡ chữ: 150px nếu một chữ, 96px nếu hai hoặc ba chữ.
  - Chương chưa mở: trang trái chỉ có số kanji. Trang phải chỉ có ấn 未開放 mờ.
  - Lật trang: nút "‹ Chương N−1" và "Chương N+1 ›" ở hai góc dưới của trang giấy. Hỗ trợ cả phím ← →.
  - Chương đang học có thẻ đánh dấu sách 栞 (shiori) treo ở mép trên trang phải: dải giấy hẹp, viền đỏ son, chữ dọc 学習中, dây đỏ và tua. Lấy nguyên SVG `.shiori` trong prototype.
- **Tab vùng ở mép phải sổ:** 7 tab là vùng, không phải chương: 関東, 中部, 関西, 中四国, 九州, 東北, 北海道. Tab đang chọn màu đỏ son, vùng chưa mở có ổ khoá. Bấm tab sẽ nhảy tới chương đầu của vùng, hoặc tới chương đang học nếu chương đó nằm trong vùng.
- **Dưới sổ:** một hàng chấm cho các chương trong vùng (chấm đặc là có dấu, viền đứt là chưa mở, chấm dài đỏ là trang đang mở; bấm được). Kèm dòng "Kanto · chương 3 trên 8 · 3 / 50".
- **Ngăn kéo Mục lục** (rộng 440px, có lớp phủ, khoá focus, Esc để đóng):
  - Ô tìm theo tên chương hoặc tỉnh.
  - Chip lọc: Tất cả / Đã mở / Có dấu / Chưa mở, kèm số lượng.
  - Danh sách theo vùng, gập/mở được. Mặc định chỉ mở vùng đang xem. Khi đang tìm hoặc lọc thì mở mọi vùng có kết quả.
  - Mỗi chương một dòng: số, tên, cấp, các tỉnh, "x/y" hoặc ổ khoá, nhãn "Đang học". Bấm vào là nhảy tới chương và đóng ngăn kéo.

Dữ liệu cần suy ra ở client (API không có sẵn):

- **Vùng của chương:** lấy theo vùng của tỉnh đầu tiên trong `prefectureIds`, tra trong `PREFECTURES[].region`. Gộp `chugoku` và `shikoku` thành 中四国, `kyushu` gồm cả Okinawa.
- **Chương đang học:** chương có `isUnlocked` với `orderIndex` lớn nhất. Trang mở mặc định vào chương này.
- **Điều kiện mở:** chương trước cùng vùng thì ghi "Mở khi đạt {unlockThresholdPercent}% con dấu của “{tên chương trước}” (x/y)". Chương đầu vùng mới thì ghi "Mở khi xong vùng {tên vùng} (Chương N · {tên})".
- **Ngoài các chương** (phần `UnassignedOpen` hiện có): một trang đôi sau chương cuối, kèm một nhóm cuối trong Mục lục. Chỉ hiện khi có dữ liệu.

Trạng thái và yêu cầu khác:

- **Đang tải:** khung cuốn sổ xám nhạt kèm 2 khối giấy. **Lỗi:** giữ khung báo lỗi đỏ nhạt có nút "Thử lại" như hiện tại.
- **Chế độ tối:** cuốn sổ và các bảng nổi luôn dùng `kham-pha`. Nền trang đổi sang `--paper-100` của `hoc-tap-dem` (sóng biển dùng `--line`).
- **Chuyển động:** đổi chương thì làm mờ trang và trượt 8px theo hướng lật, 200ms. Khi `prefers-reduced-motion` thì chỉ đổi ngay.
- **Đóng dấu mới:** nếu muốn mừng dấu mới thì dùng thuộc tính `pressing` sẵn có của `SpotStampMark`, đúng một lần.

## 9d. Landing page cho khách chưa đăng nhập (`/`)

Prototype: `prototype/Landing.dc.html` (một file, tự đổi bố cục ở chiều rộng ≤ 760px; trên canvas có thêm bảng xem ở 390px).

- **Route:** khách chưa đăng nhập vào `/` thì thấy landing page; người đã đăng nhập vào thẳng bản đồ Hành trình. Hiện `/` nằm trong `PrivateRoute`, nên cần tách: một component kiểm tra `isAuthenticated` (AuthContext) rồi render `LandingView` hoặc bản đồ. Kiểm tra `router/index.tsx` có code của người khác trước khi sửa.
- **Nút:** "Bắt đầu miễn phí" dẫn tới `/register`, "Đăng nhập" và "Tôi đã có tài khoản" dẫn tới `/login`, các link trên thanh đầu cuộn tới mục (`#thu`, `#thich-ung`, `#lich-su`, `#lo-trinh`, `#bang-gia`, `#cau-hoi`).
- **Theme và màu:** cả trang `data-theme="kham-pha"`. Nút hành động dùng màu chàm `--ai` (chữ `--on-ai`), bo 14px, cao 52px (40px trên thanh đầu). Màu đỏ son `--shu` chỉ dành cho con dấu và dấu 旅, không dùng cho nút.
- **Thứ tự mục (bản 3, bản chốt):** bản 3 thay bản 2. Trang nói về cả hệ thống, không xoay quanh một chuyến đi tới Narita.
  1. Thanh đầu dính trên cùng. Chỉ 3 link: Tính năng (`#thu`), Bảng giá (`#bang-gia`), Câu hỏi (`#cau-hoi`). Chân trang dùng cùng tên "Tính năng".
  2. Phần đầu: dòng cấp độ mảnh phía trên tiêu đề (chữ "JLPT" cỡ 12px màu `--sumi-muted`, vạch dọc, rồi N5 ─ N4 ─ N3 chữ Mincho 16px màu `--sumi` nối bằng vạch ngang 28px màu `--line-strong`; một màu, không dùng JlptBadge, không có dòng "Cho người Việt…"), tiêu đề "Đường ngàn dặm cũng bắt đầu từ một câu nói" (3 dòng cố định: "Đường ngàn dặm" / "cũng bắt đầu" / "từ một câu nói") dùng font **Lora** đậm 600, cỡ 62/70px (điện thoại 40/48px), letter-spacing -0.015em; nạp thêm `Lora:wght@500;600;700` từ Google Fonts (có bộ chữ tiếng Việt). Câu lớn bên trái màn hình Đăng nhập/Đăng ký cũng dùng Lora 600, 36/44px. Bỏ dòng "Shadowing và Hành trình miễn phí. Hội thoại AI dùng Credit." dưới hai nút, dòng 「千里の道も一歩から。」 có furigana, rồi tới hai nút (không có đoạn giới thiệu) (không có hàng chip tính năng). Bên phải là bản đồ cả nước vẽ từ `PREFECTURES` (bỏ Okinawa), có 4 ghim tròn màu `--ai` mang chữ 宿 食 駅 医 đặt tại `labelPos` của Hokkaido, Osaka, Tokyo, Fukuoka. Mỗi ghim nối bằng nét đứt mảnh tới một thẻ: loại nơi, câu mẫu có furigana, nghĩa tiếng Việt. Thẻ nằm ở vùng biển để không che đất liền.
  3. Câu mở: 「すみません、もう一度お願いします。」 cỡ 76px Mincho, ngắt thành 2 dòng ("すみません、" / "もう一度お願いします。"), nghĩa tiếng Việt, câu gợi vấn đề, 4 khó khăn xếp 2 cột.
  4. "Mỗi tình huống, ba bước luyện." (`#thu`, không có đoạn mô tả dưới tiêu đề): ví dụ ở cửa hàng tiện lợi. 3 bước 一 二 三 bên trái (Nói theo câu mẫu, Hội thoại với nhân vật, Nhận con dấu), khung minh hoạ bên phải. Trên điện thoại 3 bước thành thanh tab ngang.
  5. Học tập thích ứng (`#thich-ung`, nền `--sumi`): cùng nội dung bản 2 nhưng ví dụ là cửa hàng tiện lợi (お弁当、温めますか。 → nhánh chậm 大丈夫ですよ。袋、いりますか。 kèm gợi ý; nhánh nhanh かしこまりました。袋はご利用ですか。お箸もおつけしましょうか。).
  6. Mục mới "Cùng một ý, nói khác nhau với từng người" (`#lich-su`): 3 hàng (Bạn bè もう一回言って。 / Nhân viên cửa hàng すみません、もう一度お願いします。 / Người phỏng vấn 恐れ入りますが、もう一度おっしゃっていただけますか。), bên trái có thanh dọc từ "Thân mật" (`--sora`) đến "Trang trọng" (`--ai`). Không có đoạn ghi chú dưới 3 hàng. Nguồn: các vai trong `RoleplaySocialRegister` và điểm kính ngữ trong hồ sơ phản xạ. Không viết rằng hệ thống sửa cách dùng kính ngữ của người học.
  7. Lộ trình (`#lo-trinh`), tiêu đề "Lộ trình là một tấm bản đồ, mỗi nơi đi qua để lại một con dấu.": bản đồ cả nước tô 3 trạng thái (đã đi qua: `--ai` 42% trộn `--paper-50`; đang học: `--ai`; chưa đi: `--paper-200`) kèm chú thích, bên phải là 3 bước 一 二 三 (Chọn chương, Luyện ở từng địa điểm, Nhận con dấu: "Học xong ở đâu, sổ của bạn có thêm con dấu của nơi đó."). Chú thích ở tab Nhận con dấu: "Mỗi nơi học xong là một con dấu. Lật sổ ra là thấy mình đã đi được bao xa.". **Không nhắc quy tắc "đủ 70% con dấu mới mở chương"**, hệ thống không có quy tắc này. Landing cũng không nhắc dấu son: chỉ nói hoàn thành bài học thì nhận con dấu.
  8. Bảng giá: giữ như bản 2 nhưng bỏ dòng ghi chú "Credit dùng cho Hội thoại AI… (5 Credit một bộ)" dưới bảng. 9. Câu hỏi thường gặp: giữ như bản 2.
  10. Lời mời cuối trang "Câu tiếng Nhật đầu tiên bạn nói ra, hôm nay." kèm con dấu son vuông 話す, rồi chân trang.
- **Hiệu ứng phần đầu:** ghim và thẻ hiện lần lượt (trễ 0.35s, 0.75s, 1.15s, 1.55s; mỗi lần 420ms, mờ dần và trượt lên 6px). Khi `prefers-reduced-motion` thì hiện sẵn. Trên điện thoại (≤ 760px) chỉ giữ 2 thẻ Hokkaido và Tokyo, ẩn dòng tiếng Việt trong thẻ.
- **Bỏ khỏi bản 1:** các nhãn nhỏ có icon phía trên tiêu đề, hàng tính năng so le trái phải, mục "Cách học" riêng (đã gộp vào Lộ trình), ba thẻ giá giống nhau.
- **Mục "Học tập thích ứng"** (`#thich-ung`, có link trên thanh đầu): nội dung bám đúng code đang chạy, không quảng cáo gì chưa có.
  - Minh hoạ hai nhánh cho cùng một câu hỏi của nhân viên cửa hàng tiện lợi. Nhánh "Trả lời sau 5 giây · Xem bản dịch 2 lần": nhân vật nói chậm và dễ hơn, kèm gợi ý điền chỗ trống. Nhánh "Trả lời sau 1,4 giây · Không dùng gợi ý": nhân vật nói tự nhiên hơn. Nguồn: `TelemetryEvaluatorService` (ngưỡng > 4,5 giây, xem dịch > 1 lần hoặc gợi ý ≥ 2; < 1,8 giây, không gợi ý, điểm ≥ 85).
  - Không có hàng bốn ý bên dưới (đã bỏ ở bản 3); mục chỉ gồm tiêu đề, mô tả và minh hoạ hai nhánh.
  - Không viết rằng người học "xem được" hồ sơ phản xạ, vì giao diện xem chỉ số này chưa có.
- **Khung minh hoạ** ở mục ba bước luyện dựng bằng component (JpText, WordDiff, ScoreRing), không phải ảnh chụp. Khi giao diện thật xong có thể thay bằng ảnh chụp, nhưng giữ nguyên nội dung.
- **Bảng giá** phải đọc từ dữ liệu thật (`creditService`, `subscriptionPlanService`) chứ không chép số cứng như prototype. Prototype đang dùng giá khởi tạo trong code (50/150/350/1.000 Credit; Pro 199.000đ, Pro Max 349.000đ).
- **Không có mục học viên hay số liệu.** Khi có học viên thật mới thêm.

Cần nhóm kiểm tra trước khi đưa lên:

- Giá các gói trong DB có khớp không.
- Bốn tình huống trên bản đồ (khách sạn, quán ăn, nhà ga, phòng khám) và ví dụ cửa hàng tiện lợi là minh hoạ mình viết. Kiểm tra các kịch bản này có trong nội dung thật chưa, nếu chưa thì đổi sang tình huống đã có.
- Ba câu ở mục kính ngữ cần người dạy tiếng Nhật duyệt lại.
- Bản đồ ở mục Lộ trình tô theo vùng chỉ để minh hoạ; `ExploreChapter` hiện chưa có trường vùng.
- Câu trả lời "Học trên điện thoại được không?" đang khuyên dùng Chrome trên máy tính hoặc Android. Thử Shadowing trên iPhone thật rồi sửa câu này cho đúng.
- Tên chương "Lần đầu đến Nhật Bản" và các địa điểm phải khớp dữ liệu chương thật.
- Thêm `<title>`, mô tả và ảnh chia sẻ (Open Graph) cho `/`.

## 9e. Đăng nhập, Đăng ký, Xác minh email, Quên mật khẩu (`AuthLayout` và các view auth)

Prototype: trong `prototype/AppPrototype.dc.html`, các trang `login`, `register`, `verify`, `forgot` (khối `.auth`). Bản tương tác mở từ landing: "Bắt đầu miễn phí" sang Đăng ký, "Đăng nhập" sang Đăng nhập. "Đăng xuất" trong menu tài khoản và trong Hồ sơ quay về landing.

Chỉ đổi giao diện. Giữ nguyên logic trong `LoginView`, `RegisterView`, `EmailVerificationPendingView`, `ForgotPasswordView` và `AuthContext`: Google, kiểm tra mật khẩu tối thiểu 6 ký tự và khớp nhau, gửi lại email xác thực có đếm ngược, thông báo lỗi.

- **Bố cục chung:** chia hai phần, `data-theme="kham-pha"`.
  - Trái: nền `--paper-100`, bản đồ Nhật vẽ từ `PREFECTURES` (Kanto tô `--sora`), 4 ghim 宿 食 駅 医 như phần đầu landing (không còn tô Kanto hay đường đỏ son), ba con dấu minh hoạ コンビニ, 駅, 食堂, logo JCAP (bấm về landing). Câu ở góc dưới đổi theo trang: Đăng ký "Đường ngàn dặm cũng bắt đầu từ một câu nói", Đăng nhập "Hành trình của bạn vẫn đang chờ.", Quên mật khẩu "Lấy lại tài khoản, đi tiếp hành trình."
  - Phải: cột 560px, khung form rộng tối đa 400px, căn giữa.
- **Vừa một màn hình, không phải cuộn:** khung form tối đa 420px, khoảng cách 14px, ô nhập cao 44px. Ở trang Đăng ký, hai ô mật khẩu nằm cạnh nhau, gợi ý ghi chung bên dưới. Khi chiều cao cửa sổ ≤ 720px thì ẩn dòng mô tả dưới tiêu đề và giảm khoảng cách còn 10px. Nghiệm thu ở 1366×650 và 1280×600: không có thanh cuộn.
- **Ô nhập:** cao 44px, bo 12px, có icon ở đầu, nhãn ở trên, viền `--ai` và vòng `--ai-soft` khi focus. Ô mật khẩu có nút mắt hiện/ẩn, nhãn đổi giữa "Hiện mật khẩu" và "Ẩn mật khẩu". Dùng `TextField` của design system, truyền nút mắt vào `trailing`.
- **Nút Google:** viền mảnh, cao 48px, dùng logo Google sẵn có trong `LoginView` (prototype để icon tạm).
- **Đăng nhập:** tiêu đề "Chào mừng quay lại", nút Google, "hoặc", Email, Mật khẩu (link "Quên mật khẩu?" nằm cùng hàng nhãn), nút "Đăng nhập", dòng "Chưa có tài khoản? Đăng ký miễn phí". Sau khi xác minh email thì hiện khung xanh "Email đã được xác minh. Bạn có thể đăng nhập." Các thông báo lỗi và nút gửi lại email xác thực hiện có thì đặt ngay dưới tiêu đề, cùng kiểu khung.
- **Đăng ký:** tiêu đề "Tạo tài khoản", dòng "Miễn phí. Bắt đầu từ chương đầu tiên trên bản đồ.", nút Google, "hoặc đăng ký bằng email", Họ và tên, Email, Mật khẩu (gợi ý "Tối thiểu 6 ký tự."), Nhập lại mật khẩu, nút "Tạo tài khoản", dòng "Đã có tài khoản? Đăng nhập".
- **Kiểm tra email:** icon thư trong ô vuông `--ai-soft`, tiêu đề "Kiểm tra email của bạn", email in đậm, gợi ý xem thư mục Spam, nút "Gửi lại email xác thực" (khi đang đếm ngược thì vô hiệu và ghi số giây), nút "Quay lại đăng nhập". Khung đứt nét "Bản tương tác: giả lập…" chỉ có trong prototype, không làm.
- **Quên mật khẩu:** tiêu đề "Quên mật khẩu?", ô Email, nút "Gửi hướng dẫn đặt lại", khung xanh xác nhận đã gửi, nút "Quay lại đăng nhập".
- **Chuyển trang:** landing và auth mờ vào 280ms. Khi `prefers-reduced-motion` thì hiện ngay.
- **Điện thoại (≤ 760px):** ẩn phần hình bên trái, form chiếm toàn màn (lề 20px).


## 9f. Trang Kết quả (`/roleplay/results`, `?tab=shadowing`), vòng 4 hướng B (bản dùng)

Theo `design-handoff/BRIEF-ket-qua.md` và phần A của `BRIEF-ket-qua-v2.md`. Prototype: `prototype/KetQua.dc.html` (props `tab` = `ai` | `sh`, `theme`, `mode` = `ok` | `new` | `loading` | `error`, `f`, `q`, `lv`, `open`, `onOpen`; bấm Play để thử tab, lọc, tìm, "Xem thêm", mở xem lại từng câu). Bản tương tác nối danh sách với trang chi tiết: `prototype/KetQuaApp.dc.html`. Canvas **UI_results**: hàng "Danh sách hướng B" (hai tab, 1440 và 390, sáng và tối). Thiết kế vòng 3, trang "Kết quả" trong `AppPrototype.dc.html` và các bảng vòng 1, 2 **không làm theo nữa**.

**Ý chính:** tinh gọn và đúng nội dung. Chỉ còn hai tờ trên trang (khối Hồ sơ và danh sách), phần còn lại tách bằng khoảng trắng và cỡ chữ. Màu có vai trò rõ: `--ai` chỉ cho thứ bấm được, `--shu` chỉ cho triện, màu `--score-*` chỉ cho con số và chấm mức. Không dùng nhãn tô nền cho mức đánh giá, không câu mô tả lặp lại mỗi lần vào trang.

**Khung trang:** thanh bên như mục 2 (điện thoại: `AppHeader` + `BottomNav`). Cột nội dung tối đa 1040px. Đầu trang: "Kết quả" (30/38px đậm) bên trái, `SegmentedControl` sm hai tab (Hội thoại AI `forum`, Shadowing `record_voice_over`) bên phải, giá trị lưu ở `?tab=`. Không có câu phụ dưới tiêu đề.

**Tab Hội thoại AI**
1. **Khối Hồ sơ** (một tờ `--paper-50`, viền `--line`, `--radius-xl`):
   - Đầu khối: "Hồ sơ sau {totalSessionsCompleted} buổi Hội thoại AI" (16px đậm) và bên phải "Cập nhật {thời điểm buổi gần nhất}" (13px `--sumi-muted`).
   - Ba chỉ số nằm ngang, ngăn bằng vạch mảnh: Phản xạ (`speakingReflexIndex`), Trợ từ (`particleAccuracyRate`), Kính ngữ (`keigoCommandScore`). **Cả ba hiện cùng thang "xx/100"** (không dùng %). Mỗi chỉ số: tên (14px `--sumi-muted`) + nút (i) 28px mở câu giải thích bên dưới (thu gọn có chuyển động, `aria-expanded`), số Lora 600 42px + "/100", thanh mảnh 4px (nền `--paper-200`, phần đầy `--ai`, chạy từ 0 khi trang mở), mức đánh giá dạng chấm 8px + chữ 13px (≥ 80 "Tốt" `--score-good`, ≥ 60 "Khá" `--score-mid`, < 60 "Cần luyện thêm" `--score-low`).
   - Chỉ số thấp nhất: nền `--score-low-soft`, nhãn chữ "Thấp nhất" (12px đậm `--score-low`) ở góc phải, thanh màu `--score-low`.
   - Câu giải thích: Phản xạ "Bạn trả lời nhanh và tự nhiên đến đâu, tính trên các buổi nói qua micro."; Trợ từ "Mức dùng đúng は, が, を, に, で trong câu bạn nói."; Kính ngữ "Mức nói lịch sự đúng với từng người trong tình huống."
   - Hàng gợi ý ở chân khối (nền `--paper-100`, kẻ trên): ô chữ Hán 48px của tình huống gợi ý, "Nên luyện tiếp" (13px muted), tên `nextRecommendedScenarioTitle` (18px đậm), dòng "Kỹ năng thấp nhất lúc này: **Kính ngữ (49/100)**" (phần đậm `--score-low`), rồi một dòng 13px "**Làm tốt:** {strengths} · **Nên chú ý:** {targetFocusAreas}". Bên phải nút primary "Luyện ngay" (`play_arrow`), đây là nút chính duy nhất của trang. Không có `nextRecommendedScenarioTitle` thì ẩn cả hàng gợi ý. Câu "Kỹ năng thấp nhất" tính từ ba chỉ số ở client; **không viết rằng gợi ý được đưa ra vì kỹ năng đó** trừ khi API trả `nextRecommendedReason`.
2. **"Các buổi đã luyện"** + tổng số (`totalCount`):
   - Thanh lọc một hàng, kẻ dưới: bên trái tab gạch chân "Tất cả · Đạt · Chưa đạt" (`passStatus`, không có số đếm; gạch `--ai` 2px trượt khi đổi). Bên phải: `IconButton` ghost `search` bấm thì giãn thành `TextField` tìm theo tên tình huống (`search`), và ô chọn gọn "Mọi cấp / N5 / N4 / N3" (`jlptLevel`, `<select>` bo tròn 40px). Cả ba lọc ở server trên toàn bộ lịch sử.
   - Danh sách **nhóm theo thời gian** từ `completedAt` (giờ máy người dùng): "Hôm nay", "Hôm qua", "Tuần này", "Trước đó". Tiêu đề nhóm 13px đậm `--sumi-muted`, mỗi nhóm một tờ.
   - Mỗi dòng là một nút (→ `/roleplay/results/:id`), **không có ô chữ Hán ở đầu, không có mũi tên**: tên tình huống (15px đậm), dưới là giờ ("21:40" cho hôm nay và hôm qua, "18/11, 22:02" cho ngày cũ) + `JlptBadge` sm. Bên phải: điểm Lora 22px, dưới là tên hạng theo `kanjiRank` (極 Xuất sắc ≥ 95, 優 Rất tốt ≥ 90, 良 Tốt ≥ 80, 可 Khá ≥ 60, 研 Cần luyện thêm < 60); buổi chưa đạt ghi thêm "· Chưa đạt" màu `--warning`. Cuối dòng triện 36px ghi chữ hạng: đạt mực son, chưa đạt ô nét đứt (theo `passStatus`, không theo hạng). Rê chuột: nền dòng `--paper-100`.
   - Thay phân trang bằng nút ghost "Xem thêm n buổi cũ hơn" (tải trang kế, nối vào dưới).
3. **Trạng thái:** đang tải (`Skeleton` đúng hình khối Hồ sơ và danh sách), lỗi (`Alert` danger + "Thử lại"), học viên mới (`EmptyState` + "Chọn tình huống để luyện", không hiện số 0), lọc không ra ("Không tìm thấy buổi phù hợp" + "Xoá bộ lọc"), lọc Đạt/Chưa đạt rỗng ("Chưa có buổi nào ở mục này" + "Xem tất cả").

**Tab Shadowing**
1. **Khối tổng quan** cùng kiểu: "Tổng quan {n} buổi Shadowing", bên phải "Điểm tính theo từng câu bạn nói theo mẫu"; ba chỉ số: Điểm trung bình (xx/100, "Trên n buổi đã luyện"), Thời gian luyện (phút, "Tính trên n buổi có lưu thời lượng"), Câu đã chấm (câu, "Mỗi câu có điểm và nhận xét"). Không có hàng gợi ý.
2. **Danh sách:** tab gạch chân "Mọi cấp · N5 · N4 · N3", nút tìm giãn thành ô tìm theo tên bài hoặc tình huống; nhóm theo thời gian như tab AI. Mỗi dòng: tên bài (`dialogueTitle`), dưới là giờ + `JlptBadge` + "Vai A, {scenarioTitle}"; bên phải điểm Lora 22px và "Hạng A · Rất tốt" (thang S Rất xuất sắc, A Rất tốt, B Khá, C Cần luyện thêm; bản ghi cũ "Bản ghi cũ"); cuối dòng secondary sm "Luyện lại" và `IconButton` mũi tên xem lại từng câu (xoay 180° khi mở, `aria-expanded`).
3. Phần mở (nền dòng `--paper-100`, mở/thu có chuyển động): câu tóm tắt "6/6 câu đã chấm, khớp nội dung 92%, luyện 3 phút 20 giây" (bỏ phần thiếu dữ liệu), rồi mỗi câu một thẻ: `WordDiff` (chú thích ở câu đầu), "Bạn đã nói: …", nghĩa, nhận xét (nền `--ai-soft`) khi có; bên phải nhãn điểm (Tốt/Khá/Cần sửa) và `IconButton` "Nghe câu mẫu".

**Điện thoại (≤ 760px):** ba chỉ số vẫn nằm ngang (số 30px), ẩn nút (i) và nhãn "Thấp nhất" (nền tô vẫn giữ). Hàng gợi ý xếp dọc, "Luyện ngay" giãn hết chiều ngang. Thanh lọc: hàng công cụ (tìm, cấp) lên trên, tab xuống dưới; ô tìm mở ra giãn hết chiều ngang. Dòng danh sách ẩn triện; cột điểm tối đa 92px, "Cần luyện thêm · Chưa đạt" được xuống dòng. Dòng Shadowing: tên và điểm trên, "Luyện lại" và nút mở bên dưới. Không cuộn ngang ở 390px.

**Màu và chế độ tối:** dùng `tokens/ket-qua-theme.css` (đủ giá trị sáng `hoc-tap` và tối `hoc-tap-dem`, token riêng `--kq-*` và màu gỗ hộp quẻ), bảng đối chiếu ở `tokens/ket-qua-theme.md`. Import sau `tokens.css`, đặt `class="kq-theme"` và `data-theme` ở phần tử gốc của cả hai trang Kết quả. **Lưu ý:** `hoc-tap-dem` trong `tokens/tokens.css` hiện là bản cũ (tông nâu ấm), bản thiết kế Kết quả dùng bản mới (tông xanh đêm) nên chỉ dùng `tokens.css` thì màn tối sẽ lệch. Tối có thêm khối màu bổ sung (đã gộp trong file): `--shu:#e2674f`, nhóm `--success/--warning/--danger/--info`, `--score-*`, `--n5/--n4/--n3`. Triện bỏ `mix-blend-mode: multiply` ở tối.

**Chuyển động:** đổi tab/lọc thì các nhóm hiện dần lần lượt (~0,3s, lệch 50ms); thanh chỉ số chạy từ 0 khi vào trang (~0,9s); mở/thu dùng chiều cao chạy mượt (xem 9m, "Chuyển động"). Tắt hết khi `prefers-reduced-motion`.

**Không làm:** biểu đồ theo thời gian, điểm Phát âm/Ngữ điệu cho Shadowing, xoá kết quả, các phần "Đề xuất" của vòng 1 và 2.

## 9g. Shadowing tại mốc: khung chat cạnh ngăn thông tin trên bản đồ (bản chốt)

Prototype: `prototype/ShadowingTaiMoc.dc.html` (bấm Play, rồi "Luyện Shadowing" ở thẻ mốc 1). Nút "Tình huống demo" ở góc dưới trái chỉ có trong prototype, **không làm** trong app. Brief gốc: `BRIEF-shadowing-tai-moc.md`; chỗ nào brief khác mục này thì làm theo mục này (bố cục đã đổi sau góp ý).

**Nguyên tắc**
- Bản đồ tỉnh và ngăn thông tin bên phải **giữ nguyên như hiện tại**. Không thêm tab, không đổi nội dung ngăn. (Cập nhật: ngăn thông tin nay theo mục 9k; khung chat mở từ tầng 2 của ngăn.)
- Không đổi API, cách chấm, cách tính điểm buổi, điều kiện nhận con dấu. Dùng lại `shadowingService`, logic thu âm, gửi chấm, lưu buổi đang có trong `views/shadowing/LearnerShadowingPracticeView.tsx` (nên tách thành hook dùng chung, ví dụ `useShadowingSession`, rồi cho cả trang cũ lẫn khung mới cùng dùng).
- Chỉ dùng token. Màu bản đồ lấy từ `views/explore/exploreTheme.ts` (`T.sea`, `T.paper`, `T.card`, `REGION_STYLE.kanto`…), chữ và nút dùng token `kham-pha`.

**Bố cục (1440px)**
```
| dải bản đồ | trang ghi chú 380 | 14 | tab 34 | khung chat 540 | 12 | ngăn thông tin 440 | 16 |
```
- Ngăn thông tin: như cũ, `right:16px; top/bottom:16px; width:clamp(380px,30.5vw,440px)`.
- Khung chat: `width:clamp(420px,37.5vw,540px)`, cách ngăn thông tin 12px, cao bằng ngăn, `radius 18px`, nền `--paper-100` **trơn** (không chấm), bóng như ngăn thông tin.
- Mở khung chat: bản đồ trượt sang trái (`transform`, 450ms) để mốc đang luyện nằm trong dải bản đồ còn lại; khung chat trượt vào từ phải 56px + mờ dần, 320ms; đóng 220ms. Giảm chuyển động: chỉ mờ dần.
- Ở thẻ mốc trong ngăn thông tin, khi khung chat đang mở, nút "Luyện Shadowing" đổi thành ô viền đứt "Đang luyện ở khung bên cạnh". Ghim mốc trên bản đồ có nhãn "Đang luyện".
- Đóng khung giữa chừng: không hỏi (trừ khi có bản thu chưa gửi). Hiện thông báo trên bản đồ "Đã lưu. Lần sau bạn tiếp tục từ câu N." và nút ở thẻ mốc thành "Tiếp tục (câu N/3)".
- ≤760px: khung chat phủ màn; 5 tab ghi chú thành một hàng dưới tiêu đề; trang ghi chú mở dạng bottom sheet 72%.

**Tiêu đề khung chat**: chỉ tên bài "Thủ tục nhập cảnh" (18px, 700) + tên tiếng Nhật nhỏ màu `kanto-ink` chữ Mincho, nút đóng bên phải. Không có thanh nền, chỉ một đường kẻ mảnh thụt 26px hai bên.

**Hội thoại**
- Câu nhân vật: avatar tròn 44px nền `kanto-ink` chữ Mincho; bóng thoại nền `card` viền `line`.
- Câu của bạn: avatar "Bạn" nền `sumi`; bóng thoại nền `sumi` chữ trắng, luôn hiện **câu mẫu** (không thay bằng chữ nhận dạng). Điểm hiện thành viên nhỏ cạnh tên: "88 điểm" màu theo tier backend (green/yellow/red), hoặc "Chưa chấm được".
- Câu đang tới: viền đứt `--ai`, nhãn "Lượt của bạn".
- Dưới mỗi câu: "Nghe mẫu", "Dịch"; câu của bạn thêm nút micro để nói lại. Bấm câu đã chấm thì mở ghi chú Kết quả đúng câu đó.
- Chưa nói câu nào: thẻ mở đầu ở giữa khung (hai vai, câu mô tả bài `sourceDescription`, số câu của bạn, ngưỡng 60, `estimatedMinutes`).
- Khung thu âm ở đáy: viền đứt `line-strong`, các trạng thái giữ như mục 8 (sẵn sàng, đang thu, đã thu, đang chấm, có điểm, không chấm được do bản thu/hệ thống, chưa cấp micro). Câu nhân vật tự phát rồi chuyển lượt.

**Tab ghi chú (bên trái khung chat)**
- 5 tab: Bối cảnh 背景 (`--nami`), Cả bài 台本 (`--ai`), Từ vựng 単語 (`kanto-ink`), Ngữ pháp 文法 (`--n3`), Kết quả 結果 (`--shu`).
- Lúc thường: mỗi tab chỉ nhô 34px khỏi mép khung chat, hiện hai chữ Hán viết dọc (`writing-mode: vertical-rl`) màu của tab. Tab cao 64px, cách nhau 14px, bắt đầu từ top 96px.
- Rê chuột hoặc focus: chỉ tab đó trượt ra (rộng 132px) hiện thêm tên tiếng Việt và một vạch màu ở mép trái (`transform`, 200ms).
- Đang mở: tab tô màu của nó, chữ trắng, nhô thêm 14px để chạm vào trang ghi chú. Bấm lại để gấp. Mới vào phòng không mở sẵn trang nào.
- Tab Kết quả có chấm đỏ khi vừa có điểm mới mà trang Kết quả chưa mở.
- `button` có `aria-expanded`, `aria-controls`, `aria-label` là tên tiếng Việt.

**Trang ghi chú**: nền `card`, chỉ có một lề đỏ mảnh ở x=31px như trang sổ, cách cột tab 14px. Tiêu đề = chữ Hán màu tab + tên, gạch chân 2px màu tab. Nội dung dạng chữ, ngăn bằng đường kẻ mảnh, không bọc trong hộp.
- Bối cảnh: tên mốc + tên Nhật, `lesson.situation`, "Dùng khi" (`lesson.realUse`), câu mẫu dạng trích dẫn + `grammarNote`, hai vai trong bài, dòng "Bạn đóng vai … · Đổi vai".
- Cả bài: các câu của dialogue (vai, câu Nhật có furigana, nghĩa); câu của bạn đánh dấu bằng vạch `--ai` bên trái.
- Từ vựng, Ngữ pháp: lấy từ `dialogue.vocabularies` / `grammars`. Bài "Thủ tục nhập cảnh" hiện chưa có dữ liệu này; prototype lấy tạm từ các câu của bài. Khi thiếu dữ liệu thì hiện EmptyState, **không tự sinh**.
- Kết quả: giống mục "Chi tiết từng câu" của modal tổng kết hiện có: "Câu đã chấm x/N" kèm số khớp tốt / một phần / cần luyện lại, "Độ khớp nội dung %" có thanh và câu "Tính trên tất cả câu của vai bạn, câu chưa chấm tính 0.". Danh sách câu: Câu i/N, chip điểm hoặc "Chưa chấm", "thử n lần", câu mẫu, Nghe bạn / Nghe mẫu / Luyện lại câu; mở ra thì có `JapaneseSentenceDiffView`, chữ hệ thống nghe được, romaji, nghĩa.

**Tổng kết cuối khung chat** (thay cho modal hiện tại khi luyện tại mốc). Chỉ dùng số liệu backend trả về, đúng các trường của modal và `SessionSummaryPanel`:
1. Con dấu mốc (nếu nhận được), đóng cộp sau khi server xác nhận.
2. "Hoàn thành bài luyện!" (hoặc "Buổi luyện đã kết thúc" khi chưa chấm câu nào), dòng "Thủ tục nhập cảnh · JLPT N5 · Vai A (Người nhập cảnh)", trạng thái lưu lịch sử.
3. Một dòng về con dấu của mốc (đã nhận / còn thiếu bao nhiêu điểm / còn câu chưa chấm / còn bước Hiểu câu mẫu + nút "Tôi đã hiểu" / lưu lỗi + "Lưu lại").
4. Điểm buổi /100 + `sessionRankTitle`, Câu đã chấm, Độ khớp nội dung, Thời gian luyện (phút : giây).
5. Cảnh báo micro khi `gateStatus === 'needs_retry'`.
6. Câu nên luyện lại (`sentencesToRetry`), "Lỗi trong buổi" (`errorTypeCounts`, nhãn như `SessionSummaryPanel`), nút `AiSessionReview`.
7. Liên kết "Xem chi tiết từng câu" (mở ghi chú Kết quả). Nút: "Luyện lại bài này", "Đổi sang vai (B)", "Xong" (đóng khung chat, về bản đồ).

**Thanh cuộn** (ngăn thông tin, trang ghi chú, hội thoại): ẩn khi không rê chuột; khi rê chuột là nét 4px bo tròn màu `line-strong` 45%, rê lên nét thì sang `kanto-ink`; không mũi tên, không rãnh. Firefox: `scrollbar-width: thin`. Mép dưới ngăn thông tin và trang ghi chú mờ dần 28px.

**Không làm trong bước này**: bảng "Tình huống demo", Đến mốc tiếp theo, lưu Flashcard, các mục ghi "đề xuất" trong brief.

## 9h. Diễn đàn (`/community`, `CommunityForumView`)

Prototype: `prototype/DienDan.dc.html` (bấm Play để thử lọc kênh, tìm, thích, mở bài, bình luận, trả lời, đăng bài, xoá, xem ảnh). Brief: `BRIEF-dien-dan.md`. Chỗ nào brief khác mục này thì **làm theo mục này** (màu, vị trí nút đã đổi sau góp ý).

**Trước khi làm**
- Diễn đàn là code của AkaiZed (cả `CommunityForumView` lẫn `CommunityController`). Phải trao đổi với bạn ấy trước khi sửa.
- Chỉ đổi giao diện và cách hiển thị. Không đổi API `/api/community`, DTO hay quyền phía server.
- Xoá bài hiện xoá hẳn khỏi database, trái quy tắc SoftDelete. Đây là việc của backend, báo AkaiZed, **không sửa trong bước này**.

**Xem các trạng thái trong prototype**: sửa object state trong `constructor` cuối file:
- `role: 'admin'`: màn admin.
- `dark: true`: chế độ tối.
- `mode: 'loading'` hoặc `mode: 'error'`: đang tải, lỗi máy chủ.
- `open: 2`: mở sẵn một bài.
- `cmp: {open: true, …}`: mở khung soạn bài.

Mở file ở bề rộng 390px để xem bản điện thoại. Ảnh "trang ghi chú" trong prototype chỉ thay cho ảnh thật; trong app dùng `<img>` với `object-fit: cover`.

**Màu**
- Theme `kham-pha` (nền giấy ấm, mực chàm, nút chính `--ai` #26497b như landing), **không** dùng `hoc-tap` như brief ghi.
- Chế độ tối: `hoc-tap-dem`, và trong khu Diễn đàn đặt lại `--ai: var(--sora); --on-ai: var(--on-sora)` để điểm nhấn là màu cát, không phải xanh.
- Đặt `--ai-soft: color-mix(in srgb, var(--ai) 12%, var(--paper-50))` và `--focus: var(--ai)` trong khu Diễn đàn.
- Tỉ lệ: giấy 60, mực 30, điểm nhấn 10. Chàm cho thao tác (Đăng bài, đã thích, bài mới). Son `--shu` chỉ cho "Đã ghim" và mục đang chọn ở thanh bên.
- 5 kênh lấy từ bộ màu khắc gỗ `WOODBLOCK` trong `views/explore/exploreTheme.ts`. Import từ đó, **không chép mã hex mới**:

| Kênh | Vùng trong WOODBLOCK | Icon (Material Symbols Rounded) |
|---|---|---|
| `QA_JAPANESE` Hỏi đáp Tiếng Nhật | hokkaido (chàm) | `quiz` |
| `SPEAKING_TIPS` Kinh nghiệm Luyện nói | chugoku (xanh thông) | `record_voice_over` |
| `STUDY_BUDDY` Tìm bạn cùng học | kanto (đỏ gạch) | `diversity_3` |
| `RESOURCES` Tài liệu & JLPT | chubu (vàng đất) | `menu_book` |
| `LOUNGE` Góc Trò chuyện | kansai (tím mận) | `local_cafe` |

  - Sáng: chữ và icon màu `ink`, nền ô icon `color-mix(fill 55%, --paper-50)`.
  - Tối: chữ màu `fill`, nền `color-mix(ink 55%, --paper-50)`.
  - Kênh luôn đi kèm icon và tên, không phân biệt chỉ bằng màu.
- Avatar chữ cái và ô icon loại tệp dùng cùng bộ màu này: PDF kanto, Word hokkaido, ảnh chugoku. Riêng avatar của mình dùng `--sora`, avatar admin dùng `--ai`.

**Bố cục 1440px**
```
| thanh bên 240 | 40 | cột kênh 264 | 32 | cột bài (còn lại) | 40 |      (khối giữa tối đa 1100px, căn giữa)
```
- Đầu trang: "Diễn đàn" 28/38 700 + "掲示板" chữ Mincho 17px màu `--sumi-muted`. Dòng mô tả: "Hỏi đáp, mẹo luyện nói và bạn cùng học." **Không** có nút nào ở đầu trang.
- **Cột kênh** (sticky top 24px), mỗi kênh một hàng cao tối thiểu 44px:
  - Nội dung hàng: ô icon 28px bo 8, tên 14px 600 (cắt bằng …), số bài bên phải.
  - Kênh đang chọn: nền `--paper-50`, viền 1px `--line` + `--shadow-sm`, ô icon tô đặc màu kênh.
  - Mô tả kênh chỉ hiện dưới tên của kênh đang chọn (12/17 `--sumi-muted`). Kênh khác hiện mô tả qua `title`. "Tất cả" không có mô tả.
  - Dưới danh sách là liên kết "Hỗ trợ kỹ thuật" (icon `support_agent` + chữ, 13px 600, `--sumi-muted`, cao 36px, bo tròn). Rê chuột thì nền `--paper-200`; `title="Báo lỗi ứng dụng hoặc thanh toán"`. Dẫn sang `/feedback`, chỉ học viên thấy.
- **Ô đăng nhanh**: một viên bo tròn cao 56px.
  - Thành phần: nền `--paper-50`, viền 1px `--line` + `--shadow-sm`, avatar 32px, câu gợi ý "Bạn muốn hỏi hay chia sẻ điều gì?", nút `Button primary sm` "Đăng bài" (icon `edit_square`) bo tròn nằm trong viên.
  - Bấm chỗ nào cũng mở khung soạn bài. Đây là nút đăng bài duy nhất trên máy tính.
- **Hàng công cụ**: bên phải là `SegmentedControl sm` "Nổi bật / Mới nhất" và `IconButton` kính lúp.
  - `SegmentedControl` (icon `local_fire_department` / `schedule`): bỏ nền xám, các lựa chọn bo tròn, lựa chọn đang bật nền `--paper-50` viền `--line`.
  - `IconButton` kính lúp: ghost, tròn 36px, `aria-label="Tìm bài hoặc tác giả"`.
  - Không có chữ "Sắp xếp" hay tên danh sách.
  - Bấm kính lúp: ô tìm bo tròn cao 40px mở ra bên trái (mờ dần + giãn từ phải, 180ms), con trỏ vào sẵn. Câu gợi ý "Tìm bài hoặc tác giả", `aria-label` đầy đủ.
  - Có nút × để đóng (xoá từ khoá). Esc cũng đóng. Còn từ khoá thì ô luôn mở.
  - Đang tìm: hiện dòng "n bài khớp với “…”" (thêm "trong kênh X" nếu đang lọc).
- **Bài mới khi tự làm mới 8 giây**:
  - Không chèn thẳng vào danh sách. Giữ các bài mới trong một biến chờ, hiện nút nổi `--ai` "Có n bài thảo luận mới" (icon `arrow_upward`), sticky ở đầu cột bài.
  - Bấm nút thì mới chèn bài mới vào danh sách.
  - Bình luận mới của bài đang mở thì cập nhật luôn.

**Thẻ bài** (`--paper-50`, viền 1px `--line`, `--radius-lg`, đệm 16/20/8, cách nhau 12px; rê chuột viền `--line-strong`; đang mở thêm `--shadow-md`)
1. Đầu thẻ:
   - Avatar 40px. Ẩn danh: nền `--paper-200`, viền trong `--line-strong`, icon `person`.
   - Tên 14px 700 + `JlptBadge sm`, hoặc `Badge ai` "Admin" (icon `shield_person`).
   - Bài của mình thêm chữ nhỏ "(bạn)", hoặc "(bạn, đăng ẩn danh)" khi `isOwnPost` và ẩn danh.
   - Dòng dưới: thời gian · nhãn kênh (icon 16px + tên, màu kênh, 600).
   - Bên phải: `IconButton more_horiz` "Tuỳ chọn bài", chỉ hiện khi có quyền. Menu gồm "Ghim lên đầu" / "Bỏ ghim" (admin) và "Xoá bài" (tác giả hoặc admin, màu `--danger`).
2. Nhãn: `Badge shu` "Đã ghim" (icon `push_pin`), `Badge success` "Đã giải đáp" (icon `check_circle`, chỉ kênh Hỏi đáp).
3. Tiêu đề 17/26 700 là một `<button>` có `aria-expanded`. Nội dung rút gọn 2 dòng màu `--sumi-muted`; khi mở hiện đủ, `white-space: pre-line`, màu `--sumi`.
4. Ảnh: ô xem trước 132×96 bo 12, khi mở 260×190 (điện thoại 100%, tỉ lệ 4:3). Rê chuột hiện icon `zoom_in`. Bấm thì mở xem ảnh.
5. Tệp: hàng viền `--line` nền `--paper-100`, ô icon theo loại 36px, tên (cắt …), "PDF · 412 KB", `IconButton download`.
6. Hàng thao tác (nút tròn cao 36px, điện thoại 44px):
   - Thích: icon `thumb_up` + số. Đã thích thì màu `--ai`, nền `--ai-soft`, icon đặc. `aria-pressed`, `aria-label` "Thích bài này. n lượt thích".
   - Số bình luận (icon `chat_bubble`), bấm để mở bài.
   - "Đánh dấu đã giải đáp" màu `--success`: chỉ kênh Hỏi đáp, tác giả hoặc admin. Khi đã đánh dấu thì nền `--success-soft`.
   - Bên phải: "Xem bài" / "Thu gọn" + `expand_more` / `expand_less`.
   - **Không hiện lượt xem.**
7. Thứ tự: bài ghim luôn đầu. Nổi bật = thích × 2 + bình luận × 3; Mới nhất theo ngày đăng. Bài vừa đăng đứng ngay sau bài ghim.

**Bình luận** (trong thẻ đang mở, ngăn bằng đường kẻ `--line`)
- Tiêu đề "Bình luận" + số trong viên `--paper-200`. Chưa có thì hiện hộp `--paper-100` "Hãy là người đầu tiên chia sẻ ý kiến."
- Mỗi bình luận:
  - Avatar 32px, tên 700 + nhãn cấp, thời gian 12px.
  - Nội dung 15/24 `pre-line`, đính kèm, nút chữ "Trả lời" (icon `reply`).
  - Trả lời một cấp: thụt 44px, đường kẻ trái 2px `--line`. Trả lời một câu trả lời thì vẫn gắn vào bình luận gốc.
- Ô viết (nền `--paper-100` bo 14):
  - Dòng "Đang trả lời **@tên**" + nút × khi đang trả lời.
  - Ô nhiều dòng (`jc-input--multi`). Câu gợi ý đổi theo người đang trả lời.
  - Hàng dưới: `IconButton attach_file`, `Switch` "Bình luận ẩn danh" (không có với admin; khi bật thì avatar đổi sang ẩn danh), nút `Button primary sm` "Gửi" (khoá khi rỗng, `loading` khi đang gửi).
  - Gửi lỗi: hộp `--danger-soft` "Chưa gửi được bình luận. Nội dung bạn viết vẫn còn ở đây." + nút "Gửi lại". Không xoá nội dung.

**Khung soạn bài** (`Modal lg`; điện thoại phủ toàn màn, nút ở đáy xếp dọc)
- "Chọn kênh": 5 thẻ dạng `role="radio"` (2 cột, điện thoại 1 cột), mỗi thẻ có ô icon, tên, mô tả. Thẻ đang chọn: viền 2px màu kênh, nền màu kênh nhạt, dấu `check_circle`. Mặc định là kênh đang lọc, còn không thì Hỏi đáp.
- Tiêu đề (bắt buộc, `maxlength=290`, bộ đếm "n/290 ký tự" bên phải, trên 260 thì màu `--warning`). Nội dung (bắt buộc), câu gợi ý "Chép nguyên câu tiếng Nhật, ghi tên bài học và chỗ bạn chưa hiểu."
- Đính kèm:
  - Ô viền đứt "Thêm ảnh hoặc tệp" + dòng "Ảnh, PDF, TXT, DOC, DOCX. Mỗi tệp tối đa 5MB, chọn được nhiều tệp."
  - Mỗi tệp một hàng: ảnh có hình thu nhỏ 48px, tệp khác có ô icon. Trạng thái "Đang tải lên" kèm thanh chạy, "Đã tải lên" kèm dấu xanh, hoặc lỗi "Tệp 7,8 MB, lớn hơn 5MB. Hãy chọn tệp nhỏ hơn." (hàng viền và nền `--danger`).
  - Mỗi hàng có nút × để bỏ. **Bỏ `alert()`.**
- `Switch` "Đăng ẩn danh" + mô tả "Mọi người sẽ thấy “Thành viên ẩn danh #…”, không thấy tên và ảnh đại diện của bạn." Admin không có.
- Lỗi đăng: `Alert danger` "Chưa đăng được bài" ở cuối, giữ nguyên nội dung.
- Chân: dòng lý do bên trái ("Cần có tiêu đề và nội dung để đăng.", "Đợi tệp tải lên xong rồi đăng.", "Tệp lỗi sẽ không được đính kèm."), "Huỷ", "Đăng bài" (khoá khi thiếu hoặc đang tải tệp).
- Đăng xong: đóng hộp, bài nằm ngay sau bài ghim, `Toast` "Đã đăng bài thảo luận".

**Trạng thái khác**
- Đang tải lần đầu: 3 thẻ `Skeleton`.
- Lỗi máy chủ:
  - Khung `EmptyState` viền đứt, icon `cloud_off`, "Chưa tải được Diễn đàn", nút "Thử lại".
  - **Bỏ dữ liệu mẫu lưu trong trình duyệt.**
- Kênh rỗng: icon `forum`, "Chưa có bài thảo luận nào ở mục này", nút "Đăng bài thảo luận".
- Tìm không ra:
  - Icon `search_off`, "Không tìm thấy bài nào khớp với “…”".
  - Câu gợi ý đổi theo đang lọc kênh hay không.
  - Nút "Tìm ở tất cả kênh" (khi đang lọc kênh) và "Xoá từ khoá".
- Xoá bài: `Modal sm` tone danger, "Xoá bài thảo luận?", "Bài “…” cùng n bình luận sẽ bị xoá. Bạn không khôi phục lại được." (không có bình luận thì bỏ vế đó). Nút "Huỷ" / "Xoá bài". **Tác giả cũng thấy nút Xoá** (dựa vào `isOwnPost`), không chỉ admin.
- Xem ảnh: phủ `--scrim`, thanh trên nền `--paper-50` (tên tệp, "Esc để đóng", nút đóng), ảnh giữa màn bo 12 `--shadow-lg`, chú thích "Ảnh i/n trong bài “…”". Esc đóng, focus quay lại ô ảnh vừa bấm.
- Toast cho: đã đăng, đã xoá, đã ghim / bỏ ghim, đã đánh dấu / bỏ đánh dấu giải đáp.

**Điện thoại (≤760px)**
- Ẩn thanh bên. Thanh trên cao 56px: nút menu, logo JCAP, `IconButton support_agent` (học viên), avatar.
- Kênh thành hàng chip cuộn ngang. Chip đang chọn tô đặc màu kênh, chữ `--paper-50`. Mô tả kênh đang chọn hiện thành một dòng dưới hàng công cụ (ẩn khi xem Tất cả).
- Ẩn ô đăng nhanh. Thay bằng nút nổi "Đăng bài" (`--ai`, cao 56px, bo 18, góc dưới phải), ẩn khi đang mở một bài.
- Bình luận trả lời thụt ít hơn (8px + 14px).

**Component** (dựng mới trong `jcap-web/src/components/community/`, dùng lại component trong `components/jcap/`)
- `ChannelRail`: dùng `Icon`.
- `QuickComposer`: dùng `Button`.
- `ForumToolbar`: dùng `SegmentedControl` và `IconButton`; ô tìm dùng lớp `jc-input`.
- `PostCard`: dùng `Badge`, `JlptBadge`, `IconButton`, `Button`.
- `AttachmentList`, `ImagePreviewGrid`.
- `CommentThread`, `CommentComposer`: dùng `Switch`, `Button`, `IconButton`.
- `PostComposerModal`: dùng `Modal`, `TextField`, `Switch`, `Alert`.
- `DeletePostDialog`: dùng `Modal`.
- `ImageLightbox`.
- `NewPostsPill`.
- Trạng thái dùng `EmptyState`, `Skeleton`, `Toast`.

**Không làm**: thích bình luận, chọn câu trả lời hay nhất, lượt xem, trang riêng `/community/:id`, sửa bài, sửa/xoá bình luận, báo cáo, phân trang (mục 8 của brief), số người online, bảng xếp hạng.

## 9i. Hỗ trợ & Góp ý (`/feedback`, `LearnerFeedbackView`; `/admin/feedback`, `AdminFeedbackView`)

Prototype: `prototype/HoTro.dc.html`. Bấm Play để thử chọn phiếu, gửi tin kèm tệp, báo sự cố mới, gửi góp ý. Brief: `BRIEF-ho-tro.md`. Chỗ nào brief khác mục này thì **làm theo mục này** (bản đã tối giản sau góp ý).

**Trước khi làm**
- Phần này do AkaiZed viết toàn bộ, cả giao diện lẫn backend. Phải trao đổi với bạn ấy trước khi sửa.
- Chỉ đổi giao diện. Không đổi API `/api/feedback` và `/api/admin/feedback`, không đổi DTO, controller, service hay model.
- API tải tệp đính kèm dùng chung với Diễn đàn. Đây là việc của backend (trao đổi riêng với AkaiZed), **không sửa trong bước này**.

**Xem các trạng thái trong prototype.** Sửa object state trong `constructor` cuối file:

| Muốn xem | Đặt trong state |
|---|---|
| Màn admin | `role: 'admin'` |
| Phần Góp ý | `tab: 'fb'` |
| Chế độ tối | `dark: true` |
| Đang tải, lỗi tải | `mode: 'loading'`, `mode: 'error'` |
| Mở một phiếu | `sel: 2` (`sel: null` là chưa chọn phiếu) |
| Lọc theo trạng thái | `filter: 'CLOSED'` |
| Khung báo sự cố | `nw: {open: true, …}` |
| Bản điện thoại, màn nội dung phiếu | mở file ở 390px, đặt `mview: 'thread'` |

Ảnh "trang giấy" trong prototype chỉ thay cho ảnh thật. Trong app dùng `<img>` với `object-fit: cover`.

**Màu**
- Học viên: theme `kham-pha`. Chế độ tối dùng `hoc-tap-dem`, đặt lại `--ai`, `--ai-soft`, `--focus` giống Diễn đàn (mục 9h).
- Admin: theme `quan-tri`. Trong khu trang, đặt `--ai: color-mix(in srgb, var(--ai) 70%, var(--sumi))` để nút chính ra màu chàm đậm, không phải xanh sáng. `--ai-soft` cũng pha từ màu đó (10% trên `--paper-50`). Khai báo trên một phần tử con của phần tử có `data-theme`, để không tự tham chiếu vòng.
- Trạng thái luôn có icon kèm chữ, không chỉ màu:

| Trạng thái | Màu | Icon | Chữ |
|---|---|---|---|
| `PENDING` | `--warning` | `hourglass_top` | "Chờ Admin phản hồi". Ở danh sách học viên ghi "Chờ tiếp nhận" (icon `schedule`) hoặc "Admin đã xem" (icon `visibility`) theo `adminSeenAt` |
| `IN_PROGRESS` | `--ai` | `forum` | "Đang trò chuyện" |
| `CLOSED` | `--sumi-muted` | `check_circle` | "Đã đóng" |

- Loại sự cố chỉ dùng icon màu trung tính, không tô màu riêng:

| Loại | Icon |
|---|---|
| `PAYMENT_CREDIT` | `toll` |
| `SYSTEM_BUG` | `bug_report` |
| `SCENARIO_BUG` | `edit_note` |
| `AI_ASSESSMENT` | `graphic_eq` |
| `SUGGESTION` | `lightbulb` (tab Góp ý) |

**Bố cục 1440px**
```
| thanh bên 240 | 40 | danh sách 320 | 24 | nội dung phiếu (còn lại) | 40 |   (khối giữa tối đa 1230px; trang cao đúng 100vh, hai cột tự cuộn)
```
- **Đầu trang:** một dòng duy nhất.
  - Bên trái: "Hỗ trợ & Góp ý" 26/36 700, kèm "窓口" chữ Mincho 16px màu `--sumi-muted`. Admin ghi "Quản trị hỗ trợ" và không có chữ Hán.
  - Ngay cạnh tiêu đề là nút gạt dạng viên (nền `--paper-200`, phần đang chọn nền `--paper-50` + `--shadow-sm`), gồm "Sự cố n" và "Góp ý n". Dùng `role="tablist"`.
  - Admin có thêm hai `IconButton` bên phải: `refresh` "Tải lại" và `groups` "Quản lý Diễn đàn".
  - **Không** có dòng mô tả.
- **Cột danh sách:**
  - Học viên: trên cùng là nút "Báo sự cố mới" cao 44px, viền đứt 1.5px `--line-strong`, bo 14, icon `add`. Rê chuột thì viền liền màu `--ai`, nền `--ai-soft`.
  - Admin: thay nút đó bằng ô tìm bo tròn cao 40px, câu gợi ý "Tìm mã phiếu hoặc tiêu đề".
  - Lọc là một hàng chữ: "Tất cả n · Chờ n · Đang xử lý n · Đã đóng n" (13px, `role="radio"`). Mục đang chọn đậm, màu `--sumi`, gạch chân 2px. Không viền, không nền.
  - **Dòng phiếu** (bo 14, đệm 12):
    - Trái: ô icon loại 32px nền `--paper-200`. Khi dòng đang chọn thì ô icon nền `--ai-soft`, màu `--ai`.
    - Phải: tiêu đề 14/20 600 (tối đa 2 dòng). Dưới tiêu đề một dòng: [mã phiếu (chỉ admin)] + trạng thái có icon và màu + thời gian cập nhật.
    - Dòng đang chọn: nền `--paper-50`, viền 1px `--line` + `--shadow-sm`.
    - Admin: phiếu chưa có `adminSeenAt` có chấm `--shu` 8px ở góc phải, tiêu đề đậm hơn.
    - `aria-label` của dòng đọc đủ: tiêu đề, loại, trạng thái, thời gian.
  - Xếp theo ngày cập nhật, mới nhất trước. Khi mở trang thì tự chọn phiếu đầu danh sách.
- **Khung nội dung phiếu** (nền `--paper-50`, bo `--radius-xl`, viền 1px `--line` + `--shadow-sm`):
  - **Đầu phiếu:**
    - Tiêu đề 18/26 700.
    - Dưới tiêu đề một dòng 13px `--sumi-muted`: mã phiếu (viền mảnh `--line-strong`, bo 6, đậm, số `tabular-nums`), icon và tên loại, "Tạo …".
    - Góc phải: viên trạng thái (nền `--paper-100`, icon + chữ màu trạng thái).
    - Admin có thêm nút "Đóng phiếu" (`Button secondary sm`, icon `task_alt`) hoặc "Mở lại" (`Button primary sm`, icon `lock_open`).
  - **Luồng tin** (nền `--paper-100`):
    - Mở phiếu là thấy tin mới nhất. Dùng `flex-direction: column-reverse` cho khung cuộn.
    - Tin của mình nằm bên phải, nền `--ai-soft`, bo 16/4/16/16, chỉ có thời gian.
    - Tin của bên kia nằm bên trái, nền `--paper-50` viền `--line`, bo 4/16/16/16, có avatar 32px và tên. Học viên thấy "Ban Quản trị Hỗ trợ" với avatar `--ai` icon `support_agent`. Admin thấy "Học viên #ANON-…" với avatar ẩn danh icon `person`.
    - Đính kèm: ảnh xem trước 200×146 (bấm để phóng to), tệp là một hàng gồm icon loại, tên, dung lượng và `IconButton open_in_new` (mở ở tab mới).
    - Tin chỉ có tệp thì nội dung là "(Đính kèm tệp/ảnh)".
    - Các mốc hiện thành dòng nhỏ ở giữa, có đường kẻ hai bên: "Admin đã xem phiếu" (`adminSeenAt`), "Phiếu đã đóng" (ngày đóng), "Phiếu được mở lại".
  - **Ô trả lời:**
    - Một khung bo 22, viền trong 1px `--line-strong` (focus thì 2px `--ai`). Bên trong: `IconButton sm attach_file`, ô nhập tự giãn từ 1 dòng (tối đa 160px), `Button primary sm` "Gửi" bo tròn.
    - Câu gợi ý: học viên "Bổ sung thông tin cho Admin…", admin "Trả lời #ANON-…".
    - Tệp đã chọn hiện phía trên khung: hàng có trạng thái đang tải (thanh chạy), đã tải, hoặc lỗi ngay tại tệp ("Định dạng .mp4 chưa được hỗ trợ.", "Tệp 6,4 MB, lớn hơn 5MB. Hãy chọn tệp nhỏ hơn."), mỗi hàng có nút bỏ. **Bỏ `alert()`.**
    - Học viên: dưới khung có một dòng 12px "Bạn đang ẩn danh. Admin chỉ thấy mã #ANON-…" (icon `shield_person`), lấy đúng mã của phiếu đang mở.
    - "Gửi" khoá khi chưa có chữ và chưa có tệp đã tải, hoặc khi còn tệp đang tải, hoặc khi đang gửi.
    - Gửi lỗi: hộp `--danger-soft` "Chưa gửi được. Nội dung và tệp bạn chọn vẫn còn ở đây." + "Gửi lại".
  - **Phiếu đã đóng:** thay ô trả lời bằng một dòng gồm icon `task_alt` màu `--success` và chữ "Sự cố này đã được xử lý xong và đóng lại.", kèm nút "Báo sự cố mới". Admin thấy "Phiếu đã đóng. Mở lại để trả lời tiếp." + "Mở lại phiếu".
  - Admin mở một phiếu chưa xem thì gọi API đánh dấu đã xem. Học viên trả lời không đổi trạng thái. Admin trả lời phiếu `PENDING` thì phiếu sang `IN_PROGRESS`, đúng như server đang làm.
- **Tự tải lại mỗi 10 giây:** tin mới không làm mất chữ đang gõ.
  - Đang ở cuối luồng tin: thêm tin mới vào cuối.
  - Đã cuộn lên trên: hiện nút nổi `--ai` "Admin vừa trả lời" (icon `arrow_downward`) phía trên ô trả lời. Bấm thì cuộn xuống.
  - Không nhảy phiếu đang chọn.

**Khung "Báo sự cố mới"** (`Modal lg`; điện thoại phủ toàn màn, nút ở đáy xếp dọc)
- Loại sự cố: 4 thẻ `role="radio"` xếp 2 cột (điện thoại 1 cột), mỗi thẻ có ô icon, tên và dòng "Dùng cho" của brief. Mặc định "Gói học & Credit". Thẻ đang chọn có viền `--ai`, nền `--ai-soft`.
- Ngay dưới các thẻ có một dòng 13px: "Hỏi về ngữ pháp, từ vựng? **Hỏi tại Diễn đàn**". Đây là lối sang `/community`, thay cho nút ở đầu trang.
- Tiêu đề (bắt buộc, `maxlength=300`, bộ đếm "n/300 ký tự", trên 270 thì màu `--warning`). Mô tả chi tiết (bắt buộc), câu gợi ý "Điều gì đã xảy ra? Nếu có, ghi mã giao dịch hoặc tên bài học bị lỗi."
- Đính kèm:
  - Ô viền đứt "Thêm ảnh hoặc tệp", kèm dòng nhỏ "Ảnh, PDF, TXT, LOG, JSON, ZIP, DOC. Mỗi tệp tối đa 5MB."
  - Danh sách tệp như ở ô trả lời. Kiểm tra định dạng và dung lượng ngay khi chọn, trước khi tải lên.
- Một dòng ẩn danh 12px: "Ẩn danh: Admin chỉ thấy mã phiếu (dạng #ANON-1234), không thấy tên hay email của bạn."
- Lỗi gửi: `Alert danger` "Chưa gửi được yêu cầu", giữ nguyên nội dung.
- Chân hộp thoại:
  - Bên trái là dòng lý do: "Cần có tiêu đề và mô tả để gửi.", "Đợi tệp tải lên xong rồi gửi.", hoặc "Tệp lỗi sẽ không được gửi kèm."
  - Hai nút "Huỷ" và "Gửi yêu cầu".
- Gửi xong:
  - Đóng hộp thoại. Phiếu mới đứng đầu danh sách và được chọn, bộ lọc về "Tất cả".
  - Hiện `Toast` "Đã gửi phiếu #ANON-…. Admin sẽ trả lời trong phiếu này."

**Phần Góp ý**
- Học viên, hai cột:
  - **Trái:** thẻ "Gửi góp ý", gồm:
    - Dòng "Đội ngũ đọc mọi góp ý, nhưng không trả lời riêng."
    - "Chủ đề góp ý" (bắt buộc, 300 ký tự, có bộ đếm) và "Chi tiết đề xuất" (bắt buộc). Không có đính kèm.
    - Hàng cuối: chữ nhỏ "Ẩn danh" (icon `shield_person`) và nút "Gửi góp ý". Gửi xong thì xoá ô, hiện `Toast` "Góp ý đã được ghi nhận. Cảm ơn bạn!"
  - **Phải:** "Góp ý đã gửi n". Mỗi mục có chủ đề 700, 2 dòng đầu nội dung, thời gian và dấu "Đã ghi nhận" (icon `check_circle`, màu `--success`). Các mục ngăn bằng đường kẻ, không bọc thẻ.
  - Chưa gửi góp ý nào: "Chưa gửi góp ý nào. Góp ý đầu tiên của bạn sẽ hiện ở đây."
- Admin:
  - Lưới thẻ (`auto-fill`, tối thiểu 300px). Mỗi thẻ có mã ẩn danh, thời gian, chủ đề, toàn bộ nội dung (`pre-line`).
  - Chỉ đọc.

**Trạng thái khác**
- **Đang tải:** 4 dòng `jc-skel` ở danh sách, khung chờ ở cột phải. Không hiện dữ liệu cũ lẫn vào.
- **Lỗi tải:** `EmptyState` icon `cloud_off`, "Chưa tải được dữ liệu hỗ trợ", nút "Thử lại".
- **Học viên chưa có phiếu nào:** `EmptyState` icon `support_agent`, "Bạn chưa có phiếu hỗ trợ nào".
  - Câu giải thích trang dùng để làm gì, nhắc luôn chuyện ẩn danh.
  - Hai nút: "Báo sự cố mới" và "Hỏi bài tại Diễn đàn".
- **Lọc không ra:** trong cột danh sách ghi "Không có phiếu nào ở trạng thái này." (admin tìm thì "… khớp với “…”"), kèm nút "Xem tất cả phiếu".
- **Chưa chọn phiếu:** cột phải ghi "Chọn một phiếu để xem trao đổi".
- **Xem ảnh lớn:** giống Diễn đàn. Esc đóng, trả focus về ảnh vừa bấm.
- Không hiện tên, email, ảnh đại diện hay mã tài khoản của học viên ở bất kỳ đâu trên màn admin.

**Điện thoại (≤760px)**
- Thanh trên cao 56px (menu, logo, avatar). Đầu trang gồm tiêu đề và nút gạt, xuống dòng nếu cần. Hàng lọc cuộn ngang.
- Danh sách và nội dung phiếu là hai màn. Bấm một phiếu thì chuyển sang màn nội dung, đầu màn có `IconButton arrow_back` "Quay lại danh sách phiếu". Viên trạng thái xuống dòng dưới tiêu đề.
- Phần Góp ý xếp một cột: khung gửi trước, danh sách sau.

**Component** (`jcap-web/src/components/support/`; dùng lại `components/jcap/`)
- `SupportHeader`: dùng `Icon`, `IconButton`.
- `TicketList` và `TicketRow`: trạng thái là `TicketStatus`, một component nhỏ dùng chung cho dòng phiếu và đầu phiếu.
- `TicketThread`: gồm `MessageBubble` và `ThreadEvent`.
- `TicketReplyBox`: dùng `IconButton`, `Button`, `AttachmentPicker`.
- `AttachmentPicker`: kiểm tra định dạng và dung lượng, giữ trạng thái từng tệp, dùng chung với khung báo sự cố. Có thể dùng chung với Diễn đàn.
- `NewTicketModal`: dùng `Modal`, `TextField`, `Alert`.
- `FeedbackForm`, `FeedbackList`, `AdminFeedbackGrid`.
- `ImageLightbox`: lấy từ Diễn đàn nếu đã làm.
- Trạng thái dùng `EmptyState`, `Toast`, `jc-skel`.

**Không làm** (mục 10 của brief):
- Chấm đỏ hoặc số tin chưa đọc, thông báo email hoặc thông báo đẩy.
- Học viên tự đóng, sửa hay xoá phiếu.
- Gắn phiếu với giao dịch, buổi luyện hay bài học.
- Ưu tiên, người phụ trách, thời gian phản hồi dự kiến.
- Đánh giá hài lòng.
- Trạng thái cho góp ý.
- Tìm kiếm ở màn học viên, phân trang.

## 9j. Thư viện Shadowing: danh sách + kịch bản xem trước (`/shadowing`, `LearnerShadowingListView`)

Prototype: `prototype/ThuVienShadowing.dc.html`. Bấm Play để thử chọn mục, chọn bài, gạt vai, bật tắt furigana và nghĩa, tìm kiếm. Mục này **thay phần Shadowing của mục 7**. Phần Hội thoại AI ở mục 7 giữ nguyên.

**Nguyên tắc**
- Không đổi API, service hay cách lưu tiến độ. Dữ liệu lấy từ:
  - `shadowingService.getCatalog` (danh sách bài, lọc `keyword` và `jlptLevel` như hiện tại).
  - `shadowingService.getDetail` (kịch bản của bài đang chọn).
  - `shadowingStorageService`: `getProgress`, `getAllProgress`, `getLatestInProgress`, `isBookmarked`, `toggleBookmark`.
  - `shadowingService.getHistory`, ghép với lịch sử local như hiện tại, để lấy điểm cao nhất và số buổi.
- Đường dẫn vào phòng luyện giữ nguyên: `/shadowing/practice/:id?role=A|B`, thêm `&resume=true` khi tiếp tục và `&restart=true` khi luyện lại.
- Trang này **không dùng `RoleSelectionModal` nữa**. Vai được chọn ngay trong cột xem trước.
- Bỏ cột phải "Buổi luyện gần đây" và thẻ mẹo tai nghe. Mẹo nên chuyển vào bước kiểm tra micro của phòng luyện, làm ở một bước khác.
- Màu: theme `kham-pha` (tối `hoc-tap-dem`, đặt lại `--ai` như mục 9h). Điểm tốt nhất có icon và màu theo ngưỡng của `ScoreRing` (từ 80 `check_circle` `--score-good`, từ 50 `change_history` `--score-mid`, dưới 50 `cancel` `--score-low`).

**Bố cục 1440px:** trang cao đúng 100vh, ba cột tự cuộn riêng.
```
| tiêu đề "Shadowing シャドーイング"                         Lịch sử luyện · 104 buổi |
| dải Đang học dở (tên bài · câu đang dừng · Tiếp tục câu N), vạch tiến độ ở mép dưới |
| cột mục 232 | 20 | cột bài (còn lại) | 20 | cột xem trước 400–460                 |
```
- **Đầu trang:**
  - Bên trái: "Shadowing" 26/36 700, kèm "シャドーイング" chữ Mincho 15px `--sumi-muted`.
  - Bên phải: liên kết nhẹ "Lịch sử luyện · n buổi" (icon `history`), dẫn tới `/roleplay/results?tab=shadowing`. Chưa có buổi nào thì bỏ phần số.
  - Admin vẫn có nút "Quản lý Shadowing" như hiện tại.
- **Dải Đang học dở** (chỉ hiện khi có `getLatestInProgress`):
  - Thẻ `--paper-50` bo `--radius-xl`, gồm ba phần:
    - Trái: nhãn "Đang học dở · N5 · Vai B" (màu `--ai`, icon `pending`) và tên bài 17px 700.
    - Giữa: sau một đường kẻ dọc, dòng "Bạn dừng ở câu 2/8" và câu `currentSentenceText` 17px font JP.
    - Phải: `Button primary` bo tròn "Tiếp tục câu N".
  - Mép dưới thẻ là vạch 3px `--ai`, dài theo `completedSentenceCount / totalSentenceCount`.
- **Cột mục:**
  - **Học tiếp** (ô icon `play_circle`, nền `--ai-soft`; khi chọn thì tô `--ai`), dòng phụ "n bài đang dở".
  - Nhãn "Chủ đề", rồi mỗi `scenarioTitle` một hàng: vòng tiến độ 40px (số "x/y" bài xong ở giữa, cung `--success`; chưa xong bài nào thì không vẽ cung), tên, dòng phụ "N5, N4 · 1 đang học".
  - Một đường kẻ, rồi **Đã lưu** (ô icon `bookmark`) với dòng phụ "n bài".
  - Mục đang chọn: nền `--paper-50`, viền 1px `--line` + `--shadow-sm`.
  - Mở trang thì chọn sẵn Học tiếp, hoặc chủ đề đầu tiên nếu chưa có bài đang dở.
- **Cột bài** (thẻ `--paper-50` bo `--radius-xl`):
  - Đầu cột: tên mục 18px 700, nút chọn cấp "Mọi cấp ▾" (thả xuống Mọi cấp / N5 / N4 / N3) và `IconButton` kính lúp tròn.
  - Bấm kính lúp: ô tìm bo tròn cao 36px thay chỗ tên mục, câu gợi ý "Tìm bài trong mọi chủ đề", có nút × (Esc cũng đóng). Đang tìm thì tiêu đề cột là "Kết quả cho “…”", dòng phụ "n bài trong mọi chủ đề". Ẩn nút × mặc định của `type="search"`.
  - Dưới đầu cột là một dòng phụ 12px, ví dụ "5 bài · 2 đã xong · 1 đang học".
  - **Mỗi bài là một `button` một dòng** (`role="option"` trong `role="listbox"`), cao tối thiểu 60px, gồm:
    - Vòng trạng thái 28px: rỗng là chưa học; cung `--ai` theo `completedSentenceCount/totalSentences` là đang học; tô `--success` có dấu tích là đã xong.
    - Tên 15px 600 (cắt …).
    - Dòng phụ: "[chủ đề ·] N5 · 6 câu". Bài đang học ghi "Vai B · câu 2/8" màu `--ai`. Tên chủ đề chỉ hiện ở Học tiếp, Đã lưu và khi tìm.
    - Điểm tốt nhất, icon bookmark nhỏ nếu đã lưu, chevron.
  - Bài đang chọn có nền `--ai-soft`. **Không có nút nào trong dòng**: bấm dòng là chọn bài.
- **Cột xem trước** (thẻ `--paper-50` + `--shadow-md`):
  1. **Đầu cột:**
     - Tên chủ đề 12px, tên bài 20px 700.
     - Dòng gồm JlptBadge, "8 câu · khoảng 4 phút" (ước tính như hiện tại, `max(1, round(n × 0.45))`) và điểm tốt nhất.
     - `IconButton bookmark` để lưu hoặc bỏ lưu.
  2. **Vai của bạn:**
     - Nút gạt 2 lựa chọn (`role="radiogroup"`, nền `--paper-200`; lựa chọn đang bật nền `--paper-50` + `--shadow-sm`). Mỗi lựa chọn có chữ cái vai trong vòng tròn (tô `--ai` khi bật) và `speakerRoleA_Name` / `speakerRoleB_Name`.
     - Dưới nút gạt: "Bạn nói x/y câu. Vai còn lại do giọng mẫu đọc." (đếm `sentences` theo `speakerRole`).
     - Mặc định: bài đang học là vai đang luyện, bài khác là A.
     - Bài đang dở mà gạt sang vai kia: dòng này đổi màu `--warning` thành "Bạn đang luyện dở vai B. Đổi sang vai A sẽ bắt đầu lại từ câu 1."
  3. **Kịch bản:**
     - Thanh nhỏ "Kịch bản" với hai nút bật tắt Furigana và Nghĩa (viên nhỏ, bật thì nền `--sumi`).
     - Mỗi câu (`sentences` theo `orderIndex`) có: chữ cái vai, câu Nhật 17px dùng `JpText` có furigana, nghĩa 13px `--sumi-muted`, `IconButton volume_up` phát `nativeAudioUrl`.
     - Câu của vai bạn: nền `--paper-100`, chữ cái vai tô `--ai`. Câu của vai kia: chữ Nhật `--sumi-muted`.
     - Bài đang học (chưa đổi vai): câu `currentSentenceIndex` có nền `--ai-soft`, viền 1.5px `--ai` và nhãn "Bạn dừng ở câu này". Câu của bạn có chỉ số nhỏ hơn mang dấu tích `--success`.
     - Khi đang tải `getDetail`: 3 khung chờ `jc-skel`. Nên lưu tạm chi tiết các bài đã mở để chuyển qua lại không phải tải lại.
  4. **Chân cột** (dính đáy): một `Button primary` rộng hết cột, bo tròn, cao 48px.

| Trạng thái | Nút chính | Liên kết phụ bên dưới |
|---|---|---|
| Chưa học | "Bắt đầu với vai X" → `?role=X` | (không có) |
| Đang học, cùng vai | "Tiếp tục câu N" → `?role=X&resume=true` | "Luyện lại từ câu 1" → `&restart=true` |
| Đang học, đã gạt sang vai khác | "Luyện lại với vai Y" → `?role=Y&restart=true` | "Giữ vai X và tiếp tục câu N" (trả nút gạt về vai cũ) |
| Đã xong | "Luyện lại với vai X" → `?role=X&restart=true` | (không có) |

- **Chưa chọn bài:** cột xem trước hiện icon `record_voice_over` và câu "Chọn một bài để xem kịch bản".
- **Trạng thái khác:** giữ như hiện tại (đang tải, lỗi kèm "Thử lại"). Mục rỗng hiện chữ ngay trong cột bài: "Chưa lưu bài nào…", "Không có bài đang dở…", "Không có bài nào khớp…".

**Điện thoại (≤760px)**
- Cột mục thành hàng chip cuộn ngang. Chip đang chọn nền `--sumi`. Vòng tiến độ thu còn 30px, bỏ dòng phụ.
- Cột bài chiếm hết bề ngang. Bấm một bài thì cột xem trước phủ toàn màn, có `IconButton arrow_back` "Quay lại danh sách", nút chính dính đáy.
- Dải Đang học dở dính ở đáy màn danh sách: tên bài, nhãn và nút tròn 44px chỉ có icon play.

**Component** (`jcap-web/src/components/shadowing/`)
- `ShadowingContinueStrip`.
- `ShadowingSectionNav`: cột mục và hàng chip ở bản điện thoại.
- `ShadowingLessonList` + `ShadowingLessonRow`, dùng `JlptBadge`.
- `ShadowingLessonPreview`: gồm `RoleSwitch`, `ScriptLine` dùng `JpText` và `IconButton`, và `PreviewFooter` dùng `Button`.
- `LevelMenu`, `ExpandingSearch`.
- `RoleSelectionModal` vẫn giữ trong code nếu nơi khác còn dùng.

**Không làm:**
- Thêm trường dữ liệu hay API mới.
- Đổi cách tính điểm cao nhất.
- Thay ước tính thời gian bằng tổng `audioDurationMs` (có thể làm sau).

## 9k. Bản đồ tỉnh và ngăn tỉnh 2 tầng (`JapanMap.tsx`, `JapanMapView.tsx` › `PrefecturePanel`)

Prototype: `prototype/BanDoTinh.dc.html` (bấm Play, bấm ghim hoặc dòng mốc để vào tầng 2, rê chuột lên dòng hoặc ghim, bật ふ, mở ⓘ). Các trạng thái khó tự bấm ra có file riêng: `BanDoTinh-NhomGhim.dc.html` (nhóm ghim), `BanDoTinh-DuDau.dc.html` (đủ 9 dấu), `BanDoTinh-DangTai.dc.html` (đang tải), `BanDoTinh-Loi.dc.html` (lỗi). Trên canvas UI_JCAP là 15 bảng "Bản đồ tỉnh + ngăn".

Mục này **thay** phần "Vào tỉnh / Panel tỉnh" ở mục 3 và thay câu "ngăn thông tin giữ nguyên" ở mục 9g. Khung chat Shadowing tại mốc (9g) giữ nguyên, chỉ mở từ tầng 2 mới.

**Vì sao làm lại (để Claude Code hiểu mục tiêu):** hiện một mốc xuất hiện ở 4 chỗ (dòng trong danh sách, `SpotFocusCard`, popover `SpotCard` trên bản đồ, modal `SpotLesson`). Danh sách đổi thứ tự khi chọn mốc, nhãn "4/4" khó hiểu, và nút "Tôi đã hiểu" chỉ có trong modal. Bản mới gom lại: **một danh sách cố định 1–9, bấm vào là xem đủ nội dung ngay trong ngăn, nút chính luôn ở cùng một chỗ.**

**Nguyên tắc**
- Không đổi API, service, store hay điều kiện cấp dấu. Dữ liệu: `useExploreJourney`, `usePrefectureData` (spots + lesson + progress), `stampOf`/`isStamped`, `prefectureRoute`, `nextSpotIndex` (**giữ luật cũ**: mốc đầu tiên chưa có con dấu), `resumeOf(dialogueId)`, `exploreService.markUnderstood` + `applySync`, `openPractice` (9g), điều hướng Hội thoại AI như `RoleplayStep` hiện có (`/scenarios/:id?return=…`).
- **Giữ nguyên trên bản đồ:** nền đất, bóng in lệch, viền mực, ranh giới thành phố/quận (`districtD`, `cityDistrictD`), `ZoneCircles`, tỉnh lân cận, tên thành phố, nền sóng, cách camera bay, khoá zoom khi xem tỉnh, nhóm ghim và xoè ghim (logic).
- Chỉ dùng token `kham-pha` và màu trong `exploreTheme.ts`. Không emoji, không màu cứng mới.
- Câu chữ: câu ngắn, không viết HOA toàn bộ.

### A. Bản đồ tỉnh

**Ghim mốc = ô số kiểu biển số ga** (thay `PinFrame` + pictogram + dấu tích + huy hiệu số)
- Ô 34×34px, bo 10px, số 14px 700 `tabular-nums`. Vùng bấm vẫn 44px (`PIN_HIT_RADIUS_PX`).
- 5 trạng thái, dùng chung cho ghim, dòng trong ngăn, chú giải:

| Trạng thái | Nền | Viền | Chữ |
|---|---|---|---|
| Chưa học (`none`) | `--card` | trong 2.5px `kanto-ink` 45% | `kanto-ink` |
| Đã hiểu (`understood`) | `--ai-soft` | trong 2.5px `--ai` | `--ai` |
| Có con dấu (`stamp`) | `--ai` | không | `--on-ai` |
| Dấu son (`red`) | `--shu` | không | trắng |
| Tiếp theo (`nextSpotIndex`) | `--card` | trong 2.5px `--shu` + quầng 4px `--shu` 18% | `--shu` |

- Rê chuột: phóng 1.08. Mốc đang mở (`activeSpot`): phóng 1.22, vòng 3px `--card` + 5px `--sumi`. Focus bàn phím: outline 2px `--ai` cách 3px.
- Bỏ: dấu tích góc ghim, chip "Tiếp theo" nổi, vòng nhấp nháy `jm-next-ring`, `jm-ripple`, nhãn tên dưới mọi ghim.
- Tỉnh chỉ có 0–1 mốc (không có lộ trình): ô hiện pictogram (tô màu như cũ) thay cho số.

**Thẻ tên** (thay nhãn "tên Nhật / tên Việt" dưới mọi ghim)
- Chỉ hiện ở: mốc tiếp theo, mốc đang mở, ghim đang rê chuột hoặc focus, và mốc có dòng đang được rê chuột trong ngăn.
- Thẻ: bo 14px, đệm 6/14/6/6, nền `--card`, viền 1px `--line` + bóng. Bên trái ô 32px bo 9px nền `kanto` 55% pha `card`, pictogram tô `kanto-ink`. Bên phải 2–4 dòng:
  1. "Tiếp theo" (chỉ mốc tiếp theo): 11px 700 `--shu`.
  2. Tên ngắn tiếng Việt (phần sau " · ", vd. "Khu nhận hành lý"): 13.5px 700.
  3. `nameKana` 9.5px (chỉ khi bật ふ).
  4. `nameJp` 11.5px `--sumi-muted`.
- Mốc tiếp theo: viền trong 1.5px `--shu`, ô icon nền `--shu` 12%. Mốc đang mở: nền `--sumi`, chữ `--paper-50`.
- Đặt thẻ sang trái, phải hoặc dưới ghim, không che ghim khác và không ra ngoài khung. Dùng lại `layoutLabels` để chọn phía.
- Hiện và ẩn: mờ dần + trượt 4px, 150ms. `prefers-reduced-motion`: chỉ mờ dần.

**Tên khu vực** (mới)
- Các mốc liền nhau trên lộ trình có cùng tiền tố trước " · " trong `nameVi` (ít nhất 2 mốc) gom thành một khu vực. Ví dụ "Sân bay Narita" gồm mốc 1–4, "Ga sân bay Narita" gồm mốc 5–6.
- Ghi một lần trên bản đồ, cạnh cụm mốc, ở chỗ trống (tránh ghim, thẻ, tên thành phố).
- Chip cao 24px, bo 7px, nền `--card` 82%, viền 1px `kanto-ink` 18%, chữ nghiêng 12.5px 600 `kanto-ink`, kèm số "2/4" (số mốc có dấu / tổng).
- Tên khu vực **không** phải dữ liệu mới, chỉ tách từ `nameVi`.

**Lộ trình** (`RouteLayer`, giữ đường cong): nét chính màu `T.card` 3px, độ mờ .9. Đoạn mà cả hai đầu đã có dấu: `--ai` 3px, độ mờ .75 (thay cho màu son). Bỏ nét chấm mực.

**Nhóm ghim** (khi các mốc gần nhau dưới `CLUSTER_PX`; logic giữ nguyên)
- Ô 46×38px bo 11px nền `--sumi`, chữ `--paper-50` 13.5px 700. Ghi dải số "1–3" nếu liền nhau, không thì ghi số lượng.
- Phía sau có 2 lớp giấy `--card`, viền 1.5px `--sumi`, lệch (5,−5) và (10,−10).
- Nếu nhóm chứa mốc tiếp theo: chấm `--shu` 12px ở góc trên trái.
- Rê chuột hoặc focus: thẻ danh sách 250px bên phải nhóm. Dòng đầu "3 mốc ở đây · bấm để phóng to". Mỗi mốc một dòng gồm ô số 22px, tên ngắn và "Tiếp theo" nếu có.
- Bấm: `openCluster` như cũ.

**Cụm nút góc dưới** (bên trái ngăn tỉnh, cách 20px)
- Một cột trong viên thuốc nền `--card`: ふ (`aria-pressed`, bật thì nền `--sumi`) · ⓘ chú giải · tìm tỉnh · đường kẻ · về khung tỉnh.
- Khi đang xem tỉnh, **ẩn hẳn** nút + và − (zoom đang bị khoá).

**Chú giải khi đang xem tỉnh:** 5 ô trạng thái như bảng trên · đường lộ trình (đoạn chàm là đã đi qua) · vùng quanh mốc (pha son khi có dấu) · tên khu vực.

**Bỏ** thanh `jm-backbar` ("← Toàn quốc" + đường dẫn). Đường về nằm ở đầu ngăn (xem B). Esc và bấm ra biển vẫn lùi một cấp như cũ.

**Liên kết bản đồ và ngăn:** rê chuột lên một dòng trong ngăn thì ghim đó phóng 1.12 và hiện thẻ tên. Rê lên ghim thì dòng tương ứng nền `--paper-200`.

### B. Ngăn tỉnh – tầng 1: Tổng quan (thay `PrefecturePanel` hiện tại)

Vị trí giữ như cũ: phải 16px, trên/dưới 16px, rộng `PANEL_WIDTH_PX` (400), bo 18px, nền `--card`. Nội dung cuộn, chân ngăn dính đáy.

1. **Đầu ngăn:** đường dẫn 13px "Nhật Bản / Kanto 関東". "Nhật Bản" là nút về toàn quốc, "Kanto 関東" màu `kanto-ink`. Bên phải là `IconButton close`.
2. **Tên tỉnh:**
   - 千葉 chữ Mincho 44/52px 700. Dưới là "Chiba" 15px 600 `--sumi-muted` + `IconButton volume_up` (nghe tên).
   - Bên phải: nút tròn 32px (icon `menu_book`) cạnh con dấu tỉnh 46px.
   - Con dấu tỉnh:
     - Chưa đủ dấu: màu `kanto-ink`, độ mờ .28.
     - Có con dấu tỉnh: màu `--ai`, rõ hẳn, xoay −6°.
     - Có dấu son tỉnh: màu `--shu`.
3. **Từ của tỉnh** (thay `ProvinceWordCard` lớn):
   - Nút 32px có `aria-describedby`. Rê chuột, focus hoặc chạm thì hiện khung nổi 248px bên dưới.
   - Trong khung: "Từ của tỉnh" + nút nghe, 落花生 kèm furigana (Mincho 30px), "đậu phộng", câu ghi chú 12.5px.
   - Có khoảng đệm 8px giữa nút và khung để rê chuột xuống không bị tắt.
4. **Tiến độ:**
   - Vạch 9 đoạn, mỗi đoạn cao 6px, cách 3px, bo 3px. Màu: chưa học `--paper-300`, đã hiểu `--ai` 40% pha `card`, có dấu `--ai`, dấu son `--shu`.
   - Dưới vạch: "**2/9** con dấu", bên phải "Dấu son 0/2" màu `--shu`.
5. **Lộ trình:** danh sách cố định theo thứ tự lộ trình, **không đổi chỗ** khi chọn mốc.
   - Một đường ray 3px `--paper-300` chạy dọc qua tâm các ô số.
   - Tên khu vực là dòng nhóm 12px 600 `--sumi-muted`, số "2/4" bên phải.
   - Mỗi mốc một `button` cao 44px, bo 12px, gồm:
     - Ô số 26px bo 8px (5 trạng thái như bản đồ).
     - Tên: tên ngắn nếu thuộc khu vực, không thì `nameVi` đầy đủ. 14.5px 500, mốc tiếp theo 700.
     - Chữ phụ bên phải, chỉ khi cần:

| Điều kiện | Chữ | Màu |
|---|---|---|
| Là mốc tiếp theo | Tiếp theo | `--shu` 700 |
| Chưa có dấu và `resumeOf` có phiên dở | Câu x/y | `--ai` 600 |
| Đã hiểu, có bài Shadowing | Còn Shadowing | `--sumi-muted` |
| Chưa có dấu, mốc không có bài Shadowing | Chưa có Shadowing | `--sumi-muted` |

   - Dòng tiếp theo: nền `--paper-50` + viền 1px `--line`. Rê chuột: `--paper-200`.
   - `aria-label` đọc đủ: "Mốc 2: Sân bay Narita · Khu nhận hành lý, chưa học, Tiếp theo".
6. **Chân ngăn:**
   - `Button primary` rộng hết, cao 48px, bo tròn: "Học tiếp: {tên ngắn}" (icon `play_arrow`), mở tầng 2 của mốc tiếp theo.
   - Dưới nút một dòng 12px: "Mốc 2 · Hiểu câu mẫu · khoảng 5 phút". Khi đang Shadowing dở: "Mốc 7 · Shadowing, câu 2/8 · khoảng 5 phút".
   - Đủ dấu: "Đủ 9 con dấu của Chiba" (có đủ dấu son thì "Đủ 9 con dấu và 2 dấu son") + `Button secondary` "Xem sổ con dấu" (`/stamps`).
7. **Trạng thái:**
   - Đang tải: đầu ngăn hiện ngay, phần dưới là khung chờ `jc-skel` (vạch, 7 dòng, nút). Bản đồ chưa vẽ ghim, lộ trình, tên khu vực.
   - Lỗi: khung `--paper-50` với icon `cloud_off`, "Chưa tải được các mốc của Chiba." / "Kiểm tra mạng rồi thử lại." và `Button secondary` "Thử lại".
   - Tỉnh không có mốc: một câu "Chiba chưa có mốc học nào."

### C. Ngăn tỉnh – tầng 2: Chi tiết mốc (thay `SpotFocusCard`, popover `SpotCard`, modal `SpotLesson`)

Bấm dòng, bấm ghim hoặc nút "Học tiếp" thì ngăn chuyển sang tầng 2 của mốc đó, vẫn trong cùng ngăn. Không còn popover trên bản đồ, không còn modal. URL giữ `?tinh=…&dd=…`. `&hoc=1` cũ: mở tầng 2 với bước Hiểu mở sẵn. Esc: tầng 2 → tầng 1 → toàn quốc.

1. **Thanh trên:** nút "← Chiba" (cao 36px, bo tròn, về tầng 1). Bên phải `IconButton chevron_left` · "2/9" · `IconButton chevron_right` để sang mốc trước hoặc sau. `aria-label` có tên mốc đích.
2. **Đầu mốc:**
   - Tên khu vực 12.5px 600 `kanto-ink`, nếu có.
   - Ô số 30px + tên ngắn 22/30px 700.
   - `nameJp` 13.5px `--sumi-muted`, có `title` là `nameKana`.
   - `JlptBadge sm` + "khoảng {estimatedMinutes} phút".
3. **Câu mẫu, luôn hiện** (người học thấy nội dung ngay, không phải mở thêm):
   - Thẻ `--paper-50` bo 14px viền 1px `--line`: câu Nhật 20/38px bằng `JpText` có furigana + `IconButton volume_up` (`speakJa`).
   - Dưới thẻ là `meaning` 14.5px 600. Không có `meaning` thì bỏ dòng.
   - Sau đó một đường kẻ.
4. **Các bước:** danh sách dọc, các nút nối bằng một đường 2px `--line`. Mỗi lần mở một bước. Mặc định mở bước hiện tại.
   - Bước hiện tại: chưa hiểu → Hiểu. Đã hiểu mà chưa có dấu và có bài Shadowing → Shadowing. Có dấu, có roleplay mà chưa có dấu son → Hội thoại AI.
   - Nút tròn 28px:
     - Xong: nền `--ai` + dấu `check`. Riêng bước Hội thoại AI xong thì nền `--shu`.
     - Bước hiện tại: viền 2px `--ai` + quầng 4px `--ai-soft`.
     - Mốc không có bài Shadowing: nền `--paper-100`, chữ mờ.

| Bước | Chữ phụ bên phải | Nội dung khi mở |
|---|---|---|
| 1 Hiểu câu mẫu | "Đã hiểu" (`--ai`) | `situation` 13.5px `--sumi-muted`. Bảng 2 cột: "Ngữ pháp" (`grammarNote`, bỏ dòng nếu trống) và "Dùng khi" (`realUse`). |
| 2 Shadowing | "Đã đạt" / "Câu x/y" / "Chưa có bài" | Tên bài (icon `graphic_eq`). Nếu dở: vạch tiến độ 4px `--ai`. Câu ghi chú (xem dưới). Nếu không phải bước hiện tại: nút viền tròn "Luyện ngay" / "Tiếp tục câu n" / "Luyện lại" → `openPractice`. Không có bài: "Mốc này chưa có bài Shadowing nên chưa nhận được con dấu." |
| 3 Hội thoại AI (chỉ khi có activity Roleplay) | "Có dấu son" / "Tuỳ chọn" | Tên kịch bản (icon `forum`). Có dấu son: "Bạn đã có dấu son ở mốc này." Có dấu: "Tốn {creditCost} Credit. Hoàn thành hội thoại để có dấu son." Chưa có dấu: "Dấu son chỉ được cấp khi mốc đã có con dấu." |

   - Câu ghi chú Shadowing, theo `passThreshold ?? 60`:
     - Ngưỡng bằng 0: "Nói theo hết cả bài là đạt."
     - Ngưỡng lớn hơn 0: "Nói hết cả bài, đạt từ {p} điểm."
     - Đang dở: thêm "Bạn dừng ở câu x/y." ở đầu.
     - Đã đạt: "Bạn đã đạt bài này. Luyện lại không mất con dấu."
   - Bước "Kiểm tra" chưa có thì **không hiện**.
   - Khi mốc chưa có dấu và có bài Shadowing, dưới các bước có một dòng 12px kèm icon `approval`: "Xong Hiểu và Shadowing là có con dấu. Làm bước nào trước cũng được." (đúng với `ExploreService.SyncAsync`).
5. **Chân ngăn** (cùng chỗ nút "Học tiếp" ở tầng 1):

| Tình trạng mốc | Nút |
|---|---|
| Chưa hiểu | `primary` "Tôi đã hiểu câu này" (icon `check`). Bấm: `loading` "Đang lưu…" → `markUnderstood` → `applySync` → Toast "Đã lưu: bạn đã hiểu câu mẫu". Lỗi: Toast lỗi, giữ nút. |
| Đã hiểu, có bài Shadowing, chưa đạt | `primary` "Luyện Shadowing", hoặc "Tiếp tục Shadowing · câu x/y" khi đang dở (icon `mic`) → `openPractice` |
| Đã hiểu, không có bài Shadowing | `primary` "Sang mốc {n+1}" |
| Có dấu, còn dấu son | Hai nút ngang: `secondary` "Hội thoại AI · {creditCost} Credit" và `primary` "Sang mốc {n+1}" |
| Đã xong | `primary` "Sang mốc {n+1}". Mốc cuối thì "Về Chiba". |

   Đang luyện ở khung chat (9g): chân ngăn thành ô viền đứt "Đang luyện ở khung bên cạnh", ghim có nhãn "Đang luyện" như 9g.

### D. Điện thoại (≤760px)
- Ngăn là bottom sheet: bo trên 22px, thanh kéo 40×4px, cao 70%. `reserveBottom` theo chiều cao này (thay `SHEET_HEIGHT_PX` 320).
- Bản đồ chỉ hiện ô số, đường lộ trình, tên khu vực (11px). **Không hiện thẻ tên**, vì không có rê chuột và tên đã có trong ngăn.
- Tầng 1 và tầng 2 giống bản rộng. Chân ngăn dính đáy sheet.

### E. Component gợi ý (`jcap-web/src/views/explore/`)
- `StationBadge` (ô số 5 trạng thái, 3 cỡ 22/26/30/34), dùng cho ghim, danh sách, chú giải.
- `PrefectureOverview` (tầng 1), `SpotDetail` (tầng 2), `SpotSteps` (danh sách bước dạng accordion), `PanelFooter`.
- `ProvinceWordButton` (thay `ProvinceWordCard` trong ngăn).
- `SpotNameCard` (thẻ tên trên bản đồ), `AreaLabel`, `ClusterStack`.
- Hàm thuần `spotAreas(spots)` (gom khu vực theo tiền tố " · ") và `spotStepState(spot)` (bước hiện tại, chữ phụ), có unit test.
- Xoá hoặc ngừng dùng ở trang này: `SpotFocusCard`, `SpotCard`, `SpotLesson`, `jm-backbar`, các nhãn ghim trong `ProvinceLabels`. Nơi khác còn dùng thì giữ.

### F. Dữ liệu cần báo (không sửa trong bước này)
- `explore-content.json`: `nameKana` của spot-27 đang là cách đọc của spot-28 (きっぷうりば), spot-28 đang là của spot-29 (なりたのほてる ふろんと). Cần sửa dữ liệu. Prototype hiển thị cách đọc đúng.
- spot-24 (Khu nhận hành lý) và spot-28 (Mua vé tàu tốc hành) không có bài Shadowing. Theo `SyncAsync` thì hai mốc này không bao giờ có con dấu, nên Chiba không thể có con dấu tỉnh, và "Tiếp theo" sẽ dừng ở mốc 2 (luật giữ như cũ theo quyết định). Cần bổ sung nội dung.
- spot-30 (Chùa Naritasan) trống `meaning`.
- Mọi `passThreshold` của Chiba là 0.

**Không làm:**
- Đổi API, cách cấp dấu, luật `nextSpotIndex`.
- Bỏ `ZoneCircles` hay ranh giới thành phố/quận.
- Đổi bản đồ toàn quốc.
- Bước "Kiểm tra".

## 9l. Flashcard: Sổ từ vựng lật trang (`/flashcards` và các view trong `views/self-study/`)

Prototype (đã có đủ tương tác, bấm Play): `prototype/FlashcardSo.dc.html`. Cùng một file chạy được cả thư viện, ôn thẻ và kiểm tra. Các file còn lại chỉ khác trạng thái ban đầu để đối chiếu: `FlashcardSo-Toi` (tối), `-DienThoai` (390px, có khối Việc hôm nay rút gọn), `-ChonCheDoOn` (hộp chọn chế độ ôn thẻ đến hạn), `-ChuaHocThe` (chưa học thẻ nào), `-XemThe`, `-XemTheMoRong` (dòng thẻ mở rộng), `-DaLuu`, `-DaLuuLoc` (đã lọc), `-LichSu`, `-LichSuLoc` (bộ lọc kiểm tra), `-OnThe` (mặt trước), `-OnTheMatSau`, `-TamDung` (phiên tạm dừng), `-KhongCoThe` (hết hạn mức), `-KiemTra`, `-LamBai`, `-KetQua`. Mọi file có đuôi `.dc.html`. Dữ liệu trong prototype chỉ để minh hoạ: **khi làm thật bỏ dữ liệu mẫu của prototype (tiến độ, hạn mức, Credit, lịch sử, thẻ đã lưu), giữ hai bộ mẫu "Học thử bộ mẫu" đang có trong ứng dụng**. Brief gốc: `BRIEF-flashcard.md` (quy tắc nghiệp vụ mục 4 vẫn đúng). Mục này **thay toàn bộ giao diện Flashcard**: `FlashcardSetsView`, `FlashcardSetDetailView`, `FlashcardSessionView`, `FlashcardTestView`, `FlashcardReviewHistoryView`, `FlashcardQuizHistoryView`.

### Ý tưởng

Cả chức năng là **một cuốn sổ từ vựng** trên một trang `/flashcards`. Trang trái là việc hôm nay. Trang phải là một chủ đề: lật trang để sang chủ đề khác. Tab ở cạnh sổ đổi cấp N5 / N4 / N3, Đã lưu, Lịch sử. Bấm Ôn thẻ hoặc Kiểm tra thì **phòng học và phòng kiểm tra mở ngay trong cuốn sổ**, thanh bên của ứng dụng vẫn còn. Khác brief gốc (phòng học toàn màn hình không có thanh bên) và đây là ý định của thiết kế.

### Nguyên tắc

- **Không đổi API, service, type, quy tắc lặp lại, cách sinh đề và chấm điểm.** Mọi số trong prototype (tiến độ, hạn mức 12/20, 120 Credit, lịch sử, thẻ đã lưu) là dữ liệu mẫu. Nội dung thẻ và chủ đề trong prototype lấy từ file seed `learning-n5-n3.json` để thấy dữ liệu thật; trong ứng dụng thì lấy từ `flashcardService` và `flashcardQuizService` như hiện tại.
- Logic nằm trong các view cũ (gọi API, hàng đợi phiên, đếm lượt Cần học lại tối đa 2 lần, sinh đề, chấm đáp án, so khớp Kanji/kana, lưu kết quả) **giữ nguyên**: tách ra hook (ví dụ `useFlashcardSession`, `useFlashcardTest`) rồi dựng UI mới lên trên. Không viết lại logic theo code mẫu trong prototype (code đó chỉ để mô phỏng).
- Theme: thư viện, ôn thẻ, kiểm tra, lịch sử đều dùng `kham-pha` (tối `hoc-tap-dem`). Không dùng `phong-luyen` cho phòng học nữa vì phòng học nằm trong sổ.
- Chữ Việt không IN HOA nhãn; dùng "Credit"; không dùng SRS, SM-2, Leech, Sandbox, Quizlet. Không emoji, không màu cứng.

### Đường dẫn (giữ URL cũ để liên kết sâu còn chạy)

Tất cả nằm trong `MainLayout`, cùng render một view mới `FlashcardBookView`; đường dẫn chỉ quyết định tab và chế độ.

| Đường dẫn | Hiển thị trong sổ |
|---|---|
| `/flashcards` | Tab cấp đang chọn (mặc định N5), trang chủ đề đầu tiên có thẻ đến hạn |
| `/flashcards/bookmarks` | Tab Đã lưu |
| `/flashcards/history` | Tab Lịch sử, mục Ôn tập |
| `/flashcards/test/history` | Tab Lịch sử, mục Kiểm tra |
| `/flashcards/sets/:topicId/:contentType` | Trang chủ đề đó, mở sẵn "Xem cả thẻ" |
| `/flashcards/study/:topicId/:contentType`, `/flashcards/study/:topicId` | Phòng ôn thẻ trong sổ (router hiện đặt ngoài `MainLayout`, chuyển vào trong) |
| `/flashcards/test/:topicId/:contentType` | Kiểm tra trong sổ (cũng chuyển vào trong `MainLayout`) |

Ôn tất cả đến hạn, ôn thẻ đã lưu, kiểm tra thẻ đã lưu: dùng đường dẫn và tham số hiện có của `startSession` / `FlashcardTestView`. Nếu chưa có route riêng thì thêm route bằng `?nguon=den-han|da-luu` mà không đổi API. Đổi trang chủ đề hoặc tab thì cập nhật URL (`replace`) để tải lại vẫn về đúng chỗ.

### Khung cuốn sổ (1440px)

```
| Flashcard 単語カード                                       [ ô tìm chủ đề, chữ Nhật, nghĩa ] |
| ┌───────────── trang trái ────────────┬──────────── trang phải ─────────────┐ ┌N5 │
| │ Thứ Hai, 30 tháng 11                │ N5 · Từ vựng · 60 thẻ  Trang 1 / 24 │ │N4 │
| │ 今日の復習                          │ Giới thiệu bản thân                  │ │N3 │
| │ Việc hôm nay                        │ mô tả                                │ │Đã lưu 8
| │ ☐ Ôn 17 thẻ đến hạn hôm nay   ›     │ 5 từ đầu: chữ Nhật | nghĩa          │ │Lịch sử
| │   (nền hồng nhạt, chữ đỏ)           │ Xem cả 60 thẻ                        │ │    │
| │ ☐ Ôn 12 thẻ Giới thiệu bản thân     │ ▬▬▬▬▬▬▬▬ thanh mảnh 4px              │ │    │
| │ ☐ Ôn 3 thẻ Học tập                  │ ● 12 đến hạn ● 26 đã nhớ ○ 22 chưa   │ │    │
| │ ☐ …                                 │ [Ôn 12 thẻ đến hạn] [Học tiếp 22]    │ │    │
| │ [Thẻ mới hôm nay 12/20 ▬▬▬]         │ ──────────────────────────────────── │ │    │
| │                                     │ [Xem cả thẻ]       [Làm bài kiểm tra]│ │    │
| └─────────────────────────────────────┴─────────────────────────────────────┘ └────┘
| [Mục lục] [Tất cả|Từ vựng|Ngữ pháp]  ● ● ● ○ …  1 / 24                  ← → lật trang |
```

- Trang cao đúng bằng màn hình: `.main` là cột flex, cuốn sổ `flex:1` giãn tới cách mép dưới 16px (trên đầu cách 20px). Không cuộn trang. Nội dung dài trong trang (danh sách thẻ đã lưu, lịch sử) cuộn **bên trong trang** với chiều cao tối đa `max(430px, 100vh − 330px)` và `max(380px, 100vh − 380px)`.
- Tiêu đề chỉ có "Flashcard" và "単語カード" (Mincho 15px); bên phải là ô tìm. Không có dòng mô tả và không có nút Lịch sử riêng (đã có tab).
- Cuốn sổ: hai trang `--paper-50` chia 1 : 1.25, sống sách giữa (gradient mờ), góc phải bo 24px, một vài lớp mép giấy ở cạnh phải. Phải là các thẻ CSS thuần, không ảnh nền.
- Chuyển trang chủ đề: chuyển động lật trang 0.45s (`pgN*`/`pgP*`), tắt khi `prefers-reduced-motion`.

### Trang trái "Việc hôm nay" (`pg-today`)

- Ngày (thứ, ngày tháng) 12px, tiêu đề `今日の復習` (Mincho), dòng phụ "Việc hôm nay".
- **Danh sách việc** (mỗi dòng một `button`, có ô tick):
  - Một dòng "Ôn n thẻ <tên chủ đề>" cho mỗi chủ đề đang có thẻ đến hạn (từ `getSets`, sắp theo số thẻ đến hạn giảm dần, tối đa 3 dòng). Bấm: sổ lật tới chủ đề đó.
  - "Học n thẻ mới, hạn mức còn x/y" (từ `getDailyQuota`). Hết hạn mức thì dòng thành "Đã học hết thẻ mới hôm nay" và có tick. Bấm: lật tới chủ đề đang học dở hoặc chủ đề đầu còn thẻ mới.
  - "Kiểm tra <tên bộ>, điểm %" nếu hôm nay đã có bài kiểm tra (từ `flashcardQuizService.getHistory`), có tick.
  - Dòng xong thì gạch ngang, chữ `--sumi-faint`.
- **Khung "Thẻ mới hôm nay"** (`--paper-100`, bo 14px): "x/y", thanh 6px, dòng "Còn z thẻ mới. Làm mới lúc 00:00." Hết hạn mức: thanh đỏ `--shu`, dòng "Đã hết thẻ mới hôm nay." kèm nút chữ "Mở thêm +10 thẻ (5 Credit)" mở hộp hạn mức (mục dưới). Số 20, 10, 5 lấy từ `getDailyQuota`.
- **"Thẻ đến hạn" là một dòng việc, dòng đầu tiên của danh sách "Việc hôm nay"**, cùng khuôn với các dòng khác (ô tick 20px + chữ 15px, phần đầu in đậm) nhưng **nổi hơn**: nền `--shu-soft`, bo 10px, cao 44px (các dòng khác 40px), ô tick viền `--shu`, phần đậm "Ôn n thẻ" màu `--shu`, mũi tên `chevron_right` màu `--shu` ở cuối dòng, rê chuột có viền `--shu` 1.5px. Không còn dải riêng bên dưới khung "Thẻ mới hôm nay", không tô nền đặc, không dùng vòng tròn icon. Có **ba trạng thái**, phân biệt bằng chữ và ô tick chứ không chỉ màu:
  1. Có thẻ đến hạn (dòng nổi như trên): "**Ôn n thẻ** đến hạn hôm nay". Bấm mở **hộp "Ôn thẻ đến hạn"** (mục Hộp thoại) để chọn Hỗn hợp / Chỉ từ vựng / Chỉ ngữ pháp, rồi vào phiên. Miễn phí.
  2. Đã học ít nhất một thẻ nhưng hôm nay hết thẻ đến hạn: dòng thường đã tick, gạch ngang, chữ `--sumi-faint` như mọi việc đã xong: "**Thẻ đến hạn** đã ôn xong hôm nay". Không bấm được (`aria-disabled`), không có mũi tên.
  3. Chưa học thẻ nào: dòng thường chưa tick: "**Thẻ đến hạn** chọn một bộ để bắt đầu", mũi tên `--sumi-faint`, **bấm được** và mở Mục lục để chọn bộ.
  Khi chưa có tiến độ: không có các dòng "Ôn n thẻ <chủ đề>" (chưa có thẻ đến hạn), chỉ còn dòng "Thẻ đến hạn" và "Học n thẻ mới"; không có dòng Kiểm tra nếu chưa có bài.
- **Không có** nút "Bắt đầu ôn n thẻ" nằm riêng hay dải "Thẻ đã lưu". Việc chọn Hỗn hợp / Từ vựng / Ngữ pháp **nằm trong hộp chọn chế độ** mở từ dòng "Thẻ đến hạn" (như màn hình đang chạy). Tab Đã lưu ở cạnh sổ thay cho dải thẻ đã lưu.
- Điện thoại (≤760px): ẩn ngày, tiêu đề `今日の復習` và các dòng việc khác, **nhưng giữ dòng "Thẻ đến hạn" (dòng nổi duy nhất, đứng trên cùng) và khung "Thẻ mới hôm nay" (x/y, "Mở thêm +10 thẻ (5 Credit)" khi hết hạn mức)** ở trên đầu trang chủ đề để người học vẫn thấy hạn mức và vào được phiên ôn đến hạn.

### Trang phải: chủ đề (`topic`)

- Dòng đầu: `JlptBadge`, nhãn loại (Từ vựng / Ngữ pháp), "n thẻ"; bên phải "Trang x / n" (n = số chủ đề của cấp và loại đang lọc).
- Tên chủ đề 34/42 700; mô tả (tối đa 2 dòng). **Chủ đề không có mô tả thì bỏ hẳn dòng mô tả**, không thay bằng câu giải thích nào khác và không để chỗ trống (chủ đề N4, N3 và ngữ pháp chưa có mô tả trong dữ liệu).
- 5 thẻ đầu của bộ: chữ Nhật (font JP, co chữ khi dài) + nghĩa tiếng Việt, kẻ dòng; thẻ chưa có nghĩa Việt thì hiện nghĩa Anh. Bên dưới dòng "Xem cả n thẻ" (liên kết).
- **Khối tiến độ và nút nằm trong một cột, cùng chiều rộng với bảng từ ở trên** (thanh tiến độ, chú giải, hai hàng nút đều chạy từ mép trái tới mép phải nội dung; **không chừa lề riêng cho nút**, nên mép thanh và mép nút thẳng hàng). Thanh 3 đoạn **mảnh 4px** bo tròn, từ trái sang phải: đến hạn `--shu`, đã nhớ `--ai`, chưa học `--paper-200`. Ngay dưới là chú giải một hàng, **căn trái**, mỗi mục gồm chấm tròn 8px đúng màu đoạn (chưa học: vòng viền `--paper-300`), số (15px 600, `tabular-nums`) và nhãn 12.5px `--sumi-muted`; mục có số 0 thì số mờ `--sumi-faint`. Nhãn trạng thái chủ đề (Hoàn thành hôm nay, Đang học n%) nằm cùng hàng, đẩy sang phải. Chữ luôn đi cùng số, không chỉ có màu.
- Nút (đều `Button`, cùng cỡ, hai hàng, hai hàng đều chia cột đều nhau và **chạy hết bề ngang**; chỉ khi cửa sổ thấp hơn 800px mới chừa 96px bên phải cho góc giấy cuộn, và khi đó cả thanh, chú giải lẫn nút cùng thu lại): hàng 1 là các nút chính tuỳ tình huống, hàng 2 luôn là "Xem cả thẻ" và "Làm bài kiểm tra" (**`ghost`**, icon `visibility`, `quiz`; ngăn với hàng 1 bằng một đường kẻ 1px `--line` để hàng 2 nhẹ hơn, không có viền riêng từng nút). **Không dùng nút chỉ có icon ở khu vực này.**

| Tình huống | Hàng 1 |
|---|---|
| Có thẻ đến hạn | "Ôn n thẻ đến hạn" (`primary`, icon `event_repeat`) và, nếu còn thẻ mới, "Học tiếp n thẻ mới" (`secondary`, `school`) |
| Đến hạn 0, còn thẻ mới | "Học tiếp n thẻ mới" hoặc "Bắt đầu học bộ này" (`primary`) và, nếu đã học ít nhất một thẻ, "Ôn thêm tự do" (`ghost`) |
| Hết thẻ mới, đến hạn 0 | "Ôn thêm tự do" (`primary`, `all_inclusive`) |

  Học thẻ mới khi hạn mức không đủ: mở hộp "Hạn mức không đủ cho cả bộ" (mục Hộp thoại). Hết hạn mức: hộp "Hết hạn mức".
- Chủ đề đã nhớ hết hôm nay: nhãn "Hoàn thành hôm nay" và dòng "Đến hạn kế tiếp: <ngày>" (ngày lặp lại sớm nhất của các thẻ trong bộ, lấy từ lịch ôn hiện có). Ở góc dưới vẫn có liên kết tên chủ đề liền sau ("Học tập ›") để lật trang như mọi chủ đề, không dùng nó làm nội dung dòng này.
- Góc phải-dưới có một góc giấy cuộn, bấm để lật tới (nút `aria-label` "Lật sang trang sau: <tên>"). Phím ← → lật trang khi không đang gõ.

### Trang phải: các chế độ khác

- **Mục lục** (nút "Mục lục" ở thanh dưới): danh sách chủ đề của cấp, 12 dòng một trang, mỗi dòng số trang, tên, dấu chấm tiến độ, tổng thẻ, huy hiệu số thẻ đến hạn (đỏ) hoặc "Xong" (xanh); phân trang Trang trước / Trang sau. Bấm dòng: về chủ đề đó.
- **Xem cả thẻ**: nút "Trang chủ đề" quay lại, tên, bộ lọc kèm số (Tất cả, Đến hạn, Đã nhớ, Chưa học, Đã lưu), **ô tìm thẻ trong bộ** (chữ Nhật, cách đọc, nghĩa; không khớp: "Không có thẻ nào khớp “…”" + "Xem tất cả thẻ"), 7 thẻ một trang. Mỗi dòng: số thứ tự, chữ Nhật, cách đọc, nghĩa, trạng thái (**chữ + icon**: "Đến hạn" `event_repeat`, "Ôn 03/12" `check_circle`, "Chưa học" `radio_button_unchecked`), `IconButton` nghe, `IconButton` lưu và **nút mở rộng** (`aria-expanded`). Dòng mở rộng hiện **Từ loại, Cách kết hợp (ngữ pháp), Giải thích, Câu ví dụ + bản dịch**; trường nào trống thì bỏ cả dòng. Cùng lúc chỉ mở các dòng người dùng bấm, không tự mở. Lọc không ra: "Không có thẻ nào trong mục này" + "Xem tất cả thẻ".
- **Tìm kiếm** (ô tìm ở tiêu đề): **chỉ tìm chủ đề**, khớp theo tên và theo mô tả (nếu có); placeholder "Tìm chủ đề theo tên hoặc mô tả"; kết quả hiện tên chủ đề, cấp, loại, số thẻ và đoạn mô tả; bấm để mở chủ đề. Không có: "Không tìm thấy chủ đề nào". **Tìm thẻ nằm ở "Xem cả thẻ" và tab Đã lưu**, không ở ô tìm này.
- **Tab Đã lưu**: "Kho thẻ cá nhân đã lưu", "n thẻ"; hai nút "Luyện tập ngay (n thẻ)" (`primary`) và "Kiểm tra (n thẻ)" (`secondary`). **Bộ lọc**: `SegmentedControl` loại (Tất cả / Từ vựng / Ngữ pháp), `SegmentedControl` cấp (Tất cả / N5 / N4 / N3) và ô tìm theo chữ Nhật, cách đọc hoặc nghĩa; dòng "x trên n thẻ". **Mỗi dòng thẻ** có: chữ Nhật, cách đọc, nghĩa, huy hiệu cấp (viên nhỏ theo màu `--n5` / `--n4` / `--n3`, kèm chữ N5/N4/N3), nhãn loại, **trạng thái học bằng chữ + icon** ("Đến hạn" `event_repeat`, "Lặp lại (n ngày)" `check_circle`, "Mới" `fiber_new`), câu ví dụ một dòng nếu có, nghe, bỏ lưu. **Không hiện tên bộ** (dòng đã đủ thông tin, tên bộ làm dòng cao hơn). Bỏ lưu có Toast "Hoàn tác" 5 giây. Lọc không ra: "Không có thẻ nào khớp bộ lọc" + "Xoá bộ lọc". Trống: "Bạn chưa lưu thẻ nào" + cách lưu + nút "Xem bộ thẻ theo chủ đề". **Không có dải hay khối "thẻ đến hạn" riêng trong tab này** (nhãn trạng thái từng thẻ vẫn như mọi danh sách thẻ).
- **Tab Lịch sử**: hai mục "Ôn tập / Kiểm tra" (`SegmentedControl`).
  - **Bộ lọc nội dung cho cả hai mục**: Tất cả / Từ vựng / Ngữ pháp / Hỗn hợp (theo loại thẻ của phiên hoặc bài).
  - **Bộ lọc thời gian 7 ngày / 30 ngày / Tất cả chỉ có ở mục Kiểm tra** (đúng như màn đang chạy). **Mục Ôn tập không có bộ lọc thời gian.**
  - Bốn số tổng tính từ danh sách đang lọc (ôn: thẻ đã ôn, phiên hoàn thành x/y, nhớ tốt %, ngày có ôn; kiểm tra: số bài, điểm TB, đúng %, cao nhất).
  - **Dòng phiên ôn**: tên, nguồn, trạng thái "Hoàn thành" / "Chưa hoàn thành", thời điểm, thời lượng, số thẻ, **thanh tỷ lệ ba đoạn Cần học lại / Tốt / Dễ kèm số** (chữ + số, không chỉ màu), dòng "Ôn thêm tự do, không tính lịch ôn" cho phiên ôn thêm, nút "Tiếp tục ôn" nếu dở, "Xem chi tiết".
  - **Dòng bài kiểm tra**: điểm %, tên, **nguồn thẻ, số câu**, thời điểm, **thanh Đúng / Sai / Bỏ qua kèm số**, nút "Làm lại" (mở lại thiết lập đúng nguồn đó) và **"Xem chi tiết" cho mọi bài** (mở `Modal` chi tiết từng câu).
  - Lọc không ra: "Không có phiên ôn nào khớp bộ lọc" / "Không có bài kiểm tra nào khớp bộ lọc" + "Xoá bộ lọc". Chưa có gì: "Chưa có lịch sử ôn tập" (cách có phiên đầu tiên) hoặc "Chưa có bài kiểm tra nào" + nút "Về sổ từ vựng". Tối đa 100 phiên gần nhất.

### Cạnh sổ: tab và thanh dưới

- **Tab cạnh sổ** (dọc, thò ra ngoài mép phải 58px): N5, N4, N3, Đã lưu (kèm số), Lịch sử; khi đang kiểm tra thêm tab đỏ "Kiểm tra", khi đang ôn thêm tab "Ôn thẻ". **Tab đang chọn phải nổi bật rõ**: tô đặc màu cấp (`--n5` / `--n4` / `--n3`; Đã lưu và Lịch sử `--sumi`; Kiểm tra `--shu`; Ôn thẻ `--ai`), chữ `--paper-50` 14px đậm, rộng hơn tab khác 16px và chấm tròn nhỏ đầu tab. Tab không chọn: nền `*-soft`, `opacity .82`, rê chuột thì rộng ra. Điện thoại: hàng chip cuộn ngang trên đầu trang, chip đang chọn tô đặc.
- **Thanh dưới** (chỉ ở tab cấp): nút "Mục lục"; `SegmentedControl` Tất cả / Từ vựng / Ngữ pháp; **dãy chấm chọn trang**; "x / n"; gợi ý phím "← → lật trang".
  - Dãy chấm: **mọi chấm cùng một hình tròn 12px, không kéo dài, không thanh trượt.** Trang đang mở có vòng viền đậm bao ngoài (double box-shadow `--paper-100` + `--sumi`). Màu theo trạng thái chủ đề: đỏ có thẻ đến hạn, xanh lá đã nhớ hết, viền xanh đang học, be chưa học. Mỗi chấm là `button` có `aria-label` ghi chữ ("Giới thiệu bản thân, 12 thẻ đến hạn"), rê chuột phóng to nhẹ.
  - Cấp có nhiều hơn 24 chủ đề (N4 49, N3 51): hiện cửa sổ 24 chấm quanh trang đang mở, có "…" ở đầu/cuối khi còn trang bên ngoài; lật trang thì cửa sổ trượt theo.
  - Điện thoại: chấm 9px, xuống dòng.

### Ôn thẻ trong sổ (thay `FlashcardSessionView`)

Tab "Ôn thẻ" mở. Trang trái đổi thành **tóm tắt phiên**, trang phải là **thẻ lật**. Logic phiên (`startSession`, `rateCard`, `getSessionSummary`, hàng đợi, tiếp tục phiên dở, thoát sớm) **giữ nguyên**.

- **Trang trái:** nhãn cấp, loại, "n thẻ"; `復習` + tên kiểu phiên (Ôn thẻ đến hạn, Học thẻ mới, Ôn thêm tự do, Ôn nhanh thẻ khó…); tên bộ; khung "x / n thẻ đã học" + thanh + bảng đếm Cần học lại / Tốt / Dễ (chữ + icon `replay`, `thumb_up`, `bolt`) và "Cần chú ý n thẻ" nếu có; danh sách "Sắp tới" 4 thẻ kế (chỉ mặt trước); hai dòng quy tắc ngắn ("Cần học lại: thẻ quay lại cuối phiên, tối đa 2 lần." và "Lần thứ 3 thẻ vào danh sách Cần chú ý."). Ôn tự do chỉ có chữ giải thích không đổi lịch ôn.
- **Trang phải:** dòng đầu là trạng thái thẻ (chữ + icon: Đến hạn / Đang học / Thẻ mới); nhãn "Lặp lại lần 1/2" nếu thẻ đang quay lại; **"n chờ ôn"** (icon `hourglass_top`) khi còn n thẻ Cần học lại đang xếp chờ ở cuối hàng đợi (nhãn dựng thành một chuỗi `n chờ ôn`, không nối số với chữ trong thẻ khác); **"Tiếp tục phiên dở"** khi phiên được mở lại từ Lịch sử; "Thẻ x / n" bên phải. Bảng đếm bên trái có thêm dòng "Thẻ chờ ôn lại" (`hourglass_top`).
- **Thẻ lật:**
  - Thẻ `--paper-50` bo 22px, lỗ đóng sổ ở góc trái trên; nhãn nhỏ "Mặt trước" / "Mặt sau" (12.5px, không IN HOA).
  - Mặt trước: chỉ chữ Nhật (76px, co dần theo độ dài: 54, 38, 28), dòng gợi ý "Bấm vào thẻ hoặc phím Space để lật".
  - Mặt sau từ vựng: cách đọc, chữ Nhật, nghĩa (22px 700, nhỏ hơn khi dài), từ loại (viên nhỏ), câu ví dụ có furigana (`ruby`) kèm bản dịch, giải thích tối đa 2 dòng. Thẻ chưa có nghĩa Việt thì hiện nghĩa Anh và dòng "Nghĩa tiếng Anh, chưa có bản tiếng Việt."
  - Mặt sau ngữ pháp: mẫu câu, khung "Cách kết hợp", nghĩa, ví dụ + dịch, giải thích. Mọi trường có thể trống phải gọn.
  - **Hiệu ứng lật kiểu Quizlet: quay quanh trục ngang (trục X)**, như lật tờ lịch lên. `perspective: 2000px` đặt **trên chính phần tử thẻ** (không đặt ở cha), `transform-style: preserve-3d`, mặt sau `rotateX(180deg)` + `backface-visibility: hidden`. Dùng `@keyframes` (không dùng `transition`): `kfA*` mặt trước → sau, `kfB*` sau → trước, 0.4s `cubic-bezier(.2,.8,.2,1)` (tốc độ như phòng ôn cũ; prototype còn để 0.55s), hai bản tên xen kẽ `f0`/`f1` để chạy lại mỗi lần bấm. Chỉ chạy khi người dùng lật; đổi sang thẻ khác thì không lật mà thẻ mới trượt vào nhẹ (`ksIn*`). `prefers-reduced-motion`: đổi mặt ngay.
  - **Nghe mẫu, Nghe câu ví dụ và Lưu thẻ là các nút icon nhỏ** ở góc trên bên phải của thẻ (`IconButton` 34px, nằm ngoài `<button>` của thẻ để không lồng nút; `aria-label` "Nghe mẫu", "Nghe câu ví dụ" (icon `record_voice_over`, phím E), "Lưu thẻ" / "Bỏ lưu thẻ", `title` kèm phím A, E, B). **Nút "Nghe câu ví dụ" chỉ có ở mặt sau và chỉ khi thẻ có câu ví dụ**; mặt trước không có nút này. Đã lưu: icon tô đặc màu `--shu`. Ngữ pháp mặt trước: nút nghe mờ `aria-disabled`. **Không có nút Lật thẻ**; không có hàng nút chữ dưới thẻ.
- **Ba mức đánh giá** dưới thẻ (Cần học lại / Tốt / Dễ, phím 1/2/3), mỗi nút có tên, dòng phụ số ngày thật ("Ôn lại sau 3 ngày", "Lặp lại lần 1/2", "Ghim vào Cần chú ý") và phím. **Khoá cho tới khi lật thẻ** (`aria-disabled`, dòng "Lật thẻ để xem nghĩa trước khi đánh giá."), **cả trên máy tính**. Quyết định giữ: **không có đồng hồ bấm giờ và không có nút Lật thẻ riêng**; lật bằng bấm thẻ hoặc Space. Ôn tự do: thay bằng "Thẻ trước" và "Thẻ tiếp theo" (thẻ cuối là "Hoàn thành"), phím ← →.
- **Thanh dưới:** nút "Thoát phiên", dãy chấm thẻ trong phiên (cùng quy tắc chấm đồng nhất), "x / n", gợi ý phím (Space lật, 1 2 3 đánh giá, A nghe, E ví dụ, B lưu).
- **Thoát giữa chừng**:
  - Máy tính: sau khi đã đánh giá ít nhất một thẻ (hoặc ôn tự do đã chuyển thẻ) hỏi bằng `Modal` "Thoát phiên ôn tập?"; chuyển tab khi đang ôn cũng hỏi như vậy. Chưa đánh giá thẻ nào thì thoát luôn.
  - **Điện thoại: luôn hỏi xác nhận**, kể cả khi chưa đánh giá thẻ nào (tránh chạm nhầm nút Thoát). Hộp có nút "Ở lại" và "Thoát phiên"; tiêu đề "Thoát khỏi phiên ôn?" và nội dung "Bạn chưa đánh giá thẻ nào nên chưa có gì để ghi lại…" khi chưa đánh giá thẻ nào; đã đánh giá thì "Thoát phiên ôn?" kèm "Thẻ bạn đã đánh giá được giữ lại. Phiên sẽ nằm trong Lịch sử để bạn tiếp tục sau."
  - Phiên thật (không phải ôn tự do) đã có đánh giá: bấm "Thoát phiên" dẫn tới màn **Tạm dừng** (mục Màn kết thúc) chứ không bỏ phiên. Các thẻ đã đánh giá **được ghi nhận**, phiên vào Lịch sử là "Chưa hoàn thành" và tiếp tục được (hành vi `FlashcardSessionView` hiện tại, giữ nguyên).
- **Thẻ vào Cần chú ý:** Toast ngắn, đóng được.
- **Màn kết thúc** (trang trái: số thẻ + ba số đánh giá; trang phải: tiêu đề, tóm tắt, danh sách Cần chú ý nếu có với nút "Ôn nhanh n thẻ cần chú ý", nút "Về sổ từ vựng"): bốn biến thể.
  - **Hoàn thành** ("Xong phiên ôn rồi"): thêm dòng **"Tổng số lượt đánh giá: n"** (gồm cả lượt Cần học lại lặp lại, nên có thể lớn hơn số thẻ); nút "Ôn tập tự do bộ này" và "Làm bài kiểm tra".
  - **Tạm dừng** ("Phiên ôn đã tạm dừng"): ba số **"Thẻ đã ghi nhận" / "Thẻ chưa ôn"** (thêm "Thẻ chờ ôn lại" nếu có); nút chính **"Tiếp tục ôn tập phiên này"** và "Về sổ từ vựng". **Không có "Ôn tập tự do", "Ôn thêm" hay "Làm bài kiểm tra"** ở biến thể này. Bấm "Tiếp tục" bỏ bản ghi dở trong Lịch sử và quay lại đúng thẻ đang ôn.
  - **Ôn tự do** ("Đã xem hết thẻ", ghi chú lịch ôn không đổi) và **Ôn nhanh thẻ khó**.
- **Không có thẻ để học (bốn màn)**, hiển thị ở trang phải bằng khung `EmptyState`-kiểu (icon, tiêu đề, một dòng giải thích; nút vẽ riêng bên dưới vì `EmptyState` không nhận nút lồng):
  1. **Hết hạn mức** (`hourglass_empty`): "Đã hết hạn mức thẻ mới hôm nay", ba ô "Hạn mức đã dùng" (x/y), "Thẻ chưa học", "Số dư Credit"; nút "Mở thêm +10 thẻ (5 Credit)" (`primary`), "Ôn thêm tự do" nếu bộ đã có thẻ học, "Quay lại".
  2. **Chưa có thẻ đến hạn** (`event_available`): "Hiện chưa có thẻ nào đến hạn ôn tập", kèm dòng **"Đến hạn kế tiếp: <ngày>"** khi có; nút "Ôn thêm tự do", "Quay lại".
  3. **Đã học hết bộ** (`task_alt`): "Bạn đã học hết toàn bộ thẻ trong bộ này"; "Ôn thêm tự do", "Quay lại".
  4. **Phiên không có thẻ** (`inbox`): "Không có thẻ nào trong phiên học"; chỉ có "Quay lại" (`primary`).
  Đang chuẩn bị phiên: khung chờ `jc-skel` ở trang phải.

### Kiểm tra trong sổ (thay `FlashcardTestView`)

Tab đỏ "Kiểm tra" mở khi bấm "Làm bài kiểm tra" (trang chủ đề) hoặc "Kiểm tra (n thẻ)" (tab Đã lưu). Phong cách bài thi giấy: trang trái là **đề** (tóm tắt), **phiếu trả lời 解答用紙** hoặc **bảng điểm**; trang phải là cấu hình, từng câu hỏi hoặc bài chấm bút đỏ. Ba bước ở thanh dưới: "Thiết lập — Làm bài — Kết quả". Việc sinh đề (đáp án nhiễu lấy từ thẻ khác), chấm, so khớp Kanji/kana, `submitAttempt` **giữ nguyên logic của `FlashcardTestView`**; chỉ đổi giao diện. Giải thích và câu ví dụ trong đề lấy từ chính dữ liệu thẻ, không sinh thêm.

1. **Thiết lập** (trang trái tóm tắt "小テスト", "n câu từ m thẻ", đếm theo dạng câu): trang phải gồm
   - Phạm vi thẻ (radio, kèm số): Tất cả, Đã học, Đến hạn hôm nay, Đã lưu. **Bốn phạm vi này có cả khi nguồn là bộ thẻ lẫn khi nguồn là Thẻ đã lưu** (với Đã lưu: tính trong số thẻ đã lưu). Phạm vi 0 thẻ: khoá + cảnh báo.
   - Số câu: thanh kéo native `input[type=range]` + hàng nút nhanh 5 / 10 / 15 / 20 / Tất cả **cùng một hàng**. **Mặc định tối đa 20 câu** (nếu nguồn ít hơn 20 thẻ thì bằng số thẻ có).
   - Chiều hỏi: ba chip Nhật → Việt (khuyên dùng), Việt → Nhật, Kết hợp.
   - Dạng câu: 4 ô bật tắt gọn Đúng/Sai, Trắc nghiệm, Ghép thẻ, Tự gõ (mô tả ngắn trong tooltip); ít nhất một dạng, nếu không có thì cảnh báo.
   - Hai `Switch` cạnh nhau: "Chấm ngay" (mặc định tắt), "Chế độ nghe" (mặc định tắt).
   - **Đã bỏ tuỳ chọn Bấm giờ** (và không có đếm ngược/hết giờ tự nộp). Đồng hồ chỉ là bộ đếm lên để lưu thời lượng nếu API cần. Toàn bộ màn nằm gọn trong một trang không cuộn.
   - Nút "Bắt đầu làm bài" (`primary`); sau đó trạng thái "Đang chuẩn bị đề" (khung chờ).
2. **Làm bài:** trang trái là phiếu trả lời (mỗi câu một dòng: số, các bong bóng A B C D / Đúng Sai đã tô, dấu chấm; bấm để nhảy tới câu), đếm "Đã làm x/n", nút "Nộp bài", liên kết "Tuỳ chỉnh". Trang phải là **một câu một trang**; lật trang bằng nút góc, phím ← →, hoặc bấm phiếu. Có bốn dạng: Đúng/Sai, Trắc nghiệm (4 đáp án, phím 1–4), Ghép thẻ (chọn một mảnh từ ngân hàng 語群 dùng chung có nhãn ア イ ウ…, mảnh đã dùng bị gạch mờ, không kéo thả), Tự gõ (ô nhập, "Xác nhận", "Không nhớ"; bỏ qua dấu câu và hoa thường; chấp nhận Kanji hoặc kana). Chế độ nghe: thay chữ bằng "Nghe câu hỏi" + "Hiện gợi ý mặt chữ". **Chấm ngay**: ngay sau khi chọn đáp án hiện ○/✕ bút đỏ, "Chính xác"/"Chưa chính xác", đáp án đúng **và đoạn giải thích của thẻ** (nếu thẻ có; không có thì bỏ dòng); câu đã chấm thì khoá không đổi đáp án. Phím tắt: T/F, 1–4, **R nghe lại câu hỏi** (gợi ý phím ở thanh dưới ghi "← → đổi câu, 1–4 chọn, T / F đúng sai, R nghe lại"), ← →.
3. **Nộp:** `Modal` "Nộp bài?" hoặc "Còn n câu chưa trả lời" (Làm tiếp / Vẫn nộp bài; câu trống tính là bỏ qua). "Tuỳ chỉnh" và thoát giữa chừng: `Modal` cảnh báo câu trả lời không được lưu.
4. **Kết quả:** trang trái "70/100" (vòng điểm `ScoreRing`), nhận xét theo mức (100, từ 80, từ 50, dưới 50), thời gian, ba số Đúng / Sai / Bỏ qua, trạng thái lưu kết quả (đang lưu, đã lưu #mã + liên kết lịch sử, lưu lỗi + "Thử lại") và các nút: "Kiểm tra lại n câu chưa đúng", "Học lại bằng thẻ lật", "Lưu tất cả câu sai vào kho", "Làm đề mới", "Đổi cấu hình", "Lịch sử kiểm tra" (nút chính `primary`, còn lại `secondary` / liên kết). Trang phải: **bài chấm bút đỏ**, **mỗi trang 3 câu**, bộ lọc Tất cả / Sai / Bỏ qua / Đúng; mỗi câu ○ hoặc ✕, dạng câu, thẻ gốc, câu trả lời của bạn và đáp án, **câu ví dụ + bản dịch của thẻ (nếu có)**, nút nghe, nút lưu thẻ. "Học lại bằng thẻ lật" mở **phiên học cả bộ thẻ nguồn** (hoặc cả kho Đã lưu khi nguồn là Đã lưu), không chỉ các thẻ sai; "Kiểm tra lại n câu chưa đúng" mới là bài chỉ gồm câu sai. Trong prototype "Học lại bằng thẻ lật" mở phiên ôn thêm tự do để minh hoạ; ứng dụng giữ đường dẫn học hiện có.

### Hộp thoại (`Modal`, `Toast`)

| Hộp | Nội dung |
|---|---|
| Ôn thẻ đến hạn (từ dòng "Thẻ đến hạn") | "Bạn có n thẻ đến hạn. Chọn loại thẻ muốn ôn trong phiên này." Ba dòng chọn: **Hỗn hợp** (nhãn "Khuyên dùng"), **Chỉ từ vựng**, **Chỉ ngữ pháp**, mỗi dòng có mô tả một câu và số thẻ; dòng có 0 thẻ bị khoá (`aria-disabled`). Chọn là vào phiên ôn miễn phí. Nút "Đóng", phím Esc và bấm ra ngoài đều đóng. Điện thoại: cùng hộp, rộng hết bề ngang. |
| Hết hạn mức | "Hạn mức hôm nay x/y", bộ còn n thẻ mới, số dư Credit; "Mở thêm +10 thẻ (5 Credit)", "Ôn thêm tự do" (nếu bộ đã có thẻ học), "Đóng". Thành công: "Đã mở thêm 10 thẻ mới. Đã trừ 5 Credit." Không đủ: "Không đủ Credit. Cần 5 Credit, bạn đang có n." |
| Không đủ cho cả bộ | Ba số: học lượt này, tổng thẻ mới, còn lại sau; "Tiếp tục học n thẻ", "Mở thêm +10 thẻ", "Huỷ" |
| Chi tiết phiên ôn | Tóm tắt, mỗi thẻ một dòng (chữ, nghĩa, số lượt học lại, khoảng cách ôn "trước → sau", đánh giá cuối); phiên dở có "Tiếp tục ôn"; Esc đóng |
| Chi tiết bài kiểm tra | Điểm, mỗi câu: chữ, nghĩa, dạng, đúng/sai/bỏ qua, bạn trả lời, đáp án; "Làm lại bài" |
| Thoát phiên / thoát kiểm tra / nộp bài | Như các mục trên (điện thoại luôn hỏi khi thoát phiên ôn) |

Toast (`Toast` của design system, tự tắt 3.2 giây, 5 giây nếu có "Hoàn tác"): đã lưu / bỏ lưu thẻ (có Hoàn tác), thẻ vào Cần chú ý, kết quả mua thẻ.

### Trạng thái cần có

Đang tải (cả cuốn sổ: khung chờ `jc-skel` ở hai trang), lỗi tải ("Chưa mở được sổ từ vựng" + "Thử lại"), chưa có bộ thẻ nào (có "Học thử bộ mẫu": **giữ hai bộ mẫu đang có trong ứng dụng**, đừng bỏ cùng dữ liệu mẫu của prototype), cấp không có bộ thuộc loại đã lọc ("Cấp N3 chưa có bộ ngữ pháp" + "Xem tất cả loại"), không tìm thấy chủ đề, chưa học thẻ nào (dòng Thẻ đến hạn mời chọn bộ), đã ôn xong hôm nay, lọc Đã lưu / Xem cả thẻ / Lịch sử không ra, chưa lưu thẻ nào, chưa có lịch sử ôn tập, chưa có bài kiểm tra, bốn màn không có thẻ để học, phiên tạm dừng, mua thẻ (đang xử lý / thành công / không đủ Credit), chủ đề đã nhớ hết, thẻ thiếu cách đọc / ví dụ / giải thích, thẻ nội dung rất dài. Sáng và tối.

### Điện thoại (≤760px)

- Một trang: trang trái chỉ còn dòng "Thẻ đến hạn" và khung "Thẻ mới hôm nay" (mục Trang trái); tab cạnh sổ thành hàng chip cuộn ngang; thanh dưới dưới trang gồm Mục lục, lọc loại, dãy chấm 9px.
- Chủ đề: các nút xếp cột, nút chính rộng hết bề ngang, "Xem cả thẻ" và "Làm bài kiểm tra" chia đôi.
- Ôn thẻ: tóm tắt phiên thu thành một khối gọn trên thẻ, ba nút đánh giá xếp cột; **thoát luôn hỏi xác nhận**; hộp chọn chế độ ôn đến hạn và màn tạm dừng cũng có bản điện thoại.
- Kiểm tra: ba bước xếp dọc, có nút "Câu tiếp theo"; kết quả cuộn trong trang.
- Không dùng phím tắt, không hiện gợi ý phím.

### Dữ liệu cần báo (không sửa trong bước này)

- Thẻ N4 và N3 trong dữ liệu seed **chưa có nghĩa tiếng Việt** (chỉ nghĩa Anh) nên giao diện hiện nghĩa Anh kèm dòng ghi chú. Một số thẻ N5 cũng thiếu. Báo để bổ sung dữ liệu, không giả nghĩa.
- Chủ đề N4, N3 và bộ ngữ pháp **chưa có mô tả**. Giao diện bỏ dòng mô tả khi thiếu.
- "Việc hôm nay" tự dựng từ `getSets`, `getDailyQuota` và lịch sử kiểm tra phía client; không cần API mới. Nếu `getDailyQuota` chưa có tổng thẻ đến hạn tách từ vựng / ngữ pháp thì cộng từ `getSets`.
- Trang chủ đề cần 5 thẻ đầu của bộ: gọi `getSetDetail` khi lật tới chủ đề (có khung chờ, lưu tạm, nạp trước trang kế và trang trước). Danh sách 124 bộ lấy một lần bằng `getSets`.
- **Bộ lọc thời gian 7 / 30 ngày / Tất cả của lịch sử kiểm tra vẫn có** và dùng như màn đang chạy; lịch sử ôn tập không có bộ lọc thời gian. Bộ lọc nội dung (Tất cả / Từ vựng / Ngữ pháp / Hỗn hợp) lọc phía client trên danh sách đã tải; nếu `getHistory` chưa trả loại thẻ thì suy ra từ nguồn phiên.
- Prototype có thêm hai bài kiểm tra cũ (12 và 35 ngày trước) để thấy bộ lọc thời gian; đó là dữ liệu mẫu, không phải dữ liệu thật.
- Phiên tạm dừng: dùng cơ chế phiên dở sẵn có (ghi nhận các thẻ đã đánh giá, `Tiếp tục ôn` từ Lịch sử); không thêm trường mới.
- "Đến hạn kế tiếp: <ngày>" lấy từ lịch ôn của các thẻ trong bộ (`getSetDetail`); nếu thiếu thì bỏ dòng này.
- Công cụ lập trình viên `simulateDays`, `resetProgress` **không** đưa lên giao diện học viên.

### Component (`jcap-web/src/components/flashcards/`)

`FlashcardBook` (khung sổ + giãn chiều cao), `BookEdgeTabs`, `BookPager` (Mục lục, lọc loại, `PageDots`, gợi ý phím), `TodayPage` (`TodoList`, `QuotaCard`, `DueStrip`, `DueModeModal`), `TopicPage`, `TopicToc`, `TopicCards` (`CardRow` mở rộng được, ô tìm thẻ), `BookSearchResults`, `SavedTab` (`SavedFilters`, `SavedRow`), `HistoryTab` (hai mục, `HistoryFilters`, `SessionRow`, `TestRow`) với `SessionDetailModal` và `TestDetailModal`, `QuotaModal`, `StudyLeft` + `StudyCard` (`CardFlip`, `CardIconActions`) + `RatingButtons` + `StudyEnd` (bốn biến thể) + `StudyEmpty` (bốn màn), `TestLeft` (`TestSetup`, `AnswerSheet`, `TestSummary`) + `TestQuestion` (bốn dạng) + `TestResult` (`RedPenItem`) + `SubmitModal`. Hook: `useFlashcardBook` (tab, cấp, trang, URL), `useFlashcardSession`, `useFlashcardTest`. Dùng `Button`, `IconButton`, `JlptBadge`, `SegmentedControl`, `Switch`, `ScoreRing`, `EmptyState`, `Modal`, `Alert`, `Toast`, khung chờ `jc-skel`.

**Không làm:**
- Thêm API, trường dữ liệu, hoặc đổi quy tắc lặp lại, hạn mức, cách chấm.
- Kéo thả khi ghép thẻ; hẹn giờ làm bài; nút Lật thẻ riêng; hoàn tác lượt đánh giá; tạo bộ thẻ riêng; tìm thẻ ở ô tìm trên tiêu đề (chỉ tìm chủ đề).
- Dùng nút chỉ có icon cho "Xem cả thẻ" và "Làm bài kiểm tra" (phải là nút chữ).

## 9m. Trang chi tiết một buổi Hội thoại AI (`/roleplay/results/:id`), vòng 4 hướng B (bản dùng)

Theo `design-handoff/BRIEF-ket-qua-v2.md` phần B (mục B.3 "Đã chốt" là luật, không đổi). Prototype: `prototype/KetQuaChiTiet.dc.html` (props `variant` = `cao` | `fail` | `keyboard` | `map` | `admin`, `theme`, `mode` = `page` | `flow`, `step` 1–4, `open` = `all` để mở hết tầng 3, `omikuji` để ép trạng thái quẻ, `from` = `list` | `map` | `admin`, `just`, `onBack`). Bản tương tác toàn màn hình (vừa xong buổi → luồng từng bước → trang đầy đủ → danh sách → mở buổi khác): `prototype/KetQuaApp.dc.html`. Canvas **UI_results**, các hàng "Hướng B". Thiết kế hướng A trước đó **không làm theo nữa**; `prototype/KetQuaOmikuji.dc.html` là bản cũ, bỏ qua.

**Theme:** `data-theme="hoc-tap"` (tối: `hoc-tap-dem`), màu lấy từ `tokens/ket-qua-theme.css` với `class="kq-theme"` ở gốc trang, như 9f. Không banner tối, gradient trang trí, màu Tailwind rời, nhãn IN HOA, ký tự ▲▼✓⚠ trong nút. Bo góc hai cỡ: `--radius-xl` cho tờ lớn, `--radius-lg` cho khối con. Trang không có thanh bên ứng dụng.

**Ý chính:** đọc theo ba tầng. Màn đầu trả lời trong vài giây: đạt chưa, vì sao, làm gì tiếp. Chỗ sai và cách sửa gom về một nơi. Phần tra cứu đóng sẵn. Điểm tổng chỉ xuất hiện ở khối kết quả (và nhắc lại nhỏ ở cột bên). Hai cách xem cùng một nội dung:
- **Luồng từng bước** (`mode=flow`): mặc định khi vào từ cuối buổi (`justCompleted`). 4 bước: Kết quả → Điều nên sửa → Phần thưởng → Bước tiếp theo.
- **Trang đầy đủ** (`mode=page`): mặc định khi mở từ lịch sử, bản đồ hoặc admin.
- Chuyển qua lại: trong luồng có nút "Xem toàn bộ kết quả"; trên trang có nút "Xem gọn từng bước" (trong nhóm nút thanh trên). Bước 4 bấm "Xem toàn bộ kết quả" cũng sang trang đầy đủ.

### Thanh trên
- Trái: `Button` ghost `arrow_back`, nhãn theo nơi đến: "Quay lại lịch sử" / "Quay lại Bản đồ Khám phá" (có `returnUrl` bản đồ) / "Quay lại Quản lý kịch bản" (admin, đây là khác biệt duy nhất của góc nhìn admin).
- Phải: **một nhóm nút** bo tròn (nền `--paper-50`, viền `--line`, đệm 4px), các nút ghost sm cùng kiểu, ngăn nhóm bằng vạch mảnh: ["Xem gọn từng bước" `view_carousel`, chỉ ở trang đầy đủ] | ["Sao chép tóm tắt" `content_copy`, "In hoặc lưu PDF" `print`] | ["Năng lực cá nhân" `query_stats` → `/profile/competency`]. Bấm "Sao chép tóm tắt" thì nút đổi thành `check` "Đã sao chép" trong 2 giây (không dùng Toast). Điện thoại: chỉ icon (`IconButton` sm 36px, có `label`).
- Không hiện logo và "Kết quả #id · Giờ Việt Nam" trên thanh; mã buổi và múi giờ nằm trong khối kết quả.

### Trang đầy đủ: bố cục
- Máy tính ≥ 1100px: cột chính co giãn + **cột bên dính** 280px (`position: sticky; top: 20px`): điểm Lora 40px + "{kanjiRank} {tên hạng}" + `Badge` Đạt/Chưa đạt; mục lục (`<a href="#...">`, cuộn mượt): "Kết quả", "{tiêu đề tầng 2}" + số mục, "Bước tiếp theo", "Chi tiết buổi luyện", "Phần thưởng" + "Chưa rút/Đã nhận"; hai nút chính giãn hết cột.
- < 1100px: ẩn cột bên; **thanh nút dính đáy** (nền `--paper-50`, kẻ trên, `--shadow-md`) gồm nút chính giãn và `IconButton` secondary cho nút phụ.
- Các tầng cách nhau 28px. Mỗi tầng có tiêu đề h2 22px, **không có câu phụ dưới tiêu đề**.

### Tầng 1: khối kết quả (`#kb-res`)
Tờ `--paper-50`, đệm 28/32px, lưới trái (nội dung) / phải 248px (vòng điểm).
- **Chúc mừng** (chỉ khi `justCompleted` và đạt và (kỷ lục hoặc ≥ 80)): dải `--sora` / `--on-sora` ở mép trên, `celebration` + "Kỷ lục cá nhân mới!" + "Cao hơn lần trước n điểm." (hoặc "Hoàn thành xuất sắc!"); triện đóng xuống một lần, 14 chấm màu token bung quanh vòng điểm (~1,2s).
- Chip: `JlptBadge`, `Badge` "Đạt" (success `check_circle`) / "Chưa đạt" (warning `flag`), `Badge` ai `bolt` cho `competencyBadges`. Tên tình huống h1 28/38px.
- **Dòng kết luận** (16px đậm, icon cùng màu): đạt "Đạt · hoàn thành 3/3 nhiệm vụ" (`--success`); chưa đạt theo luật B.1 "Chưa đạt: còn n nhiệm vụ chưa xong[ và điểm dưới 60]" hoặc "Chưa đạt: điểm x/100, cần từ 60" (`--warning`). Nhiệm vụ còn thiếu liệt kê ngay dưới: "Chưa xong: **{tên nhiệm vụ}**" trên nền `--warning-soft`.
- Một câu nhận xét (câu tóm tắt của `generalFeedbackText`, 16/26px).
- Dòng thông tin: nhãn tròn so với lần trước ("+14 so với lần trước, kỷ lục mới" `--score-good-soft`; "Bằng lần trước"; "−9 so với lần trước" `--score-mid-soft`; "Lần đầu luyện tình huống này" `--ai-soft`), "Lần #n", "Hoàn thành lúc {dd/MM/yyyy, HH:mm} (giờ Việt Nam)", "Mã buổi #{id}".
- Bản đồ Khám phá (khi có `awardedEkiStampName`): một dòng nền `--nami-soft`: `train` + "Bạn nhận được con dấu ga **{tên}** trên Bản đồ Khám phá" + ghost sm "Mở Bản đồ".
- Phải: `ScoreRing` 136px, triện chồng góc trên phải (theo `hankoStampType`: Master khung đôi "大変 よくできました", Pass "合格", Improve ô nét đứt "精進"), dưới là "{kanjiRank} {tên hạng}" (chữ Hán Noto Serif JP `--ai`). Điện thoại: vòng điểm, triện (đứng cạnh, không chồng) và hạng nằm một hàng.
- Nút (chỉ ở trang đầy đủ): đạt → primary "Thử thách phản xạ 10s" (`timer`) + secondary "Luyện lại kịch bản này" (`replay`); chưa đạt → primary "Luyện lại kịch bản này" + secondary "Ôn n thẻ trước" (`style`, cuộn tới khối "Từ và mẫu câu nên ôn") + ghost "Xem Năng lực cá nhân".

### Tầng 2: điều nên sửa (`#kb-fix`)
- Tiêu đề theo số mục: "Ba/Hai điều nên sửa"; đạt mà chỉ có 1 mục: "Một điều có thể hay hơn"; không có: `EmptyState` "Không phát hiện lỗi cần sửa" (không có lời thoại: "Buổi này không có lời thoại để xem lại").
- Tối đa 3 thẻ, lấy từ các lượt cần lưu ý, xếp lượt "Cần sửa" trước "Cần chú ý" (API chưa cho biết mức ảnh hưởng tới điểm). Mỗi thẻ (`--paper-50`, `--radius-xl`, đệm 22/24px):
  - Số thứ tự tròn `--ai` 32px + tiêu đề = tên khía cạnh lỗi đầu tiên trong `linguisticFeedback` (vd "Sai dạng của tính từ い"); dòng dưới "Lượt n" + nhãn mức chữ trên nền mềm, **không icon** ("Cần sửa" `--score-low`, "Cần chú ý" `--score-mid`) + "72đ · Cấp 2" khi có dùng gợi ý.
  - "Nhân vật hỏi: {câu Nhật} ({nghĩa})".
  - Hai ô cạnh nhau: "Bạn đã nói" (nền `--paper-100`, `JpText` có furigana) và "Nên nói" (nền `--success-soft`, `JpText` + nghĩa). Điện thoại xếp dọc.
  - Dòng lý do: icon `lightbulb` `--ai` + tóm tắt đánh giá của lượt.
  - Hàng thao tác thẳng mép trái với dòng lý do: `IconButton` ghost sm `volume_up` "Nghe câu mẫu", `IconButton` ghost sm `content_copy` "Chép câu", ghost sm "Xem đánh giá đầy đủ"/"Thu gọn" (`expand_more` xoay 180°). Phần mở: `FeedbackItem` từng khía cạnh, "Mẹo văn hoá" khi có, dòng số liệu "Nói qua micro · Độ rõ 82% · Phản xạ 3,4 giây · Nhịp vừa phải" (gõ phím: "Nhập bàn phím · Không có số liệu giọng nói"), hai `AudioPlayer` bar "Bản thu của bạn" / "Mẫu bản xứ Tokyo" (ẩn khi gõ phím).
- Còn lượt cần lưu ý ngoài 3 thẻ: "Còn n lượt cần lưu ý khác." + ghost sm "Xem trong toàn bộ hội thoại" (mở mục Toàn bộ hội thoại ở tầng 3 với lọc "Cần lưu ý" và cuộn tới).
- **"Từ và mẫu câu nên ôn n"** (tờ riêng): bên phải secondary sm "Lưu tất cả (n)" (`bookmark_add`, xong đổi "Đã lưu tất cả") và ghost "Kho thẻ"; một câu hướng dẫn; các từ là nút chip 44px (`aria-pressed`): chữ Nhật + nghĩa nhỏ, icon `bookmark_add` → `check_circle` khi đã lưu (nền `--success-soft`). Lưu xong `Toast` "Đã lưu thẻ vào Flashcard" (code thật giữ nút "Xem trực tiếp trong Flashcard"). Dữ liệu `weakVocabularies` + `weakGrammars`.

### Bước tiếp theo (`#kb-next`)
- Một thẻ gợi ý chính (nền `--ai-soft`): ô chữ Hán 56px, `Badge` nhãn ("Củng cố · N4", "Đề xuất · N4"…) + `JlptBadge`, tên tình huống 19px, mô tả + "Trọng tâm: **…**", primary "Vào kịch bản này"; đạt thì thêm secondary "Thử thách phản xạ 10s". Thẻ chính là tình huống được đánh dấu hàng đầu trong ba tình huống thích ứng (giữ cách tính ở client).
- Ghost sm "Xem thêm n lựa chọn khác" mở danh sách: các bài Shadowing gợi ý ("Shadowing · N5 · 6 câu · tương thích 90%", lý do, "Luyện Shadowing ngay"), hai tình huống còn lại ("Củng cố · N5 · phù hợp 88%", "Vào kịch bản này"), kho học liệu chủ đề ("Mở kho học liệu" → `/learning/topics?topic=…`).

### Tầng 3: chi tiết buổi luyện (`#kb-more`), đóng sẵn
Ba mục mở/thu, mỗi mục là một nút cả hàng (`aria-expanded`) có dòng tóm tắt khi đóng:
1. **"Điểm của bạn đến từ đâu"**: khi đóng hiện 4 số "Nhiệm vụ 67 · Ngôn ngữ 52 · Trôi chảy 44 · Tự chủ 46" (gõ phím: "Trôi chảy Không tính"). Mở ra: câu luật ("Bốn phần cộng lại…" / bản gõ phím), 4 ô điểm có trọng số (40/30/20/10; gõ phím 50/37,5/không tính/12,5), nhãn mức chữ không icon, `ProgressBar`; danh sách nhiệm vụ; bảng "Cách tính điểm tổng" từ `scoreBreakdown.adjustments` (dòng cuối "Điểm tổng" = `overallScore`; không có adjustments thì ẩn bảng).
2. **"Nhận xét chi tiết"**: khi đóng "2 điểm làm tốt, 3 điểm cần cải thiện, 5 điểm nhấn theo lượt". Mở ra: đoạn nhận xét, "Điểm làm tốt" / "Cần cải thiện", "Độ trôi chảy và phát âm" (ẩn khi gõ phím), "Điểm nhấn theo lượt", ghi chú "Nhận xét chỉ hỗ trợ việc học, không thay cho kết quả thi JLPT."
3. **"Toàn bộ hội thoại"**: khi đóng "6 lượt · 4 lượt cần lưu ý". Mở ra: `SegmentedControl` sm Tất cả / Đạt chuẩn / Cần lưu ý (có số đếm), "Mở tất cả đánh giá" / "Thu gọn tất cả", từng lượt (dòng "Nhân vật hỏi", thẻ "Lượt n · Bạn nói" với nhãn mức chữ, `JpText`, công cụ Nghe (khi nói) · Dịch · Furi/Ẩn Furi · Chép · Xem đánh giá, phần đánh giá như mục 9m cũ).

### Phần thưởng của buổi này (`#kb-rew`)
- **Thẻ "Tiến độ kịch bản"** (cả bề ngang): bên trái "Lần #n" (Lora) + `Badge` "Kỷ lục mới", câu tóm tắt `attemptComparison`, bảng nhỏ "Phản xạ trung bình 2,1 giây (lần trước 3,0 giây)", "Nhịp nói Vừa phải (lần trước: Chậm)" (ẩn khi gõ phím). **Bên phải, trong cùng thẻ: hộp quẻ Omikuji** (điện thoại: xuống dưới, ngăn bằng vạch mảnh).
- **Thẻ "Quan hệ với nhân vật"** (cả bề ngang, dưới): ô chữ Hán nhân vật, `aiPersona`, `Badge` info `handshake` `npcRelationshipTitle`, `ProgressBar` "Mức thân thiết" `npcAffinityScore`/100, "Mỗi buổi đạt với nhân vật này tăng thêm 10 điểm thân thiết."

**Hộp quẻ Omikuji** (không có khung, không chữ khi chưa rút):
- Hình: hộp gỗ lục giác vẽ SVG. Gỗ dùng token Credit: thân `--credit-coin`, mặt bên phủ `--credit` (đục 26–42%), ánh sáng giữa mặt trước bằng gradient `--credit`/`--credit-soft`, vân gỗ nét `--credit` mảnh, nắp gradient `--credit-soft` → `--credit-coin`, đế `--credit`. Son `--shu` chỉ ở dây buộc cổ hộp, con dấu tròn trên nhãn và đầu que. Nhãn giấy `--paper-50`, chữ おみくじ Noto Serif JP `--sumi`. SVG đặt `data-theme="hoc-tap"` để giữ chất gỗ cả ở chế độ tối. Que quẻ `--credit-soft`, đầu `--shu`; que được cắt bằng `clipPath` (vùng trên miệng lỗ + lòng lỗ) nên luôn trông như trồi ra từ trong hộp.
- **Kích thước cố định** để thẻ không phình: vùng hộp 280×196px + một dòng chữ cao 36px. Lá quẻ đặt tuyệt đối trong vùng này.
- Trạng thái (dữ liệu `omikujiRank`, `omikujiRewardCredits`, `omikujiClaimedAt`, `omikujiClaimAction`):
  1. **Chưa rút:** hộp đứng giữa vùng; cứ 2,6s lắc một nhịp (−10° → 9° → −7° → 5° → −2,5° → 1°, hơi nảy lên), đầu que ló lên khỏi lỗ theo nhịp, một vòng tròn `--credit-coin` lan ra. Rê chuột / focus: ngừng lắc, nhấc lên 4px. Không hiện chữ; nút có `aria-label` "Lắc hộp để rút quẻ Omikuji, thưởng 3 đến 15 Credit".
  2. **Đang xóc** (~1,4s): hộp lắc liên tục nhịp 0,7s, que lọc xọc trong lỗ. `aria-live` "Đang xóc quẻ".
  3. **Ra quẻ:** hộp trượt sang trái (0,55s) nhường chỗ; que trượt hẳn ra khỏi lỗ (0,6s, hơi bật); 0,45s sau lá quẻ (92px, giấy `--paper-50`, viền son mảnh bên trong, "御神籤", chữ quẻ lớn viết dọc `--shu`, tên Việt) bay ra từ hộp, nảy nhẹ rồi đứng nghiêng 4°, kèm 10 chấm `--shu`/`--credit-coin` bung ra. Dòng chữ: "Quẻ Đại cát".
  4. **Tự nhận Credit:** khoảng 0,9s sau khi ra quẻ gọi `POST /api/roleplay/results/{id}/omikuji` với `saved` (không còn nút chọn "Giữ quẻ / Buộc quẻ"). `aria-live` "Đang cộng Credit". Xong: `Toast` "Đã cộng {omikujiRewardCredits} Credit vào số dư".
  5. **Đã nhận** (mở lại sau): hộp bên trái, que nhô, lá quẻ bên phải, dòng "Quẻ {tên}". Buổi cũ đã "buộc ở chùa" (`tied`) có dải dây vắt ngang lá quẻ.
  6. **Lỗi:** dòng chữ đổi thành "Chưa cộng được Credit." (`--danger`) + ghost sm "Thử lại", cùng chiều cao dòng.
- Số Credit do server trả (大吉 15, 中吉 10, 小吉 5, 吉 5, 末吉 3, 凶 3); giao diện không tự tính. `prefers-reduced-motion`: không lắc, không bay, lá quẻ hiện ngay.

### Cuối trang
Hàng ghost: "Kho Flashcards", "Thư viện kịch bản", "Quay lại Bản đồ" (khi có), "Xem toàn bộ lịch sử". Điện thoại chia hai cột.

### Luồng từng bước (`mode=flow`)
- Cột 720px giữa màn. Đầu: "Bước n/4" + ghost sm "Xem toàn bộ kết quả"; thanh tiến độ 4 đoạn 4px (`--ai` cho bước đã qua); tiêu đề bước (22px): "Kết quả của bạn", "{tiêu đề tầng 2}", "Phần thưởng của buổi này", "Bước tiếp theo".
- Nội dung từng bước dùng lại đúng các khối ở trên (bước 1 là khối kết quả không có hàng nút; bước 2 tầng 2; bước 3 phần thưởng; bước 4 bước tiếp theo).
- Thanh dưới dính đáy: trái `IconButton` secondary 40px `arrow_back` "Quay lại bước trước" (ẩn ở bước 1); phải dòng chữ nhạt "Tiếp theo: {tên bước sau}" + primary "Tiếp" (`arrow_forward`, **rộng theo chữ trên máy tính**); bước 4: "Bạn đã xem hết 4 bước" + "Xem toàn bộ kết quả". Điện thoại: dòng chữ lên trên, "Tiếp" giãn phần còn lại cạnh nút lùi, hai nút thẳng tâm.

### Chuyển động (bắt buộc, không đổi nội dung đột ngột)
- **Đổi bước:** nội dung cũ trượt ra và mờ (0,17s, hướng theo chiều đi), rồi nội dung mới trượt vào (0,34s, `cubic-bezier(.2,.8,.2,1)`): tới thì vào từ phải, lùi thì vào từ trái. Đầu bước và thanh dưới đứng yên, chỉ tiêu đề bước hiện dần. Trong lúc chuyển, bấm thêm bị bỏ qua. Trang cuộn mượt lên đầu.
- **Đổi giữa luồng và trang đầy đủ:** nội dung cũ mờ đi (0,17s), các khối mới nổi lên từ dưới 16px, lệch nhau 50ms.
- **Mở/thu mọi phần** (đánh giá đầy đủ, Dịch, lựa chọn khác, ba mục tầng 3, câu giải thích chỉ số ở 9f): chiều cao chạy mượt bằng lưới `grid-template-rows: 0fr ↔ 1fr` (mở 0,34s, thu 0,28s), nội dung hiện dần sau 60ms, khi đóng `visibility: hidden` để không đọc được bằng trình đọc màn hình; mũi tên xoay 180°.
- **Đổi bộ lọc lượt thoại:** các lượt hiện dần lệch 30ms. **Chip lưu thẻ:** đổi màu mượt 0,2s.
- **Danh sách ↔ chi tiết:** trang cũ trượt ra (0,18s), trang mới trượt vào (0,36s); vào chi tiết từ phải, về danh sách từ trái.
- Tất cả tắt khi `prefers-reduced-motion`. (Prototype dùng mẹo đổi tên keyframe vì giới hạn công cụ; code thật dùng CSS transition/animation bình thường hoặc thư viện chuyển động sẵn có của dự án.)

### Trạng thái
- **Đang tải:** giữ thanh trên; `Skeleton` đúng hình khối kết quả (ô tròn chỗ vòng điểm), tầng 2 (hai thẻ) và dòng "Đang tải chi tiết kết quả hội thoại…".
- **Lỗi:** `Alert` danger "Không thể mở kết quả" + lý do, secondary nút quay lại (cùng nhãn theo nơi đến) và primary "Thử lại".
- **Không có lời thoại:** khối kết quả và tầng 3 "Điểm" vẫn hiện; tầng 2 là `EmptyState` "Buổi này không có lời thoại để xem lại"; ẩn khối từ cần ôn và mục Toàn bộ hội thoại.
- (Ba trạng thái này chưa có bảng hướng B trên canvas; dùng mô tả này.)

**Không đổi:** API, `RoleplayResultDetail`, công thức điểm, cách chọn ba tình huống thích ứng ở client, luật đạt/chưa, luật nhận quẻ (chỉ bỏ bước chọn cách nhận).

**Cần kiểm tra khi làm:** nhận xét, điểm nhấn, lời khuyên quẻ, `coachingAlerts`, "% phù hợp", "% tương thích", tên tình huống và bài Shadowing trong prototype là dữ liệu mẫu; thiếu trường nào thì ẩn dòng đó, không bịa. Bỏ lựa chọn "Buộc quẻ ở chùa" là quyết định thiết kế, cần báo nhóm backend (API vẫn nhận `tied`, giao diện luôn gửi `saved`).

## 9n. Trang Năng lực cá nhân (`/profile/competency`)

Prototype: `prototype/NangLuc.dc.html`, và trong bản tương tác `prototype/KetQuaApp.dc.html` (bấm "Năng lực cá nhân" ở trang chi tiết, "Quay lại" về trang chi tiết) (props `theme`, `mode` = `ok` | `new` | `loading` | `error`, `sel` kỹ năng đang chọn, `df` bộ lọc từ cần ôn, `voice` = `no` khi chưa có lượt nói qua micro, `trend` = `up` | `flat` | `down`, `alert`, `jlpt`; bấm Play để chọn kỹ năng, lọc, lưu thẻ). Canvas **UI_results**: hàng "Năng lực cá nhân" (1440 và 390, sáng và tối, chưa có micro, đang tải, lỗi, học viên mới). Thay toàn bộ giao diện của `LearnerIntelligenceRadarCard` và `LearnerCompetencyView`: bỏ dải tiêu đề nền tối có gradient, con dấu "Đạt/Cần ôn", thanh 10 ô, mọi màu Tailwind rời (`emerald`, `amber`, `rose`, `sky`, `#0F172A`…), nhãn IN HOA, ký tự ➔ ← →.

**Ý chính:** trả lời ba câu theo thứ tự đọc: tôi đang ở đâu (biểu đồ + điểm), yếu nhất ở đâu và luyện thế nào (kỹ năng thấp nhất được chọn sẵn), làm gì tiếp (tình huống gợi ý, từ cần ôn). Biểu đồ, danh sách kỹ năng và phần chi tiết là **một khối nối với nhau**: chọn ở đâu thì hai chỗ kia cùng đổi.

**Theme và màu:** gốc trang đặt `class="kq-theme"` và `data-theme` (`hoc-tap` / `hoc-tap-dem`), import `tokens/ket-qua-theme.css` như 9f, 9m. Quy tắc màu giống Kết quả: `--ai` cho thứ bấm được và đường "Bạn" trên biểu đồ, `--score-*` chỉ cho số và mức, không dùng màu ngoài token.

**Khung trang:** thanh bên như mục 2, mục "Kết quả" đang chọn (điện thoại: `AppHeader` + `BottomNav` giá trị `results`). Cột nội dung tối đa 1040px. Đầu trang: `IconButton` secondary `arrow_back` "Quay lại" (về trang trước theo lịch sử, không có thì `/roleplay/results`), tiêu đề "Năng lực cá nhân" 30/38px đậm, bên phải "Cập nhật {lastPracticedAtUtc}" 13px `--sumi-muted`. Bỏ breadcrumb "Hồ sơ › …" và hai nút "Lịch sử hội thoại", "Quay lại Hồ sơ".

**1. Nhắc nhở** (chỉ khi có `coachingAlerts`, tối đa 2): `Alert` theo `severity` (danger → `danger`, warning → `warning`, positive → `success`), tiêu đề `title`, nội dung `message`. Không còn tự sinh nhắc nhở ở client (khối "Lỗi hay gặp" và "Nền tảng hội thoại cần củng cố" cũ): lỗi hay lặp lại đã hiện ở danh sách từ cần ôn.

**2. Khối Hồ sơ** (một tờ `--paper-50`, viền `--line`, `--radius-xl`):
- Đầu khối: "Hồ sơ sau {totalSessionsCompleted} buổi Hội thoại AI" (16px đậm), bên phải "{totalPracticeTurns} lượt nói, {voicePracticeTurns} lượt qua micro" (chưa có micro: "…, chưa có lượt qua micro").
- **Sáu kỹ năng, cùng thang xx/100**, thứ tự cố định (cũng là thứ tự đỉnh biểu đồ theo chiều kim đồng hồ từ trên):

  | Kỹ năng | Lấy từ | Câu giải thích |
  |---|---|---|
  | Phản xạ | `speakingReflexIndex` | Bạn mở lời nhanh đến đâu sau khi nhân vật nói xong. |
  | Trợ từ | `particleAccuracyRate` | Mức dùng đúng は, が, を, に, で trong câu bạn nói. |
  | Kính ngữ | `keigoCommandScore` | Mức nói lịch sự đúng với từng người trong tình huống. |
  | Nhịp nói | `averageMoraRate` → `min(100, round(mora / 6 × 100))`, hiện thêm "4,6 âm/giây" | Số âm mỗi giây khi bạn nói qua micro. Nói tự nhiên khoảng 4 đến 6 âm/giây. |
  | Tự tin | `communicativeConfidenceScore` | Bạn nói trọn câu, dứt khoát, ít ngập ngừng đến đâu. |
  | Tự chủ | `100 − hintDependencyRate` | Tỉ lệ lượt bạn tự nói, không mở gợi ý hay xem dịch. |

  Tên dùng thống nhất với trang Kết quả (đổi "Thích ứng văn phong" → "Kính ngữ", "Độ chuẩn trợ từ" → "Trợ từ", "Nhịp điệu phát âm" → "Nhịp nói"…). Trợ từ và Tự chủ hiện "/100", không dùng %. Mức: ≥ 80 "Tốt" `--score-good`, ≥ 60 "Khá" `--score-mid`, < 60 "Cần luyện thêm" `--score-low` (thay thang 75/50 cũ để khớp 9f). Nhịp nói khi `hasVoiceData` = false (hoặc `averageMoraRate` = 0): "Chưa đo", không tính vào điểm tổng hợp, không tính kỹ năng thấp nhất.
- **Cột trái: biểu đồ lục giác** (SVG, rộng 400px; điện thoại tối đa 360px, nằm trên): 4 vòng lưới và 6 nan `--line`; vòng mốc 80/100 nét đứt `--line-strong`; vùng "Bạn" nền `--ai` 12% + viền `--ai` 2px, mở trang thì phóng từ tâm ra (~0,7s). Đỉnh là chấm tròn viền `--ai` (kỹ năng thấp nhất viền `--score-low`), đỉnh đang chọn tô đặc và to hơn. Nhãn mỗi đỉnh là HTML đặt tuyệt đối quanh SVG (tên 13px + số Lora 16px; số thấp nhất màu `--score-low`; chưa đo ghi "Chưa đo" `--sumi-faint`); bấm nhãn hoặc đỉnh để chọn. Dưới biểu đồ chú thích "— Bạn  - - Mốc 80/100". SVG có `role="img"` và `aria-label` liệt kê đủ 6 số.
- **Cột phải:** "Điểm tổng hợp" = trung bình các kỹ năng đã đo (như code hiện tại), số Lora 600 52px + "/100", bên cạnh mức (chấm + chữ), dòng "Trình độ ước tính" + `JlptBadge` sm (chỉ khi API trả `estimatedJlptLevel`, **không tự suy ở client**) và xu hướng theo `proficiencyTrend`: `trending_up` "Đang tiến bộ" `--score-good`, `trending_flat` "Ổn định" `--sumi-muted`, `trending_down` "Đang giảm" `--score-mid`. Kẻ ngang, rồi 6 dòng kỹ năng, mỗi dòng là một nút (`aria-pressed`): tên 14px (dưới tên: "Thấp nhất" `--score-low` 12px đậm cho kỹ năng thấp nhất, hoặc "4,6 âm/giây" cho Nhịp nói), thanh mảnh 4px (`--ai`, thấp nhất `--score-low`, chưa đo là nét đứt), số Lora 20px + "/100", mức chấm + chữ. Dòng đang chọn và rê chuột: nền `--paper-100`.
- **Chi tiết kỹ năng đang chọn** (dải chân khối, nền `--paper-100`, kẻ trên; mặc định chọn kỹ năng thấp nhất): tên 18px đậm + "49/100 · ● Cần luyện thêm", câu giải thích 14px muted, hai cột "Nhận xét" (`aiCoaching.axisInsights[axisId].diagnosticVi`) và "Cách luyện" (`drillMethodVi`), thiếu thì dùng câu mặc định đang có trong code. Bên phải nút secondary "Luyện kỹ năng này" (`play_arrow`, giữ logic `handleTriggerAxisDrill`); Nhịp nói chưa đo thì nút là "Luyện có micro" (`mic`). Đổi kỹ năng thì nội dung hiện dần (~0,26s), vùng có `aria-live="polite"`.

**3. "Nên luyện tiếp"** (h2 20px): 3 thẻ ngang (điện thoại xếp dọc) từ `recommendedScenarios` của adaptive-context (cách chọn dự phòng giữ như code hiện tại). Mỗi thẻ: nhãn theo `tier` (Core "Nên làm trước" màu `--ai`, Consolidate "Củng cố", còn lại "Nâng cao") + `JlptBadge` sm, tên tình huống 17px đậm, lý do `reasonVi` 14px muted, nút. Thẻ đầu nền `--ai-soft`, nút primary "Luyện ngay" (`play_arrow`), là nút chính duy nhất của trang; hai thẻ sau nút secondary "Luyện". Bỏ ảnh, phần trăm "phù hợp", tag "Đề xuất · N5" dạng chip.

**4. "Từ và mẫu câu cần ôn"** + tổng số (từ `dueReviewItems`, chỉ hiện khi có mục):
- Thanh lọc một hàng kẻ dưới: tab gạch chân "Tất cả n · Cần ôn n · Từ vựng n · Mẫu câu n" (cùng kiểu tab 9f), bên phải ghost "Mở thẻ đã lưu" (`bookmarks`, → `/flashcards/bookmarks`).
- Danh sách một tờ, mỗi dòng: chữ Nhật Noto Sans JP 18px, dưới là "Từ vựng · {nghĩa}" hoặc "Mẫu câu · {nghĩa}" 13px muted; cột mức nhớ 4 vạch 4px (đầy theo `stability` như code cũ: ≥ 6 → 4, ≥ 3 → 3, ≥ 1,5 → 2, còn lại 1; vạch đầy `--score-mid` nếu `isDueForReview`, `--score-good` nếu không) + "Mức nhớ n/4"; cột trạng thái "Cần ôn hôm nay" `--warning` đậm hoặc "Ôn lại {nextRecommendedReviewUtc}" muted, thêm "Hay sai · n lần" `--score-low` 12px khi `lapses` ≥ 2; cuối dòng `IconButton` "Nghe" (`volume_up`) và "Lưu thẻ" (`bookmark`, `active` khi đã lưu). Lưu xong hiện `Toast` success "Đã lưu thẻ {từ}" + "Ôn trong mục Flashcard › Thẻ đã lưu." (3 giây); bỏ lưu không cần Toast.
- Hiện 5 dòng đầu, nút ghost "Xem thêm n mục" thay cho phân trang ← Trước / Sau →. Lọc không ra: `EmptyState` compact "Không có mục nào ở đây".
- Bỏ câu "Đã hoàn thành n phiên / Tổng lượt nói" ở chân trang cũ (đã có ở đầu khối Hồ sơ).

**5. Trạng thái:** đang tải (khung Hồ sơ với hình tròn và 6 vạch `Skeleton`, `aria-busy`), lỗi (`Alert` danger "Không tải được năng lực cá nhân" + secondary "Thử lại"), học viên mới `totalSessionsCompleted` = 0 (`EmptyState` `insights` "Chưa có dữ liệu năng lực" + primary "Chọn tình huống để luyện", không hiện biểu đồ toàn số 0), chưa có micro (Nhịp nói "Chưa đo" như trên).

**Điện thoại (≤ 760px):** đầu trang xuống dòng, dòng "Cập nhật" nằm dưới tiêu đề. Khối Hồ sơ một cột: biểu đồ, điểm tổng hợp (42px), 6 dòng kỹ năng dạng "tên · mức · số" trên, thanh dưới. Chi tiết xếp dọc, nút giãn hết chiều ngang. Thẻ gợi ý xếp dọc. Từ cần ôn: tab cuộn ngang được, mỗi dòng "chữ + nghĩa | nút" trên, "mức nhớ | trạng thái" dưới. Toast cách đáy 84px (trên `BottomNav`). Không cuộn ngang ở 390px.

**Chuyển động:** vùng "Bạn" phóng từ tâm và các thanh chạy từ 0 khi vào trang; đổi kỹ năng: nội dung chi tiết hiện dần, đỉnh và nhãn đổi mượt; đổi tab từ cần ôn: các dòng hiện dần lệch 30ms. Tắt hết khi `prefers-reduced-motion`.

**Giữ nguyên:** API `getIntelligenceProfile`, `/api/learner/adaptive-context`, cách chọn tình huống gợi ý, lưu thẻ (`flashcardService.toggleBookmark` + sự kiện `jcap_bookmarks_updated`), phát âm (`scenarioVoiceService.playAiSpeech`), route `/profile/competency`.

## 9o. Phòng Hội thoại AI: Sổ hai trang (`/scenarios/practice/:sessionId`, `RoleplayPracticeView`), bản chốt

Prototype: `prototype/PhongHoiThoai.dc.html` (props `state`, `tab` = `notes` | `eval` | `vocab` | `gram`, `page` = `chat` | `notes` cho điện thoại, `theme` = `phong-luyen` | `phong-luyen-dem`, `err` cho lỗi micro và màn lỗi vào phòng, `q` = `off` | `short` cho hết hạn mức Gói tháng, `admin` = `yes` cho phiên kiểm thử, `toast`, `sel` = chỉ số câu đang chọn; bấm Play để thử tab, Cài đặt, Kết thúc, Rời phòng, Đổi giọng, Nghe lại, Dịch, Furi, mở gợi ý, gõ chữ, cuộn lên). Canvas **UI_hoi_thoai_AI**, phần "L phát triển · Sổ hai trang" và hàng "Bổ sung trạng thái chức năng": 54 bảng 1440 và 8 bảng 390, sáng và tối. Mô tả nghiệp vụ đầy đủ: `BRIEF-hoi-thoai-ai.md`. **Mục này thay mục 9** (bố cục ba cột cũ và `ConversationRoom.dc.html` không dùng nữa).

`state` của prototype: `default`, `eval`, `sensei`, `hint`, `rec`, `reflex`, `settings`, `vocab`, `done`, `credit`, `completed`, `endEarly`, `endDone`, `pause`, `voice`, `finishing`, `loading`, `error`, `deduct` (vừa trừ điểm Tự chủ), `proactive` (gợi ý chủ động), `typed`, `draft`, `processing` (hàng nhập), `micError` (+ `err` = `denied` | `nodevice` | `unsupported` | `network` | `nospeech` | `noise`), `lowCredit`, `quota` (+ `q`), `hintError`, `endError`, `doneBusy`, `empty` (chưa có lượt nói), `thinking`, `speaking`, `scrolled`, `crash` (ErrorBoundary), `closed` (khép lại tự nhiên), `remind`; `error` + `err="notfound"` cho phiên không tồn tại. `toast` = `save` | `unsave` | `saveFail` | `loaded` | `handsOn` | `handsOff` | `copy` | `voice` | `remind`.

**Ý chính:** phòng là một cuốn sổ mở hai trang trên mặt bàn. Trang phải (rộng hơn) là **Hội thoại**, trung tâm của phòng. Trang trái là **Ghi chép** của buổi, đổi nội dung bằng 4 tab gắn ở mép trái cuốn sổ. Không còn thanh trên toàn trang trên máy tính: mỗi nút nằm ngay cạnh thứ nó điều khiển. Mỗi nội dung chỉ xuất hiện ở **một** chỗ (không lặp giữa Ghi chép, Đánh giá, Từ vựng).

**Theme và màu:** chế độ sáng dùng bảng giấy ấm của `tokens/ket-qua-theme.css` (gốc phòng `class="so kq-theme"`, `data-theme="hoc-tap"`), chế độ tối đặt `data-theme="phong-luyen-dem"` (quyết định 12/2026: prototype vẽ bằng `phong-luyen` xanh lạnh, bản chốt là giấy ấm như canvas; code dùng `roomRootProps`). Chỉ dùng token trong `tokens.css` và `ket-qua-theme.css`; bỏ hết màu Tailwind rời (indigo, amber, emerald, rose), `#FFFDF7` của bong bóng Sensei, chữ "xu" (đổi thành "Credit"), nhãn IN HOA, emoji. Không dùng con dấu kanji làm icon: trạng thái dùng icon Material Symbols (`check`, `check_circle`, `school`…); con dấu 済 chỉ còn ở lớp phủ "Đang hoàn tất phiên".

**Khung (máy tính, > 760px):**
- Mặt bàn: nền `--paper-100` của theme, đệm 20px trên, 20px phải, 18px dưới, **64px trái** (chừa chỗ cho tab cạnh sổ). Cuốn sổ cao hết màn, rộng tối đa 1340px, giữa màn.
- Cuốn sổ: `display:grid; grid-template-columns: minmax(0,1fr) minmax(0,1.32fr)`, nền `--paper-50`, viền `--line`, bo 22px, `--shadow-md`. Gáy sổ là bóng đổ vào trong ở hai mép giáp nhau (inset shadow màu `--scrim`), kẻ dọc `--line` giữa hai trang. Mỗi trang cuộn riêng.
- **Tab cạnh sổ** (gắn ngoài mép trái trang Ghi chép, cách đỉnh 64px): 4 tab dọc rộng 44px, chữ dọc đọc từ dưới lên (`writing-mode: vertical-rl` + xoay 180°), icon trên chữ: Ghi chép (`edit_note`), Đánh giá (`analytics`), Từ vựng (`translate`), Ngữ pháp (`menu_book`). Tab thường nền `--paper-200`, chữ `--sumi-muted`; rê chuột nhích ra 2px; tab đang mở nền `--paper-50` liền với trang, chữ `--ai`, nhích 3px. Dùng `role="tablist"`/`aria-selected` hoặc nút `aria-pressed`.

**Trang trái: Ghi chép**
- **Nhãn bìa** (đầu trang, kẻ dưới): `IconButton` ghost `arrow_back` "Rời phòng" (mở hộp thoại Tạm dừng, không thoát ngay), tên kịch bản 15px đậm + `JlptBadge` sm, dòng phụ "{tên nhân vật}, {vai}" 12px `--sumi-faint`.
- **Tiêu đề trang:** chữ Nhật mincho đậm màu `--shu` ("メモ") + tên tab đang mở ("Ghi chép của buổi" / "Đánh giá lượt nói" / "Từ vựng trọng tâm" / "Ngữ pháp trọng tâm").
- **Tab Ghi chép** chỉ có hai khối:
  1. **Nhiệm vụ hội thoại:** đầu khối "Nhiệm vụ hội thoại" + "**2/4** hoàn thành". Thanh tiến độ chia đúng số nhiệm vụ (mỗi đoạn cao 6px, cách 4px): xong `--success`, đang làm tô 30% `--ai` trên nền `--ai-soft`, chưa làm `--paper-300`. Dưới là danh sách các bước nối bằng đường dọc 2px (đoạn đã qua `--success`, còn lại `--line`). Mỗi hàng: vòng 28px (xong: nền `--success` + icon `check`; đang làm: viền `--ai` 2px + số, quầng `--ai-soft`; chưa làm: viền `--line-strong` + số mờ), tên nhiệm vụ, nhãn chữ cuối hàng "Đã xong" / "Vừa xong" `--success`, "Đang làm" `--ai`, "Chưa làm" `--sumi-faint` (trạng thái không chỉ dựa vào màu). Hàng đang làm có nền `--ai-soft` bo 12px và một dòng mô tả việc cần làm nếu kịch bản có trường mô tả (không có thì bỏ dòng, **không tự sinh**). Nhiệm vụ vừa xong: vòng tròn bật lên ~0,45s. Danh sách là `<ol>`, hàng đang làm `aria-current="step"`, thanh tiến độ `role="progressbar"`.
  2. **Câu cần sửa** + số đếm: chỉ là **mục lục**, không chép lại nội dung đánh giá. Mỗi mục là một nút: "Câu {n}" + nhãn lỗi (viên `--warning-soft`/`--warning`, ví dụ "Thể văn (Lệch vai vế)"), câu gốc của học viên (JpText sm), bên phải "Xem cách sửa ›" `--ai`. Bấm → mở tab Đánh giá đúng câu đó (điện thoại: chuyển sang trang Ghi chép rồi mở Đánh giá). Không có câu nào thì ẩn khối.
  - Không đặt từ mới, ngữ pháp hay dòng "Hỗ trợ đã dùng / Tự chủ" ở tab này.
- **Tab Đánh giá** (một câu của học viên, mặc định câu gần nhất; bấm bong bóng của mình hoặc "Đánh giá" dưới bong bóng cũng mở tab này):
  - Thanh chuyển câu "‹ Câu 3 / 3 của bạn ›".
  - Thẻ "Câu của bạn" (nền `--ai-soft`, câu + nghĩa) kèm chip nguồn "Nói qua micro" / "Nhập bàn phím".
  - Nhận xét tóm tắt một câu có icon và nhãn mức (Tự nhiên / Lưu ý / Cần sửa).
  - Câu chưa tự nhiên: thẻ "Cách diễn đạt tự nhiên hơn" (nền `--success-soft`, câu + nghĩa, "Nghe câu mẫu", "Chép câu mẫu" → Toast "Đã sao chép câu mẫu"). Câu đã tốt: thay cả thẻ bằng dòng icon `verified` "Câu nói của bạn đã tự nhiên như người bản xứ." nền `--success-soft`.
  - "So sánh phát âm": câu gõ phím thì thay trình phát "Giọng bạn" bằng ô viền đứt icon `keyboard` "Lượt này nhập phím (không ghi âm). Hãy dùng nút Nói để nghe lại và so sánh phát âm."; trình phát "Mẫu Tokyo" luôn có. Câu nói qua micro thêm ba ô số "Độ rõ giọng nói", "Lưu loát", "Nhịp điệu" (Chậm / Hơi chậm / Vừa phải / Nhanh); hai dòng nhận xét tốc độ (icon `speed`) và độ trễ (icon `timer`); khối "Điểm cần chú ý về phát âm" (nền `--warning-soft`, danh sách) chỉ khi có.
  - "Độ tự chủ lượt này: x/100"; ghi chú cuối "Phân tích chi tiết ngữ pháp, trợ từ và từ vựng có ở trang Kết quả phiên."
  - Chưa có lượt nói: `EmptyState` icon `forum` "Chưa có lượt nói" + "Nói hoặc gõ câu đầu tiên ở trang Hội thoại. Bấm vào một câu bất kỳ của bạn để xem đánh giá chi tiết."
- **Tab Từ vựng:** lưới 2 cột thẻ (chữ Nhật có furigana, từ loại, nghĩa, "Nghe", "Lưu vào Flashcard" / "Bỏ lưu" với icon `bookmark` tô đặc khi đã lưu → Toast "Đã lưu thẻ" có "Xem ngay"). Cuối: liên kết "Kho Flashcard đã lưu · Mở xem" → `/flashcards/bookmarks`. Rỗng: "Chưa có từ vựng cho cấp độ này."
- **Tab Ngữ pháp:** danh sách thẻ (mẫu câu Noto Sans JP 18px, công thức `--ai`, nghĩa, "Ví dụ mẫu" + câu, nút Nghe, Lưu).

**Trang phải: Hội thoại**
- **Đầu trang (cao 58px):** "会話" mincho `--shu` + "Hội thoại", vạch mảnh, chuỗi ("🔥" là icon `local_fire_department` `--shu` + "**2** chuỗi", chỉ hiện khi ≥ 2). Bên phải theo thứ tự:
  - Badge phản xạ (chỉ ở chế độ phản xạ): viên `--warning-soft`, icon `timer` + "0:07", gạch chân chạy ngược 10 giây; `role="timer"`, `aria-label="Còn 7 giây"`.
  - **Cụm công cụ** (một khung chung cao 36px, nền `--paper-100`, viền `--line`, bo 12px, ngăn bằng vạch mảnh): "Rảnh tay" (icon `hearing` `--ai` + chữ; bật: nền `--ai`, chữ `--on-ai`, `aria-pressed`), Cài đặt (chỉ icon `tune`, `aria-label` "Cài đặt hỗ trợ luyện tập", `title` "Cài đặt"; đang mở: nền `--ai`), Credit (icon `toll` `--credit` + "**120** Credit"; sắp hết: số `--warning`; hết: chữ `--danger`; bấm sang trang Credit). **Admin** (phiên kiểm thử, không bị trừ Credit): ô này thành icon `science` `--ai` + "Kiểm thử · miễn Credit" chữ `--sumi-muted`, không bấm được.
  - Nút **"Kết thúc"** (icon `logout`, cao 36px, bo 12px, nền `--danger-soft`, viền `--danger` 45%, chữ `--danger` đậm; rê chuột: nền `--danger` chữ trắng) → hộp thoại Kết thúc sớm. Khi xong mọi nhiệm vụ đổi thành **"Hoàn thành phiên"** (icon `check_circle`, nền `--success`, chữ `--paper-50`, nhịp quầng sáng nhẹ 2,4s) → hộp thoại Hoàn thành.
- **Popover Cài đặt** (rộng 380px, mở xuống dưới nút, canh phải; `role="dialog"`; Esc và bấm ra ngoài thì đóng): tiêu đề "Cài đặt hỗ trợ luyện tập" + ✕; bốn hàng có ô icon 36px nền `--ai-soft`: (1) "Tự động phát giọng AI" + mô tả "{nhân vật} nói xong mỗi lượt sẽ tự đọc to" + `Switch`; (2) "Tốc độ đọc của AI" + mô tả "Chậm lại khi câu dài hoặc từ mới nhiều" + `SegmentedControl` 0.85x Chậm / 1.0x Chuẩn / 1.15x Nhanh; (3) "Âm thanh nền" (icon `music_note`) + mô tả "Âm thanh nền nhẹ theo bối cảnh kịch bản" (một câu chung cho cả 6 bối cảnh: quán ăn, nhà ga, quán cà phê, văn phòng, cửa hàng tiện lợi, truyền thống) + `Switch`; (4) nút cả hàng: avatar nhân vật, "Nhân vật và giọng đọc", "{nhân vật} · {giọng} ({vùng})", "Đổi ›" → hộp thoại Đổi nhân vật và giọng. Chấm báo trên nút Cài đặt khi khác mặc định (nếu muốn giữ).
- **Dòng hội thoại** (đệm 14px 28px, bong bóng tối đa 88% bề rộng):
  - Câu AI bên trái: avatar nhân vật 28px (tĩnh), tên, bong bóng nền `--paper-50` viền `--line` bo `4px 18px 18px 18px`; câu mới nhất viền `--ai`. Công cụ dưới bong bóng (chỉ hiện sẵn ở câu AI cuối và câu đang chọn; câu khác hiện khi rê chuột hoặc focus):
    - "Nghe lại" có ba trạng thái: thường (icon `volume_up`); "Đang tạo giọng…" (vòng xoay nhỏ, `aria-busy`); "Đang phát…" (nền `--ai-soft`, chữ `--ai`, icon `stop` + 5 vạch sóng âm, bấm để dừng).
    - "Dịch" / "Ẩn dịch" kèm viên nhỏ báo **trước** mức trừ: "Miễn phí" ở lần đầu, "-5đ" các lần sau, "0đ" khi đã trừ đủ 20đ; `title` "Lần đầu miễn phí, các lần sau -5đ Tự chủ (tối đa -20đ)". Nghĩa hiện dưới vạch mảnh.
    - "Ẩn Furi" (đang hiện furigana, `aria-pressed=true`) / "Furi" (đang ẩn): bật tắt furigana của riêng câu đó qua prop `furigana` của `JpText`. Câu của học viên có nút này giống vậy.
  - Câu học viên bên phải: nhãn "Bạn" + chip "Lưu ý" (`--warning-soft`) / "Cần sửa" (`--danger-soft`), câu tốt không có chip; bong bóng nền `--ai-soft` bo `18px 4px 18px 18px`, đang chọn viền `--ai`; công cụ "Gõ phím" hoặc "91% rõ", "Furi", "Đánh giá", "Giọng bạn".
  - Sensei: nút nhỏ dưới bong bóng (icon `school` + "Lưu ý: Thể văn (Lệch vai vế)"), mở bong bóng phụ "Trợ lý Sensei · Gợi ý điều chỉnh sắc thái" (nền `--paper-100`, không còn `#FFFDF7`): giải thích, "Mẫu câu chuẩn tự nhiên" + nghĩa, "Nạp câu này" (đưa vào ô nhập), ✕.
  - Mốc nhiệm vụ: dòng giữa có hai vạch mảnh hai bên, icon `check_circle` + "Đã đạt: {nhiệm vụ}" `--success`. **Thay cho banner confetti** trong brief 7.3.
  - **Avatar động của nhân vật (quyết định vị trí):** đặt ở **dòng trạng thái cuối dòng hội thoại**, ngay dưới lượt mới nhất: avatar 40px tròn (viền `--line`, khi đang nói viền `--ai`) + "**Tanaka** đang chờ bạn trả lời" / "đang suy nghĩ…" (ba chấm nhảy) / "đang nói…". Avatar trong bong bóng giữ tĩnh 28px. Ba trạng thái của avatar động: yên (chớp mắt mỗi ~4s), nghĩ (đầu nghiêng nhẹ qua lại), nói (miệng mở/khép theo giọng; nối với sự kiện phát âm thanh thật). Mở phòng: cúi chào một lần ~1,4s. Dòng có `role="status"` `aria-live="polite"`. Ẩn khi đã xong mọi nhiệm vụ hoặc cuộc nói chuyện đã khép lại.
  - Sau khi học viên gửi câu: bong bóng của học viên hiện ngay, dưới bong bóng là vòng xoay nhỏ + "Đang chấm câu này…" thay cho hàng công cụ; dòng trạng thái chuyển "đang suy nghĩ…"; nút Gửi tắt cho tới khi AI trả lời.
  - Tự cuộn xuống lượt mới. Khi học viên đã cuộn lên quá ~160px so với đáy: nút tròn 40px `arrow_downward` (nền `--paper-50`, viền `--line`, `--shadow-md`, chữ `--ai`, `aria-label` "Xuống lượt mới nhất") nổi ở góc phải ngay trên đáy trang; bấm thì cuộn mượt xuống đáy và ẩn nút.
- **Đáy trang Hội thoại** (từ trên xuống, chỉ hiện khối cần):
  - Banner xong hết nhiệm vụ (nền `--success-soft`): vòng tròn `--success` + `check`, "Đã hoàn thành 4/4 mục tiêu", "Bạn vẫn có thể nói lời chào tạm biệt để thêm điểm ấn tượng.", nút "Hoàn thành và xem kết quả" (`--success`); bấm thì nút khoá, vòng xoay + "Đang tổng kết…" (`aria-busy`). Học viên vẫn nói tiếp được.
  - **Lỗi khi kết thúc phiên:** lớp phủ 済 đóng lại, hội thoại giữ nguyên, ngay trên hàng nhập là dòng nền `--danger-soft` `role="alert"`: "**Chưa lưu được kết quả phiên.** Hội thoại vẫn được giữ nguyên. Kiểm tra kết nối rồi thử lại." + nút sm "Thử lại".
  - Banner khép lại tự nhiên (khi AI kết thúc cuộc nói chuyện dù chưa đủ nhiệm vụ; nền `--sora-soft`, vòng `--ai` + icon `waving_hand`): "Cuộc hội thoại đã khép lại tự nhiên", "Tanaka đã chào tạm biệt. Bạn đạt 3/4 mục tiêu, có thể kết thúc để xem kết quả.", nút "Hoàn thành và xem kết quả". Nút Kết thúc trên đầu trang cũng đổi thành "Hoàn thành phiên".
  - Dòng phản xạ: icon `lock` + "Chế độ phản xạ nhanh: gợi ý tạm khoá. Trả lời trong 10 giây." `--warning`; nút Gợi ý bị `disabled`.
  - **Thẻ gợi ý 3 cấp** (mở từ nút Gợi ý, nền `--paper-50`, `--shadow-md`, bo 18px): đầu thẻ "Gợi ý · Điểm Tự chủ hiện tại: 85/100" + ✕. Ngay dưới, trước cấp 1, là dòng **"Ý cần diễn đạt: {câu tiếng Việt}"** (nền `--ai-soft`, icon `flag` `--ai`, chữ đậm cho nhãn): câu học viên cần nói, mặc định là nhiệm vụ đang làm. Mỗi cấp đã mở là một khối (số cấp, tên "Từ khoá" / "Khung câu" / "Câu mẫu", nội dung tiếng Nhật, nghĩa, nút nghe, "Dùng câu này" → đưa câu vào ô nhập + Toast "Đã nạp câu vào ô nhập"); cấp tiếp theo là một hàng "Mở · Lần đầu -40đ, sau đó -60đ" để học viên thấy mức trừ **trước khi** bấm. Đang tải: `Skeleton`. **Lỗi lấy gợi ý:** thay các cấp bằng khối nền `--danger-soft` (icon `cloud_off`): "Không lấy được gợi ý lúc này", "Chưa trừ điểm Tự chủ. Kiểm tra kết nối rồi thử lại.", nút sm "Thử lại"; không trừ điểm.
  - **Gợi ý chủ động** (học viên im lặng lâu, chưa mở gợi ý; nằm ngay trên hàng nhập): khối nền `--paper-50` viền `--line` bo 16px: avatar 28px, "Tanaka đang chờ bạn. Cần gợi ý đối đáp không?", nút primary sm icon `lightbulb` "Xem gợi ý (lần đầu 0đ)" (mở thẻ gợi ý cấp 1), nút ✕ "Bỏ qua". Điện thoại: nút xuống dòng giãn hết ngang.
  - **Trừ điểm Tự chủ ngay lúc xảy ra:** không dùng viên bay giữa màn. Chip nhỏ "-15đ Tự chủ" (nền `--warning-soft`, chữ `--warning` đậm 12px, `--shadow-sm`) bật lên ngay phía trên nút vừa gây trừ (nút Gợi ý khi mở cấp có phí, nút Dịch khi dịch lần thứ hai trở đi), nổi lên rồi mờ dần ~1,6s, `role="status"`. Lần mở miễn phí không hiện chip.
  - **Dòng "Hỗ trợ đã dùng"** (ngay dưới hàng nhập, chỉ hiện khi đã dùng ít nhất một hỗ trợ; 12px `--sumi-muted`, icon `support`): "Hỗ trợ đã dùng: Gợi ý cấp 2 · Xem dịch 2 lần (-5đ)", canh phải "Tự chủ tối đa **80**/100" (sàn 20).
  - **Sắp hết Credit** (ngay trên hàng nhập): dòng nền `--warning-soft` bo 14px, icon `toll` `--warning`, "**Sắp hết Credit.** Còn 8 Credit, đủ cho khoảng 2 đến 4 lượt nói.", nút sm "Nạp thêm"; số Credit trên đầu trang chuyển `--warning`.
  - **Không thể nói tiếp vì Credit hoặc Gói tháng** (thay hàng nhập): khối nền `--paper-100` bo 18px, ô icon `toll` nền `--credit-soft`, tiêu đề + dòng phụ, hai nút như code: "Gói hội viên" (secondary, sang trang gói) và "Nạp Credit" (primary, sang trang Credit). Ba biến thể tiêu đề (không ghi ngày làm mới, không dùng chữ "token"):
    - (a) "Đã hết hạn mức của Gói tháng. Tự dùng Credit dự phòng đang tắt." + "Nạp Credit hoặc xem Gói hội viên để luyện tiếp. Tiến độ buổi này đã được lưu."
    - (b) "Đã hết hạn mức của Gói tháng và không đủ Credit dự phòng (x/5)." + "Cần tối thiểu 5 Credit cho một lượt nói. Tiến độ buổi này đã được lưu."
    - (c) Không có gói: "Bạn chưa đủ Credit để trò chuyện với AI (x/5)" + dòng phụ như (b).
  - Phiên đã hoàn thành trước đó (thay hàng nhập): vòng `--success` + `check`, "Phiên luyện tập đã hoàn thành", "Kết quả đã được chấm và lưu lại.", nút primary "Xem kết quả đánh giá".
  - **Lỗi micro** (ngay trên hàng nhập, `role="alert"`, mỗi dòng: icon, câu đậm nêu lỗi, câu hướng dẫn, nút sm "Thử lại"):
    - Nền `--danger-soft`, icon `mic_off`, nút mic chuyển `mic_off` nền `--danger-soft` và bị khoá: "Trình duyệt đang chặn micro. Bấm biểu tượng ổ khoá cạnh thanh địa chỉ, cho phép Micro rồi thử lại. Bạn vẫn có thể gõ phím." · "Không tìm thấy micro. Kiểm tra tai nghe hoặc micro đã cắm chưa rồi thử lại. Bạn vẫn có thể gõ phím." · "Trình duyệt này chưa hỗ trợ thu âm. Hãy mở bằng Chrome, Edge hoặc Safari bản mới, hoặc gõ phím."
    - Nền `--danger-soft`, icon `wifi_off`, mic vẫn bấm được: "Không kết nối được máy chủ nhận diện giọng nói. Kiểm tra mạng rồi bấm Nói lại, hoặc gõ phím." (code đang báo lỗi trình duyệt không hỗ trợ bằng `alert()`: đổi sang dòng này, không dùng `alert()`).
    - Nền `--warning-soft` (mic vẫn dùng được): "Chưa nghe rõ câu vừa nói. Nói to và gần micro hơn rồi thử lại. Lượt này chưa bị trừ." (icon `hearing_disabled`) · "Âm thanh bị nhiễu. Câu chưa được gửi và chưa trừ lượt thoại. Tìm chỗ yên tĩnh hơn rồi nói lại." (icon `graphic_eq`).
  - **Hàng nhập** (một thanh bo tròn viền `--line-strong`, cao ~56px): "Gợi ý" (icon `lightbulb`), mic "Nói" (viên `--ai-soft`, chấm nhỏ trạng thái bộ nhận diện: `--success` máy chủ, `--warning` trình duyệt), ô nhập ("Nhập câu trả lời bằng tiếng Nhật hoặc bấm Nói", Enter gửi), nút "Gửi" primary. Các trạng thái:
    - **Đã gõ chữ:** cuối ô nhập có hai nút tròn 32px: loa `volume_up` "Nghe thử câu vừa nhập" và `close` "Xoá nội dung". Nút mic mờ 45% và khoá (`disabled`, `title` "Xoá chữ hoặc bản thu để nói lại").
    - **Có bản thu nháp chưa gửi:** trong ô nhập là chip nền `--ai-soft` chữ `--ai`: icon `graphic_eq` + "Bản thu âm 0:04" + nút `play_arrow` (nghe lại) + nút `close` (xoá bản thu). Mic khoá như trên, Gửi sáng.
    - **Đang xử lý:** nút mic thành viên `--paper-200` có vòng xoay + "Nhận diện…" (`aria-busy`), ô nhập hiện "Đang chuyển giọng nói thành chữ…", Gửi tắt.
    - **Đang thu:** viền thanh `--danger`, nút mic thành viên `--danger` chữ trắng "■ 0:04" + 7 vạch sóng âm, ô nhập hiện **chữ nhận diện trực tiếp** (Noto Sans JP 16px, `--sumi-muted` mờ 80%, con trỏ `--danger` nhấp nháy, cập nhật liên tục theo kết quả tạm của bộ nhận diện, `aria-live="polite"`); khi chưa có chữ thì hiện "Đang nghe… ngừng nói một lúc thì câu tự gửi". Dưới là thanh im lặng `--warning` chạy (rảnh tay).

**Hộp thoại** (`jc-overlay` + `jc-modal`, icon đầu theo tone): Kết thúc sớm (icon cảnh báo, ô tóm tắt hai cột "Tiến độ nhiệm vụ x / y", "Số lượt hội thoại n lượt", lời nhắn "Phiên dừng tại đây và được chấm với phần đã nói. Credit đã dùng không được hoàn lại."; admin: "Phiên kiểm thử kịch bản sẽ dừng lại và chuyển sang trang kết quả.", không nhắc Credit; "Tiếp tục nói chuyện" + "Xác nhận kết thúc" `--danger`); Hoàn thành phiên (icon thành công, dòng "Cuộc hội thoại đã kết thúc trọn vẹn và tự nhiên (+ điểm ấn tượng)." khi có, "Xác nhận kết thúc" `--success`, đang xử lý "Đang kết thúc…"); Tạm dừng (tóm tắt, "Tiến độ và hội thoại đã được tự động lưu…", "Ở lại luyện tiếp" + "Tạm dừng và rời phòng"); Đổi nhân vật và giọng (`SegmentedControl` vùng, danh sách radio mỗi giọng: tên, vùng · mô tả, nhãn "Khuyên dùng cho kịch bản" nền `--credit-soft` không emoji; nút "Nghe thử" (`play_arrow`) đổi thành "Dừng" (`stop` + 4 vạch sóng âm, nền `--ai-soft`) khi đang phát, chỉ một giọng phát một lúc; "Huỷ" + "Áp dụng ngay" → đóng hộp thoại và Toast "Đã cập nhật giọng đọc AI"). **Lớp phủ kết thúc:** thẻ giữa màn, con dấu 済 đóng xuống ~0,6s, "Đang hoàn tất phiên luyện tập…", "Hệ thống đang tổng hợp điểm và phân tích năng lực hội thoại của bạn.", thanh chạy không xác định, rồi chuyển sang trang Kết quả.

**Trạng thái trang:** lỗi bất ngờ (ErrorBoundary): thẻ giữa màn, icon `restart_alt` nền `--warning-soft`, "Khôi phục phòng luyện tập", "Phòng vừa gặp lỗi ngoài dự kiến. Hội thoại đến lượt gần nhất đã được lưu, khôi phục để nói tiếp từ chỗ dừng.", nút "Về trang kịch bản" + primary "Khôi phục phòng", dưới cùng `<details>` "Chi tiết lỗi" chứa thông điệp lỗi (chữ 11px trên nền `--paper-100`); đang tải (khung sổ mờ với các vạch `Skeleton`, thẻ giữa "Chuẩn bị phòng hội thoại…" + "Đang chuẩn bị bối cảnh và nhân vật AI" + thanh chạy, `aria-busy`); lỗi vào phòng, hai biến thể: (a) phiên không tồn tại, đã hết hạn hoặc mã sai: icon `link_off` nền `--warning-soft`, "Không tìm thấy phiên luyện tập", "Phiên này không tồn tại, đã hết hạn hoặc đường dẫn không đúng. Hãy bắt đầu một phiên mới từ trang kịch bản.", **chỉ** nút primary "Quay lại trang kịch bản"; (b) lỗi tải hoặc mạng: icon `wifi_off` nền `--danger-soft`, "Không thể vào phòng luyện tập", "Phòng chưa tải được do lỗi kết nối. Kiểm tra mạng rồi thử lại, hoặc quay lại trang kịch bản.", nút "Quay lại trang kịch bản" + primary "Thử lại".

**Phản hồi nhỏ:** Toast (`jc-toast`) góc trên bên phải, cách đỉnh 84px (dưới đầu trang Hội thoại), rộng tối đa 420px, có nút ✕, tự tắt sau 3 giây (toast lỗi giữ tới khi đóng hoặc bấm Thử lại). Điện thoại: nằm trên hàng nhập, cách hai mép 12px. Danh sách đủ:

  | Khi | Tone | Tiêu đề | Dòng phụ | Nút |
  |---|---|---|---|---|
  | Lưu từ | success | Đã lưu 「…」 vào Flashcard | Ôn lại trong mục Thẻ đã lưu. | Xem ngay |
  | Bỏ lưu từ | success | Đã bỏ lưu 「…」 khỏi Flashcard | Bấm Lưu để thêm lại bất cứ lúc nào. | |
  | Lưu lỗi | danger | Không lưu được vào Flashcard | Kiểm tra kết nối rồi thử lại. | Thử lại |
  | "Dùng câu này" / "Nạp câu này" | success | Đã nạp câu vào ô nhập | Sửa lại nếu cần rồi bấm Gửi. | |
  | Bật Rảnh tay | success | Đã bật Rảnh tay | Micro tự bật sau khi {nhân vật} nói xong. | |
  | Tắt Rảnh tay | info | Đã chuyển sang bấm để nói | Bấm Nói mỗi khi muốn trả lời. | |
  | Chép câu mẫu | success | Đã sao chép câu mẫu | Dán vào ô nhập để nói lại câu này. | |
  | Áp dụng giọng | success | Đã cập nhật giọng đọc AI | {nhân vật} sẽ dùng giọng mới từ lượt tiếp theo. | |
  | Xong mọi nhiệm vụ mà chưa bấm hoàn thành | info | Bạn đã hoàn thành toàn bộ nhiệm vụ | Bấm Hoàn thành phiên để lưu kết quả và xem đánh giá. | Hoàn thành phiên |

**Báo xong một nhiệm vụ: chỉ dùng dòng "Đã đạt: {nhiệm vụ}" trong hội thoại** (cùng vòng tròn bật lên ở trang Ghi chép). Bỏ toast "Bạn vừa hoàn thành nhiệm vụ…" đang có trong code để không báo trùng. Bỏ confetti và pháo hoa; câu hoàn hảo hoặc chuỗi cao chỉ làm số chuỗi nảy nhẹ một lần. Âm thanh nền bật/tắt ở popover Cài đặt.

**Câu AI hiện dần từng chữ: giữ.** Chỉ áp dụng cho câu AI mới nhất vừa tới (~35ms mỗi chữ, chữ Hán và furigana hiện cùng nhau); bấm vào bong bóng thì hiện hết ngay; câu cũ và khi tải lại phòng thì hiện đủ ngay; tắt hẳn khi `prefers-reduced-motion`. Công cụ dưới bong bóng chỉ hiện sau khi câu hiện xong.

**Không làm (code có tính nhưng không hiển thị hoặc không dùng):** nhịp theo giờ trong ngày, đà hội thoại ("Phong độ đỉnh cao", "Đang vào nhịp"…), hàm bắt đầu lại phiên, nút "Nói lại lượt này" (言い直す).

**Thanh cuộn:** trong phòng thanh cuộn mảnh 6px, rãnh trong suốt, không mũi tên; thumb ẩn, chỉ hiện (`--sumi` 22%) khi rê chuột hoặc focus trong vùng cuộn, rê thẳng vào thumb thì 38%. Dùng `scrollbar-width: thin; scrollbar-color` + `::-webkit-scrollbar` cho Safari.

**Điện thoại (≤ 760px):** một trang một lúc, không ngăn trượt.
- Thanh trên mỏng 56px: `arrow_back` Rời phòng, tên kịch bản (cắt bằng dấu …) + `JlptBadge`, nút Kết thúc chỉ icon (`aria-label`).
- Dưới là `SegmentedControl` giãn hết bề ngang: "Hội thoại" | "Ghi chép 2/4". Mặc định Hội thoại.
- Trang Hội thoại: đầu trang "会話 Hội thoại" + cụm công cụ (Rảnh tay và Cài đặt chỉ icon, Credit giữ số); popover Cài đặt cố định cách hai mép 12px. Chuỗi, badge phản xạ chuyển lên thanh trên.
- Trang Ghi chép: 4 tab cạnh sổ thành hàng chip cuộn ngang dưới tiêu đề; thẻ từ vựng 1 cột.
- Chiều cao phòng bám `visualViewport` để hàng nhập luôn nằm trên bàn phím. Toast nằm trên hàng nhập. Không cuộn ngang ở 390px.

**Chuyển động:** avatar động (chớp mắt, nghiêng đầu khi nghĩ, miệng khi nói, cúi chào khi vào phòng); chip trừ điểm nổi lên rồi mờ; vòng nhiệm vụ vừa xong bật lên; con dấu 済 ở lớp phủ kết thúc; nút Hoàn thành phiên có quầng sáng nhẹ; sóng âm và thanh im lặng khi thu; tab cạnh sổ nhích ra khi rê. Đổi tab Ghi chép: nội dung hiện dần ~0,2s. Tắt hết khi `prefers-reduced-motion`.

**Giữ nguyên:** `RoleplaySession` và mọi API (gửi lượt, chấm, gợi ý, dịch, trừ Credit, kết thúc, tạm dừng), luật trừ điểm Tự chủ (sàn 20), nhận diện giọng nói (Whisper / trình duyệt), rảnh tay, VOICEVOX, lưu Flashcard (`flashcardService.toggleBookmark` + `jcap_bookmarks_updated`), route. Component cũ `RoleplayStageHeader`, `RoleplayConversationStream`, `EvaluationDrawer` không dùng. Dữ liệu mẫu trong prototype (Tanaka, quán ramen, câu mô tả nhiệm vụ) không đưa vào code.

## 10. Thứ tự làm và cách nghiệm thu

| Bước | Nội dung | Xong khi |
|---|---|---|
| 1 | Nền tảng (mục 1) | Trang dev hiển thị đủ component, `npm run build` qua |
| 2 | Thanh bên + MainLayout (mục 2) | Điều hướng đủ route cũ, thu gọn/mở, menu tài khoản, nhóm Đang học hoạt động |
| 3 | Gói & Credit (4), Hồ sơ, Cài đặt (5) | So khớp prototype, dữ liệu thật |
| 4 | Thư viện Shadowing, Hội thoại AI (7) | Lọc/tìm hoạt động, nút dẫn đúng route |
| 5 | Phòng Shadowing (8) | Đủ 5 trạng thái khung thu âm, điểm thật |
| 6 | Phòng Hội thoại AI (9) | Gợi ý, mic, gõ chữ, đánh giá từng câu |
| 7 | Bản đồ Hành trình (3) | Chuyển động vào/ra tỉnh, chú giải, điều khiển |
| 8 | Chế độ tối (9b) | Chuyển Sáng/Tối/Theo máy ở Cài đặt, mọi màn đọc rõ, không còn màu cứng |
| 9 | Sổ con dấu (9c) | Tab vùng, lật trang, Mục lục tìm/lọc, Tổng quan, đúng dữ liệu thật, không lộ tên mốc chưa đóng |
| 10 | Landing page (9d) | Khách vào `/` thấy landing, đã đăng nhập vào bản đồ; giá đọc từ dữ liệu thật; ổn ở 390px |
| 11 | Đăng nhập / Đăng ký (9e) | Đủ 4 màn, giữ logic auth cũ, ô mật khẩu hiện/ẩn, ổn ở 390px |
| 12 | Trang Kết quả (9f, hướng B) | Khối Hồ sơ một tờ với ba chỉ số cùng thang /100, kỹ năng thấp nhất được làm nổi, hàng gợi ý "Nên luyện tiếp" là nút chính duy nhất; danh sách nhóm Hôm nay/Hôm qua/Tuần này/Trước đó, không ô chữ Hán đầu dòng, tab gạch chân Tất cả/Đạt/Chưa đạt, tìm và lọc cấp ở server, "Xem thêm n buổi cũ hơn"; tab Shadowing cùng kiểu, mở xem lại từng câu có chuyển động; thang hạng mới, "· Chưa đạt" và triện nét đứt theo `passStatus`; đủ trạng thái tải/lỗi/mới/lọc không ra; ổn ở sáng, tối, 1440 và 390 |
| 13 | Shadowing tại mốc (9g) | Khung chat mở cạnh ngăn thông tin, bản đồ trượt; 5 tab ghi chú bên trái; đủ trạng thái khung thu âm; tổng kết đúng số liệu backend; ổn ở 1280 và 390px |
| 14 | Diễn đàn (9h) | Đã trao đổi với AkaiZed; lọc kênh, tìm, sắp xếp, thích, mở bài, bình luận và trả lời, đăng bài kèm tệp, xoá (cả tác giả), ghim (admin); đủ trạng thái tải/lỗi/rỗng/tìm không ra/gửi lỗi; không còn emoji, màu cứng, dữ liệu mẫu trong trình duyệt; ổn ở sáng, tối và 390px |
| 15 | Hỗ trợ & Góp ý (9i) | Đã trao đổi với AkaiZed; học viên gửi phiếu kèm tệp, trao đổi, gửi góp ý; admin tìm, tự đánh dấu đã xem, trả lời, đóng và mở lại; không lộ danh tính ở màn admin; tin mới không làm mất chữ đang gõ; đủ trạng thái tải/lỗi/rỗng/lọc không ra/gửi lỗi/tệp lỗi; không còn emoji, màu cứng, `alert()`; ổn ở sáng, tối và 390px |
| 16 | Thư viện Shadowing (9j) | Ba cột: mục / bài / kịch bản xem trước; dải Đang học dở; chọn vai trong cột xem trước, đổi vai khi đang dở có cảnh báo; nút chính đúng 4 trạng thái và đúng tham số `role`, `resume`, `restart`; kịch bản tải từ `getDetail`, nghe được giọng mẫu, bật tắt furigana và nghĩa; tìm thu thành icon; ổn ở sáng, tối và 390px |
| 17 | Bản đồ tỉnh + ngăn 2 tầng (9k) | Ghim là ô số 5 trạng thái, thẻ tên chỉ hiện ở mốc tiếp theo / đang mở / đang rê chuột, tên khu vực, nhóm ghim mới; ngăn tầng 1 danh sách cố định 1–9 + nút Học tiếp; tầng 2 trong cùng ngăn (câu mẫu luôn hiện, các bước accordion, nút chính đổi theo tình trạng), không còn SpotCard / SpotFocusCard / modal SpotLesson; Tôi đã hiểu gọi markUnderstood + applySync; Shadowing mở khung chat 9g; giữ luật nextSpotIndex, ZoneCircles và ranh giới quận; đủ trạng thái tải/lỗi/đủ dấu; ổn ở 1280 và 390px |
| 18 | Flashcard: sổ từ vựng lật trang (9l) | Một trang `/flashcards` dạng cuốn sổ, giữ nguyên URL cũ; trang trái Việc hôm nay + khung thẻ mới + dòng Thẻ đến hạn (dòng đầu của Việc hôm nay, nổi hơn các dòng khác, ba trạng thái: có thẻ đến hạn mở hộp chọn chế độ, đã ôn xong, chưa học thẻ nào mở Mục lục), điện thoại vẫn thấy dòng Thẻ đến hạn và khung thẻ mới; trang phải chủ đề với 4 nút chữ đồng cỡ, mục lục 12 dòng, dãy chấm 12px đồng nhất, tab cạnh sổ nổi rõ; chủ đề nhớ hết hiện "Đến hạn kế tiếp: <ngày>", không có mô tả thì bỏ dòng; ô tìm trên tiêu đề chỉ tìm chủ đề, Xem cả thẻ có tìm thẻ và dòng mở rộng; Đã lưu có lọc loại, cấp, tìm chữ, mỗi dòng có cấp, loại, trạng thái, ví dụ; Lịch sử có lọc nội dung cả hai mục, lọc 7/30 ngày/tất cả cho kiểm tra, dòng phiên có thanh Cần học lại/Tốt/Dễ, dòng kiểm tra có nguồn, số câu, thanh và Xem chi tiết; ôn thẻ trong sổ: nghe, nghe câu ví dụ và lưu là icon nhỏ, không có nút lật và không bấm giờ, lật quanh trục ngang 0.55s, đánh giá khoá tới khi lật cả trên máy tính, nhãn "n chờ ôn", "Tiếp tục phiên dở", thoát có xác nhận (điện thoại luôn hỏi), tạm dừng ghi nhận thẻ đã đánh giá và Tiếp tục được, hoàn thành có tổng lượt đánh giá, bốn màn không có thẻ; kiểm tra trong sổ: mặc định tối đa 20 câu, bốn phạm vi cho cả bộ và Đã lưu, chấm ngay có giải thích, phím R nghe lại, xem lại có câu ví dụ (3 câu/trang), Học lại bằng thẻ lật mở cả bộ; giữ nguyên logic phiên, hạn mức, sinh đề, chấm; bỏ dữ liệu mẫu của prototype nhưng giữ hai bộ mẫu Học thử; không còn emoji, màu cứng; ổn ở sáng, tối và 390px |
| 19 | Trang chi tiết một buổi Hội thoại AI (9m, hướng B) | Hai cách xem: luồng 4 bước khi vừa xong buổi và trang ba tầng khi mở lại, chuyển qua lại được; thanh trên một nhóm nút; khối kết quả có dòng kết luận và nhiệm vụ còn thiếu; tối đa 3 thẻ "điều nên sửa" + khối từ cần ôn; một gợi ý tiếp theo + lựa chọn khác; tầng 3 đóng sẵn; cột bên dính (≥ 1100px) / thanh nút dính đáy; hộp quẻ gỗ trong thẻ Tiến độ, kích thước cố định, tự nhận Credit (`saved`); mọi mở/thu, đổi bước, đổi trang có chuyển động và tắt khi giảm chuyển động; ổn ở sáng, tối, 1440 và 390 |
| 20 | Năng lực cá nhân (9n) | Khối Hồ sơ một tờ: biểu đồ lục giác, điểm tổng hợp, 6 kỹ năng cùng thang /100 và phần chi tiết nối với nhau (chọn ở đâu cũng đổi cả ba), mặc định chọn kỹ năng thấp nhất; tên kỹ năng và thang mức giống trang Kết quả; Nhịp nói "Chưa đo" khi chưa có micro; 3 thẻ "Nên luyện tiếp" chỉ thẻ đầu là nút primary; từ cần ôn có tab, mức nhớ 4 vạch, "Hay sai · n lần", lưu thẻ có Toast, "Xem thêm"; không còn dải nền tối, màu Tailwind rời, nhãn IN HOA; đủ trạng thái tải/lỗi/mới; ổn ở sáng, tối, 1440 và 390 |
| 21 | Phòng Hội thoại AI: Sổ hai trang (9o) | Hai trang trong một cuốn sổ: Ghi chép trái có 4 tab cạnh sổ, Hội thoại phải rộng hơn; không còn thanh trên trên máy tính, Rời phòng ở nhãn bìa trang Ghi chép, chuỗi + cụm công cụ (Rảnh tay, Cài đặt, Credit) + Kết thúc ở đầu trang Hội thoại; Ghi chép chỉ có Nhiệm vụ (thanh chia đoạn, các bước có nhãn chữ) và mục lục Câu cần sửa mở đúng câu ở Đánh giá, không lặp nội dung với Đánh giá / Từ vựng; popover Cài đặt đủ 3 hàng, đổi giọng có hộp thoại; gợi ý 3 cấp cho thấy mức trừ trước khi mở; đang thu có sóng âm và thanh im lặng; đủ 4 hộp thoại, lớp phủ kết thúc, sắp hết Credit, 3 biến thể hết Credit / hết hạn mức Gói tháng (nút "Gói hội viên" và "Nạp Credit"), admin "Kiểm thử · miễn Credit" và hộp thoại kết thúc không nhắc Credit, lỗi lấy gợi ý, lỗi lưu kết quả phiên, "Đang tổng kết…", màn lỗi vào phòng 2 biến thể, phiên đã xong, đang tải, lỗi, màn Khôi phục phòng; chip trừ điểm Tự chủ tại chỗ, nút Dịch báo trước mức trừ, dòng "Hỗ trợ đã dùng", gợi ý chủ động; hàng nhập đủ trạng thái gõ chữ (loa, ✕), bản thu nháp, Nhận diện…, lỗi micro 6 loại (gồm lỗi mạng tới máy chủ nhận diện, không còn `alert()`), chữ nhận diện trực tiếp khi đang thu, dòng "Ý cần diễn đạt" trong thẻ gợi ý; tab Đánh giá có câu gõ phím, câu đã tự nhiên, nhịp điệu, tốc độ, độ trễ, điểm phát âm, chưa có lượt; avatar động ở dòng trạng thái (yên, nghĩ, nói, cúi chào), "Đang chấm câu này…", Nghe lại có "Đang tạo giọng…"/"Đang phát…", Furi/Ẩn Furi, nút xuống lượt mới; banner khép lại tự nhiên; đủ 9 loại toast theo bảng 9o, báo xong nhiệm vụ chỉ bằng dòng "Đã đạt"; câu AI mới nhất hiện dần từng chữ, bấm để hiện hết; Nghe thử/Dừng ở hộp thoại giọng; Âm thanh nền trong Cài đặt; không confetti, không viên bay, không con dấu làm icon, không màu Tailwind rời, không "xu"; điện thoại chuyển trang Hội thoại / Ghi chép, hàng nhập nằm trên bàn phím; giữ nguyên RoleplaySession và API; ổn ở sáng, tối, 1440 và 390 |

Mỗi bước: chạy `npm run build` (typecheck) và `npm test`, chụp màn hình so với prototype, commit riêng.

## Cách đọc file prototype `.dc.html`

Đây là định dạng của công cụ thiết kế: HTML + CSS inline thật (đọc trực tiếp kích thước, màu, khoảng cách), `{{ten}}` là giá trị lấy từ hàm `renderVals()` trong thẻ `<script data-dc-script>` cuối file, `<sc-if>` là điều kiện hiển thị, `<sc-for>` là vòng lặp, `<x-import component-from-global-scope="JCAP.Button" …>` là component của design system (thuộc tính kebab-case = props). Trạng thái tương tác nằm trong `this.state` của class `Component`.
