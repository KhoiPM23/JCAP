# Theme màu khu vực Kết quả (vòng 4 hướng B), trang Năng lực cá nhân và phòng Hội thoại AI

File CSS dùng thật: `tokens/ket-qua-theme.css`. Tài liệu này liệt kê đủ giá trị sáng/tối và chỗ dùng để đối chiếu khi dựng và khi chụp so sánh với canvas UI_results.

**Quan trọng:** chế độ sáng của Kết quả là bảng giấy ấm như trên canvas (khác `tokens.css`). Chế độ tối dùng đúng khối `hoc-tap-dem` của `tokens.css` (theme tối của hệ thống) để cùng tông với các trang học viên khác; bản xanh đêm của canvas không dùng nữa (quyết định 12/2026). Đặt `class="kq-theme"` và `data-theme` ở gốc hai trang Kết quả và trang Năng lực cá nhân (`/profile/competency`), import `ket-qua-theme.css` sau `tokens.css`.

**Phòng Hội thoại AI** (`/scenarios/practice/:sessionId`, mục 9o): chế độ sáng cũng dùng bảng giấy ấm này (`class="so kq-theme"`, `data-theme="hoc-tap"`); chế độ tối giữ `data-theme="phong-luyen-dem"`, không thêm `kq-theme` (quyết định 12/2026). Code: `roomRootProps` trong `jcap-web/src/components/roleplay/room/RoomStates.tsx`.

## 1. Token gốc (sáng và tối)

