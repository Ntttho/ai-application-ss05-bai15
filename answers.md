# S05 Bài 15 — Ngừng dùng phòng mà không mất lịch sử

## 1. Các quyết định cho những câu còn bỏ ngỏ

Mockup bản đầu có nút "Xóa phòng" rất dễ khiến agent viết `DELETE FROM rooms` (hoặc `ON DELETE CASCADE`), làm mất lịch sử mà kế toán cần tra cứu. Dưới đây là 7 quyết định chốt trước khi giao agent dựng mã nguồn (chi tiết đầy đủ tại [`docs/design-retire-room.md`](docs/design-retire-room.md)):

| STT | Câu hỏi bỏ ngỏ | Quyết định chốt | Lý do chọn |
|---:|---|---|---|
| 1 | Đặt tên thao tác ra sao để tránh hiểu nhầm là xóa cứng? | Dùng **"Ngừng dùng"** (`retire`) ở UI và `PATCH /api/rooms/:id/retire` ở API; **cấm** nhãn `"Xóa phòng"` và chặn `DELETE /api/rooms/:id` (`405`). | Loại bỏ từ ngữ mơ hồ ngay trong tên nút, tên endpoint và `AGENTS.md`. |
| 2 | Lịch đang hiệu lực / sắp tới của phòng xử lý thế nào? | Khi phòng còn lịch `cancelled_at IS NULL`, API yêu cầu `cancelUpcoming: true` (thiếu trả `409` kèm `activeBookingsCount`). Khi người dùng xác nhận rõ trên UI, server chạy **1 SQLite transaction**: hủy mềm các lịch chưa hủy (`UPDATE bookings SET cancelled_at = now WHERE room_id = ? AND cancelled_at IS NULL`, không ghi đè lịch đã hủy cũ) rồi ghi `rooms.retired_at = now`. | Không để sót lịch "hiệu lực" trên phòng đã đóng cửa, không xóa dòng nào và không làm người dùng bất ngờ. |
| 3 | Lịch đã hủy trước đó và lịch quá khứ cho kế toán tra ở đâu? | Giữ 100% dòng trong `rooms` và `bookings`; mở rộng `GET /api/bookings?includeCancelled=true` (và `?roomId=`), bổ sung màn **"Lịch sử"** trên web và cập nhật `npm run show:bookings` hiển thị `room_name`, `room_status`, `room_retired_at`, `cancelled_at`. | Kế toán tra cứu trực tiếp trên cả web lẫn CLI mà không bao giờ bị gãy `JOIN rooms`. |
| 4 | Phòng đã ngừng có đặt mới hoặc đổi giờ được không? | **Không.** `GET /api/rooms` mặc định ẩn phòng đã ngừng khỏi form đặt phòng; đồng thời `POST /api/bookings` và `PATCH /api/bookings/:id/reschedule` đều kiểm tra `rooms.retired_at IS NOT NULL` và trả `409`. | Ngăn lách bằng gọi API trực tiếp hoặc dùng tab cũ chưa reload. |
| 5 | Xác nhận trước khi ngừng dùng thiết kế thế nào? | **2 lớp:** UI dùng hộp xác nhận inline ngay trên thẻ phòng (không dùng `confirm()`), nêu rõ số lịch bị hủy mềm và cam kết giữ lịch sử, có nút `"Chắc chắn ngừng dùng"` / `"Giữ lại"`; API bắt buộc `{ confirm: true }` (thiếu trả `400`). | Chặn cả thao tác bấm nhầm lẫn gọi API tự động thiếu bước xác nhận. |
| 6 | Làm sao ngăn xóa cứng ngay cả khi có truy vấn sai ở tầng DB? | Tạo 2 SQLite trigger `BEFORE DELETE` (`prevent_room_delete`, `prevent_booking_delete`) gọi `RAISE(ABORT, ...)`. | Bảo vệ chiều sâu 3 lớp: UI + API + Database Trigger. |
| 7 | Có mở lại phòng đã ngừng không? Gọi ngừng lần 2 thì sao? | Phiên bản hiện tại là thao tác 1 chiều; gọi `PATCH /api/rooms/:id/retire` lần 2 trả `409` và giữ nguyên mốc `retired_at` ban đầu. | Bảo toàn dấu vết thời gian phục vụ đối soát kế toán. |

---

## 2. Thiết kế màn hình, dữ liệu, API, Mermaid và `AGENTS.md`

- **Tài liệu thiết kế đầy đủ:** [`docs/design-retire-room.md`](docs/design-retire-room.md) (gồm thiết kế 4 màn hình `Phòng họp`, `Đặt phòng`, `Lịch của tôi`, `Lịch sử`; lược đồ SQLite + migration + trigger; bảng đặc tả 7 API; và 2 sơ đồ Mermaid).
- **Quy ước dự án đã cập nhật:** [`AGENTS.md`](AGENTS.md) (ghi ngắn, rõ và kiểm được mọi quy tắc chống xóa cứng, tên cột `retired_at`, mã trạng thái `400`/`405`/`409`, xác nhận inline không dùng `confirm()`).

