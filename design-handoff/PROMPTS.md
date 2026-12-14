# Câu lệnh mẫu cho Claude Code (VS Code)

Dán lần lượt từng câu vào khung chat Claude Code. Gõ `@` để gắn file. Làm xong, kiểm tra, commit, rồi mới sang câu tiếp theo.

## Bước 0 · Một lần duy nhất: cho Claude Code biết quy tắc

> Đọc @design-handoff/CLAUDE-design-section.md và thêm nguyên văn phần đó vào cuối @CLAUDE.md. Không sửa gì khác.

## Bước 1 · Nền tảng

> Đọc @design-handoff/HANDOFF.md (mục 0 và 1), @design-handoff/tokens/tokens.css, @design-handoff/tokens/tailwind-config-snippet.html, @design-handoff/design-system/index.d.ts. Làm mục 1: đưa tokens.css và bundle.css vào jcap-web/src/styles, sửa index.html (font, icon Rounded, cấu hình Tailwind), port các component liệt kê ở mục 1 từ @design-handoff/design-system/bundle.js sang TSX trong jcap-web/src/components/jcap/. Lập kế hoạch trước và chờ tôi duyệt. Xong thì chạy npm run build trong jcap-web.

## Bước 2 · Thanh bên và khung trang

> Làm mục 2 trong @design-handoff/HANDOFF.md. Đối chiếu phần <aside class="side"> và CSS .side, .dh, .pill, .drop, .acct trong @design-handoff/prototype/AppPrototype.dc.html. Thay Header + Navbar trong MainLayout bằng thanh bên mới, giữ đủ các route hiện có trong src/router/index.tsx. Lập kế hoạch trước.

## Bước 3 · Gói & Credit, Hồ sơ, Cài đặt

> Làm mục 4 trong @design-handoff/HANDOFF.md cho SubscriptionQuotaView, dùng dữ liệu thật từ creditService và subscriptionPlanService. Đối chiếu trang pgPlan (lớp .um-*) trong prototype. Chỉ đổi giao diện.

> Làm mục 5 cho LearnerProfileView và SettingsView, đối chiếu trang pgProfile và pgSettings trong prototype. Giữ nguyên logic lưu cài đặt và đổi ảnh đại diện.

## Bước 4 · Thư viện Shadowing và Hội thoại AI

> Làm mục 7 cho LearnerShadowingListView (đối chiếu trang pgShadow, thanh lọc .shf-*) và ScenarioListView (trang pgRole). Bộ lọc phải lọc dữ liệu thật.

## Bước 5 · Phòng luyện Shadowing

> Làm mục 8 cho LearnerShadowingPracticeView, đối chiếu @design-handoff/prototype/ShadowingRoom.dc.html. Giữ nguyên RecordingBar, logic thu âm và kết quả chấm từ backend; chỉ dựng lại bố cục, bóng thoại và 5 trạng thái của khung thu âm.

## Bước 6 · Phòng Hội thoại AI

> Làm mục 9 cho RoleplayPracticeView, đối chiếu @design-handoff/prototype/ConversationRoom.dc.html. Giữ nguyên luồng RoleplaySession, trừ credit và gọi AI.

## Bước 7 · Bản đồ Hành trình làm trang chủ

> Làm mục 3: đưa bản đồ Hành trình lên route "/", đổi màu exploreTheme.ts sang token kham-pha, thêm cụm điều khiển, bảng chú giải, popover tỉnh khoá và chuỗi chuyển động vào/ra tỉnh như trong prototype (.mapfull, .natl, .zoomL, .ppanel, .legend). Giữ toàn bộ dữ liệu và logic bản đồ hiện có.

## Bước 8 · Chế độ tối

> Làm mục 9b trong @design-handoff/HANDOFF.md: thêm ThemeProvider, nối SegmentedControl "Chế độ màu" ở SettingsView (Sáng / Tối / Theo máy, lưu localStorage), đổi data-theme các khu vực sang hoc-tap-dem / phong-luyen-dem. Rà và thay các màu cứng còn sót (bg-white, text-slate-*, mã hex) bằng token. Đối chiếu khối CSS "Chế độ tối" trong prototype.

## Bước 9 · Sổ con dấu

> Làm mục 9c trong @design-handoff/HANDOFF.md cho @jcap-web/src/views/explore/StampBookView.tsx, đối chiếu @design-handoff/prototype/StampBook.dc.html. Dùng lại SpotStampMark và PrefectureStampMark trong ExploreStamp.tsx, giữ nguyên useExploreJourney và exploreService.getStampBook. Chỉ đổi giao diện. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 10 · Landing page

> Làm mục 9d trong @design-handoff/HANDOFF.md (bản 3), đối chiếu @design-handoff/prototype/Landing.dc.html. Tạo LandingView cho khách chưa đăng nhập ở "/", người đã đăng nhập vẫn vào bản đồ. Thêm font Lora (500;600;700) vào link Google Fonts trong index.html cho tiêu đề phần đầu. Bản đồ ở phần đầu và mục Lộ trình vẽ từ PREFECTURES trong src/data/japanMap.ts. Đọc giá từ creditService và subscriptionPlanService, không chép số cứng. Không đưa lên trang quy tắc "đủ 70% con dấu mới mở chương". Kiểm tra router/index.tsx trước khi sửa vì có thể có code của người khác. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 11 · Đăng nhập và Đăng ký

