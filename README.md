# Thư Phòng

Ứng dụng web (PWA) đọc sách và nghe truyện cho iPhone, iPad. Cài lên Màn hình chính từ Safari, chạy toàn màn hình, dùng được khi không có mạng. Không cần máy Mac, không cần tài khoản Apple Developer, không qua App Store.

Toàn bộ sách, tiến độ đọc và cài đặt nằm trên thiết bị. Ứng dụng không có máy chủ, không quảng cáo, không thu thập dữ liệu.

## Tính năng

**Thư viện**
- Nhập nhiều tệp cùng lúc từ ứng dụng Tệp (iCloud Drive, Google Drive, trong máy), tự bỏ qua tệp trùng.
- Kệ sách dạng lưới hoặc danh sách, thẻ "Đọc tiếp", tìm kiếm, lọc (đang đọc, chưa đọc, đã xong, yêu thích), sắp xếp.
- Tự lấy ảnh bìa; sách không có bìa được vẽ bìa theo tên sách. Sửa tên sách, tác giả; xoá sách.

**Đọc**
- Định dạng: EPUB, PDF, MOBI, AZW3, PRC, FB2 (kể cả nén .fb2.zip), DOCX, TXT, truyện tranh CBZ/ZIP.
- TXT: tự nhận bảng mã (UTF-8, UTF-16, Windows-1258, TCVN3/ABC, VNI-Windows), tự chia chương theo tiêu đề "Chương/Hồi/Quyển…", tự nối các dòng bị ngắt cứng. DOCX gõ bằng phông .VnTime hay VNI-Times cũng được chuyển sang Unicode.
- Lật trang (chạm mép trái/phải hoặc vuốt) hoặc cuộn dọc; chạm giữa màn hình để hiện/ẩn thanh công cụ.
- 7 màu nền; 8 phông chữ (4 phông kèm sẵn hỗ trợ tiếng Việt: Literata, Lora, Be Vietnam Pro, Nunito) hoặc giữ phông của sách; cỡ chữ, giãn dòng, lề, căn đều.
- Mục lục, thanh trượt vị trí, chuyển chương, tự nhớ vị trí đọc của từng cuốn.
- PDF và truyện tranh: vừa trang, vừa chiều ngang, phóng 150%/200%; PDF có chế độ đảo màu đọc đêm.

