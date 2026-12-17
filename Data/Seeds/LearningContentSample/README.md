# Dữ liệu từ vựng và ngữ pháp cho phát triển

## Seed dữ liệu N5–N3 khi khởi động backend

Chạy `dotnet run` với SQL Server đã cấu hình. Sau khi cập nhật schema,
backend kiểm tra phiên bản trong `LearningContentSeedStates`. Chỉ khi chưa
nạp thành công phiên bản hiện tại, backend mới nạp bộ N5–N3 đóng gói trong
`learning-n5-n3.json` và áp dụng các bản dịch đã biên soạn. Máy thành viên có thể chạy seed offline với bộ dữ liệu
này. Seed đối chiếu nguồn, phiên bản và ID gốc để tái sử dụng nội dung đã
import. Backend cũng nạp danh mục 110 chủ đề (20 N5, 42 N4, 48 N3) phẳng theo trình độ và các
liên kết đã chuẩn bị trong `tango-n5-topics.json` và
`learning-topic-catalog-n5-n3.json`. Chủ đề đã có và chỉnh sửa riêng của
admin được giữ lại; chạy seed lại không ghi đè danh sách đã gán.

Hướng dẫn lấy bản này và chạy trên máy thành viên:
[learning-content-handoff.md](../../../docs/learning-content-handoff.md).

Các lô Việt hóa tiếp theo được quản lý tại [Translations/README.md](Translations/README.md).
Xem [tiến độ từng level](../../../docs/learning-translation-progress.md) để tiếp tục đúng lô qua các lượt làm việc.
Backend áp dụng SQL đã kiểm tra của các lô này trong lần seed của phiên bản tương ứng.

Để nạp đầy đủ trước rồi thoát (dataset + Việt hóa + cả hai bộ chủ đề):

```powershell
dotnet run --no-launch-profile -- --seed-learning-content
```

Mặc định lần nạp dùng timeout riêng 600 giây. Sau commit thành công, các lần
startup sau chỉ kiểm tra dấu phiên bản rồi bỏ qua; không gửi lại SQL Việt hóa
lớn. Khi tài nguyên seed thay đổi, fingerprint tự đổi và pipeline chạy một
lần cho phiên bản mới. Có thể dùng `--seed-learning-content --force` để chủ
động chạy lại mà vẫn giữ các quy tắc bảo toàn chỉnh sửa admin.

`Seed:LearningContent:Enabled=false` tắt riêng seed học liệu lúc startup;
`Seed:LearningContent:CommandTimeoutSeconds` đổi timeout (1–3.600 giây).
CLI nạp riêng vẫn chạy khi automatic seed bị tắt. Migration
`20261118052838_TrackLearningContentSeedVersion` chỉ thêm bảng theo dõi seed.
Bước migration Scenario cũ cũng được bổ sung phần tạo các bảng nền còn thiếu
để dựng được DB trắng; DB đã áp dụng bước cũ không phải chạy lại.

## Nhập thủ công

Từ thư mục gốc repository, dùng Python 3 và SQL Server local đã cấu hình cho JCAP.
Script tải JSON từ đúng phiên bản nguồn bên dưới và tạo tệp nhập trong `output`.

```powershell
py -3 Data/Seeds/LearningContentSample/prepare-full.py output/jlpt-full/learning-n5-n3.json
dotnet run --no-launch-profile -- --import-learning-full=output/jlpt-full/learning-n5-n3.json --dry-run
dotnet run --no-launch-profile -- --import-learning-full=output/jlpt-full/learning-n5-n3.json
```

| Level | Từ vựng OpenJLPT | Mẫu ngữ pháp Nihongo Mono |
|---|---:|---:|
| N5 | 674 | 119 |
| N4 | 630 | 189 |
| N3 | 1.659 | 248 |
| Tổng | 2.963 | 556 |

