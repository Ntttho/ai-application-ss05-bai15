# S05 Bài 15 — Ngừng dùng phòng mà không mất lịch sử

Ứng dụng đặt phòng họp (phát triển từ `starter-booking-app`) bổ sung thao tác **Ngừng dùng phòng (`retire`)** an toàn 3 lớp (UI + API + SQLite Trigger), bảo toàn 100% lịch sử cho kế toán kể cả lịch đã hủy.

## Cấu trúc thư mục nộp bài

- [`AGENTS.md`](AGENTS.md): Quy ước dự án cập nhật chặt chẽ để agent không thể hiểu nhầm thao tác ngừng dùng phòng thành xóa cứng.
- [`docs/design-retire-room.md`](docs/design-retire-room.md): Tài liệu thiết kế đầy đủ (7 quyết định cho các câu bỏ ngỏ, thiết kế UI, dữ liệu, API và 2 sơ đồ luồng dữ liệu Mermaid).
- [`answers.md`](answers.md): Tổng hợp câu trả lời theo mục 4 (các quyết định, Mermaid, kết quả dựng ở hội thoại mới, bảng 4 kịch bản phá và minh chứng).
- [`ai-log.md`](ai-log.md): Nhật ký giao việc chép từ `templates/ai-log.md` và điền đầy đủ.
- [`server/`](server/) & [`src/`](src/): Mã nguồn backend Node.js (`node:sqlite`) và frontend React + Vite đã cài đặt hoàn chỉnh tính năng ngừng dùng phòng và màn hình tra cứu **Lịch sử** cho kế toán.
- [`evidence/`](evidence/): 5 ảnh chụp màn hình web thực tế và biên bản log kiểm thử 4 kịch bản phá.

## Cách chạy dự án

```bash
npm install
npm run server
npm run dev
```

Mở trình duyệt tại `http://localhost:5190` (API chạy ở `http://localhost:5191`).

- Xem toàn bộ lịch sử đặt phòng kèm trạng thái phòng qua CLI: `npm run show:bookings`.
- Đưa dữ liệu về ban đầu: tắt server, xóa tệp `server/data.db`, rồi chạy lại `npm run server`.
