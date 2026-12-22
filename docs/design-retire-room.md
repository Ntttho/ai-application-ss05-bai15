# Thiết kế kỹ thuật: Ngừng dùng phòng mà không mất lịch sử

## 1. Các câu hỏi bỏ ngỏ và quyết định thiết kế

Để agent lập trình và thành viên mới không thể hiểu sai thao tác nguy hiểm này thành "xóa cứng phòng", 7 điểm bỏ ngỏ được chốt dứt khoát như sau:

| STT | Câu hỏi bỏ ngỏ | Quyết định chốt | Lý do & Phương án bị loại |
|---:|---|---|---|
| 1 | Đặt tên thao tác trên UI và API là gì? | Dùng **"Ngừng dùng"** (`retire`) trên UI và `PATCH /api/rooms/:id/retire` trên API; **cấm** dùng từ `"Xóa phòng"` hay method `DELETE`. | Tránh đánh lừa người dùng và ngăn agent sinh nhầm `DELETE FROM rooms`. Loại bỏ phương án giữ nút `"Xóa phòng"` từ mockup v1. |
| 2 | Lịch đang hoạt động / sắp tới (`cancelled_at IS NULL`) của phòng đó xử lý thế nào? | **Hủy mềm có cảnh báo & xác nhận tường minh trong 1 transaction:** API trả `409` kèm `activeBookingsCount` nếu thiếu `cancelUpcoming: true`. Khi người dùng đã thấy rõ số lịch ảnh hưởng và bấm `"Chắc chắn ngừng dùng"`, server gửi `{ confirm: true, cancelUpcoming: true }`, chạy transaction ghi `cancelled_at = now` cho các lịch chưa hủy (không ghi đè lịch đã hủy trước đó) rồi ghi `retired_at = now` cho phòng. | Đảm bảo không để tồn tại lịch "đang hiệu lực" gắn với một phòng đã đóng cửa, đồng thời không mất dòng lịch nào và không làm người dùng bất ngờ. Loại bỏ phương án xóa dòng lịch (vi phạm nghiệp vụ) và phương án chặn vĩnh viễn khiến không ngừng được phòng đang có lịch seed. |
| 3 | Lịch đã hủy trước đó và lịch cũ tra cứu cho kế toán ra sao? | Giữ nguyên 100% dòng ở `rooms` và `bookings`. Mở rộng `GET /api/bookings?includeCancelled=true` (và `?roomId=`), bổ sung màn **"Lịch sử"** trên web và cập nhật `npm run show:bookings` hiển thị rõ tên phòng + trạng thái ngừng dùng + `cancelled_at`. | Kế toán tra được toàn bộ lịch sử ngay trên web lẫn CLI mà không bao giờ bị gãy `JOIN rooms`. |
| 4 | Phòng đã ngừng có đặt mới hoặc đổi giờ được không? | **Không.** `GET /api/rooms` mặc định ẩn phòng đã ngừng khỏi form đặt phòng; đồng thời `POST /api/bookings` và `PATCH /api/bookings/:id/reschedule` đều kiểm tra `rooms.retired_at IS NOT NULL` và trả `409 Conflict`. | Bảo vệ cả tầng UI lẫn tầng API, ngăn lách bằng cách gọi API trực tiếp hoặc dùng tab cũ chưa tải lại. |
| 5 | Xác nhận trước khi thực hiện thiết kế thế nào? | **Bảo vệ 2 lớp:**<br>1. **UI:** Inline confirm ngay trên thẻ phòng (không dùng `window.confirm()`), hiện tên phòng, số lịch đang hoạt động sẽ bị hủy mềm và dòng cam kết *"Lịch sử đặt phòng vẫn được giữ nguyên cho kế toán"*, gồm 2 nút `"Chắc chắn ngừng dùng"` và `"Giữ lại"`.<br>2. **API:** Bắt buộc `{ confirm: true }` (thiếu -> `400`). | Ngăn cả thao tác bấm nhầm trên trình duyệt lẫn lỗi gọi API tự động thiếu bước xác nhận. |
| 6 | Nếu ai đó gọi trực tiếp `DELETE /api/rooms/:id` hoặc xóa ở tầng SQLite thì sao? | `DELETE /api/rooms/:id` trả `405 Method Not Allowed` kèm hướng dẫn dùng `PATCH /api/rooms/:id/retire`. Tầng SQLite tạo 2 trigger `BEFORE DELETE` trên `rooms` và `bookings` (`RAISE(ABORT, ...)`). | Phòng thủ chiều sâu (defense in depth): UI + API + Database Trigger. |
| 7 | Có mở lại phòng đã ngừng không? Gọi ngừng lần 2 thì sao? | Phiên bản hiện tại là **thao tác 1 chiều** (không tự ý mở lại để tránh lệch đối soát kế toán). Gọi `PATCH /api/rooms/:id/retire` lần thứ 2 trả `409 Conflict` (`"Phòng đã ngừng sử dụng trước đó"`) và giữ nguyên mốc `retired_at` gốc. | Tránh ghi đè dấu vết thời gian ngừng sử dụng phòng. |