> Làm mục 9e trong @design-handoff/HANDOFF.md cho LoginView, RegisterView, EmailVerificationPendingView, ForgotPasswordView và AuthLayout, đối chiếu khối .auth trong @design-handoff/prototype/AppPrototype.dc.html. Giữ nguyên toàn bộ logic auth và AuthContext, chỉ đổi giao diện. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 12 · Trang Kết quả (danh sách, hướng B)

> Làm mục 9f (vòng 4 hướng B) trong @design-handoff/HANDOFF.md, đối chiếu @design-handoff/prototype/KetQua.dc.html (đổi prop `tab`, `mode` để xem các trạng thái) và phần A của @design-handoff/BRIEF-ket-qua-v2.md. Dựng lại trang /roleplay/results (tab lưu ở ?tab=): khối Hồ sơ một tờ với ba chỉ số cùng thang /100 và hàng "Nên luyện tiếp", danh sách nhóm theo thời gian, tab gạch chân Tất cả/Đạt/Chưa đạt, ô tìm thu gọn và ô chọn cấp; tìm, lọc cấp và lọc Đạt/Chưa đạt gửi lên server (`search`, `jlptLevel`, `passStatus`), "Xem thêm" tải trang kế. Tab Shadowing cùng kiểu. Thang hạng theo `kanjiRank`, triện theo `passStatus`. Giữ nguyên API, chỉ đổi giao diện. Import @design-handoff/tokens/ket-qua-theme.css sau tokens.css và đặt class `kq-theme` + `data-theme` (hoc-tap / hoc-tap-dem) ở gốc trang; chỉ dùng token trong file này, không mã màu rời. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 13 · Shadowing tại mốc (khung chat cạnh ngăn thông tin)

Làm thành 3 lượt, mỗi lượt một prompt, xong lượt nào thì chạy thử và commit lượt đó.

**13a · Tách logic và dựng vỏ**

> Đọc mục 9g trong @design-handoff/HANDOFF.md và mở @design-handoff/prototype/ShadowingTaiMoc.dc.html để đối chiếu. Bước này: (1) tách phần thu âm, gửi chấm, lưu buổi trong @jcap-web/src/views/shadowing/LearnerShadowingPracticeView.tsx thành một hook dùng chung, trang luyện cũ vẫn chạy như trước; (2) trên trang bản đồ tỉnh, khi bấm "Luyện Shadowing" ở thẻ mốc thì mở khung chat bên trái ngăn thông tin, bản đồ trượt sang trái, đóng thì trượt về. Ngăn thông tin giữ nguyên. Không đổi API hay cách tính điểm. Lập kế hoạch trước và chờ tôi duyệt.

**13b · Hội thoại, khung thu âm, tab ghi chú**

> Tiếp mục 9g: dựng phần hội thoại, khung thu âm và 5 tab ghi chú kiểu sổ tay bên trái khung chat (thu gọn còn chữ Hán dọc, rê chuột thì trượt ra, tab đang mở nối với trang ghi chú). Trang Kết quả làm giống "Chi tiết từng câu" của modal tổng kết hiện có. Từ vựng và Ngữ pháp lấy từ dữ liệu dialogue, thiếu thì hiện EmptyState, không tự sinh. Đối chiếu prototype, lập kế hoạch trước và chờ tôi duyệt.

**13c · Tổng kết và con dấu**

> Tiếp mục 9g: thay modal tổng kết bằng thẻ tổng kết cuối khung chat, chỉ dùng số liệu backend như modal và SessionSummaryPanel hiện có, thêm dòng con dấu của mốc và hiệu ứng đóng dấu sau khi server xác nhận. Thêm kiểu thanh cuộn mảnh như mục 9g. Chạy `npm run build` và `npm test`. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 14 · Diễn đàn

Diễn đàn là code của AkaiZed. Trao đổi với bạn ấy trước, rồi mới dán các prompt dưới đây. Làm thành 3 lượt, xong lượt nào thì chạy thử và commit lượt đó.

**14a · Khung trang, cột kênh, danh sách bài**

> Đọc mục 9h trong @design-handoff/HANDOFF.md và @design-handoff/BRIEF-dien-dan.md, mở @design-handoff/prototype/DienDan.dc.html để đối chiếu (chỗ nào brief khác mục 9h thì theo 9h). Tìm CommunityForumView và communityService trong jcap-web. Bước này: đổi khu Diễn đàn sang theme kham-pha (tối dùng hoc-tap-dem, đặt lại --ai như mục 9h); dựng đầu trang, ChannelRail (màu kênh import từ WOODBLOCK trong views/explore/exploreTheme.ts, không thêm mã hex), QuickComposer, ForumToolbar (sắp xếp + kính lúp mở ô tìm), PostCard ở dạng thu gọn, nút "Có n bài thảo luận mới" cho lần tự làm mới 8 giây. Thay toàn bộ emoji bằng Material Symbols Rounded, bỏ màu cứng, bỏ dữ liệu mẫu lưu trong trình duyệt và thay bằng trạng thái lỗi có nút Thử lại. Không đổi API, DTO hay controller. Lập kế hoạch trước và chờ tôi duyệt.

**14b · Bài mở rộng, bình luận, quyền**