**Nghe**
- Giọng AI Gemini TTS bằng khoá API của chính bạn (lấy miễn phí tại <https://aistudio.google.com/apikey>). Nhập nhiều khoá, ứng dụng tự chuyển khoá khi một khoá hết lượt.
- 10 giọng nam/nữ, 7 phong cách đọc theo thể loại hoặc tự mô tả chất giọng, tốc độ 0,6× đến 2×.
- Tự chuyển sang giọng đọc có sẵn của máy khi không có khoá, hết lượt hoặc mất mạng.
- Trang sách tự chạy theo và tô sáng đoạn đang đọc. Hẹn giờ tắt. Điều khiển phát/dừng/tua từ màn hình khoá và tai nghe.
- Âm thanh đã tạo được lưu lại (mặc định tối đa 200 MB) để nghe lại không tốn lượt gọi.
- Từ điển thay thế: sửa cách đọc tên riêng, từ viết tắt, xoá dòng quảng cáo; áp dụng chỉ khi nghe hoặc cả khi đọc.
- Đọc được cả PDF có lớp chữ. PDF dạng ảnh quét (scan) chưa đọc được vì chưa có nhận dạng chữ (OCR).

**Sao lưu**
- Lưu từng tệp sách ra ứng dụng Tệp (iCloud Drive, Google Drive) từ menu của cuốn sách.
- Xuất một tệp ZIP gồm tiến độ đọc, cài đặt, từ điển, ảnh bìa, tuỳ chọn kèm cả tệp sách. Lưu tệp vào iCloud Drive/Google Drive rồi khôi phục trên máy khác; sách trùng nhau giữ tiến độ của lần đọc gần nhất.

## Đưa lên mạng (bắt buộc để cài trên iPhone)

iPhone chỉ cài được PWA từ một địa chỉ **https**. Thư mục này là trang tĩnh, không cần bước build, nên đặt ở đâu cũng được. Cách đơn giản và miễn phí là GitHub Pages:

1. Tạo một repository mới trên GitHub (ví dụ `thu-phong`), để chế độ Public.
2. Tải toàn bộ nội dung thư mục này lên nhánh `main` (kéo thả trên web GitHub, hoặc dùng git):

```bash
git init -b main
```

```bash
git add -A
```

```bash
git commit -m "Thư Phòng 1.0.0"
```

```bash
git remote add origin https://github.com/<tài-khoản>/thu-phong.git
```

```bash
git push -u origin main
```

3. Trên GitHub: Settings → Pages → Source chọn "Deploy from a branch", nhánh `main`, thư mục `/ (root)` → Save.
4. Sau khoảng một phút, ứng dụng có tại `https://<tài-khoản>.github.io/thu-phong/`.

Các dịch vụ khác như Cloudflare Pages, Netlify hay máy chủ nội bộ có https đều dùng được, chỉ cần phục vụ nguyên thư mục.

## Cài lên iPhone, iPad

1. Mở địa chỉ ở trên bằng **Safari**.
2. Bấm nút Chia sẻ → **Thêm vào Màn hình chính** → Thêm.
3. Mở ứng dụng từ biểu tượng "Thư Phòng" trên Màn hình chính, bấm **Thêm sách**.

Lưu ý: dữ liệu của bản mở trong Safari và bản đã cài lên Màn hình chính là hai kho riêng. Hãy thêm sách sau khi đã cài. Bản đã cài không bị Safari tự xoá dữ liệu sau 7 ngày không dùng.

## Dùng với Google Drive

Không cần cấu hình gì thêm: ứng dụng Tệp của iOS nối sẵn với Google Drive.

1. Cài ứng dụng **Google Drive** từ App Store và đăng nhập.
2. Mở ứng dụng **Tệp** → Duyệt → nút ⋯ → Sửa → bật **Google Drive**.
3. Lấy sách từ Drive: trong Thư Phòng bấm **Thêm sách** → Chọn tệp → Duyệt → Google Drive → chọn một hoặc nhiều tệp.
4. Cất một cuốn lên Drive: bấm ⋯ ở cuốn sách → **Lưu tệp sách ra Tệp, Google Drive** → Lưu vào Tệp → Google Drive.
5. Cất toàn bộ tiến độ đọc: Cài đặt → **Tạo bản sao lưu** → Lưu vào Tệp → Google Drive. Trên máy khác: Cài đặt → **Khôi phục từ tệp** → chọn tệp đó trong Google Drive.

Sách đã nhập được chép vào bộ nhớ của ứng dụng nên đọc được khi không có mạng; xoá tệp trên Drive không làm mất sách trong ứng dụng và ngược lại.

## Dùng giọng AI

1. Vào <https://aistudio.google.com/apikey>, đăng nhập Gmail, bấm **Create API key** và sao chép khoá.
2. Trong Thư Phòng: Cài đặt → **Khoá API** (hoặc trong sách: biểu tượng tai nghe → Nhập khoá API), dán khoá, mỗi dòng một khoá, bấm **Lưu và nghe thử**.
3. Mở sách, bấm biểu tượng tai nghe → nút phát.

Khoá miễn phí bị giới hạn số lượt gọi mỗi ngày. Chọn "Độ dài mỗi lượt: Dài" để mỗi lượt gọi đọc được nhiều chữ hơn, và nhập thêm khoá từ tài khoản Gmail khác nếu muốn nghe lâu. Khoá chỉ lưu trên thiết bị và chỉ được gửi thẳng tới máy chủ Gemini của Google.

Tên mô hình mặc định là `gemini-3.8-flash-tts`; nếu khoá không dùng được mô hình này, ứng dụng tự thử `gemini-3.8-flash-lite-tts` rồi `gemini-2.5-flash-preview-tts`. Có thể đổi tên mô hình trong bảng Khoá API.

## Chạy thử trên máy tính

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Rồi mở <http://127.0.0.1:8765/> bằng Chrome hoặc Safari. Phím ← → để lật trang.

## Kiểm thử tự động

Cần Node.js, Playwright (Chromium) và Python có Pillow, python-docx.

```bash
python3 tests/make_samples.py /tmp/thu-phong-samples
```

```bash
node tests/smoke.cjs /tmp/thu-phong-samples http://127.0.0.1:8765/
```

Kịch bản nhập các tệp mẫu (EPUB, FB2, DOCX, CBZ và 6 tệp TXT ở các bảng mã khác nhau), mở từng cuốn, lật trang, rồi nghe đọc với máy chủ Gemini giả lập. Muốn thử thêm PDF hay MOBI thì chép tệp của bạn vào thư mục mẫu.

## Cập nhật ứng dụng

Sau khi sửa mã hoặc thêm bớt tệp, sinh lại danh sách tệp lưu sẵn và tăng số phiên bản để máy người dùng nhận bản mới:

```bash
python3 tools/make_sw.py 1.0.1
```

## Giới hạn đã biết

- **Chưa chạy thử trên iPhone thật.** Bản này được kiểm thử bằng Chromium giả lập iPhone; Safari (WebKit) có thể khác ở vài chi tiết, nhất là phát tiếng khi khoá màn hình. Xem danh sách cần thử ở dưới.
- Ước tính cần iOS/iPadOS 16.5 trở lên (theo các tính năng trình duyệt mà mã dùng tới); nên dùng 17.4 trở lên.
- Giọng của máy (Web Speech) thường dừng khi khoá màn hình; giọng AI phát qua trình phát âm thanh nên tiếp tục chạy được.
- Không đọc được sách có khoá bản quyền (DRM), tệp RAR/CBR, PDF có mật khẩu.
- Web không truy cập được phím âm lượng, không tự quét thư mục, không tự đồng bộ nền với Google Drive. Sao lưu/khôi phục làm thủ công bằng tệp ZIP.
- Sao lưu kèm tệp sách được gói trong bộ nhớ; với thư viện vài trăm MB nên sao lưu không kèm sách và giữ tệp sách gốc ở iCloud Drive/Google Drive.

### Nên thử trên iPhone thật sau khi cài

1. Nhập một tệp EPUB, một PDF và một TXT từ ứng dụng Tệp.
2. Lật trang bằng chạm và vuốt; đổi màu nền, phông chữ.
3. Nghe bằng giọng AI, khoá màn hình trong vài phút, kiểm tra tiếng có tiếp tục sang lượt kế tiếp và nút trên màn hình khoá có hoạt động.
4. Tạo bản sao lưu và lưu vào Tệp.
5. Bật Chế độ máy bay rồi mở lại ứng dụng.

## Cấu trúc mã

| Đường dẫn | Nội dung |
| --- | --- |
| `index.html`, `css/app.css` | Trang chính và giao diện |
| `js/app.js` | Khởi động, chuyển giữa thư viện và trình đọc |
| `js/library.js`, `js/importer.js` | Thư viện, nhập sách, ảnh bìa |
| `js/reader.js` | Trình đọc, mục lục, giao diện chữ, lưu tiến độ |
| `js/formats/` | Nhận diện định dạng; TXT, DOCX, bảng mã tiếng Việt cũ |
| `js/tts/` | Gemini TTS, giọng của máy, bộ điều khiển nghe đọc, từ điển |
| `js/backup.js`, `js/settings-panel.js` | Sao lưu/khôi phục, bảng cài đặt |
| `js/db.js`, `js/settings.js` | Lưu trữ IndexedDB, cài đặt |
| `sw.js`, `manifest.webmanifest` | Chạy offline và cài lên Màn hình chính |
| `vendor/` | Thư viện bên thứ ba |

## Thư viện và phông chữ bên thứ ba

- [foliate-js](https://github.com/johnfactotum/foliate-js) (MIT): hiển thị EPUB, MOBI/AZW3, FB2, CBZ. Bản trong `vendor/foliate-js` có vài chỉnh sửa nhỏ, được ghi chú "Thư Phòng" trong mã.
- [PDF.js](https://mozilla.github.io/pdf.js/) 5.5.207, bản legacy (Apache 2.0), kèm bộ giải mã OpenJPEG, JBIG2, qcms theo giấy phép riêng trong `vendor/foliate-js/vendor/pdfjs/wasm`.
- [zip.js](https://gildas-lormeau.github.io/zip.js/) (BSD 3 điều khoản) và [fflate](https://github.com/101arrowz/fflate) (MIT).
- Phông Literata, Lora, Be Vietnam Pro, Nunito (SIL Open Font License 1.1), lấy từ Google Fonts.

Thư Phòng được viết mới hoàn toàn, không dùng mã nguồn, tên, biểu tượng hay hình ảnh của ứng dụng nào khác.