---

## 2. Thiết kế màn hình (UI)

Tất cả màn hình tuân thủ quy ước giao diện: màu chính `#b3121b`, nút bo góc `8px`, hiển thị bằng thẻ (không dùng `<table>`), ngày dạng `"Thứ Hai, 14/12"`, giờ dạng `"09:00–10:00"`, **không dùng `confirm()`**.

### 2.1. Thanh điều hướng (`src/main.jsx`)
4 mục điều hướng:
- `Phòng họp` (`rooms`) — mặc định.
- `Đặt phòng` (`book`).
- `Lịch của tôi` (`my`).
- `Lịch sử` (`history`) — dành cho kế toán tra cứu toàn bộ lịch cũ, lịch đã hủy và phòng đã ngừng.

### 2.2. Màn "Phòng họp" (`src/Rooms.jsx`)
- Tải dữ liệu từ `GET /api/rooms?includeRetired=true`.
- **Khu vực 1 — Phòng đang hoạt động (`retiredAt === null`):**
  - Thẻ phòng gồm: tên phòng, sức chứa, thông tin số lịch đang hiệu lực (ví dụ: `"Đang có 1 lịch hiệu lực"` hoặc `"Chưa có lịch hiệu lực"`).
  - Nút hành động:
    - `"Đặt phòng này"` (`.btn-primary`, `#b3121b`).
    - `"Ngừng dùng"` (`.btn-secondary`).
  - Khi bấm `"Ngừng dùng"`, hiển thị hộp xác nhận ngay trong thẻ (`.room-retire-confirm`):
    - Tiêu đề cảnh báo: *"Ngừng dùng {room.name}?"*
    - Nội dung cảnh báo:
      - Nếu `activeBookingsCount > 0`: *"Phòng đang có {activeBookingsCount} lịch hiệu lực. Xác nhận sẽ hủy mềm các lịch này (ghi `cancelled_at`) và khóa đặt mới. Toàn bộ lịch sử vẫn được giữ nguyên cho kế toán."*
      - Nếu `activeBookingsCount === 0`: *"Phòng sẽ bị ẩn khỏi danh sách đặt mới. Toàn bộ lịch sử đặt phòng vẫn được giữ nguyên cho kế toán."*
    - Hai nút: `"Chắc chắn ngừng dùng"` (`.btn-primary`) và `"Giữ lại"` (`.btn-secondary`).
- **Khu vực 2 — Phòng đã ngừng sử dụng (`retiredAt !== null`):**
  - Chỉ hiển thị khi có ít nhất 1 phòng đã ngừng.
  - Thẻ làm dịu màu (`.room-card-retired`), gắn huy hiệu `"Đã ngừng dùng"`, hiển thị thời điểm ngừng dùng (`formatDateTime`).
  - **Không có nút đặt phòng**, không có nút ngừng dùng lại.

### 2.3. Màn "Đặt phòng" (`src/BookingForm.jsx`)
- Tải danh sách phòng từ `GET /api/rooms` (mặc định chỉ trả phòng `retired_at IS NULL`).
- Nếu phòng truyền từ `initialRoomId` không còn trong danh sách hoạt động thì chọn phòng hoạt động đầu tiên.
- Nếu không còn phòng nào hoạt động, hiện trạng thái trống `"Hiện không có phòng họp nào đang hoạt động."` và ẩn/vô hiệu hóa nút gửi.
- Nếu `POST /api/bookings` trả lỗi (kể cả `409` do phòng vừa bị ngừng ở tab khác), hiện lỗi rõ bằng `.error-text`.

