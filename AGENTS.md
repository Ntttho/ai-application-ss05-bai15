# Quy ước dự án đặt phòng họp

## Chung
- Dùng React và Vite (frontend chạy cổng `5190`, proxy `/api` sang API).
- Cổng API là `5191`.
- Đọc tài liệu thiết kế tại `docs/design-retire-room.md` trước khi sửa tính năng ngừng dùng phòng.

## Giao diện (`src/`)
- Màu chính là `#b3121b`, nút bo góc `8px`.
- Ngày hiển thị theo dạng `"Thứ Hai, 14/12"`, giờ dạng `"09:00–10:00"`.
- Danh sách hiển thị bằng thẻ (card), không dùng bảng (`<table>`).
- **Không dùng hộp `confirm()` / `alert()` / `prompt()` của trình duyệt.** Mọi thao tác nguy hiểm (hủy lịch, ngừng dùng phòng) phải xác nhận ngay trên thẻ với nút xác nhận rõ nghĩa (`"Chắc chắn hủy"`, `"Chắc chắn ngừng dùng"`) và nút `"Giữ lại"`.
- Không dùng nhãn `"Xóa phòng"` trên giao diện; phải dùng `"Ngừng dùng"` và hiển thị cảnh báo số lịch đang hoạt động bị ảnh hưởng trước khi xác nhận.

## Backend và dữ liệu (`server/`)
- **Tuyệt đối không chạy `DELETE FROM rooms` hoặc `DELETE FROM bookings`.** Cả 2 bảng đều phải có SQLite trigger `BEFORE DELETE` chặn xóa cứng để bảo toàn 100% lịch sử cho kế toán.
- Hủy lịch chỉ ghi ISO timestamp vào cột `bookings.cancelled_at`, giữ nguyên toàn bộ các cột khác.
- Ngừng dùng phòng là thao tác xóa mềm bằng cột `rooms.retired_at` qua `PATCH /api/rooms/:id/retire` (không dùng `DELETE`).
  - `DELETE /api/rooms/:id` phải trả HTTP `405`.
  - `PATCH /api/rooms/:id/retire` bắt buộc nhận `{ "confirm": true }` (thiếu trả `400`).
  - Nếu phòng đã ngừng (`retired_at IS NOT NULL`), trả `409` và không ghi đè `retired_at`.
  - Nếu phòng còn lịch chưa hủy (`cancelled_at IS NULL`) mà thiếu `"cancelUpcoming": true`, trả `409` kèm `activeBookingsCount`.
  - Khi đủ điều kiện, chạy trong **1 SQLite transaction**: cập nhật `cancelled_at` cho các lịch chưa hủy của phòng (không ghi đè lịch đã hủy trước đó) và cập nhật `rooms.retired_at`.
- Đặt lịch (`POST /api/bookings`) hoặc đổi giờ (`PATCH /api/bookings/:id/reschedule`) vào phòng đã ngừng (`retired_at IS NOT NULL`) phải trả HTTP `409`.
- Trùng khung giờ cùng phòng trả HTTP `409`.
- `GET /api/rooms` mặc định chỉ trả phòng đang hoạt động (`retired_at IS NULL`); hỗ trợ `?includeRetired=true` để xem cả phòng đã ngừng.
- `GET /api/bookings` mặc định trả lịch đang hiệu lực (`cancelled_at IS NULL`); hỗ trợ `?includeCancelled=true` (và lọc `?roomId=`) để kế toán tra cứu toàn bộ lịch sử kể cả lịch đã hủy và phòng đã ngừng.