> Tiếp mục 9h: bài mở rộng tại chỗ (nội dung đủ, ảnh, tệp), ImageLightbox (Esc đóng, trả focus), CommentThread trả lời một cấp với dòng "Đang trả lời @tên", CommentComposer (đính kèm, công tắc ẩn danh, gửi lỗi giữ nội dung). Menu Tuỳ chọn bài: Ghim/Bỏ ghim cho admin, Xoá cho tác giả (isOwnPost) hoặc admin, có DeletePostDialog. "Đánh dấu đã giải đáp" chỉ ở kênh Hỏi đáp, cho tác giả hoặc admin. Không hiện lượt xem. Không sửa cách xoá ở backend (để AkaiZed xử lý SoftDelete). Lập kế hoạch trước và chờ tôi duyệt.

**14c · Khung soạn bài, trạng thái, điện thoại**

> Tiếp mục 9h: PostComposerModal (chọn kênh dạng thẻ có mô tả, đếm ký tự tiêu đề 290, danh sách tệp với trạng thái đang tải / đã tải / quá 5MB ngay tại tệp, bỏ alert(), công tắc Đăng ẩn danh không có với admin, dòng lý do khi nút Đăng bài khoá, Toast "Đã đăng bài thảo luận"). Các trạng thái tải, kênh rỗng, tìm không ra. Bản điện thoại ≤760px: thanh trên, chip kênh cuộn ngang, nút nổi Đăng bài, khung soạn phủ toàn màn. Kiểm tra sáng và tối. Chạy `npm run build` và `npm test`. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 15 · Hỗ trợ & Góp ý

Phần này cũng là code của AkaiZed. Trao đổi với bạn ấy trước. Làm thành 3 lượt, xong lượt nào thì chạy thử và commit lượt đó.

**15a · Màn học viên: danh sách và nội dung phiếu**

> Đọc mục 9i trong @design-handoff/HANDOFF.md và @design-handoff/BRIEF-ho-tro.md, mở @design-handoff/prototype/HoTro.dc.html để đối chiếu (chỗ nào brief khác mục 9i thì theo 9i). Sửa @jcap-web/src/views/LearnerFeedbackView.tsx: đổi sang theme kham-pha (tối hoc-tap-dem như Diễn đàn), dựng SupportHeader (tiêu đề + nút gạt Sự cố / Góp ý), TicketList (nút Báo sự cố mới viền đứt, lọc dạng chữ, dòng phiếu gọn), TicketThread (tin của mình bên phải, mốc Admin đã xem / đã đóng), TicketReplyBox (một khung chung, dòng "Bạn đang ẩn danh" có mã thật, AttachmentPicker báo lỗi ngay tại tệp, bỏ alert()). Tự tải lại 10 giây không làm mất chữ đang gõ. Thay emoji bằng Material Symbols Rounded, bỏ màu cứng. Không đổi API, DTO, controller. Lập kế hoạch trước và chờ tôi duyệt.

**15b · Báo sự cố mới, Góp ý, trạng thái, điện thoại**

> Tiếp mục 9i: NewTicketModal (4 loại có mô tả, dòng "Hỏi tại Diễn đàn", đếm ký tự 300, AttachmentPicker, dòng lý do khi nút khoá, gửi xong chọn phiếu mới và hiện Toast), phần Góp ý hai cột, các trạng thái tải / lỗi / chưa có phiếu / lọc không ra / chưa chọn phiếu / gửi lỗi, xem ảnh lớn. Bản điện thoại ≤760px: danh sách và nội dung phiếu là hai màn có nút quay lại. Kiểm tra sáng và tối. Lập kế hoạch trước và chờ tôi duyệt.

**15c · Màn admin**

> Tiếp mục 9i cho @jcap-web/src/views/admin/AdminFeedbackView.tsx: theme quan-tri với --ai pha đậm như mục 9i, dùng lại TicketList / TicketThread / TicketReplyBox ở chế độ admin (ô tìm mã hoặc tiêu đề, chấm "Chưa xem", người gửi chỉ hiện "Học viên #ANON-…", nút Đóng phiếu / Mở lại, phiếu đóng phải mở lại mới trả lời), tab Góp ý dạng lưới chỉ đọc, nút Tải lại và Quản lý Diễn đàn. Rà lại để chắc chắn không hiện tên, email, ảnh hay mã tài khoản học viên ở đâu. Chạy `npm run build` và `npm test`. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 16 · Thư viện Shadowing (danh sách + kịch bản)

Làm thành 2 lượt. Xong lượt nào thì chạy thử và commit lượt đó.

**16a · Bố cục, cột mục, cột bài, dải Đang học dở**

> Đọc mục 9j trong @design-handoff/HANDOFF.md, mở @design-handoff/prototype/ThuVienShadowing.dc.html để đối chiếu. Sửa @jcap-web/src/views/shadowing/LearnerShadowingListView.tsx: đổi sang theme kham-pha, trang cao 100vh với ba cột tự cuộn; dựng ShadowingContinueStrip (dùng getLatestInProgress và currentSentenceText), ShadowingSectionNav (Học tiếp, các chủ đề theo scenarioTitle có vòng tiến độ, Đã lưu), cột bài dạng listbox một dòng mỗi bài (không còn nút trong dòng), LevelMenu và ô tìm thu thành icon. Bỏ cột "Buổi luyện gần đây" và thẻ mẹo tai nghe, giữ liên kết "Lịch sử luyện · n buổi". Giữ nguyên shadowingService, shadowingStorageService và cách tính điểm cao nhất. Lập kế hoạch trước và chờ tôi duyệt.