### 2.4. Màn "Lịch sử" (`src/BookingHistory.jsx`)
- Tải dữ liệu từ `GET /api/bookings?includeCancelled=true` và `GET /api/rooms?includeRetired=true`.
- Bộ lọc phía trên: chọn **Tất cả phòng** hoặc lọc theo từng phòng (hiển thị kèm nhãn `"(Đã ngừng dùng)"` với phòng đã ngừng).
- Thống kê ngắn gọn số bản ghi hiển thị (`Tổng: X lịch — Y đang hiệu lực, Z đã hủy`).
- Danh sách thẻ lịch (`.booking-list` / `.booking-card`), mỗi thẻ hiển thị:
  - Tiêu đề cuộc họp + huy hiệu trạng thái (`"Đang hiệu lực"` hoặc `"Đã hủy"`).
  - Tên phòng + huy hiệu `"Phòng đã ngừng"` nếu `roomRetiredAt` khác `null`.
  - Người đặt (`owner`), thời gian dạng `"Thứ Hai, 14/12 · 09:00–10:00"`.
  - Nếu đã hủy, hiển thị thêm mốc hủy `cancelledAt` để kế toán đối chiếu.

---

## 3. Thiết kế dữ liệu (`server/db.js`)

### 3.1. Lược đồ bảng
```sql
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  retired_at TEXT
);

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  owner TEXT NOT NULL,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  cancelled_at TEXT
);
```

### 3.2. Migration an toàn & Trigger bảo vệ
- Kiểm tra `PRAGMA table_info(rooms)`: nếu chưa có cột `retired_at`, chạy `ALTER TABLE rooms ADD COLUMN retired_at TEXT`.
- Tạo 2 trigger chặn xóa cứng ở tầng cơ sở dữ liệu:
```sql
CREATE TRIGGER IF NOT EXISTS prevent_room_delete
BEFORE DELETE ON rooms
BEGIN
  SELECT RAISE(ABORT, 'Không được xóa phòng để bảo toàn lịch sử');
END;

CREATE TRIGGER IF NOT EXISTS prevent_booking_delete
BEFORE DELETE ON bookings
BEGIN
  SELECT RAISE(ABORT, 'Không được xóa lịch đặt phòng');
END;
```
- **Dữ liệu khởi tạo (seed):** Giữ nguyên 3 phòng (`Phòng Sen`, `Phòng Trúc`, `Phòng Mai`) và 3 lịch đang hiệu lực ban đầu; bổ sung thêm 1 lịch đã hủy sẵn cho `Phòng Sen` (`Họp chuẩn bị Q4`, `2026-12-10`, `10:00`–`11:00`, `cancelled_at = '2026-12-09T08:30:00.000Z'`) để dễ kiểm chứng quy tắc *"Không mất dòng lịch nào, kể cả lịch đã hủy"*.

---

## 4. Thiết kế API (`server/index.js`)

| Method & Endpoint | Query / Body | Mã trạng thái & Phản hồi | Quy tắc bảo vệ |
|---|---|---|---|
| `GET /api/rooms` | `?includeRetired=true` (tùy chọn) | `200` Mảng phòng `{ id, name, capacity, retiredAt, activeBookingsCount }` | Mặc định chỉ trả `retired_at IS NULL`. Khi `includeRetired=true`, trả đủ tất cả phòng (đang dùng trước, đã ngừng sau). |
| `PATCH /api/rooms/:id/retire` | `{ "confirm": true, "cancelUpcoming": true }` | `200` `{ ok: true, room, cancelledBookingsCount }`<br>`400` Thiếu `confirm: true` hoặc JSON lỗi<br>`404` Không tìm thấy phòng<br>`409` Phòng đã ngừng từ trước **hoặc** còn lịch hiệu lực mà thiếu `cancelUpcoming: true` (kèm `activeBookingsCount`) | Chạy trong 1 SQLite transaction: chỉ cập nhật `cancelled_at` cho các dòng `cancelled_at IS NULL`, không ghi đè lịch đã hủy cũ, sau đó ghi `rooms.retired_at`. |
| `DELETE /api/rooms/:id` | — | `405` `{ error: "Không cho phép xóa phòng để bảo toàn lịch sử. Hãy dùng PATCH /api/rooms/:id/retire" }` | Chặn hoàn toàn xóa cứng qua API. |
| `GET /api/bookings` | `?owner=`, `?roomId=`, `?includeCancelled=true` | `200` Mảng lịch `{ id, roomId, roomName, roomRetiredAt, owner, title, date, startTime, endTime, cancelledAt }` | Mặc định lọc `b.cancelled_at IS NULL`. Khi `includeCancelled=true`, trả toàn bộ lịch kể cả đã hủy và phòng đã ngừng. |
| `POST /api/bookings` | `{ roomId, owner, title, date, startTime, endTime }` | `201` `{ ok: true }`<br>`400` Thiếu/sai trường<br>`404` Phòng không tồn tại<br>`409` Phòng đã ngừng sử dụng **hoặc** trùng giờ | Kiểm tra `room.retired_at !== null` trước khi kiểm tra trùng giờ. |
| `PATCH /api/bookings/:id/reschedule` | `{ startTime, endTime }` | `200` `{ ok: true, booking }`<br>`400` / `404` / `409` | Kiểm tra phòng của lịch có `retired_at !== null` -> trả `409` (`"Phòng đã ngừng sử dụng, không thể đổi giờ"`). |
| `PATCH /api/bookings/:id/cancel` | — | `200` `{ ok: true }` / `404` | Giữ nguyên cơ chế hủy mềm ghi `cancelled_at`. |

