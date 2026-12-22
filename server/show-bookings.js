import {db} from './db.js';

const rows = db
  .prepare(`
    SELECT
      b.id,
      b.room_id,
      r.name AS room_name,
      CASE WHEN r.retired_at IS NOT NULL THEN 'Đã ngừng dùng' ELSE 'Đang dùng' END AS room_status,
      r.retired_at AS room_retired_at,
      b.owner,
      b.title,
      b.date,
      b.start_time,
      b.end_time,
      b.cancelled_at
    FROM bookings b
    JOIN rooms r ON r.id = b.room_id
    ORDER BY b.id
  `)
  .all();

console.table(rows);