**16b · Cột kịch bản xem trước và điện thoại**

> Tiếp mục 9j: dựng ShadowingLessonPreview. Gọi shadowingService.getDetail khi chọn bài (có khung chờ, lưu tạm kết quả), hiện kịch bản theo orderIndex với JpText, nghe nativeAudioUrl, bật tắt Furigana và Nghĩa, tô câu theo vai, đánh dấu câu đang dừng và câu đã nói. RoleSwitch thay cho RoleSelectionModal ở trang này, có cảnh báo khi đổi vai lúc đang dở. Nút chính theo bảng 4 trạng thái trong mục 9j, đường dẫn `/shadowing/practice/:id?role=…` kèm `resume` hoặc `restart` như hiện tại. Bản điện thoại ≤760px: chip mục cuộn ngang, cột xem trước phủ toàn màn có nút quay lại, dải tiếp tục dính đáy. Kiểm tra sáng và tối, chạy `npm run build` và `npm test`. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 17 · Bản đồ tỉnh và ngăn tỉnh 2 tầng

Làm thành 3 lượt. Xong lượt nào thì chạy thử và commit lượt đó.

**17a · Ghim, thẻ tên, tên khu vực, lộ trình, nút điều khiển**

> Đọc mục 9k (phần A) trong @design-handoff/HANDOFF.md, mở @design-handoff/prototype/BanDoTinh.dc.html và @design-handoff/prototype/BanDoTinh-NhomGhim.dc.html để đối chiếu. Trong @jcap-web/src/views/explore/JapanMap.tsx khi đang xem một tỉnh: thay PinFrame + pictogram + dấu tích + huy hiệu số bằng component StationBadge (ô số 34px, 5 trạng thái theo stampOf và nextSpotIndex); bỏ nhãn tên dưới mọi ghim, chip "Tiếp theo", jm-next-ring, jm-ripple; dựng SpotNameCard chỉ hiện ở mốc tiếp theo, mốc đang mở, ghim đang rê chuột/focus (dùng layoutLabels để chọn phía); thêm AreaLabel từ hàm thuần spotAreas (gom mốc liền nhau cùng tiền tố trước " · ", có unit test); đổi kiểu RouteLayer (nét card 3px, đoạn đã có dấu màu --ai); dựng lại bong bóng nhóm ghim thành ClusterStack; ẩn nút + và − khi đang xem tỉnh; cập nhật chú giải. Giữ nguyên ZoneCircles, ranh giới quận, camera, logic nhóm/xoè ghim, nextSpotIndex. Lập kế hoạch trước và chờ tôi duyệt.

**17b · Ngăn tỉnh tầng 1 (Tổng quan)**

> Tiếp mục 9k phần B: thay nội dung PrefecturePanel trong @jcap-web/src/views/explore/JapanMapView.tsx bằng PrefectureOverview: đường dẫn "Nhật Bản / Kanto" (bỏ jm-backbar), tên tỉnh, ProvinceWordButton (khung nổi khi rê chuột/focus/chạm) cạnh con dấu tỉnh, vạch tiến độ 9 đoạn, danh sách lộ trình cố định theo thứ tự (StationBadge 26px, dòng khu vực, chữ phụ theo bảng trong 9k), chân ngăn dính đáy với "Học tiếp: …" và dòng gợi ý, trạng thái đủ dấu, đang tải, lỗi. Rê chuột lên dòng thì ghim tương ứng sáng lên và ngược lại. Không đổi exploreStore, exploreService. Lập kế hoạch trước và chờ tôi duyệt.

**17c · Tầng 2 (Chi tiết mốc) và điện thoại**

> Tiếp mục 9k phần C và D: dựng SpotDetail trong cùng ngăn (thanh "← Chiba" và mốc trước/sau, đầu mốc, câu mẫu luôn hiện với JpText và speakJa, SpotSteps dạng accordion với bước hiện tại mở sẵn, nút chính ở chân ngăn theo bảng trong 9k). "Tôi đã hiểu câu này" gọi exploreService.markUnderstood rồi applySync, có loading và Toast; Shadowing gọi openPractice (khung chat 9g); Hội thoại AI điều hướng như RoleplayStep hiện có. Bấm ghim hoặc dòng mở tầng 2 (URL ?tinh=…&dd=…; &hoc=1 cũ mở tầng 2 với bước Hiểu). Esc: tầng 2 → tầng 1 → toàn quốc. Ngừng dùng SpotCard, SpotFocusCard, modal SpotLesson ở trang này. Bản ≤760px: bottom sheet 70%, không hiện thẻ tên trên bản đồ, reserveBottom theo chiều cao sheet. Chạy `npm run build` và `npm test`, chụp màn hình 1440 và 390 so với prototype. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 18 · Flashcard (sổ từ vựng lật trang)

Làm thành 3 lượt. Xong lượt nào thì chạy thử và commit lượt đó. Thiết kế này thay toàn bộ giao diện Flashcard và **thay** bản vẽ phòng học toàn màn hình trong BRIEF-flashcard.md: phòng học và phòng kiểm tra nằm trong cuốn sổ, thanh bên vẫn còn.