---

## 5. Luồng dữ liệu (Mermaid)

### 5.1. Luồng ngừng dùng phòng an toàn (Sequence Diagram)

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant UI as Rooms.jsx (Frontend)
    participant API as server/index.js (API)
    participant DB as SQLite (data.db)

    User->>UI: Bấm "Ngừng dùng" trên thẻ Phòng Sen
    UI->>User: Hiện hộp xác nhận ngay trên thẻ (tên phòng + số lịch hiệu lực + lưu ý giữ lịch sử)
    User->>UI: Bấm "Chắc chắn ngừng dùng"
    UI->>API: PATCH /api/rooms/1/retire { confirm: true, cancelUpcoming: true }
    API->>DB: SELECT room + COUNT(bookings WHERE cancelled_at IS NULL)
    alt Thiếu confirm === true
        API-->>UI: 400 Thiếu xác nhận ngừng dùng phòng
    else Phòng đã có retired_at
        API-->>UI: 409 Phòng đã ngừng sử dụng trước đó
    else Còn lịch hiệu lực và cancelUpcoming !== true
        API-->>UI: 409 Phòng còn X lịch hiệu lực (activeBookingsCount)
    else Hợp lệ
        API->>DB: BEGIN TRANSACTION
        API->>DB: UPDATE bookings SET cancelled_at = now WHERE room_id = 1 AND cancelled_at IS NULL
        API->>DB: UPDATE rooms SET retired_at = now WHERE id = 1 AND retired_at IS NULL
        API->>DB: COMMIT
        API-->>UI: 200 { ok: true, room, cancelledBookingsCount }
        UI->>API: GET /api/rooms?includeRetired=true
        API-->>UI: Danh sách phòng đã cập nhật
        UI->>User: Chuyển Phòng Sen sang mục "Đã ngừng dùng", ẩn nút đặt
    end
```

### 5.2. Luồng bảo vệ chống lách API & bảo toàn dữ liệu kế toán (Flowchart)

```mermaid
flowchart TD
    Req["Yêu cầu tới hệ thống"] --> Type{"Loại thao tác"}

    Type -->|"DELETE /api/rooms/:id"| BlockDel["API chặn: HTTP 405 Method Not Allowed"]
    Type -->|"POST /api/bookings hoặc PATCH /reschedule"| CheckRetire{"rooms.retired_at IS NOT NULL?"}
    CheckRetire -->|"Có (Đã ngừng)"| BlockBook["API chặn: HTTP 409 Phòng đã ngừng sử dụng"]
    CheckRetire -->|"Không (Đang dùng)"| CheckClash{"Trùng khung giờ cùng phòng?"}
    CheckClash -->|"Có"| BlockClash["API chặn: HTTP 409 Trùng giờ"]
    CheckClash -->|"Không"| SaveBook["Ghi bảng bookings (HTTP 201 / 200)"]

    Type -->|"DELETE trực tiếp trong SQLite"| Trigger["SQLite Trigger BEFORE DELETE: RAISE ABORT"]

    Type -->|"GET /api/bookings?includeCancelled=true"| History["JOIN rooms (giữ nguyên phòng đã ngừng) -> Trả đủ lịch hiệu lực + lịch đã hủy cho kế toán"]
```