- Nhập 5.776 ví dụ từ vựng và 1.112 ví dụ ngữ pháp. 51 mục từ vựng thiếu ví dụ ở nguồn.
- Giữ câu Nhật, furigana khớp câu và ID nguồn. Mục mới dùng nghĩa/giải thích tiếng Anh nếu nguồn có. Cột dịch tiếng Việt chỉ chứa bản dịch tiếng Việt đã có trong bộ mẫu hoặc do admin bổ sung. Bản dịch ví dụ tiếng Anh và liên kết đối chiếu ngoài cấu trúc JCAP vẫn tra được từ JSON nguồn tải xuống.
- JSON có danh sách nhóm đề xuất để đối chiếu khi duyệt. Cả hai lệnh import chỉ nạp nội dung và nguồn. Admin duyệt, tạo và gán chủ đề trong giao diện quản trị.
- Ưu tiên tái sử dụng bản ghi theo nguồn + phiên bản + ID. Bản ghi cũ thiếu thông tin nguồn chỉ được ghép khi các trường nhận diện khớp, nên có thể thấy hai mục cùng mặt chữ nhưng khác level, nghĩa hoặc thông tin nhận diện.
- Dry run kiểm tra bundle và migration. Import dữ liệu và ví dụ nằm trong một transaction. Chạy lại cùng bundle trên DB chưa chỉnh sửa không thêm dòng.

### Cập nhật database khi lấy code mới

Migration `20261111054905_ClearLearningTopics` chạy một lần khi mở backend
hoặc chạy `dotnet ef database update`. Migration xóa toàn bộ bản ghi chủ đề
và liên kết chủ đề trong database được cập nhật, bao gồm chủ đề do admin đã
tạo. Sau migration, backend nạp lại danh mục chủ đề đóng gói của bản hiện
tại qua seed. Các bảng, mục học, ví dụ và bản dịch vẫn được giữ.
Rollback schema không khôi phục các nhóm đã xóa.

### Bổ sung tiếng Việt theo nhóm N5

Backend tự áp dụng đợt Việt hóa này khi chạy seed. Nếu đã nhập thủ công và
muốn áp dụng ngay trên database local, chạy:

```powershell
sqlcmd -S localhost -E -C -d JCAP_DB -b -f 65001 -i Data/Seeds/LearningContentSample/localize-n5-food-permission.sql
```

Đợt này bao phủ 23 từ trong **Ẩm thực và đồ uống** và 3 mẫu trong **Cho phép và cấm đoán**. Các mục đã Việt hóa trong bộ mẫu được giữ lại. Đợt cập nhật bổ sung nghĩa và giải thích cho 21 từ, Việt hóa giải thích và cấu trúc của 2 mẫu, dịch 44 câu ví dụ từ nguồn và thêm 2 câu ví dụ do JCAP biên soạn. Phần tiếng Việt được đối chiếu với nội dung Nhật trong nguồn với hỗ trợ AI, chưa có thẩm định độc lập.

Script đối chiếu phiên bản, ID nguồn và nội dung gốc trước khi cập nhật. Các bản dịch đã có được giữ nguyên. Chạy lại trên cùng dữ liệu sẽ trả về 0 cập nhật.

## Bộ mẫu nhỏ

15 từ vựng (5 từ/mức N5–N3), 6 mẫu ngữ pháp (2 mẫu/mức), mỗi mục 2 câu
ví dụ Nhật–Việt.
Không cần gọi AI hay tải nguồn khi chạy import.

## Chạy trên máy thành viên

Trong thư mục gốc repository, cấu hình kết nối SQL Server local trong
`appsettings.Local.json` như khi chạy backend, rồi dùng:

```powershell
dotnet run --no-launch-profile -- --import-learning-sample --dry-run
dotnet run --no-launch-profile -- --import-learning-sample
```

- Dry run chỉ đọc, liệt kê migration còn thiếu và nội dung trùng tên.
- Lệnh thực thi áp dụng các migration hiện có (tạo database ứng dụng nếu
  chưa có), rồi nhập trong một transaction. Không tạo migration mới.
- Chỉ cho phép SQL Server local. Chương trình thoát trước khi chạy web hoặc
  các seed tài khoản, credit, scenario, shadowing, explore.