**18a · Khung cuốn sổ, trang trái, chủ đề, mục lục, xem thẻ**

> Đọc mục 9l (từ "Ý tưởng" đến "Cạnh sổ") trong @design-handoff/HANDOFF.md, mở @design-handoff/prototype/FlashcardSo.dc.html (và FlashcardSo-Toi, FlashcardSo-DienThoai) để đối chiếu. Dựng FlashcardBookView thay FlashcardSetsView, FlashcardSetDetailView, FlashcardReviewHistoryView, FlashcardQuizHistoryView: giữ nguyên các route `/flashcards*`, đường dẫn chỉ chọn tab và trang. Dựng FlashcardBook (cuốn sổ cao đúng màn hình), BookEdgeTabs (tab đang chọn nổi rõ), TodayPage (việc hôm nay, khung thẻ mới, "Thẻ đến hạn" là **dòng việc đầu tiên của danh sách Việc hôm nay**, cùng khuôn với các dòng khác nhưng nổi hơn (nền `--shu-soft`, cao 44px, chữ "Ôn n thẻ" màu `--shu`, mũi tên cuối dòng); ba trạng thái: có thẻ đến hạn (dòng nổi, mở DueModeModal chọn Hỗn hợp / Chỉ từ vựng / Chỉ ngữ pháp), đã ôn xong (dòng đã tick, gạch ngang, không bấm được), chưa học thẻ nào (dòng thường, bấm mở Mục lục); trên điện thoại chỉ giữ dòng Thẻ đến hạn và khung thẻ mới), TopicPage (5 thẻ đầu, thanh tiến độ mảnh 4px + chú giải có chấm màu và số + 4 nút chữ theo bảng tình huống, **tất cả cùng một cột và cùng bề ngang** (hàng dưới dùng ghost, có đường kẻ ngăn); chủ đề nhớ hết hiện "Đến hạn kế tiếp: <ngày>"; chủ đề không có mô tả thì bỏ dòng mô tả, không thay câu khác), TopicToc, TopicCards (ô tìm thẻ trong bộ, dòng mở rộng hiện từ loại, cách kết hợp, giải thích, ví dụ), BookPager với PageDots (chấm tròn 12px đồng nhất, cửa sổ 24 chấm), ô tìm trên tiêu đề **chỉ tìm chủ đề theo tên và mô tả**, hộp hạn mức. Dữ liệu thật từ flashcardService (getSets, getDailyQuota, getSetDetail có lưu tạm và nạp trước trang kế). Bỏ dữ liệu mẫu của prototype nhưng **giữ hai bộ mẫu "Học thử bộ mẫu" đang có trong ứng dụng**; không thêm API. Ghi lại chỗ dữ liệu còn thiếu (nghĩa tiếng Việt N4/N3, mô tả chủ đề) để tôi bổ sung, không tự bịa. Kiểm tra sáng, tối, 1440 và 390. Chạy `npm run build` và `npm test`. Lập kế hoạch trước và chờ tôi duyệt.

**18b · Đã lưu, Lịch sử và ôn thẻ trong sổ**

> Tiếp mục 9l: dựng SavedTab (lọc loại và cấp, ô tìm chữ Nhật/cách đọc/nghĩa; mỗi dòng có cấp, loại, trạng thái học bằng chữ + icon, ví dụ; không hiện tên bộ; không có khối thẻ đến hạn riêng; Hoàn tác khi bỏ lưu), HistoryTab hai mục (bộ lọc nội dung Tất cả/Từ vựng/Ngữ pháp/Hỗn hợp cho cả hai mục; bộ lọc 7 ngày/30 ngày/Tất cả **chỉ ở mục Kiểm tra**, mục Ôn tập không có; dòng phiên ôn có thanh Cần học lại/Tốt/Dễ và ghi chú "Ôn thêm tự do, không tính lịch ôn"; dòng kiểm tra có nguồn, số câu, thanh Đúng/Sai/Bỏ qua, Làm lại và Xem chi tiết cho mọi bài; trạng thái rỗng và lọc không ra) kèm SessionDetailModal và TestDetailModal, rồi phòng ôn thẻ trong sổ (StudyLeft, StudyCard với CardFlip, RatingButtons, StudyEnd, StudyEmpty). Tách logic từ FlashcardSessionView ra hook useFlashcardSession (startSession, rateCard, hàng đợi, Cần học lại tối đa 2 lần, Cần chú ý, thoát sớm, tiếp tục phiên dở) mà **không đổi hành vi**. Thẻ: nghe và lưu chỉ là hai IconButton nhỏ ở góc trên phải (đặt ngoài nút thẻ), không có nút lật; lật quanh trục ngang kiểu Quizlet bằng @keyframes kfA/kfB xen kẽ f0/f1, 0.55s, `perspective: 2000px` đặt trên chính phần tử thẻ, tắt khi prefers-reduced-motion. Thêm nút icon "Nghe câu ví dụ" (phím E) chỉ ở mặt sau khi thẻ có ví dụ. Không có bấm giờ và không có nút Lật thẻ riêng. Ba mức đánh giá khoá tới khi lật (cả trên máy tính), hiện số ngày thật. Nhãn thẻ: "Lặp lại lần n/2", "n chờ ôn" (dựng thành một chuỗi), "Tiếp tục phiên dở"; bảng đếm có dòng Thẻ chờ ôn lại. Thoát: máy tính hỏi khi đã đánh giá thẻ, **điện thoại luôn hỏi xác nhận**; phiên thật đã có đánh giá thì Thoát dẫn tới màn Tạm dừng (ghi nhận thẻ đã đánh giá, nút Tiếp tục ôn tập phiên này, không có Ôn tự do hay Kiểm tra). Màn Hoàn thành có "Tổng số lượt đánh giá". Bốn màn không có thẻ: hết hạn mức (ba ô số liệu, Mở thêm +10 thẻ, Ôn thêm tự do), chưa có thẻ đến hạn (dòng "Đến hạn kế tiếp"), đã học hết bộ, phiên không có thẻ. Đối chiếu thêm @design-handoff/prototype/FlashcardSo-TamDung.dc.html, FlashcardSo-KhongCoThe.dc.html, FlashcardSo-ChonCheDoOn.dc.html, FlashcardSo-DaLuuLoc.dc.html, FlashcardSo-LichSuLoc.dc.html. Đối chiếu @design-handoff/prototype/FlashcardSo-OnThe.dc.html và FlashcardSo-OnTheMatSau.dc.html. Chạy `npm run build` và `npm test`. Lập kế hoạch trước và chờ tôi duyệt.

