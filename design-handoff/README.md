# design-handoff

Gói bàn giao giao diện mới của JCAP cho Claude Code.

| File | Dùng để |
|---|---|
| `HANDOFF.md` | Mô tả từng màn, map vào view/route trong `jcap-web`, thứ tự làm |
| `PROMPTS.md` | Câu lệnh mẫu để dán vào Claude Code theo từng bước |
| `CLAUDE-design-section.md` | Đoạn quy tắc thêm vào `CLAUDE.md` của repo |
| `tokens/tokens.css` | Token màu, chữ, khoảng cách + 6 direction (`data-theme`) |
| `tokens/tokens.json` | Cùng token ở dạng dữ liệu |
| `tokens/ket-qua-theme.css`, `tokens/ket-qua-theme.md` | Theme màu đầy đủ của khu Kết quả và trang Năng lực cá nhân (sáng `hoc-tap`, tối `hoc-tap-dem` bản mới, token `--kq-*`, màu hộp quẻ) và bảng đối chiếu từng token với chỗ dùng |
| `tokens/tailwind-config-snippet.html` | Cấu hình Tailwind CDN trỏ vào token, font và icon |
| `design-system/` | README hệ thống, `COMPONENTS.md` (mô tả từng component), `bundle.js` / `bundle.css` / `index.d.ts` (mã tham chiếu để port sang TSX) |
| `prototype/` | File gốc của bản tương tác: `AppPrototype.dc.html` (toàn bộ app), `ShadowingRoom.dc.html`, `ConversationRoom.dc.html`, `ThuVienShadowing.dc.html`; Flashcard: `FlashcardSo.dc.html` (sổ từ vựng, chạy được cả ôn thẻ và kiểm tra) và 17 bản `FlashcardSo-*.dc.html` chỉ khác trạng thái ban đầu (tối, điện thoại, hộp chọn chế độ ôn, đã lưu đã lọc, lịch sử đã lọc, tạm dừng, hết hạn mức…) |
| `prototype/KetQua.dc.html`, `KetQuaChiTiet.dc.html`, `KetQuaApp.dc.html` | Kết quả vòng 4 hướng B: trang danh sách (HANDOFF 9f), trang chi tiết một buổi Hội thoại AI (9m, có luồng từng bước và hộp quẻ Omikuji) và bản tương tác nối các trang (danh sách → chi tiết → Năng lực cá nhân). `KetQuaOmikuji.dc.html` là bản cũ, không dùng (có thể xoá) |
| `prototype/NangLuc.dc.html` | Trang Năng lực cá nhân `/profile/competency` (HANDOFF 9n): biểu đồ sáu kỹ năng, gợi ý luyện, từ cần ôn; đổi prop `mode`, `voice`, `sel`, `df` để xem trạng thái |
| `prototype/PhongHoiThoai.dc.html` | Phòng Hội thoại AI dạng sổ hai trang (HANDOFF 9o, thay `ConversationRoom.dc.html`): Ghi chép trái có 4 tab cạnh sổ, Hội thoại phải; đổi prop `state` (36 trạng thái), `tab`, `page`, `theme`, `err`, `q`, `admin`, `toast`, `sel`; bấm Play để thử tab, Cài đặt, Kết thúc, Rời phòng, Đổi giọng, Nghe lại, Dịch, Furi, gợi ý, gõ chữ, cuộn |
| `assets/jcap-logo-mark.svg` | Logo dùng trong thanh bên |

Bản tương tác để xem trực quan: canvas "JCAP – Bản tương tác" trên claude.ai (bấm Play). Riêng khu vực Kết quả vòng 4: canvas "UI_results". Phòng Hội thoại AI: canvas "UI_hoi_thoai_AI".
