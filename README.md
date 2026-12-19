# Điểm danh

Web app điểm danh nhân viên theo ngày, dùng trên điện thoại: https://dathq03.github.io/diem-danh/

Dữ liệu **chỉ lưu trực tuyến**, ghi thẳng vào file Google Sheets "BẢNG ĐIỂM DANH" của bạn, không lưu trên điện thoại. Kho mã này không chứa dữ liệu nhân viên.

## Cách app ghi vào file
- Mỗi tháng là **một sheet riêng**, theo kỳ công **21 → 20** (ví dụ tháng 1/2027 = 21/12/2026 → 20/01/2027), nhận ra nhờ ô **B3 (năm)** và **D3 (tháng)**.
- Sang tháng mới, app **tự nhân bản sheet tháng trước** (giữ định dạng), đổi ngày/thứ, xoá điểm danh cũ và bỏ người đã nghỉ việc trước kỳ mới.
- Ký hiệu trong ô ngày: `✔` có mặt · `13h` trễ/sớm · `!` nghỉ có phép · `✖` nghỉ không duyệt · `OFF` · `C*` OT · `?` chưa xác nhận. Số `2/1/0` cũ vẫn đọc được.
- **Lý do** ghi vào ghi chú (note) của ô ngày, và tóm tắt ở cột **NOTE2** (vd `19: Kẹt xe`). Dòng **Total** được điền công thức đếm số người có mặt.
- **Thêm nhân viên** trên điện thoại sẽ chèn thêm một dòng (trước các dòng "Chờ tuyển"). **Báo nghỉ việc** sẽ điền cột **NGÀY NGHỈ VIỆC** và ghi `NV` vào NOTE1. Từ ngày đó người này không còn hiện trong app, và không được chép sang tháng sau.

## Cài đặt một lần (khoảng 5 phút, nên làm trên máy tính)
1. Mở file trên Google Drive. Nếu tên file có nhãn **.XLSX**: chọn **Tệp → Lưu dưới dạng Google Trang tính**, rồi dùng **file mới** này từ nay về sau (Apps Script không chạy trên file Excel).
2. Trong file Google Trang tính: **Tiện ích mở rộng → Apps Script**. Xoá code có sẵn, dán toàn bộ [`apps-script/Code.gs`](apps-script/Code.gs).
3. Đổi `DOI-MA-NAY` thành mã PIN riêng (ít nhất 6 ký tự). Bấm **💾 Lưu**.
4. **Triển khai → Tùy chọn triển khai mới → ⚙ → Ứng dụng web**. Thực thi dưới dạng: **Tôi**. Người có quyền truy cập: **Bất kỳ ai**. Bấm **Triển khai** và cấp quyền (nếu thấy "Google chưa xác minh": **Nâng cao → Đi tới …**; đây là mã của chính bạn).
5. Sao chép **URL ứng dụng web** (kết thúc bằng `/exec`). Mở app, dán URL, nhập PIN, bấm **Kết nối**.

## Lưu ý
- Cần có mạng. Mất mạng thì app báo "Chưa lưu được" và có nút thử lại.
- Trên máy chỉ ghi nhớ URL và PIN (nếu chọn). **Nhân viên → Đăng xuất** để xoá.
- Sửa trực tiếp trên sheet vẫn được. App đọc lại ký hiệu trong ô và ghi chú.
- Cập nhật mã Apps Script hoặc đổi PIN: **Triển khai → Quản lý việc triển khai → ✏️ → Phiên bản mới → Triển khai** (URL giữ nguyên).