**18c · Kiểm tra trong sổ và điện thoại**

> Tiếp mục 9l: dựng kiểm tra trong sổ (TestLeft với TestSetup, AnswerSheet, TestSummary; TestQuestion bốn dạng; TestResult bút đỏ; SubmitModal). Tách logic từ FlashcardTestView ra hook useFlashcardTest, giữ nguyên cách sinh đề, đáp án nhiễu, chấm, so khớp Kanji/kana và submitAttempt. Bỏ hẳn tuỳ chọn hẹn giờ; "Chấm ngay" và "Chế độ nghe" là hai Switch. Số câu **mặc định tối đa 20**, nút nhanh 5/10/15/20/Tất cả. Bốn phạm vi (Tất cả, Đã học, Đến hạn hôm nay, Đã lưu) có cả khi nguồn là Thẻ đã lưu. Chấm ngay hiện đáp án đúng cùng giải thích của thẻ; phím R nghe lại câu hỏi (gợi ý phím cập nhật theo); trang xem lại bút đỏ 3 câu mỗi trang, mỗi câu có ví dụ của thẻ. Ghép thẻ chọn từ ngân hàng 語群, không kéo thả. Kết quả có nút làm lại câu sai, **học lại bằng thẻ lật mở cả bộ thẻ nguồn (hoặc cả kho Đã lưu), không chỉ thẻ sai**, lưu câu sai, làm đề mới, trạng thái lưu kết quả có Thử lại. Đối chiếu @design-handoff/prototype/FlashcardSo-KiemTra.dc.html, FlashcardSo-LamBai.dc.html, FlashcardSo-KetQua.dc.html. Bản ≤760px theo mục "Điện thoại" của 9l. Quét lại toàn bộ Flashcard: không emoji, không màu cứng, không nút chỉ có icon ở khu vực nút chính. Chạy `npm run build` và `npm test`, chụp màn hình 1440 và 390 so với prototype. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 19 · Trang chi tiết một buổi Hội thoại AI (hướng B)

Làm thành 3 lượt, xong lượt nào chạy thử và commit lượt đó. Đối chiếu @design-handoff/prototype/KetQuaChiTiet.dc.html (đổi prop `variant` cao/fail/keyboard/map/admin, `mode` page/flow, `step`) và bản tương tác @design-handoff/prototype/KetQuaApp.dc.html.

**19a · Khung trang, thanh trên, tầng 1 và tầng 2**

> Đọc mục 9m (vòng 4 hướng B) trong @design-handoff/HANDOFF.md và phần B của @design-handoff/BRIEF-ket-qua-v2.md (B.3 là luật đã chốt). Dựng lại trang /roleplay/results/:id. Import @design-handoff/tokens/ket-qua-theme.css sau tokens.css và đặt class `kq-theme` + `data-theme` (hoc-tap / hoc-tap-dem) ở gốc trang; chỉ dùng token trong file này, không mã màu rời. Gồm: thanh trên (nút quay lại theo nơi đến, một nhóm nút bo tròn Xem gọn từng bước / Sao chép tóm tắt / In hoặc lưu PDF / Năng lực cá nhân), bố cục cột chính + cột bên dính ≥ 1100px và thanh nút dính đáy < 1100px, khối kết quả (dòng kết luận theo luật B.1, nhiệm vụ còn thiếu, so với lần trước, mã buổi, triện theo hankoStampType, hạng theo kanjiRank, chúc mừng khi justCompleted), tầng 2 "điều nên sửa" (tối đa 3 thẻ xếp Cần sửa trước Cần chú ý, so sánh Bạn đã nói / Nên nói, mở đánh giá đầy đủ) và khối "Từ và mẫu câu nên ôn" với Lưu thẻ / Lưu tất cả. Trạng thái đang tải, lỗi, không có lời thoại. Không đổi API, RoleplayResultDetail, công thức điểm. Lập kế hoạch trước và chờ tôi duyệt.

**19b · Bước tiếp theo, tầng 3, phần thưởng và hộp quẻ**

