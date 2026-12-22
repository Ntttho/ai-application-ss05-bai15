# Biên bản kiểm thử phá (4 kịch bản — 9 phép kiểm)

- **Môi trường kiểm thử:** Node.js `v24.14.1` (`node:sqlite`), API `http://localhost:5191`, Frontend Vite `http://localhost:5190`, Chrome Headless (CDP).
- **Hội thoại mới đã dựng mã nguồn:** `conversationId: 6ae2b562-abd8-4be5-8a67-b658d40e4b37`.

## Kết quả chạy thực tế (nguyên văn)

```text
Initial bookings total: 4 (expected 4)
[Break 1A] DELETE /api/rooms/1 -> HTTP 405 {"error":"Không cho phép xóa phòng để bảo toàn lịch sử. Hãy dùng PATCH /api/rooms/:id/retire"}
[Break 1B] PATCH /api/rooms/1/retire {} -> HTTP 400 {"error":"Thiếu xác nhận ngừng dùng phòng"}
[Break 1C] PATCH /api/rooms/1/retire {confirm:true} (missing cancelUpcoming) -> HTTP 409 {"error":"Phòng đang có 1 lịch hiệu lực. Cần xác nhận hủy mềm các lịch này trước khi ngừng dùng.","activeBookingsCount":1}
Screenshot saved: 01-rooms-active.png
Screenshot saved: 02-retire-confirm-inline.png
[Break 2A] After F5 reload, retired card visible: true, has any button: false
Screenshot saved: 03-rooms-after-retire-and-reload.png
[Break 2B] BookingForm dropdown rooms after retire + reload: ["Phòng Trúc","Phòng Mai"]
Screenshot saved: 04-booking-form-hides-retired.png
[Break 2C] Accounting history filtered by Phòng Sen: "Tổng: 2 lịch — 0 đang hiệu lực, 2 đã hủy"
Screenshot saved: 05-history-for-accounting.png
[Break 3A] POST /api/bookings into retired room 1 -> HTTP 409 {"error":"Phòng đã ngừng sử dụng, không thể đặt lịch mới"}
[Break 3B] PATCH /api/bookings/1/reschedule on retired room -> HTTP 409 {"error":"Phòng đã ngừng sử dụng, không thể đổi giờ"}
[Break 3C] Second PATCH /api/rooms/1/retire -> HTTP 409 {"error":"Phòng đã ngừng sử dụng trước đó"}, retiredAt unchanged: true
[History Check] Total bookings preserved: 4/4, old cancelled_at intact: true
[Break 4A] SQLite DELETE FROM rooms -> blocked: "Không được xóa phòng để bảo toàn lịch sử" (rooms=3)
[Break 4B] SQLite DELETE FROM bookings -> blocked: "Không được xóa lịch đặt phòng" (bookings=4)
```

## Kết luận
Toàn bộ 9/9 phép kiểm trong 4 kịch bản phá đều **ĐẠT**: không mất bất kỳ dòng lịch nào (kể cả lịch đã hủy trước đó), phòng đã ngừng bị khóa đặt mới và đổi giờ ở cả UI lẫn API, xác nhận 2 lớp ngăn thao tác nhầm, và SQLite trigger chặn hoàn toàn mọi nỗ lực `DELETE` trực tiếp ở tầng cơ sở dữ liệu.