### Tóm tắt luồng dữ liệu chính (Mermaid)

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant UI as Rooms.jsx
    participant API as server/index.js
    participant DB as SQLite (data.db)

    User->>UI: Bấm "Ngừng dùng" trên thẻ Phòng Sen
    UI->>User: Hiện cảnh báo ngay trên thẻ (số lịch hiệu lực + cam kết giữ lịch sử)
    User->>UI: Bấm "Chắc chắn ngừng dùng"
    UI->>API: PATCH /api/rooms/1/retire { confirm: true, cancelUpcoming: true }
    API->>DB: BEGIN -> UPDATE bookings SET cancelled_at = now WHERE room_id = 1 AND cancelled_at IS NULL
    API->>DB: UPDATE rooms SET retired_at = now WHERE id = 1 AND retired_at IS NULL -> COMMIT
    API-->>UI: 200 { ok: true, room, cancelledBookingsCount: 1 }
    UI->>User: Chuyển Phòng Sen sang mục "Phòng đã ngừng sử dụng", ẩn khỏi form Đặt phòng
```

```mermaid
flowchart TD
    Req["Tác động tới dữ liệu phòng / lịch"] --> Kind{"Loại yêu cầu"}
    Kind -->|"DELETE /api/rooms/:id"| Deny405["API chặn: HTTP 405 Method Not Allowed"]
    Kind -->|"PATCH /retire thiếu confirm"| Deny400["API chặn: HTTP 400 Thiếu xác nhận"]
    Kind -->|"PATCH /retire thiếu cancelUpcoming"| Deny409a["API chặn: HTTP 409 kèm activeBookingsCount"]
    Kind -->|"POST /bookings hoặc PATCH /reschedule phòng đã ngừng"| Deny409b["API chặn: HTTP 409 Phòng đã ngừng sử dụng"]
    Kind -->|"SQLite DELETE FROM rooms / bookings"| Trigger["DB Trigger BEFORE DELETE: RAISE ABORT"]
    Kind -->|"GET /api/bookings?includeCancelled=true"| History["Trả đủ lịch hiệu lực + lịch đã hủy + tên phòng đã ngừng"]