| Token | Sáng `hoc-tap` | Tối `hoc-tap-dem` | Dùng ở Kết quả |
|---|---|---|---|
| `--paper-50` | `#fffdf9` | `#232220` | Nền các tờ (khối kết quả, thẻ lỗi, danh sách, khối Hồ sơ), nhãn giấy hộp quẻ, lá quẻ |
| `--paper-100` | `#faf6ee` | `#1a1917` | Nền trang; ô "Bạn đã nói"; hàng gợi ý trong Hồ sơ; dòng khi rê chuột; dòng Shadowing đang mở |
| `--paper-200` | `#f3ecdf` | `#2c2a27` | Rãnh thanh chỉ số 4px; nền nút (i) khi mở; skeleton |
| `--paper-300` | `#e9dfcd` | `#37342f` | Hover của IconButton (design system) |
| `--sumi` | `#1e2c48` | `#efe9dc` | Chữ chính, tiêu đề, con số |
| `--sumi-muted` | `#5a6476` | `#aaa395` | Chữ phụ, nhãn nhóm thời gian, dòng meta, tab chưa chọn |
| `--sumi-faint` | `#8b93a2` | `#6a6459` | Icon (i) khi nghỉ; chữ triện chưa đạt |
| `--line` | `#e3dacb` | `#38352f` | Viền tờ, vạch ngăn chỉ số, kẻ dòng, kẻ dưới thanh lọc |
| `--line-strong` | `#8e8779` | `#7a7468` | Viền ô chọn cấp; viền nét đứt triện chưa đạt; viền lá quẻ |
| `--ai` | `#26497b` | `#a9b8f0` | Mọi thứ bấm được; gạch tab đang chọn; phần đầy thanh chỉ số; số thứ tự thẻ lỗi; chữ Hán hạng; icon lý do |
| `--ai-hover` | `#1c3961` | `#c3cdf5` | Hover nút primary |
| `--ai-soft` | `#e3eaf5` | `#2a2f46` | Nền thẻ "Bước tiếp theo"; ô chữ Hán gợi ý; nhãn "Lần đầu luyện" |
| `--on-ai` | `#ffffff` | `#15171f` | Chữ trên nền --ai (số thứ tự thẻ lỗi, nút primary) |
| `--shu` | `#c63a24` | `#f08a6e` | Triện đạt; dây, dấu tròn, đầu que hộp quẻ; chữ trên lá quẻ; chấm bung khi ra quẻ |
| `--shu-soft` | `#fde6df` | `#3d211b` | (dự phòng, nền nhạt son) |
| `--on-shu` | `#ffffff` | `#2a0e0a` | Chữ trên nền son |
| `--sora` | `#ffd3a1` | `#e5c7a4` | Dải chúc mừng "Kỷ lục cá nhân mới!" |
| `--sora-soft` | `#fff1e0` | `#2f2b26` |  |
| `--on-sora` | `#1e2c48` | `#162145` | Chữ trên dải chúc mừng |
| `--nami` | `#1b6f80` | `#8fc0c8` |  |
| `--nami-soft` | `#dcf2f4` | `#1f3234` | Dòng "Bạn nhận được con dấu ga…" (Bản đồ Khám phá) |
| `--focus` | `#2f5bd6` | `#ffd27a` | Viền focus bàn phím (2px, cách 2px; hộp quẻ cách 6px) |
| `--success` | `#17705f` | `#5fd0b6` | Dòng kết luận "Đạt"; nhãn "Nên nói"; chip đã lưu thẻ |
| `--success-soft` | `#dff1ec` | `#123a33` | Nền ô "Nên nói"; nền chip đã lưu thẻ |
| `--warning` | `#8a5300` | `#f1b45a` | Dòng kết luận "Chưa đạt"; chữ "· Chưa đạt" ở danh sách |
| `--warning-soft` | `#fbefd6` | `#3b2a0e` | Nền dòng "Chưa xong: {nhiệm vụ}" |
| `--danger` | `#b42318` | `#ff8f84` | Dòng lỗi "Chưa cộng được Credit." |
| `--danger-soft` | `#fde8e6` | `#43191a` |  |
| `--info` | `#1d5f8c` | `#86c4ee` |  |
| `--info-soft` | `#e2eff7` | `#1d2e38` |  |
| `--score-good` | `#11706b` | `#5cd0c6` | Mức "Tốt" (chấm + chữ), nhãn so với lần trước tăng |
| `--score-good-soft` | `#dcf0ee` | `#113937` | Nền nhãn mức Tốt / tăng điểm |
| `--score-mid` | `#8a5300` | `#f1b45a` | Mức "Khá", "Cần chú ý"; nhãn giảm điểm |
| `--score-mid-soft` | `#fbefd6` | `#3b2a0e` | Nền nhãn Khá / giảm điểm |
| `--score-low` | `#b42318` | `#ff8f84` | Mức "Cần luyện thêm", "Cần sửa"; nhãn "Thấp nhất"; thanh chỉ số yếu nhất; chữ kỹ năng thấp nhất |
| `--score-low-soft` | `#fde8e6` | `#43191a` | Nền ô chỉ số thấp nhất; nền nhãn Cần sửa |
| `--n5` | `#2f6a2c` | `#8fd18a` | JlptBadge N5 |
| `--n5-soft` | `#e5f1df` | `#1c3319` | Nền JlptBadge N5 |
| `--n4` | `#1b627c` | `#7ccbe6` | JlptBadge N4 |
| `--n4-soft` | `#dfeef3` | `#15313b` | Nền JlptBadge N4 |
| `--n3` | `#673f8f` | `#c9a9ef` | JlptBadge N3 |
| `--n3-soft` | `#eee6f6` | `#2e2140` | Nền JlptBadge N3 |
| `--credit` | `#7f4f00` | `#f5c25b` | CreditBadge; (hộp quẻ dùng giá trị sáng cố định, xem token --kq-wood-*) |
| `--credit-soft` | `#fbefd2` | `#3a2b0c` | Nền CreditBadge |
| `--credit-coin` | `#e0a526` | `#e0a526` | Đồng Credit; vòng lan mời bấm hộp quẻ; chấm bung khi ra quẻ |
| `--quota-5h` | `#26497b` | `#9fb3ee` |  |
| `--quota-week` | `#4f8ba3` | `#5b7aa8` |  |
| `--logo-plate` | `#fffdf900` | `#eeeadf` |  |
| `--scrim` | `#1e2c4880` | `#000000b3` |  |
| `--shadow-sm` | `0 1px 2px rgba(19,32,74,0.06)` | `0 1px 2px rgba(0,0,0,0.4)` | Đổ bóng tờ khối kết quả, thẻ lỗi |
| `--shadow-md` | `0 6px 20px rgba(19,32,74,0.10)` | `0 4px 16px rgba(0,0,0,0.5)` | Thanh nút dính đáy; lá quẻ; nút nổi |
| `--shadow-lg` | `0 18px 48px rgba(19,32,74,0.16)` | `0 16px 48px rgba(0,0,0,0.6)` |  |

