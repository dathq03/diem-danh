# Điểm danh

Web app điểm danh nhân viên theo ngày, dùng trên điện thoại: https://dathq03.github.io/diem-danh/

Dữ liệu **chỉ lưu trực tuyến trong file Google Sheets của bạn**, không lưu trên điện thoại. Kho mã này không chứa dữ liệu nhân viên.

## Cài đặt một lần (khoảng 5 phút, nên làm trên máy tính)

1. Vào https://sheets.new để tạo một file Google Sheets mới, đặt tên ví dụ "Điểm danh HDU-LA".
2. Menu **Tiện ích mở rộng → Apps Script**. Xoá hết code có sẵn, dán toàn bộ nội dung file [`apps-script/Code.gs`](apps-script/Code.gs).
3. Ở dòng `const PIN = 'DOI-MA-NAY';`, đổi `DOI-MA-NAY` thành mã PIN riêng của bạn (ít nhất 6 ký tự, không dùng ngày sinh). Bấm **💾 Lưu**.
4. Bấm **Triển khai → Tùy chọn triển khai mới**. Bấm ⚙ cạnh "Chọn loại" → **Ứng dụng web**.
   - Thực thi dưới dạng: **Tôi**
   - Người có quyền truy cập: **Bất kỳ ai**
   - Bấm **Triển khai**, cấp quyền cho tài khoản Google của bạn (nếu thấy "Google chưa xác minh ứng dụng này": **Nâng cao → Đi tới … (không an toàn)** — đây là mã của chính bạn).
5. Sao chép **URL ứng dụng web** (kết thúc bằng `/exec`).
6. Mở app trên điện thoại, dán URL và nhập PIN → **Kết nối**.

App tự tạo 3 trang tính: **NhanVien**, **DiemDanh**, **BiDanh**. Bạn có thể mở file Sheets để xem, nhưng nên sửa dữ liệu trong app.

## Lưu ý
- Cần có mạng để dùng. Mất mạng thì app báo "Chưa lưu được" và có nút thử lại.
- Trên máy chỉ ghi nhớ URL và PIN (nếu chọn "Ghi nhớ PIN"). Bấm **Nhân viên → Đăng xuất** để xoá.
- Muốn đổi PIN: sửa trong Apps Script, rồi **Triển khai → Quản lý việc triển khai → ✏️ → Phiên bản: Phiên bản mới → Triển khai** (URL giữ nguyên).