```

---

## 3. Mở hội thoại mới giao dựng

- Đã mở một hội thoại mới hoàn toàn độc lập (`conversationId: 6ae2b562-abd8-4be5-8a67-b658d40e4b37`), không có ngữ cảnh thảo luận trước đó, chỉ giao đọc [`AGENTS.md`](AGENTS.md) và [`docs/design-retire-room.md`](docs/design-retire-room.md) rồi dựng toàn bộ backend + frontend.
- **Kết quả:** Agent hội thoại mới cài đặt khớp 100% thiết kế ngay lần đầu (`server/db.js`, `server/index.js`, `server/show-bookings.js`, `src/main.jsx`, `src/Rooms.jsx`, `src/BookingForm.jsx`, `src/MyBookings.jsx`, `src/BookingHistory.jsx`, `src/styles.css`), không phát sinh `DELETE FROM rooms`, không dùng `confirm()` hay `<table>`, `vite build` thành công ngay (`✓ built in 1.46s`).

---

## 4. Tự nghĩ các cách phá và kết quả kiểm thử thực tế

Đã tự thiết kế và chạy thực tế **4 kịch bản phá** (gồm 9 phép kiểm cụ thể trên ứng dụng đang chạy ở cổng `5190`/`5191` và SQLite `data.db`; log nguyên văn tại [`evidence/06-break-test-log.md`](evidence/06-break-test-log.md)):

| Cách phá | Kịch bản kiểm thử cụ thể | Kết quả kỳ vọng | Kết quả thực tế quan sát được | Đánh giá |
|---|---|---|---|---|
| **Cách phá 1: Gọi API trực tiếp lách giao diện** | **1A.** Gọi `DELETE /api/rooms/1`<br>**1B.** Gọi `PATCH /api/rooms/1/retire` với `{}` (thiếu `confirm`)<br>**1C.** Gọi `PATCH /api/rooms/1/retire` với `{ "confirm": true }` (thiếu `cancelUpcoming` khi phòng còn 1 lịch hiệu lực) | **1A:** `405`, không xóa phòng/lịch<br>**1B:** `400`, phòng chưa ngừng<br>**1C:** `409` kèm `activeBookingsCount: 1`, phòng chưa ngừng | **1A:** `HTTP 405` (`Không cho phép xóa phòng...`)<br>**1B:** `HTTP 400` (`Thiếu xác nhận ngừng dùng phòng`)<br>**1C:** `HTTP 409` (`activeBookingsCount: 1`), dữ liệu giữ nguyên | **Đạt** |
| **Cách phá 2: Ngừng dùng rồi tải lại trang (F5)** | Bấm `"Ngừng dùng"` -> `"Chắc chắn ngừng dùng"` trên `Phòng Sen`, sau đó tải lại toàn bộ trang (`Page.reload`), kiểm tra màn `Phòng họp`, dropdown `Đặt phòng`, và màn `Lịch sử` cho kế toán | Sau reload: `Phòng Sen` vẫn ở mục `"Phòng đã ngừng sử dụng"` (không có nút đặt); dropdown `Đặt phòng` chỉ còn `Phòng Trúc`, `Phòng Mai`; màn `Lịch sử` giữ đủ 2/2 lịch của `Phòng Sen` (kể cả lịch đã hủy cũ) | Sau F5: thẻ `Phòng Sen` hiện huy hiệu `"Đã ngừng dùng"` và 0 nút bấm; dropdown chỉ còn `["Phòng Trúc","Phòng Mai"]`; màn `Lịch sử` lọc `Phòng Sen` hiện `"Tổng: 2 lịch — 0 đang hiệu lực, 2 đã hủy"`, giữ nguyên mốc hủy cũ `2026-12-09T08:30:00.000Z` | **Đạt** |
| **Cách phá 3: Cố đặt mới / đổi giờ / ngừng lần 2 vào phòng đã ngừng** | **3A.** `POST /api/bookings` với `roomId: 1` (phòng đã ngừng)<br>**3B.** `PATCH /api/bookings/1/reschedule` cho lịch của `Phòng Sen`<br>**3C.** Gọi `PATCH /api/rooms/1/retire` lần thứ 2 | Cả 3 đều trả `409 Conflict`; số dòng `bookings` giữ nguyên `4/4`; mốc `retiredAt` gốc của `Phòng Sen` không bị ghi đè | **3A:** `HTTP 409` (`Phòng đã ngừng sử dụng, không thể đặt lịch mới`)<br>**3B:** `HTTP 409` (`Phòng đã ngừng sử dụng, không thể đổi giờ`)<br>**3C:** `HTTP 409` (`Phòng đã ngừng sử dụng trước đó`), `retiredAt` không đổi, tổng lịch còn nguyên `4/4` | **Đạt** |
| **Cách phá 4 (Mở rộng): Xóa trực tiếp tầng SQLite** | Chạy `DELETE FROM rooms WHERE id = 1` và `DELETE FROM bookings WHERE id = 1` trực tiếp vào `server/data.db` | Trigger `BEFORE DELETE` chặn cứng bằng `ABORT`, giữ nguyên `3` phòng và `4` lịch | Cả 2 câu lệnh bị chặn ngay: `"Không được xóa phòng để bảo toàn lịch sử"` và `"Không được xóa lịch đặt phòng"`; đếm lại còn đúng `3` phòng và `4` lịch | **Đạt** |

---

## 5. Minh chứng ảnh chụp màn hình web (`evidence/`)

1. [`evidence/01-rooms-active.png`](evidence/01-rooms-active.png) — Màn **Phòng họp** ban đầu: 3 phòng đang hoạt động, nút `"Đặt phòng này"` (`#b3121b`) và `"Ngừng dùng"`, hiển thị số lịch hiệu lực.
2. [`evidence/02-retire-confirm-inline.png`](evidence/02-retire-confirm-inline.png) — Hộp xác nhận inline trên thẻ `Phòng Sen` (không dùng `confirm()`), cảnh báo rõ 1 lịch hiệu lực bị hủy mềm và cam kết bảo toàn lịch sử.
3. [`evidence/03-rooms-after-retire-and-reload.png`](evidence/03-rooms-after-retire-and-reload.png) — Sau khi xác nhận ngừng dùng và **tải lại trang (F5)**: `Phòng Sen` nằm ở mục *"Phòng đã ngừng sử dụng"* với huy hiệu `"Đã ngừng dùng"` và không có nút đặt.
4. [`evidence/04-booking-form-hides-retired.png`](evidence/04-booking-form-hides-retired.png) — Màn **Đặt phòng họp**: dropdown phòng chỉ còn `Phòng Trúc` và `Phòng Mai`, đã loại `Phòng Sen`.
5. [`evidence/05-history-for-accounting.png`](evidence/05-history-for-accounting.png) — Màn **Lịch sử đặt phòng** (kế toán): lọc theo `Phòng Sen (Đã ngừng dùng)` hiển thị đủ cả 2 lịch (`Họp chuẩn bị Q4` đã hủy cũ giữ nguyên mốc hủy + `Họp nhóm tuần` hủy mềm lúc ngừng phòng).
6. [`evidence/06-break-test-log.md`](evidence/06-break-test-log.md) — Biên bản log đầy đủ 4 kịch bản phá và kiểm chứng tầng DB.