## 2. Token riêng của Kết quả (trỏ về token gốc)

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--kq-text` | `var(--sumi)` | Chữ chính |
| `--kq-text-muted` | `var(--sumi-muted)` | Chữ phụ |
| `--kq-surface` | `var(--paper-50)` | Nền tờ |
| `--kq-page` | `var(--paper-100)` | Nền trang |
| `--kq-border` | `var(--line)` | Viền, vạch ngăn |
| `--kq-interactive` | `var(--ai)` | Thứ bấm được, tab đang chọn |
| `--kq-pass` | `var(--success)` | Dòng kết luận Đạt |
| `--kq-fail` | `var(--warning)` | Dòng kết luận Chưa đạt, "· Chưa đạt" |
| `--kq-missing-bg` | `var(--warning-soft)` | Nền dòng nhiệm vụ còn thiếu |
| `--kq-celebrate-bg` | `var(--sora)` | Dải chúc mừng |
| `--kq-celebrate-fg` | `var(--on-sora)` | Chữ dải chúc mừng |
| `--kq-seal-ink` | `var(--shu)` | Triện đạt (mực son) |
| `--kq-seal-off-border` | `var(--line-strong)` | Viền nét đứt triện chưa đạt |
| `--kq-seal-off-text` | `var(--sumi-faint)` | Chữ triện chưa đạt |
| `--kq-delta-up` | `var(--score-good)` | Chữ nhãn tăng điểm |
| `--kq-delta-up-bg` | `var(--score-good-soft)` | Nền nhãn tăng điểm |
| `--kq-delta-down` | `var(--score-mid)` | Chữ nhãn giảm điểm |
| `--kq-delta-down-bg` | `var(--score-mid-soft)` | Nền nhãn giảm điểm |
| `--kq-delta-eq-bg` | `var(--paper-100)` | Nền nhãn bằng lần trước |
| `--kq-delta-first` | `var(--ai)` | Chữ nhãn lần đầu |
| `--kq-delta-first-bg` | `var(--ai-soft)` | Nền nhãn lần đầu |
| `--kq-level-good` | `var(--score-good)` | Mức Tốt / Rất tốt |
| `--kq-level-mid` | `var(--score-mid)` | Mức Khá / Cần chú ý |
| `--kq-level-low` | `var(--score-low)` | Mức Cần luyện thêm / Cần sửa |
| `--kq-level-good-bg` | `var(--score-good-soft)` |  |
| `--kq-level-mid-bg` | `var(--score-mid-soft)` |  |
| `--kq-level-low-bg` | `var(--score-low-soft)` |  |
| `--kq-said-bg` | `var(--paper-100)` | Ô "Bạn đã nói" |
| `--kq-better-bg` | `var(--success-soft)` | Ô "Nên nói" |
| `--kq-better-label` | `var(--success)` | Nhãn "Nên nói" |
| `--kq-why-icon` | `var(--ai)` | Icon bóng đèn dòng lý do |
| `--kq-saved-bg` | `var(--success-soft)` | Chip từ đã lưu |
| `--kq-saved-border` | `var(--success)` | Viền chip đã lưu |
| `--kq-next-bg` | `var(--ai-soft)` | Thẻ Bước tiếp theo |
| `--kq-stamp-row-bg` | `var(--nami-soft)` | Dòng con dấu Bản đồ Khám phá |
| `--kq-metric-track` | `var(--paper-200)` | Rãnh thanh chỉ số |
| `--kq-metric-fill` | `var(--ai)` | Phần đầy thanh chỉ số |
| `--kq-metric-weak-bg` | `var(--score-low-soft)` | Nền ô chỉ số thấp nhất |
| `--kq-metric-weak` | `var(--score-low)` | Thanh và nhãn "Thấp nhất" |
| `--kq-recommend-bg` | `var(--paper-100)` | Hàng "Nên luyện tiếp" trong khối Hồ sơ |
| `--kq-row-hover` | `var(--paper-100)` | Nền dòng khi rê chuột |
| `--kq-toolbar-bg` | `var(--paper-50)` | Nhóm nút bo tròn ở thanh trên |
| `--kq-sticky-bar-bg` | `var(--paper-50)` | Thanh nút dính đáy (trang đầy đủ, điện thoại) |
| `--kq-flow-bar-bg` | `var(--paper-100)` | Thanh dưới của luồng từng bước |
| `--kq-progress-on` | `var(--ai)` | Đoạn tiến độ đã qua (luồng) |
| `--kq-progress-off` | `var(--line)` | Đoạn tiến độ chưa tới |
| `--kq-error` | `var(--danger)` | Dòng lỗi nhận Credit |

## 3. Hộp quẻ Omikuji và lá quẻ

Màu gỗ cố định theo bản sáng ở cả hai chế độ (để giữ chất gỗ trên nền tối). Lá quẻ đổi theo theme.

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--kq-wood` | `#e0a526` | Thân hộp quẻ (= --credit-coin của hoc-tap) |
| `--kq-wood-dark` | `#7f4f00` | Mặt bên (phủ đục 42% trái, 26% phải), vân gỗ (28%), đế (82%), lỗ (90%) (= --credit của hoc-tap) |
| `--kq-wood-light` | `#fbefd2` | Ánh sáng mặt trước, nắp, viền cạnh (55%), que quẻ (= --credit-soft của hoc-tap) |
| `--kq-omikuji-label` | `#ffffff` | Nhãn giấy trên hộp |
| `--kq-omikuji-ink` | `#13204a` | Chữ おみくじ; bóng đổ dưới hộp (18%) |
| `--kq-omikuji-accent` | `#c63a24` | Dây buộc, dấu tròn, đầu que |
| `--kq-omikuji-ring` | `var(--credit-coin)` | Vòng lan mời bấm |
| `--kq-slip-paper` | `var(--paper-50)` | Nền lá quẻ |
| `--kq-slip-border` | `var(--line-strong)` | Viền lá quẻ |
| `--kq-slip-ink` | `var(--shu)` | Chữ quẻ và viền trong (50%) |
| `--kq-spark-1` | `var(--shu)` | Chấm bung |
| `--kq-spark-2` | `var(--credit-coin)` | Chấm bung |

