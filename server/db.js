import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';

export const db = new DatabaseSync(fileURLToPath(new URL('./data.db', import.meta.url)));

db.exec(`
  PRAGMA foreign_keys = ON;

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
`);

const roomColumns = db.prepare('PRAGMA table_info(rooms)').all();
if (!roomColumns.some((col) => col.name === 'retired_at')) {
  db.exec('ALTER TABLE rooms ADD COLUMN retired_at TEXT');
}

const bookingColumns = db.prepare('PRAGMA table_info(bookings)').all();
if (!bookingColumns.some((col) => col.name === 'cancelled_at')) {
  db.exec('ALTER TABLE bookings ADD COLUMN cancelled_at TEXT');
}

db.exec(`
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
`);

if (db.prepare('SELECT COUNT(*) AS total FROM rooms').get().total === 0) {
  const addRoom = db.prepare('INSERT INTO rooms (id, name, capacity) VALUES (?, ?, ?)');
  [
    [1, 'Phòng Sen', 6],
    [2, 'Phòng Trúc', 10],
    [3, 'Phòng Mai', 20],
  ].forEach((room) => addRoom.run(...room));

  const addBooking = db.prepare(
    'INSERT INTO bookings (room_id, owner, title, date, start_time, end_time, cancelled_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  addBooking.run(1, 'Nam', 'Họp nhóm tuần', '2026-12-14', '09:00', '10:00', null);
  addBooking.run(3, 'Nam', 'Demo cho khách', '2026-12-15', '14:00', '15:30', null);
  addBooking.run(2, 'Hà', 'Phỏng vấn', '2026-12-14', '13:30', '14:30', null);
  addBooking.run(1, 'Nam', 'Họp chuẩn bị Q4', '2026-12-10', '10:00', '11:00', '2026-12-09T08:30:00.000Z');
}