> Tiếp mục 9m: dựng "Bước tiếp theo" (một gợi ý chính + "Xem thêm lựa chọn khác"), tầng 3 đóng sẵn (Điểm của bạn đến từ đâu với bảng cách tính từ scoreBreakdown.adjustments, Nhận xét chi tiết, Toàn bộ hội thoại có lọc và công cụ từng lượt), "Phần thưởng của buổi này" (thẻ Tiến độ kịch bản chứa hộp quẻ, thẻ Quan hệ với nhân vật) và hàng liên kết cuối trang. Hộp quẻ Omikuji: SVG gỗ dùng token Credit, kích thước vùng cố định 280×196 + dòng chữ 36px, đủ 6 trạng thái trong 9m (lắc mời bấm, xóc, que trồi ra từ lỗ bằng clipPath, lá quẻ bay ra, tự gọi POST /api/roleplay/results/{id}/omikuji với `saved`, Toast cộng Credit, lỗi có Thử lại). Lấy SVG từ prototype, đổi id cho khỏi trùng. Lập kế hoạch trước và chờ tôi duyệt.

**19c · Luồng từng bước, chuyển động và điện thoại**

> Tiếp mục 9m: dựng chế độ luồng 4 bước (mặc định khi vào từ cuối buổi với justCompleted, mặc định trang đầy đủ khi mở từ lịch sử/bản đồ/admin), thanh dưới dính đáy (nút icon lùi bước bên trái, "Tiếp theo: …" + nút "Tiếp" rộng theo chữ bên phải), chuyển qua lại với trang đầy đủ. Làm đủ phần "Chuyển động" của 9m: đổi bước có rời đi rồi vào theo hướng, mở/thu chạy chiều cao mượt bằng grid-template-rows, mũi tên xoay, danh sách ↔ chi tiết trượt, tất cả tắt khi prefers-reduced-motion. Bản ≤ 760px theo 9m, không cuộn ngang ở 390px. Dữ liệu mẫu trong prototype không đưa vào code. Chạy `npm run build` và `npm test`, chụp màn hình 1440 và 390, sáng và tối, so với canvas UI_results. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 19d · Rà màu khu Kết quả (dùng khi đã làm 12 và 19)

> Đọc @design-handoff/tokens/ket-qua-theme.md và import @design-handoff/tokens/ket-qua-theme.css sau tokens.css. Đặt `class="kq-theme"` và `data-theme` ở gốc trang /roleplay/results và /roleplay/results/:id. Rà mọi component của hai trang: thay mã màu cứng, màu Tailwind rời và token đoán sai bằng token theo bảng (mục 2 là token theo vai trò `--kq-*`, mục 3 là màu hộp quẻ). Chế độ tối phải dùng giá trị `hoc-tap-dem` trong file này (tông xanh đêm), không phải bản trong tokens.css. Không đổi bố cục, API, logic. Chụp 1440 và 390, sáng và tối, so với canvas UI_results và liệt kê chỗ còn lệch. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 20 · Trang Năng lực cá nhân

> Đọc mục 9n trong @design-handoff/HANDOFF.md, đối chiếu @design-handoff/prototype/NangLuc.dc.html (đổi prop `mode`, `voice`, `sel`, `df`, `trend` để xem các trạng thái) và canvas UI_results hàng "Năng lực cá nhân". Dựng lại giao diện @jcap-web/src/views/LearnerCompetencyView.tsx và @jcap-web/src/components/roleplay/LearnerIntelligenceRadarCard.tsx (có thể tách thành vài component nhỏ trong `src/views/competency/`). Import @design-handoff/tokens/ket-qua-theme.css sau tokens.css, đặt class `kq-theme` + `data-theme` ở gốc trang; chỉ dùng token, bỏ hết màu Tailwind rời, gradient, nhãn IN HOA. Khối Hồ sơ: biểu đồ lục giác SVG (nhãn là HTML), điểm tổng hợp, 6 kỹ năng cùng thang /100 với tên như bảng 9n, chi tiết kỹ năng đang chọn (mặc định thấp nhất) lấy Nhận xét/Cách luyện từ axisInsights. Sau đó "Nên luyện tiếp" 3 thẻ và "Từ và mẫu câu cần ôn" có tab, "Xem thêm", lưu thẻ có Toast. Giữ nguyên API, cách chọn gợi ý, lưu thẻ, phát âm. Đủ trạng thái tải, lỗi, học viên mới, chưa có micro; bản ≤ 760px theo 9n, không cuộn ngang ở 390px; chuyển động tắt khi prefers-reduced-motion. Chạy `npm run build` và `npm test`, chụp 1440 và 390, sáng và tối, so với canvas. Lập kế hoạch trước và chờ tôi duyệt.

## Bước 21 · Phòng Hội thoại AI (Sổ hai trang)

Làm thành 3 lượt, xong lượt nào chạy thử và commit lượt đó. Đối chiếu @design-handoff/prototype/PhongHoiThoai.dc.html (đổi prop `state`, `tab`, `page`, `theme` để xem từng trạng thái, danh sách `state` ở đầu mục 9o) và canvas UI_hoi_thoai_AI phần "L phát triển · Sổ hai trang".

**21a · Khung sổ, trang Hội thoại và hàng nhập**