Độ đục trong hình hộp: mặt bên trái phủ `--kq-wood-dark` 42%, mặt bên phải 26%; vân gỗ 28% (vân mặt bên 20%), nét 0,9px; viền sáng cạnh đứng `--kq-wood-light` 55%, nét 1,2px; nắp gradient dọc `--kq-wood-light` 90% → `--kq-wood`, viền nắp `--kq-wood-dark` 35%; đế `--kq-wood-dark` 82%; lỗ `--kq-wood-dark` 90%, lòng lỗ `--kq-omikuji-ink` 35%; bóng đổ `--kq-omikuji-ink` 18% làm mờ 3px; mặt trước phủ gradient ngang `--kq-wood-dark` 22% → `--kq-wood-light` 28% → `--kq-wood-dark` 14%.

## 4. Quy tắc màu

- `--ai` chỉ dùng cho thứ bấm được; `--shu` chỉ cho triện và chi tiết son của quẻ; màu `--score-*` chỉ cho con số, chấm mức và nhãn mức.
- Mức đánh giá: chữ + chấm tròn 8px hoặc nhãn chữ trên nền `*-soft`, **không có icon**.
- Không dùng mã màu ngoài file này. Không gradient trang trí (gradient chỉ có trong hình hộp quẻ).
- Triện đạt: viền đôi `--kq-seal-ink`, `filter` mực (`#inkfx` trong prototype) và `mix-blend-mode: multiply` ở sáng; ở tối bỏ multiply.
