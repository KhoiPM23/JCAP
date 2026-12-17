# Đánh Giá Đóng Góp Thực Tế Theo Từng Hạng Mục — Dự Án JCAP (SEP490-SE_54)

> **Tài liệu Bước 1 (Chưa áp trọng số & Chưa tính `%` tổng):** Mục tiêu của bản tổng hợp này là cung cấp bức tranh sự thật về đóng góp thực tế của cả 5 thành viên theo từng hạng mục công việc, dựa trên bằng chứng kiểm chứng được độc lập. **Tuyệt đối chưa gắn trọng số, chưa tính tỷ lệ `%` đóng góp của từng người** để cả nhóm cùng rà soát tính đầy đủ, bổ sung các mục còn mở (`TBD`) và thống nhất phương án trọng số trước khi thực hiện Bước 2 (bảng tính Excel công thức động & báo cáo `%` chính thức).

---

## 0. Nguyên tắc biên soạn & Nguồn đối chiếu kiểm chứng

### 0.1. Nguồn dữ liệu đối chiếu
- **Mã nguồn & Lịch sử GitHub (`KhoiPM23/JCAP`, nhánh `main` / `origin/develop` tính đến `17/12/2026`, commit `be66b15`):** **503 commits kỹ thuật** (không tính merge commit / PR và 2 commit tài liệu đóng góp; tổng nhánh `505` non-merge commits), cùng **139 file test tự động** (`86` file BE xUnit + `53` file FE Vitest, tổng `~1.738` test cases — đã cộng thêm `+5` file BE test mới & `+42` test cases từ `PR #244`).
- **Bộ tài liệu `review 5` (`D:\SEP490_jcap\review 5\`):** `Report1..Report6`, `Report7_Final Project Report.docx`, `Ethics_Statement.docx`, `Report3_Project Tracking.xlsx`, `Report5_Unit Test.xlsx`, `Report5_Test Report.xlsx`, `15` biên bản họp mentor (`Bien_ban_hop_mentor_tuan_0..14.docx` & `15. Tổng hợp các biên bản họp trong kỳ học.docx`), và `3` biên bản review (`Review_1..3`).
- **Tài liệu đối chiếu kế hoạch & tiến độ:** `Jira (3).csv` (`195` tasks đến `16/12/2026`, `190` Done), `Product Backlog SEP490 SE_54 (1).xlsx`, `Project Weekly Report_SEP490-SE_54_gdrive.xlsx` (`W0-1..W11`), `Thong_ke_dong_gop_code_thanh_vien.md`, `Thong_ke_dong_gop_report_thanh_vien.md`, và bảng tính Google Sheets `Bang_tinh_dong_gop_thanh_vien_JCAP` (`rev 170`, đồng bộ đến `17/12/2026`).
- **Slide bảo vệ & Google Drive (`v5 - hội đồng cấp trường`):** Canva deck `SE_54 - JCAP CAPSTONE` (`53` slides dùng chung cho Hội đồng Khoa & Hội đồng Cấp Trường) kèm xác nhận phân công thực tế của nhóm, và lịch sử chỉnh sửa file trên thư mục Drive `v5`.
- **Khung tham chiếu môn học (chỉ dùng cho phần giới thiệu trọng số Bước 2):** `SEP490 StudentGuide_Fall 2023.docx` (Mục II.5 — Evaluation of the Capstone Project).
- **Xác nhận thực tế ngoài log từ nhóm:** **Mạnh** là thành viên duy nhất phụ trách toàn bộ quá trình thiết lập và vận hành triển khai production (`https://jcap-vn.vercel.app`) từ đầu đến cuối dự án.

### 0.2. Năm nguyên tắc chống thiên vị & kiểm chứng độc lập
1. **Không sử dụng `Responsibility Matrix` hay bảng Effort Table 3 trong `Report 2` làm căn cứ chứng minh đóng góp:** Bảng trong Report 2 là kế hoạch/điền khung sơ bộ ban đầu, không phản ánh chính xác phân công thực tế của nhóm.
2. **Không tính trùng 2 lần (No Double-Counting):** Mỗi đầu việc chỉ được ghi nhận đúng 1 lần ở đúng hạng mục đầu ra của nó. Cụ thể:
   - Các đầu việc quản lý/tổng hợp (tạo `195` task Jira, ghép `Report 7`, chuẩn hóa biên bản) chỉ tính ở **Hạng mục 5 (Quản lý & Bàn giao)**, tuyệt đối không tính chồng lên công thực hiện nội dung của các thành viên khác.
   - Đóng góp hạ tầng/UI toàn cục (Design System, Mobile Responsive 8 FE, Setup & Vận hành Deploy, AI/ASR Pipeline, Init BE/FE & Migrations) được tách riêng ở **Hạng mục 2**, không cộng trùng thành sở hữu nghiệp vụ UC của người khác.
3. **Thứ tự trình bày cố định & giọng văn trung tính:** Trong toàn bộ tài liệu, 5 thành viên luôn được liệt kê theo đúng một thứ tự thống nhất (**Hoàng → Minh Khôi → Gia Khôi → Mạnh → Trường**), ghi nhận đồng đều cả điểm nổi bật lẫn các điểm tồn đọng thực tế có bằng chứng (nếu có).
4. **Không dùng số lượng commit hay Raw LOC làm thước đo chính:** Số commit phụ thuộc vào thói quen chia nhỏ commit; Raw LOC bị nhiễu bởi migration, seed data và pictogram. Chỉ số Clean Code Footprint ở Mục 2.3 chỉ đóng vai trò tham chiếu phụ (sanity check).
5. **Nguyên tắc thận trọng với dữ liệu mở (`TBD`):** Mọi đầu việc từng thiếu metadata tác giả (`37` TCs trống tên `Tester` ở Round 2–3 nay đã được **Mạnh** xác nhận trên `rev 170`) hoặc các tính năng mới merge sau hạn chốt `Jira` (`PR #244` của Trường, `PR #238/#239/#243` của Mạnh) và các xác nhận hỗ trợ Demo được theo dõi minh bạch ở **Phần II** để cả 5 thành viên kiểm chứng trước khi khóa tỷ lệ cuối cùng.

---

# Phần I — Đánh Giá Bằng Lời & Bằng Chứng Theo 5 Hạng Mục

---

## Hạng mục 1: Phát triển Code Nghiệp vụ Cốt lõi (92 Use Cases chuẩn, `FE-01` → `FE-08`)

### 1.1. Phạm vi & Quy ước kiểm chứng
- **Phạm vi tính:** Toàn bộ **92 UC chuẩn** (`56 Simple · 26 Medium · 5 Complex · 5 Complex+`), gồm **80 UC đơn tác giả** và **12 UC đồng tác giả (`*`)**. Chỉ ghi nhận thành viên trực tiếp xây dựng mới hoặc thay đổi/nâng cấp lõi nghiệp vụ BE/FE của UC đó; các chỉnh sửa UI thuần, Mobile Responsive thuần, hay hạ tầng dùng chung được tách sang Hạng mục 2.
- **Quy ước độ phức tạp đã chốt cho Bước 2:** **`Simple (S) = 1` · `Medium (M) = 2` · `Complex (C) = 4` · `Complex+ (C+) = 8`** (áp dụng mốc `C+ = 8` cho `5` UC lõi đa sprint: `UC-19*, 28, 83, 85*, 86`).
- **Nguồn kiểm chứng:** `Thong_ke_dong_gop_code_thanh_vien.md` (Mục 1 & Mục 2) đối chiếu trực tiếp lịch sử commit non-merge trên GitHub và bảng `1_HM1_Code_92UC` (`rev 170`).

### 1.2. Đánh giá đóng góp thực tế từng thành viên

| Thành viên | Tổng UC trực tiếp | Đơn tác giả | Đồng tác giả (`*`) | Phân bổ độ phức tạp (`S · M · C · C+`) | Phạm vi FE chính |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Hoàng** | **19** | 16 | 3 (`19*, 52*, 85*`) | `8S · 7M · 1C · 3C+` | `FE-01` (`01–04`), `FE-03` (`18, 19*`), `FE-05` (`52*–61`), `FE-07` (`83, 84, 85*`) |
| **Minh Khôi** | **18** | 9 | 9 (`16*–17*, 19*–23*, 52*, 85*`) | `9S · 5M · 1C · 3C+` | `FE-01` (`07–08`), `FE-03` (`16*–17*, 19*–23*`), `FE-04` (`25–27, 30–32`), `FE-05` (`52*`), `FE-07` (`85*, 86`) |
| **Gia Khôi** | **26** | 21 | 5 (`13*–15*, 20*–21*`) | `14S · 8M · 3C · 1C+` | `FE-02` (`13*–15*`), `FE-03` (`20*–21*`), `FE-04` (`28–29`), `FE-06` (`64–82`) |
| **Mạnh** | **20** | 13 | 7 (`13*–15*, 16*–17*, 22*–23*`) | `13S · 6M · 1C · 0C+` | `FE-02` (`09–15*`), `FE-03` (`16*–17*, 22*–24`), `FE-05` (`62–63`), `FE-08` (`87–92`) |
| **Trường** | **24** | 21 | 3 (`19*–21*`) | `18S · 4M · 1C · 1C+` | `FE-01` (`05–06`), `FE-03` (`19*–21*`), `FE-05` (`33–51`) |

- **Hoàng:** Đảm nhận trọn vẹn mảng xác thực cốt lõi (`UC-01..04`: đăng ký, đăng nhập, Google OAuth, đăng xuất, email xác thực, chống zombie session), bộ tính năng tự học Flashcards SM-2 & Bookmarks (`UC-52*..61`: 10 UC, sau này bổ sung bỏ giới hạn 20 thẻ, chế độ DueOnly/NewOnly, mở khóa hạn mức), khởi tạo & tích hợp giọng nói Roleplay (`UC-18, 19*`) và xây dựng toàn bộ Placement Test (`UC-83, 84`, kèm cầu nối cold-start sang Adaptive Radar `UC-85*`). Nổi bật với **1 UC mức `C` (`UC-57`) và 3 UC mức `C+` (`UC-19*, 83, 85*`)**.
- **Minh Khôi:** Đảm nhận nhóm UC có hàm lượng thuật toán và tích hợp AI/Speech cao (`18` UC trực tiếp, trong đó có **`9` UC đồng tác giả**, **`1` UC mức `C` [`UC-21*`] và `3` UC mức `C+` [`UC-19*, 85*, 86`]**): xây dựng toàn bộ Shadowing Data Master (`UC-25..27, 30..32`, tách kho từ vựng/ngữ pháp dùng chung), tiếp quản & đại tu toàn diện engine Roleplay (`UC-19*..21*`), đồng mở rộng danh sách/lọc Topic & Search Toolbar cho Scenario (`UC-16*, 17*`), ràng buộc kho kiến thức chung + lọc gợi ý AI trong CRUD Scenario (`UC-22*..23*`), ánh xạ Bookmark từ Roleplay sang Flashcards (`UC-52*`), và xây dựng động cơ Adaptive Learning IRT + ZPD + FSRS (`UC-85*, 86`) cùng Profile (`UC-07..08`).
- **Gia Khôi:** Sở hữu số lượng UC trực tiếp nhiều nhất nhóm (`26` UC, gồm **`3` UC mức `C` [`UC-21*, 64, 66`] và `1` UC mức `C+` [`UC-28`]**), tập trung vào các phân hệ tương tác trực quan phức tạp: toàn bộ `19/19` UC Explore Journey Map (`FE-06`, gồm bản đồ SVG tương tác, học theo mốc, sổ con dấu server-side và trọn bộ Admin Explore), toàn bộ luồng luyện Shadowing & Shadowing V2 (`UC-28, 29`), khởi tạo Admin Credit Packages (`UC-13*..15*` ở Sprint 1) và nâng cấp trang Kết quả hợp nhất + thưởng Omikuji bằng Credit thật (`UC-20*..21*`).
- **Mạnh:** Đảm nhận `20` UC (`13` đơn tác giả, `7` đồng tác giả, `1` mức `C` [`UC-10`]) trải rộng trên 4 phân hệ nghiệp vụ có tính vận hành thương mại và cộng đồng cao: toàn bộ luồng Credit & Thanh toán PayOS thật + Subscription Quota (`UC-09..15*`), toàn bộ Admin/Learner Scenario (`UC-16*..17*, 22*..24` với lõi tìm kiếm từ khóa BE, AI gen, kéo-thả Mission/Vocab/Grammar, Cloudinary), tính năng Flashcard Quiz có lưu lịch sử (`UC-62..63`), và trọn bộ `6/6` UC Diễn đàn Community Forum (`UC-87..92`).
- **Trường:** Đảm nhận `24` UC (`1` mức `C` [`UC-21*`] và `1` mức `C+` [`UC-19*`]), trọng tâm là trọn bộ `19` UC quản trị và học tập Từ vựng/Ngữ pháp theo chủ đề kèm Import Excel & nạp dữ liệu N5–N3 (`UC-33..51`), luồng quên/đổi mật khẩu & đặt mật khẩu cho tài khoản Google (`UC-05..06`), và phần khởi tạo đánh giá sau phiên/lịch sử kết quả Roleplay + đồng bộ phiên luyện đa thiết bị (`UC-19*..21*`). Lưu ý khách quan về cơ cấu độ khó: phần lớn các UC độc lập của Trường nằm ở mức `Simple` (`18/24` UC); riêng các tính năng mở rộng mới từ `PR #244` được ghi nhận riêng ở Hạng mục 2 để tránh làm xáo trộn danh mục 92 UC chuẩn.

### 1.3. Chi tiết 12 UC đồng tác giả (`*`) và tỷ lệ đã chốt trên bảng tính (`rev 170`)
Trong Bước 2, mỗi UC đồng tác giả có tổng điểm cố định bằng `100%` giá trị UC đó (`S=1, M=2, C=4, C+=8`) và **không tính trùng**. Dưới đây là bằng chứng đóng góp thực tế trong Git và tỷ trọng đã rà soát của 12 UC này:

| Mã UC (Mức) | Các thành viên tham gia & Bằng chứng thực tế trong Git / Thỏa thuận `rev 170` |
| :--- | :--- |
| `UC-13*`, `UC-14*`, `UC-15*` (`3 × S`) | **Gia Khôi** (khởi tạo Admin Credit Packages CRUD & view ban đầu ở Sprint 1: `d0beb21`, `729a462`) · **Mạnh** (tiếp quản, mở rộng Subscription/Plan/Stats, chống mua trùng gói & làm lại UI ở Sprint 4–7). |
| `UC-16*` (`S`) | **Mạnh `50%`** (xây nền `GET /api/scenarios`, DTO & kết nối FE đầu tiên: `4a39b4b`, `6a00c06`) · **Minh Khôi `50%`** (bổ sung endpoint phân loại chủ đề `GET /api/scenarios/topics`, `ScenarioTopicDto` ở BE & đại tu UI danh sách/Hover Peek: `5fff610`, `3ca82ea`). *(Đã chốt trên `rev 170`.)* |
| `UC-17*` (`S`) | **Mạnh `60%`** (giữ `100%` lõi tìm kiếm từ khóa SQL `EF.Functions.Like` ở BE `92f6c53` & luồng `?query=` ban đầu) · **Minh Khôi `40%`** (mở rộng chiều lọc theo `topic` ở BE/FE & làm mới Search Toolbar: `5fff610`, `3ca82ea`). *(Đã chốt trên `rev 170`.)* |
| `UC-19*` (`C+`) | **Hoàng** (xây dựng lõi phiên chat Roleplay, trừ credit, voice đầu tiên ở Sprint 2–4) · **Trường** (xây dựng phần post-session evaluation Sprint 2–3 & đồng bộ phiên đa thiết bị Sprint 7) · **Minh Khôi** (tiếp quản từ Sprint 4–7, đại tu toàn bộ engine Roleplay, STT/VAD, coaching, living avatar, FSM chống lặp). |
| `UC-20*` (`M`) | **Trường** (khởi tạo trang lịch sử kết quả Roleplay ở Sprint 2–3) · **Minh Khôi** (nâng cấp lọc, thống kê & cấu trúc lịch sử Sprint 4–7) · **Gia Khôi** (hợp nhất trang Kết quả AI Roleplay & Shadowing, lọc server, thang hạng chung Sprint 7). |
| `UC-21*` (`C`) | **Minh Khôi `50%`** (cấu trúc phân tích hậu phiên, `RoleplayEvaluationService`, `AnalysisHelpers`, `roleplayResultHelpers`: `~61%` BE sống sót) · **Gia Khôi `30%`** (đại tu `ConversationResultDetailView` + `OmikujiBox`/`TurnParts` ~75% FE & `RoleplayResultService.Omikuji` thưởng Credit thật Sprint 7) · **Trường `20%`** (Founder đặt nền móng toàn bộ Controller/Models/Interfaces/Migrations & `77%` `roleplayResultService.ts`). *(Đã chốt nâng `M → C` & chia `50–30–20` trên `rev 170`.)* |
| `UC-22*`, `UC-23*` (`2 × M`) | **Mạnh** (xây dựng toàn bộ Admin CRUD Scenario, AI sinh nội dung, kéo-thả, tự sinh ScenarioCode & Cloudinary ở Sprint 2–4) · **Minh Khôi** (bổ sung ràng buộc kho Từ vựng/Ngữ pháp dùng chung & gợi ý AI lọc từ DB ở Sprint 7). |
| `UC-52*` (`S`) | **Hoàng** (xây dựng `LearnerBookmarkService` & API/UI Bookmarks ở Sprint 5, 7) · **Minh Khôi** (tích hợp ánh xạ Bookmark trực tiếp từ Roleplay vào `LearnerBookmarkService` ở Sprint 6). |
| `UC-85*` (`C+`) | **Minh Khôi** (xây dựng nền tảng Telemetry, Radar 5 trục, động cơ IRT + ZPD + FSRS ở Sprint 5–7) · **Hoàng** (xây dựng cầu nối cold-start dữ liệu Placement Test sang Adaptive Radar ở Sprint 7). |

---

## Hạng mục 2: Kỹ thuật Nền, AI/R&D, UI/UX, Cross-cutting & Vận hành Deploy (Non-UC Engineering)

### 2.1. Phạm vi & Lý do tách hạng mục riêng
- **Phạm vi tính:** Toàn bộ công việc kỹ thuật **nằm ngoài danh mục 92 UC chuẩn** nhưng quyết định khả năng vận hành thực tế, kiến trúc hệ thống, trải nghiệm người dùng và tính ổn định của JCAP: Setup & vận hành Deploy, CI/CD, Design System & Redesign giao diện, Mobile Responsive, hạ tầng AI/Speech/ASR, các module bổ sung (`FE-09/FE-10` cũ, Thông báo, Hỗ trợ), và khởi tạo/bảo trì khung BE–FE.

### 2.2. Đánh giá đóng góp thực tế từng thành viên
- **Hoàng (Khởi tạo khung BE/FE, Hạ tầng dữ liệu & Tối ưu AI dùng chung):**
  - Khởi tạo cấu trúc dự án BE/FE, quản trị `AppDbContext`, Migrations, Seed tài khoản và tách cấu hình `appsettings.Local`, chuẩn hóa encoding/CRLF toàn repo, thiết lập chạy FE kèm BE (`SpaProxy`).
  - Xây dựng cơ chế `GeminiAiClient` fallback & xoay vòng model + theo dõi cooldown, tách logic Placement khỏi Scenario, gộp request VOICEVOX, xây dựng `SystemSettings` lưu DB (đóng mở Mock PayOS, SRS Sandbox), sửa lỗi Cartesian query (`AsSplitQuery`) và lỗi double UTC DateTime trên JSON/Notification.
  - Biên soạn và duy trì tài liệu ngữ cảnh kiến trúc `JCAP_PROJECT_CONTEXT.md`.
- **Minh Khôi (Nền tảng UI dùng chung, Hạ tầng AI/Speech Roleplay & Tối ưu hiệu năng):**
  - Khởi tạo repository và dựng nền tảng Shared UI Layout dùng chung ở Sprint 1; xây dựng thư viện SVG Icons.
  - Phát triển hạ tầng AI/Speech chuyên sâu cho Roleplay: Whisper STT, chế độ rảnh tay VAD, ONNX phoneme check, Living Avatar, bộ phát hiện lỗi `E01–E14`, Graduated Hints 3 tầng, hệ thống thẻ Omikuji và thuật toán Hybrid AI-adaptive coaching.
  - Tối ưu hiệu năng Frontend bằng tách bundle `React.lazy` (giảm `72%` main bundle: `cecf0d2`), chuẩn hóa phân giải URL động `resolveApiUrl` / `resolveMediaUrl` (`apiBase.ts` áp trên `32` file toàn hệ thống: `445a7dc`, `10e6ff1`), **đóng gói hạ tầng self-host Docker Compose `4` containers + Nginx** (`docker-compose.selfhost.yml`, `Dockerfile`, `.dockerignore`, `tools/whisper_engine/Dockerfile`, `deploy/nginx.conf.example`: `445a7dc` — đã chốt nâng lên `M` trên `rev 170`), tăng cường rate limit/bảo mật `SttController` & sửa lỗi sinh Swagger cho endpoint upload file / Schema ID (`b312b29`).
- **Gia Khôi (Design System toàn cục, Redesign diện rộng & Hạ tầng Shadowing V2 ASR):**
  - Xây dựng Design System toàn cục (Sidebar shell, Dark Mode `ThemeProvider`, Tailwind compile-time, compositor transitions) và thực hiện đại tu giao diện diện rộng ở Sprint 5–7 trên cả các màn hình của nhóm: Landing/Auth/Profile/Settings, Trang Kết quả hợp nhất, phòng Hội thoại AI dạng sổ hai trang (`9o`), Thư viện Shadowing (`9j`), "Sổ từ vựng lật trang" cho Flashcards/Quiz, Diễn đàn & Hỗ trợ, tài liệu handoff `9n`.
  - Xây dựng dịch vụ ASR Faster-Whisper tách riêng (`tools/shadowing-asr`) phục vụ Shadowing V2 (chấm Kana/Mora, đánh giá lưu loát tham khảo, chỉ lỗi từng âm), bộ script tự động hóa môi trường `setup-shadowing`, đồng bộ 127 giọng VOICEVOX, quản lý 300 pictogram & tối ưu SVG bản đồ Explore.
- **Mạnh (Setup & Vận hành Deploy Production, CI/CD & Các module quản trị/phụ trợ):**
  - **Phụ trách duy nhất toàn bộ quá trình setup và vận hành Deploy production từ đầu đến cuối** (`https://jcap-vn.vercel.app`), duy trì môi trường hoạt động phục vụ các đợt Review và Hội đồng *(xác nhận thực tế từ nhóm)*.
  - Thiết lập quy trình **GitHub Actions CI/CD** (`.github/workflows/ci-cd.yml`) cho .NET và React (`f66c224`), sau đó bổ sung Stage 3 kiểm tra Docker Compose & build API image (`PR #239`: `8b02bcb`) cùng truyền biến môi trường PayOS/Cloudinary vào `docker-compose.selfhost.yml` (`PR #238`: `a0863a0`) và bổ sung `proxy_pass` `/screenshots/` & `/templates/` vào `deploy/nginx.conf.example` (`d1d3566`).
  - **Bảo mật build production & Audio (`PR #243`, `2443bb3`, `17/12` — Hoàng kiểm tra & merge):** chặn hoàn toàn các dev routes (`/dev/ui-foundation`, `/voicevox-test`) khỏi bundle production, gỡ `/whisper` dev proxy trong `vite.config.ts` và thêm cơ chế mở khóa audio dùng chung cho AI voice autoplay.
  - Xây dựng các tính năng mở rộng ngoài 92 UC chuẩn: module **Admin Quản lý người dùng** (`FE-10` cũ: CRUD, khóa/mở khóa), **Hệ thống Thông báo** (Notification lưu DB + seeder), **Hộp thư Góp ý & Hỗ trợ** (Feedback/Support Tickets), **Admin Dashboard**, hệ thống rào chắn hạn mức token/cảnh báo quota, chống mua trùng gói và phân giải media URL (`d1d3566`).
- **Trường (Mobile Web Responsive, Chuẩn hóa dữ liệu N5–N3 & Hệ thống Đề xuất / Kế hoạch học thích ứng `PR #244`):**
  - Phụ trách toàn bộ đợt **tối ưu Mobile Web Responsive trên cả 8/8 FE** ở Sprint 7 (navigation, trang guest, phòng chat Roleplay với hàng nhập liệu riêng trên mobile, trang Kết quả, phòng Shadowing, Thư viện học, Flashcards/Quiz, Bản đồ Explore, Diễn đàn/Hỗ trợ, Credit/Thanh toán, nhắc nhở desktop cho Admin, touch controls).
  - Biên soạn, đóng gói và rà soát toàn bộ bộ dữ liệu học tập chuẩn N5–N3 bằng tiếng Việt, bổ sung tìm kiếm toàn thư viện, gộp nguồn trích dẫn & chuẩn hóa các chủ đề học tập, sửa lỗi lặp bộ gõ tiếng Nhật (`IME composition`).
  - **Phát triển cụm tính năng mở rộng mới (`PR #244`, `16–17/12/2026`, `23` commits, `+11.112 / -3.595` clean LOC trên `104` files — đang được thành viên trong nhóm kiểm thử xác minh thực tế):**
    1. **Hệ thống Đề xuất nội dung đa kênh (`/learning/recommendations`):** `LearningRecommendationsController`, `LearningRecommendationService` (`7` partial files), gợi ý Từ vựng, Ngữ pháp, Tình huống Roleplay và Shadowing từ lịch sử luyện tập/lỗi lặp lại, lưu trạng thái đã đọc (`ContentStudies`) và khởi chạy thẳng Flashcard / Quiz từ học liệu đề xuất.
    2. **Hệ thống Tự học theo kế hoạch thích ứng & Sổ tra lỗi (`/learning/plan`):** `LearnerStudyPlanController`, `LearnerStudyPlanService` (`7` partial files), migration hợp nhất `ConsolidateAdaptiveStudyPlans` (`6` bảng DB mới), sắp lịch học theo quỹ phút/tuần, `Dời ngày` có `Hoàn tác`, `Tạm nghỉ`, thanh nhắc giờ học trước 10 phút (`StudyPlanReminder`), `Sổ tra lỗi` (tạo Quiz từ lỗi sai) và `Tổng kết tuần / Tổng kết quá trình`.

### 2.3. Chỉ số đối chiếu phụ từ Git (Sanity Check — KHÔNG dùng tính `%` trực tiếp)
Để cung cấp thêm góc nhìn minh bạch về khối lượng mã nguồn đã sửa đổi trên nhánh `origin/develop` (**`503` commits kỹ thuật non-merge đến `17/12/2026`**, loại trừ merge PR và 2 commit tài liệu đóng góp), bảng dưới đây đã **lọc bỏ toàn bộ file tự sinh và dữ liệu tĩnh** (`Migrations`, `ModelSnapshot`, `seed/data`, `wwwroot`, `pictogram`, `lockfiles`, `json/svg`, `docs`), chỉ giữ lại các file mã nguồn và cấu hình kỹ thuật (`.cs, .ts, .tsx, .js, .jsx, .css, .html, .py, .yml, .ps1, .sh, .csproj`, `Dockerfile`):

| Thành viên | Commits non-merge | Clean Code Footprint (`+thêm / -xóa`) | File code unique đã chạm | Phân tách BE / FE / Ops-Py (`+thêm`) |
| :--- | :---: | :---: | :---: | :--- |
| **Hoàng** | 114 | `+38.631 / -4.941` | 178 | BE: `21.972` · FE: `16.569` · Ops/Py: `90` |
| **Minh Khôi** | 106 | `+84.701 / -29.488` | 261 | BE: `34.162` · FE: `50.200` · Ops/Py: `339` |
| **Gia Khôi** | 169 | `+145.674 / -38.536` | 530 | BE: `24.346` · FE: `120.795` · Ops/Py: `533` |
| **Mạnh** | 50 | `+51.327 / -12.279` | 179 | BE: `14.418` · FE: `36.799` · Ops/Py: `110` |
| **Trường** | 64 | `+21.443 / -4.688` | 236 | BE: `11.168` · FE: `10.267` · Ops/Py: `8` |

> **Lưu ý đọc bảng Sanity Check:** Chỉ số này phản ánh độ đậm đặc mã nguồn viết tay trong Git, **không phản ánh công sức vận hành ngoài Git**. Cụ thể: toàn bộ công sức **setup & vận hành server Deploy** của Mạnh gần như không tạo dòng code mới trong Git; phần **đóng gói/rà soát dữ liệu tiếng Việt N5–N3** của Trường nằm trong thư mục seed/data đã bị bộ lọc loại trừ; ngược lại, việc **redesign giao diện đồng loạt nhiều màn hình** của Gia Khôi tạo ra lượng lớn dòng code JSX/TSX/CSS. Vì vậy bảng này chỉ dùng đối chiếu tham khảo, không thay thế đánh giá theo đầu việc.

---

## Hạng mục 3: Phân tích Yêu cầu & Thiết kế Hệ thống (`Report 3 SRS` & `Report 4 SDD`)

### 3.1. Phạm vi & Nguồn kiểm chứng
- **Phạm vi tính:** Đặc tả yêu cầu phần mềm (`Report 3 SRS`), thiết kế hệ thống và cơ sở dữ liệu (`Report 4 SDD`), bộ sơ đồ (`Context Diagram`, `Use Case Diagrams`, `ERD`, `System/Package Architecture`, `Class Diagrams`, `Sequence Diagrams`), `Product Backlog` và `Figma` mockup.
- **Nguồn kiểm chứng:** Nội dung thực tế trong `review 5\Report3_Software Requirement Specification.docx`, `review 5\Report4_Software Design Document.docx`, bảng `Record of Changes` (RoC), và `Thong_ke_dong_gop_report_thanh_vien.md`.

### 3.2. Đánh giá đóng góp thực tế từng thành viên
- **Hoàng:** Trong Report 3, phụ trách mục `3.1.4` Non-Screen Functions, rà soát cấu trúc danh sách UC, tái đánh số Business Rules `FE-05` và tổng hợp BR `FE-07`, cùng đặc tả chi tiết **`18` UC** (`UC-01..04, 18..19, 52..61, 83..84`). Trong Report 4, vẽ Sequence Diagram & đặc tả thiết kế cho **`18` UC** tương ứng, bổ sung Class Diagram/Spec cho `FE-01` và phần Placement Test của `FE-07` (`1/3` sơ đồ), sau Hội đồng Khoa sửa & rà soát lại Class Diagram `FE-01`, `FE-07` Placement (`FA26JS-183, 189`, Done). Ghi nhận `9` lượt RoC ở R3 và `3` lượt RoC ở R4.
- **Minh Khôi:** Trong Report 3, vẽ Context Diagram và viết mục `1`, đồng thời khởi tạo dự án Figma chung & mockup Login/Register; đặc tả **`10` UC** (`UC-07..08, 25..27, 30..32, 85..86`). Trong Report 4, vẽ Sequence Diagram cho **`10` UC** tương ứng, vẽ trọn bộ **`5/5` Class Diagram `FE-03`** cùng Class Diagram `FE-01` (Profile), `FE-04` và phần Adaptive của `FE-07` (`2/3 & 3/3`), sau Hội đồng Khoa sửa & rà soát lại Class Diagram `FE-03`, `FE-07` Adaptive (`FA26JS-185, 190`, Done). *(Ghi chú thực tế: các sơ đồ Class `FE-03` và `FE-07` đã được bổ sung đầy đủ trong file `review 5\Report4`, dù bảng RoC của Report 4 chưa cập nhật thêm dòng cho các bổ sung cuối).*
- **Gia Khôi:** Khởi tạo `Product Backlog` ban đầu; phụ trách mục `2` User Requirements của Report 3 (`2.1` Actors, `2.2` Use Case Diagrams & Descriptions qua các vòng sửa Review 1–2) và đặc tả **`21` UC** (`UC-28..29, 64..82`), sau Hội đồng Khoa sửa lại các Use Case Diagrams (`FA26JS-179, 181`, Done). Trong Report 4, cập nhật ERD cho phân hệ Explore (`II.2`), vẽ Sequence & Class Diagram toàn bộ **`21` UC** (`FE-04` & `FE-06`), cùng Class Diagram `FE-02` bản khởi tạo đầu kỳ, và sửa & rà soát lại Class Diagram `FE-04`, `FE-06` (`FA26JS-186, 188`, Done). Ghi nhận `4` lượt RoC ở R3 và `3` lượt RoC ở R4.
- **Mạnh:** Đảm nhận phần lớn các bảng quy chuẩn liên module trong Report 3 (`3.1.1` Screen Flow, `3.1.2` Screen Descriptions, `3.1.3` Screen Authorization, `5.1` BR `FE-02..04`, `5.2` Common Requirements, `5.3` Application Messages List), mockup Figma Profile, và đặc tả **`17` UC** (`UC-09..12, 16..17, 22..24, 62..63, 87..92`). Trong Report 4, vẽ Class Diagram cho `FE-02`, `FE-05` (Flashcard Quiz) và `FE-08`, cùng Sequence Diagram cho **`16` UC** (`UC-10..12, 16..17, 22..24, 62..63, 87..92`), sau Hội đồng Khoa sửa & rà soát lại Class Diagram `FE-02`, `FE-08` (`FA26JS-184, 191`, Done). Ghi nhận `5` lượt RoC ở R3 và `3` lượt RoC ở R4.
- **Trường:** Đóng vai trò trụ cột về **kiến trúc nền và thiết kế cơ sở dữ liệu** trong bộ tài liệu thiết kế: ở Report 3 phụ trách mục `3.1.5` ERD, mục `4` NFR (`4.2` Quality Attributes), mục `5.1` BR (`FE-01, 05, 06, 07`) và đặc tả **`23` UC** (`UC-05..06, 20..21, 33..51`). Ở Report 4, viết mục `1.1` System Architecture, `1.2` Package Diagram, và đặc tả toàn bộ mục `2` **Database Design & Description (`67/67` bảng)**; đồng thời vẽ Class Diagram `FE-05` (`UC-33..51`) và Sequence Diagram cho **`23` UC** tương ứng; sau Hội đồng Khoa sửa lại ERD, DB diagram, Package & Architecture diagram (`FA26JS-182`, Done) và Class Diagram `FE-05` (`FA26JS-187`, Done). Ghi nhận `3` lượt RoC ở R3 và `2` lượt RoC ở R4. *(Ghi chú hậu kiểm Git `261` classes trong Report 4 ở sheet `3B`: đã đính chính `7` Entity `FE-05` `CL-164..170` — `TopicVocabulary`, `TopicGrammar`, `VocabularyExample`, `GrammarExample`, `VocabularySource`, `GrammarSource`, `LearningContentSource` — từ Hoàng về đúng Founder là **Trường**, commit `38e0381` ngày `27/10/2026`.)*

---

## Hạng mục 4: Kiểm thử & Đảm bảo Chất lượng (`Report 5` · Automated Tests BE/FE · Defects)

### 4.1. Bảng tổng hợp bằng chứng định lượng thô
Hạng mục này kết hợp **4 lớp bằng chứng kiểm chứng độc lập** (chưa quy đổi `%`):

| Thành viên | Automated Tests trong Git (`BE xUnit + FE Vitest`) | `Report5_Unit Test.xlsx` (`review 5`) | `Report5_Test Report.xlsx` (`R1` & `R2/R3` có tên) | `Report 5 STD` & `Defects` (`Report3_Project Tracking`) |
| :--- | :--- | :--- | :--- | :--- |
| **Hoàng** | **12 files / ~252 cases**<br>(`11` BE: `247` · `1` FE: `5`) | **31 sheets · 18 UC · 320 UTCs**<br>(đủ `Created By` & `Executed By`) | **R1: 121 TCs** (`FE-01, 04, 06`)<br>**R2–R3:** `0` | Khởi tạo toàn bộ **STD** Mục 1–3<br>Defects: Báo cáo **22** · Sửa **7** |
| **Minh Khôi** | **37 files / ~540 cases**<br>(`24` BE: `446` · `13` FE: `94`) | **15 sheets · 10 UC · 87 UTCs**<br>(đủ `Created By` & `Executed By`) | **R1: 46 TCs** (`FE-01, 03, 07`)<br>**R2–R3:** `0` | Cập nhật ảnh KQ vào STD<br>Defects: Báo cáo **6** · Sửa **20** |
| **Gia Khôi** | **64 files / ~723 cases**<br>(`28` BE: `511` · `36` FE: `212`) | **30 sheets · 24 UC · 182 UTCs**<br>(đủ `Created By` & `Executed By`) | **R1: 98 TCs** (`FE-02, 05`)<br>**R2–R3:** `0` | Defects: Báo cáo **7** · Sửa **5** |
| **Mạnh** | **6 files / ~48 cases**<br>(`6` BE: `48` · `0` FE: `0`) | **17 sheets · 17 UC · 85 UTCs**<br>(đủ `Created By` & `Executed By`) | **R1: 121 TCs** (`FE-02, 03, 05, 07, 08`)<br>**R2 & R3: 121 TCs / round** (`84` ghi tên `FE-05, 07, 08` + `37` đã xác nhận `FE-02, 03`) | Cập nhật Automated Testing ở **STD** (`09/12`)<br>Defects: Báo cáo **6** · Sửa **11** |
| **Trường** | **20 files / ~175 cases**<br>(`17` BE: `160` · `3` FE: `15`) | **23 sheets hợp lệ · 23 UC · 370 UTCs**<br>*(trừ 1 tab bản sao `UC33` 16 UTCs)* | **R1: 43 TCs** (`FE-01, 03, 04`)<br>**R2–R3:** `0` | Defects: Báo cáo **1** · Sửa **2** |

> *(Ghi chú về đồng chỉnh sửa file Automated Test: bảng trên gán mỗi file test cho tác giả chính có số dòng thêm nhiều nhất trong file đó; riêng một số file lớn của `FE-03` có sự đồng đóng góp đáng kể từ nhiều thành viên như `RoleplaySessionServiceTests` [Mạnh thêm `474` dòng, Hoàng thêm `395` dòng], `RoleplayResultServiceTests` [Trường thêm `457` dòng], `RoleplayEvaluationServiceTests` [Trường thêm `205` dòng], `AiRoleplayServiceTests` [Hoàng thêm `269` dòng]. Số liệu của Trường đã cộng thêm `5` file BE test mới & `42` test cases [gồm cả `2` file SQL Server integration test `LearnerStudyPlanSqlServerTests`, `ScenarioRecommendationSqlServerTests`] từ `PR #244`.)*

### 4.2. Đánh giá đóng góp thực tế từng thành viên
- **Hoàng:** Đóng vai trò đầu tàu ở cả tài liệu kiểm thử lẫn kiểm thử chéo giai đoạn đầu: khởi tạo toàn bộ khung `Report 5 STD` (Scope, Strategy, Plan), viết đủ `31` sheet Unit Test Excel (`320` UTCs), thực hiện `121` TCs Round 1 (chủ yếu test chéo trọn bộ `FE-06` của Gia Khôi và `FE-04`), phát hiện và ghi nhận nhiều lỗi nhất trong Project Tracking (**`22/42` Defects**), đồng thời đóng góp **`~252` automated test cases** (đặc biệt cho Placement Test, Flashcards, Auth, AI fallback).
- **Minh Khôi:** Nổi bật ở mảng **kiểm thử tự động trong mã nguồn (`~540` cases)** covering các luồng lõi Roleplay, Shadowing data, Adaptive và kiểm thử stress/adversarial; đồng thời là người trực tiếp xử lý sửa nhiều lỗi nhất trên Defect log (**`20/42` Defects**) và cập nhật ảnh kết quả mới vào `Report 5 STD`. Ở file Excel thủ công, thực hiện phần tương ứng của mình (`87` UTCs Unit Test, `46` TCs System Test R1).
- **Gia Khôi:** Đứng đầu toàn nhóm về số lượng **kiểm thử tự động cả Backend lẫn Frontend (`64` files / `~723` cases**, trải rộng trên Shadowing ASR/KanaMora, Explore Map, Audio/Recording utilities và kết quả Roleplay). Trên file Excel, hoàn tất đầy đủ `30` sheet Unit Test (`182` UTCs) và thực hiện `98` TCs kiểm thử chéo Round 1 (trọn bộ Từ vựng/Ngữ pháp/Bookmark `UC-33..54` và `UC-13..15`).
- **Mạnh:** Ít viết file automated test trong mã nguồn (`6` files / `~48` cases, cộng thêm đóng góp lớn trong `RoleplaySessionServiceTests`), nhưng lại là người **gánh nặng nhất phần System Test & Hồi quy (`Report5_Test Report.xlsx`) và hoàn thiện `Report 5 STD` giai đoạn cuối**: thực hiện `121` TCs Round 1 và toàn bộ **`121` TCs mỗi round ở cả Round 2 & Round 3** có trong bản nộp cuối trên Drive (`84` TCs ghi tên sẵn ở `FE-05, 07, 08` + `37` TCs thuộc `FE-02, 03` cập nhật ngày `11/12` đã được Mạnh xác nhận và điền vào `rev 170`), cập nhật phần Automated Testing vào `Report 5 STD` (`09/12`), và sửa `11/42` Defects. *(Lưu ý: do bản nộp `Report5_Test Report` gốc trên Drive đã khóa hạn nộp ở mức `121/429` cho R2–R3 nên toàn bộ công R2–R3 này đã tính đủ tại `HM4`, không cộng trùng task `FA26JS-177` sang `HM5`.)*
- **Trường:** Đóng góp **`20` file automated test (`~175` cases**, gồm `15` files / `~133` cases ban đầu về model/seeder/importer Từ vựng-Ngữ pháp, cộng **`+5` file BE test mới & `+42` test cases** ở `PR #244` cho Learning Recommendations, Study Plan & Flashcard/Quiz tích hợp, cùng đóng góp lớn ở `RoleplayResultServiceTests` và `RoleplayEvaluationServiceTests`), thực hiện `43` TCs System Test Round 1 (`FE-01, 03, 04`), và viết số lượng UTCs trên Excel lớn (`370` UTCs hợp lệ trên `23` UC). **Điểm tồn đọng thực tế cần ghi nhận trong `Report5_Unit Test.xlsx`:** còn `1` tab bản sao trùng chưa xóa (`Bản sao của 33-ViewVocabularyLi`, `16` UTCs) và **`19` tab `UC-33..51` còn để trống cột `Executed By`**.

---

## Hạng mục 5: Tài liệu Vận hành, Quản lý Dự án, Bàn giao & Chuẩn bị Bảo vệ

### 5.1. Phạm vi & Nguồn kiểm chứng
- **Phạm vi tính:** `Report 1` (Project Intro), `Report 2` (PMP), `Report 6` (User Guides & Installation Guides), ghép và chuẩn hóa `Report 7` + `Ethics_Statement.docx`, quản lý `Jira` & `Report3_Project Tracking` (Issues/Q&A), họp mentor hàng tuần (`15` biên bản) & `3` biên bản review, hoạt động review chéo tài liệu, Slide bảo vệ & Video cài đặt/demo.
- **Nguồn kiểm chứng:** `review 5` (tất cả file `.docx`, `bien_ban_hop/`, `bien_ban_review/`), `Jira (3).csv`, `Weekly Report`, `Thong_ke_dong_gop_report_thanh_vien.md`.

### 5.2. Bảng theo dõi chuyên cần & điều phối họp Mentor (`15` buổi, Tuần 0 → Tuần 14)

| Thành viên | Tham dự họp Mentor (`15` buổi) | Số lần làm Điều phối viên ghi nhận trong biên bản | Chi tiết vắng / ghi chú từ `Bien_ban_hop_mentor_tuan_0..14.docx` |
| :--- | :---: | :---: | :--- |
| **Hoàng** | **15 / 15** | **2** (Tuần 7, thay thế Tuần 9) | Tham dự đầy đủ; kiêm Leader & Thư ký ghi chép biên bản hầu hết các buổi |
| **Minh Khôi** | **14 / 15** | **3** (Tuần 1, 5, 6) | Vắng Tuần 3 (có lý do: bị cảm) |
| **Gia Khôi** | **15 / 15** | **3** (Tuần 4, 8, 14) | Tham dự đầy đủ |
| **Mạnh** | **13 / 15** | **2** (Tuần 3, 10) | Vắng Tuần 2 (có lý do: đang nằm viện); vắng Tuần 9 (lý do: ngủ quên) |
| **Trường** | **14 / 15** | **2** (Tuần 2, 12) | Vắng Tuần 8 (có lý do: bị cảm) |

*(Ghi chú: Các buổi Tuần 0, 6 [Review 2], 11, 13 không ghi tên điều phối viên riêng trong mục thành phần tham dự.)*

### 5.3. Đánh giá đóng góp thực tế từng thành viên
- **Hoàng (Leader / Thư ký & Tổng hợp hồ sơ):**
  - Đóng góp phần quản trị và hợp nhất tài liệu: viết phần lớn `Report 2` (`1.2, 1.3, 3, 4, 5, 6.3`), đồng khởi tạo & cập nhật `Report 1` (Major Features, ảnh Existing Systems), khởi tạo khung & viết `3.1, 3.2, 3.8.1` `Report 6`, ghép hợp nhất 6 báo cáo thành **`Report7_Final Project Report.docx`** (~89 MB), biên soạn `Ethics_Statement.docx`, chuẩn hóa toàn bộ **`15` biên bản họp mentor** + **`3` biên bản review** + file tổng hợp `15.`.
  - Quản lý tiến độ trên Jira (`Reporter` tạo & phân công `195/195` tasks), xử lý `4` Issues & `2` Q&A trong Project Tracking, review chéo báo cáo Review 2 của Gia Khôi, soạn Slide tổng hợp tiến độ Review 2, và báo cáo tóm tắt những điểm đã chỉnh sửa sau Hội đồng Khoa (`FA26JS-176`, Done).
  - Về **Slide bảo vệ Hội đồng Khoa & Cấp Trường (`53` slides Canva dùng chung):** chuẩn bị **`14` slides** (Slide `4–13` Intro + PMP, và Appendix `46–48, 53` Placement & Flashcards SM-2) và phụ trách thuyết trình Slide `8–13`.
  - *Nguyên tắc chống thiên vị:* Chỉ ghi nhận công khởi tạo, quản trị và tổng hợp/chuẩn hóa ở đây; không tính trùng khối lượng nội dung kỹ thuật mà 4 thành viên còn lại đã viết trong từng cuốn Report 1–6.
- **Minh Khôi (Scrum Master):**
  - Định hình phần tổng quan và khung kiến trúc trong `Report 1` (mục `3, 6`, Mindmap Major Features cập nhật qua nhiều đợt) và `Report 2` (`1.1` WBS, `2.1` Management Approach, `6.1, 6.2, 6.3` Tools & Infrastructures).
  - Viết hướng dẫn sử dụng `Report 6` phần Roleplay & Adaptive (`3.4, 3.8.2, 3.11.2, 3.12.1` — kiểm chứng thực tế đạt **`3.706` từ · `30` ảnh minh họa**, đã chốt nâng từ `S → M` trên `rev 170`), và thực hiện **quay video hướng dẫn cài đặt sản phẩm** (`FA26JS-180`, Done `15/12`).
  - Khởi tạo bộ Slide Review 1, review chéo báo cáo Review 2 của Mạnh, chủ trì `3` Issues & `2` Q&A trong Project Tracking, làm điều phối viên `3` buổi họp mentor.
  - Về **Slide bảo vệ & Demo:** chuẩn bị **`2` slides Appendix (`51–52`**, cơ chế Roleplay & Adaptive), phụ trách thuyết trình Slide `1–7`, và tham gia **xây dựng kịch bản Demo buổi bảo vệ Hội đồng Khoa**.
- **Gia Khôi:**
  - Tham gia khởi tạo User Stories Learner ở Pre-SRS, chủ động điều phối chia đầu việc chuẩn bị Review 2 (`FA26JS-75`), đồng thời viết phần hướng dẫn cài đặt hệ thống (`Report 6` Mục `2` Installation Guides) và User Manual các phân hệ Shadowing/Explore (`3.5, 3.7, 3.11.3, 3.11.5, 3.12.2`).
  - Thiết kế bộ Slide Review 3, review chéo báo cáo Review 2 của Trường, chủ trì `3` Issues & **tham gia xử lý nhiều Q&A nhất nhóm (`5` Q&A)**, làm điều phối viên `3` buổi họp mentor.
  - Về **Slide bảo vệ Hội đồng Khoa & Cấp Trường (`53` slides Canva dùng chung):** là người **tìm kiếm và xây dựng layout / template khung chung ban đầu** dùng cho bộ Slide của cả 2 đợt bảo vệ; trực tiếp chuẩn bị & thuyết trình **`11` slides (`14–24`**, Software Requirements) và chuẩn bị **`2` slides Appendix (`49–50`**, Shadowing & Explore).
- **Mạnh:**
  - Đồng khởi tạo `Report 1` (mục `2, 4, 5`) và cập nhật lại Product Background (kèm số liệu thị trường) + Product Vision theo mẫu Moore ngày `10/12` ở giai đoạn nước rút; viết `Report 6` Mục `1` Deliverable Package và User Manual các phân hệ Credit, Quiz, Forum, Admin (`3.3, 3.6.3, 3.9, 3.10, 3.11.1, 3.11.6, 3.11.7`).
  - Nhận nhiều đầu việc rà soát & hoàn thiện hình thức giai đoạn nước rút sau Hội đồng Khoa (`FA26JS-178`, Done — kiểm chứng lịch sử sửa ngày `14/12` trên Google Drive `v5` ở `Report 3, 4, 5 STD, 7`: rà soát thừa/thiếu/định dạng, caption hình/bảng, mục lục hình/bảng, đánh số trang), review `Report 5 STD` của Hoàng, chủ trì `2` Issues & `3` Q&A, làm điều phối viên `2` buổi họp mentor.
  - Về **Slide bảo vệ Hội đồng Khoa & Cấp Trường:** chuẩn bị & thuyết trình **`6` slides (`37–42`**, Testing).
- **Trường:**
  - Tham gia giai đoạn Pre-SRS (User Stories Admin, Research AI Feasibility), viết `Report 2` mục `2.2` Quality Management Approaches, viết `Report 6` User Manual phần Từ vựng/Ngữ pháp (`3.6.1, 3.6.2, 3.11.4`).
  - Đảm nhận mảng **kiểm chứng cài đặt & quay video chạy thử bàn giao** giai đoạn chuẩn bị Hội đồng Cấp Trường (`FA26JS-170, 171, 172`, đều Done): kiểm thử và chỉnh sửa `Report 6` mục `2.2 Installation Instruction` để bảo đảm chạy được source code theo hướng dẫn, soạn tài liệu mô tả cấu hình thành phần/dịch vụ bên thứ 3/tài khoản seed, và **quay video quá trình chạy thử sản phẩm (theo dạng demo / user guide)** *(tách riêng khỏi video hướng dẫn cài đặt do Minh Khôi quay)*.
  - Review chéo báo cáo Review 2 của Minh Khôi, chủ trì `2` Issues & `2` Q&A, làm điều phối viên `2` buổi họp mentor.
  - Về **Slide bảo vệ Hội đồng Khoa & Cấp Trường:** chuẩn bị & thuyết trình **`12` slides (`25–36`**, Software Design).

---

# Phần II — Các Mục `TBD` Cần Xác Nhận & Khung Trọng Số Tham Khảo Cho Bước 2

---

## 1. Trạng thái các mục đã chốt trên Google Sheets (`rev 170`) & các mục còn mở (`TBD`)

### 1.1. Các mục đã đối soát & chốt trên `rev 170`
1. **`37` Test Cases `Passed` bị trống cột `Tester` ở Round 2 & Round 3 (`Report5_Test Report.xlsx`):** Mạnh đã xác nhận thực hiện cả `23` TCs `FE-02` và `14` TCs `FE-03` vào ngày `11/12/2026` (đã điền vào `4_HM4!C30:C31` trên `rev 170`, nâng tổng R2–R3 của Mạnh lên `121` TCs/round). Bản nộp cuối `v5` trên Drive giữ nguyên hiện trạng `121/429` nên không cộng trùng task `FA26JS-177` sang `HM5`.
2. **Tranh chấp & điều chỉnh trọng số tại `HM1, HM2, HM5` đã đồng thuận:**
   - `UC-16*`: chốt **`Mạnh 50% – Minh Khôi 50%`** · `UC-17*`: chốt **`Mạnh 60% – Minh Khôi 40%`**.
   - `UC-21*`: nâng độ phức tạp `M → C (4)` và chốt **`Minh Khôi 50% – Gia Khôi 30% – Trường 20%`**.
   - `2_HM2!F23` (React.lazy + resolveApiUrl + Docker Compose self-host `445a7dc`) & `5_HM5!F20` (Report 6 của Minh Khôi `3.706` từ / `30` ảnh): đều đã chốt nâng từ `S → M`.
3. **Phân công Slide bảo vệ (`53` slides Canva `SE_54 - JCAP CAPSTONE`) & Video bàn giao:**
   - **Gia Khôi:** Tìm kiếm & xây dựng **layout / template khung chung ban đầu**; chuẩn bị & nói Slide `14–24`; chuẩn bị Appendix `49–50`.
   - **Hoàng:** Chuẩn bị Slide `4–13` & Appendix `46–48, 53`; thuyết trình Slide `8–13`.
   - **Trường:** Chuẩn bị & thuyết trình Slide `25–36`; quay video chạy thử sản phẩm dạng demo / user guide (`FA26JS-170`).
   - **Mạnh:** Chuẩn bị & thuyết trình Slide `37–42`.
   - **Minh Khôi:** Chuẩn bị Appendix `51–52`; thuyết trình Slide `1–7`; tham gia **xây dựng kịch bản Demo buổi bảo vệ Khoa**; quay video hướng dẫn cài đặt sản phẩm (`FA26JS-180`).

### 1.2. Các mục còn mở (`TBD`) cần chốt trước khi khóa tỷ lệ `%` cuối cùng
1. **Đánh giá & xếp Size cho các PR kỹ thuật mới phát sinh sau hạn `Jira` (`15–17/12/2026`):**
   - **`PR #244` của Trường (`Learning Recommendations Hub` + `Adaptive Study Plan & Notebook`, `~11.112` clean LOC, `+5` file BE test / `+42` cases):** Đang có thành viên kiểm thử xác minh chéo trên sản phẩm; cần thống nhất cách đưa vào `2_HM2_NonUC_Deploy` (gồm 2 dòng `Learning Recommendations` [`M/L`] và `Adaptive Study Plan` [`L`]) cùng cập nhật thêm số Automated Tests ở `4_HM4` (tiểu mục `4A`).
   - **`PR #238, #239, #243` của Mạnh (`CI/CD Stage 3 Docker`, `PayOS/Cloudinary env`, chặn dev routes prod & audio unlock):** Thống nhất mức ghi nhận phù hợp ở `2_HM2_NonUC_Deploy` (bổ sung mô tả dòng `32` + thêm 1 dòng `XS/S` cho `PR #243`).
2. **Xác nhận bổ sung (nếu có) về Demo bảo vệ & Hỗ trợ chéo:** Ngoài Minh Khôi, nếu có thành viên khác trực tiếp điều khiển/xây dựng kịch bản Demo bảo vệ Cấp Trường hoặc hỗ trợ chéo đáng kể ở `FA26JS-164..191` mà chưa có tên thì bổ sung vào `5_HM5`.
3. **Chốt nốt các ô đồng tác giả còn lại (nếu muốn tinh chỉnh từ gợi ý Git):** Các cặp `UC-13*..15*`, `UC-19*`, `UC-20*`, `UC-22*..23*`, `UC-52*`, `UC-85*` hiện đang áp theo tỷ lệ gợi ý từ Git trên bảng `rev 170`.

---

## 2. Cách Bước 2 sẽ áp dụng trọng số (Minh bạch tuyệt đối, không cảm tính)

Khi chuyển sang Bước 2 (tạo bảng Excel công thức động), **toàn bộ dữ liệu công việc đã xác nhận ở Phần I được tách rời hoàn toàn khỏi bộ trọng số**. Dù nhóm chọn bộ trọng số nào, file Excel sẽ tính song song bằng công thức `SUMPRODUCT` trên cùng một nền dữ liệu:

### 2.1. Căn cứ tham khảo từ `SEP490 StudentGuide_Fall 2023.docx` (Mục II.5)
Theo tài liệu hướng dẫn chính thức của môn học, điểm tổng môn = **`50% OGA (Mentor) + 50% TDA (Hội đồng)`**:
- Khi quy đổi 7 hạng mục sản phẩm (tách riêng `15%` Presentation Skills & Q&A cá nhân lúc bảo vệ): `Implementation (36.2%)` · `Report 3 SRS (16.8%)` · `Report 4 SDD (15.1%)` · `Report 5 Testing (15.1%)` · `Report 2 PMP (7.0%)` · `Report 1 Intro (4.9%)` · `Report 6 User Guides (4.9%)`.
- Tài liệu này cho tỷ lệ chuẩn rất rõ giữa các khối phi-Code (`SRS ~ SDD ≈ Testing`, lớn hơn `PM/Intro/User Guides`), nhưng đặt Implementation ở `36.2%` vì đó là thang chấm quy trình môn học chứ chưa phản ánh hết tỷ lệ công sức lập trình/AI/Deploy thực tế của dự án JCAP.

### 2.2. Ba bộ trọng số chạy song song (Nhóm đã thống nhất chọn **Bộ 2** làm chuẩn chính)

| Bộ trọng số | Tech/Product (`HM1 UC + HM2 Non-UC/Deploy`) | Phân tích & Thiết kế (`HM3: R3+R4`) | Kiểm thử & QA (`HM4: R5+xUnit+Defects`) | Quản lý, Tài liệu phụ trợ & Bảo vệ (`HM5`) | Ý nghĩa |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Bộ 1 *(Tham khảo — Cân bằng 50/50)*** | **50.0%** (`33%` + `17%`) | **25.0%** | **12.0%** | **13.0%** | Giữ để kiểm chứng độ nhạy: nâng Tech/Product về `50%` |
| **Bộ 2 *(Nhóm đã chọn — Thuần StudentGuide)*** | **36.2%** (`24.0%` + `12.2%`) | **31.9%** | **15.1%** | **16.8%** | **Lựa chọn chính thức của nhóm:** áp nguyên tỷ lệ chuẩn hóa từ Rubric chính thức `SEP490 StudentGuide` |
| **Bộ 3 *(Tham khảo — Thiên kỹ thuật)*** | **60.0%** (`40%` + `20%`) | **20.0%** *(gộp R1–R4/R6/R7)* | **12.0%** | **8.0%** *(PM + Slides/Video)* | Giữ để kiểm chứng độ nhạy: ưu tiên tối đa giá trị kỹ thuật & Deploy |

- **Tùy chọn Vùng đệm Đồng thuận (`7%` theo Phương án 4):** Trong file Excel Bước 2 (`Bang_tinh_dong_gop_thanh_vien_JCAP.xlsx`) đã liên kết công tắc bật/tắt tầng vùng đệm `7%` trực tiếp với **Bộ 2** (`93%` Bộ 2 + `7%` vùng đệm mềm mặc định chia đều `1.4%/người`, chỉ điều chỉnh nếu cả 5 thành viên cùng đồng thuận lý do cụ thể). Bộ 1 và Bộ 3 vẫn được giữ song song để đối chiếu độ nhạy.

---

## 3. Gợi ý 3 câu hỏi ngắn khi chốt sổ cuối cùng với nhóm

1. **Nghiệm thu các PR mới (`15–17/12`):** Sau khi kiểm thử chéo `PR #244` (Trường) và rà soát `PR #238/#239/#243` (Mạnh), nhóm thống nhất xếp Size nào (`M/L` cho `PR #244`, `XS/S` cho `PR #243`) trong bảng `2_HM2_NonUC_Deploy`?
2. **Rà soát lần cuối các ô đồng tác giả & Demo:** 12 UC đồng tác giả (`*`), 31 class đồng tác giả trên `3B`, và phân công kịch bản/điều khiển Demo đã sát thực tế chưa?
3. **Khóa vùng đệm Phương án 4 (`7%`) theo Bộ 2:** Với **Bộ 2 (`36.2 / 31.9 / 15.1 / 16.8`)** đã chọn, nhóm muốn giữ nguyên `100%` theo đầu ra cứng hay áp thêm **vùng đệm đồng thuận `7%`** (chia đều `1.4%/người` hoặc bỏ phiếu điều chỉnh) để chốt con số gửi cô Nguyễn Thị Anh Đào?