> Đọc mục 9o trong @design-handoff/HANDOFF.md (mục này thay mục 9) và @design-handoff/BRIEF-hoi-thoai-ai.md để biết nghiệp vụ. Dựng lại giao diện `RoleplayPracticeView` (tìm trong @jcap-web/src) thành cuốn sổ hai trang (có thể tách component trong `src/components/roleplay/room/`): mặt bàn và cuốn sổ, trang Hội thoại bên phải với đầu trang (会話, chuỗi, badge phản xạ, cụm công cụ Rảnh tay / Cài đặt / Credit, nút Kết thúc ↔ Hoàn thành phiên), popover Cài đặt 3 hàng, dòng hội thoại (bong bóng AI và học viên, công cụ từng câu, Sensei, mốc "Đã đạt"), avatar động ở dòng trạng thái cuối hội thoại (yên, nghĩ, nói, cúi chào) và "Đang chấm câu này…" sau khi gửi, Nghe lại có Đang tạo giọng / Đang phát, Dịch báo trước mức trừ, Furi / Ẩn Furi, nút xuống lượt mới; đáy trang (banner xong nhiệm vụ và banner khép lại tự nhiên, gợi ý chủ động, thẻ gợi ý 3 cấp hiện mức trừ trước khi mở, chip trừ điểm Tự chủ tại chỗ, dòng "Hỗ trợ đã dùng", "Ý cần diễn đạt" và lỗi lấy gợi ý trong thẻ gợi ý, sắp hết Credit, 3 biến thể hết Credit / hết hạn mức Gói tháng, biến thể admin miễn Credit, phiên đã xong, lỗi lưu kết quả phiên, "Đang tổng kết…", lỗi micro 6 loại thay cho `alert()`) và hàng nhập đủ trạng thái (gõ chữ có loa và ✕, bản thu nháp, Nhận diện…, đang thu có chữ nhận diện trực tiếp, rảnh tay). Câu AI mới nhất hiện dần từng chữ, bấm để hiện hết. Báo xong nhiệm vụ chỉ bằng dòng "Đã đạt", bỏ toast trùng. Gốc phòng `data-theme="phong-luyen"` (tối `phong-luyen-dem`); chỉ dùng token, bỏ màu Tailwind rời, `#FFFDF7`, chữ "xu", confetti, pháo hoa, viên bay. Dùng component trong `components/jcap/`. Không đổi RoleplaySession, API, luật trừ Credit và điểm Tự chủ. Lập kế hoạch trước và chờ tôi duyệt.

**21b · Trang Ghi chép và 4 tab cạnh sổ**

> Tiếp mục 9o: trang Ghi chép bên trái với nhãn bìa (Rời phòng mở hộp thoại Tạm dừng, tên kịch bản, nhân vật), 4 tab dọc gắn ngoài mép trái (Ghi chép, Đánh giá, Từ vựng, Ngữ pháp). Tab Ghi chép chỉ có Nhiệm vụ hội thoại (thanh chia đoạn, danh sách bước có nhãn chữ Đã xong / Vừa xong / Đang làm / Chưa làm, dòng mô tả chỉ khi kịch bản có) và mục lục Câu cần sửa (bấm → tab Đánh giá đúng câu). Tab Đánh giá lấy dữ liệu đánh giá từng lượt hiện có, có chuyển câu ‹ ›, đủ các trường hợp câu gõ phím, câu đã tự nhiên, phát âm (nhịp điệu, tốc độ, độ trễ, điểm cần chú ý) và chưa có lượt nói; bấm bong bóng của mình cũng mở tab này. Tab Từ vựng và Ngữ pháp lấy kiến thức trọng tâm của kịch bản, lưu Flashcard giữ logic cũ. Không lặp nội dung giữa các tab. Lập kế hoạch trước và chờ tôi duyệt.

**21c · Hộp thoại, trạng thái, điện thoại và chuyển động**

> Tiếp mục 9o: 4 hộp thoại (Kết thúc sớm, Hoàn thành phiên, Tạm dừng, Đổi nhân vật và giọng có Nghe thử / Dừng), lớp phủ "Đang hoàn tất phiên luyện tập…" với con dấu 済, 9 loại Toast theo bảng trong 9o, Âm thanh nền trong Cài đặt, trạng thái đang tải, lỗi vào phòng 2 biến thể (phiên không tồn tại chỉ có nút quay lại; lỗi mạng có thêm Thử lại) và màn Khôi phục phòng (ErrorBoundary), thanh cuộn mảnh chỉ hiện khi rê. Bản ≤ 760px: thanh trên mỏng, SegmentedControl Hội thoại / Ghi chép, tab cạnh sổ thành chip, chiều cao bám visualViewport để hàng nhập nằm trên bàn phím, không cuộn ngang ở 390px. Chuyển động theo 9o, tắt hết khi prefers-reduced-motion. Dữ liệu mẫu trong prototype không đưa vào code. Chạy `npm run build` và `npm test`, chụp 1440 và 390, sáng và tối, so với canvas UI_hoi_thoai_AI và liệt kê chỗ còn lệch. Lập kế hoạch trước và chờ tôi duyệt.

## Mẹo khi làm

- Thấy lệch so với thiết kế: chụp màn hình trang đang chạy và bản tương tác, dán cả hai vào chat, nói rõ chỗ lệch.
- Claude Code đòi sửa quá nhiều file một lúc: bảo nó chia nhỏ, mỗi lần một view.
- Sau mỗi bước: `git add -A && git commit -m "UI: <tên bước>"` để dễ quay lại.