- Chạy lại không sinh thêm bản ghi: đối chiếu tên/phiên bản nguồn + ID gốc.
  Nếu chưa có nguồn, chỉ ghép mục đã có khi toàn bộ trường nhận diện nghĩa
  tương ứng khớp chính xác. Không gộp chỉ vì trùng Word/Reading/Pattern.
- Không ghi đè nội dung, trạng thái, audio hay câu ví dụ admin đã sửa. Trường
  hợp một ID nguồn đã được gắn với nhiều bản nội dung, lệnh dừng để kiểm tra
  thay vì tự chọn một mục. Không xóa dữ liệu.
- Dữ liệu cũ có cách diễn đạt nghĩa/từ loại khác có thể là cùng nghĩa hoặc
  khác nghĩa; cần kiểm tra thủ công trước khi nhập trên database đã có nhiều
  dữ liệu. Dry run hiển thị ứng viên trùng tên để hỗ trợ đối chiếu.
- Từ mới có `AudioUrl = null`; `Grammar.ExampleSentence` giữ câu đầu tiên
  cho các module vẫn đọc trường cũ. Ví dụ đầy đủ nằm ở hai bảng Examples.

## Danh sách chủ đề từng dùng cho bộ mẫu

Các nhóm mẫu từng được tạo từ `LearningTopicSeeder`:

| Code | Chủ đề | Từ vựng | Ngữ pháp |
|---|---|---:|---:|
| DAILY_LIFE | Sinh hoạt hằng ngày | 7 | 5 |
| DINING | Ăn uống | 5 | 3 |
| SHOPPING | Mua sắm | 4 | 3 |
| TRANSPORT | Di chuyển | 4 | 3 |
| STUDY_WORK | Học tập và công việc | 8 | 6 |

Các số lượng trong bảng là tổng của 3 level trong mỗi tên chủ đề.
Ngoài 15 chủ đề tình huống ở trên, bộ mẫu có thêm 6 chủ đề ngữ pháp theo mục đích diễn đạt, mỗi chủ đề có 1 mẫu. Tổng cộng 21 Topic, 28 liên kết từ vựng và 26 liên kết ngữ pháp; vẫn chỉ có
15 từ và 6 mẫu gốc. Một nội dung xuất hiện trong nhiều chủ đề cùng level
qua bảng nối, không nhân bản nội dung. Code N5 giữ mã gốc trong bảng;
code N4/N3 có hậu tố `_N4`/`_N3`.

Migration `20261030094500_AddLearningTopicLevel` chuyển 5 Topic hỗn hợp cũ
thành các Topic theo level: giữ ID cũ cho level dễ nhất, tạo các Topic khác
và chuyển liên kết sang đúng level. Không xóa từ/ngữ pháp, ví dụ hay snapshot
lịch sử. Khi rollback, giữ các Topic đã tách và phân biệt tên để không vi
phạm index tên duy nhất của schema cũ; không tự ghép lại dữ liệu.

Seeder đối chiếu nguồn/phiên bản/ID nguồn, không dựa vào ID database hoặc
tên hiển thị có thể bị admin đổi. Topic mới nhận các liên kết theo thứ tự
đã định. Topic đã tồn tại theo Code được giữ nguyên, kể cả tên, mô tả,
IsActive, thứ tự và các liên kết admin đã xóa; không tự khôi phục mỗi lần
khởi động. Nếu dữ liệu nguồn chưa đủ, seeder bỏ qua Topic đó và trả về Code
trong `SkippedTopicCodes`, không tạo chủ đề rỗng.

Admin quản lý danh sách chủ đề từ database. Các module sử dụng
`DefaultLearningTopicLookup` đọc các bảng Topic và bảng nối, có lọc theo
level của nội dung.

### Lưu ý khi tạo database từ đầu

Chuỗi migration cũ hiện thiếu thao tác tạo 5 bảng Scenario ban đầu:
`20260922171220_AddScenarioContentTables` sửa `Missions.CompletionCriteria`
trước khi bảng được tạo. Trên DB local tạo mới, migration có thể dừng ở đây.
Đây là lỗi có từ trước bộ mẫu; không sửa hay đánh dấu bỏ qua các migration cũ.

Nếu gặp đúng lỗi này và migration cuối đã chạy là
`20260916160000_AddJLPTLevelToApplicationUser`, mở đúng database ứng dụng
trong SQL Server, chạy `bootstrap-legacy-scenario-tables.sql` tại thư mục này,
rồi chạy lại lệnh import. Script chỉ thêm 5 bảng còn thiếu theo model lịch sử
của repo, có transaction và kiểm tra trạng thái trước khi chạy; không thêm
nội dung Scenario và không cập nhật bảng lịch sử migration.

Database đang chạy đầy đủ của các thành viên không cần bước bootstrap.

## Nguồn và các thay đổi

`sample.json` là bản sẵn sàng nhập, `upstream-selected.json` giữ nguyên 21
bản ghi đã chọn từ nguồn, bao gồm câu Nhật, gloss tiếng Anh và ghi chú gốc.

| Dữ liệu | Nguồn | Phiên bản cố định | License |
|---|---|---|---|
| 15 từ và level | [OpenJLPT](https://github.com/evanclan/OpenJLPT) | `0d1d3410bec90bd4098a7c72de820543cb4f707c` | CC BY-SA 4.0 |
| 30 câu Nhật cho từ vựng | Tatoeba/Tanaka Corpus, qua cùng bản OpenJLPT | ID từng câu được giữ tại ExternalId | CC BY 2.0 FR |
| 6 mẫu và 12 câu Nhật ngữ pháp | [Nihongo Mono](https://github.com/stndaru/nihongo-mono/tree/ec0ba4a0ce1611c568b0e4f8a223eb8029249a25/src/data/grammar) | `ec0ba4a0ce1611c568b0e4f8a223eb8029249a25` | MIT theo LICENSE-DATA.md |

JLPT là phân loại tham khảo của nguồn, không phải danh sách chính thức của
đơn vị tổ chức kỳ thi. Giữ nguyên level, cách viết, cách đọc và câu Nhật từ
nguồn. Furigana ngữ pháp đổi từ `｜漢字[かな]` thành `{漢字|かな}`. Nguồn không có
furigana thì giữ null, không tự đoán cách đọc.

Nghĩa, giải thích, lưu ý và bản dịch tiếng Việt được JCAP biên soạn/chuyển
ngữ với hỗ trợ AI; một số công thức ngữ pháp được làm rõ thêm. Đã rà soát
trong quá trình chuẩn bị bộ mẫu, **chưa có chuyên gia/người bản ngữ thẩm định**.
Đây là dữ liệu hỗ trợ phát triển, chưa phải bộ nội dung học chính thức.

`LearningContentSources`, hai bảng nối Sources và trường nguồn từng ví dụ
lưu phiên bản, ID, URL và ghi công. Ví dụ Tatoeba có thể mở theo
`https://tatoeba.org/sentences/show/<ExternalId>` để xem câu và người đóng góp.
Giấy phép/thông báo nguồn được giữ trong thư mục này. Phần dữ liệu từ vựng
phái sinh và phần biên soạn bổ sung cho từ vựng được phân phối CC BY-SA 4.0;
phần ngữ pháp phái sinh giữ MIT. Không áp giấy phép dữ liệu lên mã ứng dụng.

## Bảng có dữ liệu được thêm

`Vocabularies`, `Grammars`, `VocabularyExamples`, `GrammarExamples`,
`LearningContentSources`, `VocabularySources`, `GrammarSources`.

Khi chỉ chạy bộ mẫu nhỏ trên database trống, số dòng lần lượt là 15 / 6 / 30 / 12 / 3 / 15 / 6.
Các bảng khác chỉ được tạo cấu trúc bởi migration, không nạp dữ liệu vào đó.
Tài khoản thành viên hoặc dữ liệu module khác vẫn theo setup chung của team.

Đây là tiện ích nhập bộ mẫu đã chuẩn bị sẵn; chưa phải chức năng admin
import Excel, API CRUD hoặc bộ nhập toàn bộ dataset.
