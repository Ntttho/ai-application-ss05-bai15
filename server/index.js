import {createServer} from 'node:http';
import {db} from './db.js';

const send = (response, status, body, extraHeaders = {}) => {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8', ...extraHeaders});
  response.end(JSON.stringify(body));
};

const readJson = async (request) => {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return JSON.parse(raw);
};

const ROOM_SELECT = `
  SELECT
    r.id,
    r.name,
    r.capacity,
    r.retired_at AS retiredAt,
    COUNT(b.id) AS activeBookingsCount
  FROM rooms r
  LEFT JOIN bookings b ON b.room_id = r.id AND b.cancelled_at IS NULL
`;

const BOOKING_SELECT = `
  SELECT
    b.id,
    b.room_id AS roomId,
    r.name AS roomName,
    r.retired_at AS roomRetiredAt,
    b.owner,
    b.title,
    b.date,
    b.start_time AS startTime,
    b.end_time AS endTime,
    b.cancelled_at AS cancelledAt
  FROM bookings b
  JOIN rooms r ON r.id = b.room_id
`;

const getRoomWithStats = (id) =>
  db.prepare(`${ROOM_SELECT} WHERE r.id = ? GROUP BY r.id`).get(id);

const port = Number(process.env.PORT) || 5191;

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');

  if (request.method === 'GET' && url.pathname === '/api/rooms') {
    const includeRetired = url.searchParams.get('includeRetired') === 'true';
    const whereClause = includeRetired ? '' : 'WHERE r.retired_at IS NULL';
    const rows = db
      .prepare(`${ROOM_SELECT} ${whereClause} GROUP BY r.id ORDER BY (r.retired_at IS NOT NULL) ASC, r.id ASC`)
      .all();
    return send(response, 200, rows);
  }

  const deleteRoomMatch = url.pathname.match(/^\/api\/rooms\/(\d+)$/);
  if (request.method === 'DELETE' && deleteRoomMatch) {
    return send(
      response,
      405,
      {error: 'Không cho phép xóa phòng để bảo toàn lịch sử. Hãy dùng PATCH /api/rooms/:id/retire'},
      {allow: 'GET, PATCH'},
    );
  }

  const retireRoomMatch = url.pathname.match(/^\/api\/rooms\/(\d+)\/retire$/);
  if (request.method === 'PATCH' && retireRoomMatch) {
    const id = Number(retireRoomMatch[1]);
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    if (!body || body.confirm !== true) {
      return send(response, 400, {error: 'Thiếu xác nhận ngừng dùng phòng'});
    }

    const room = db.prepare('SELECT id, name, capacity, retired_at FROM rooms WHERE id = ?').get(id);
    if (!room) {
      return send(response, 404, {error: 'Không tìm thấy phòng'});
    }
    if (room.retired_at !== null) {
      return send(response, 409, {error: 'Phòng đã ngừng sử dụng trước đó'});
    }

    const activeBookingsCount = Number(
      db.prepare('SELECT COUNT(*) AS total FROM bookings WHERE room_id = ? AND cancelled_at IS NULL').get(id).total,
    );
    if (activeBookingsCount > 0 && body.cancelUpcoming !== true) {
      return send(response, 409, {
        error: `Phòng đang có ${activeBookingsCount} lịch hiệu lực. Cần xác nhận hủy mềm các lịch này trước khi ngừng dùng.`,
        activeBookingsCount,
      });
    }

    const now = new Date().toISOString();
    let cancelledBookingsCount = 0;

    db.exec('BEGIN');
    try {
      const cancelResult = db
        .prepare('UPDATE bookings SET cancelled_at = ? WHERE room_id = ? AND cancelled_at IS NULL')
        .run(now, id);
      cancelledBookingsCount = Number(cancelResult.changes);

      const retireResult = db
        .prepare('UPDATE rooms SET retired_at = ? WHERE id = ? AND retired_at IS NULL')
        .run(now, id);
      if (retireResult.changes === 0) {
        db.exec('ROLLBACK');
        return send(response, 409, {error: 'Phòng đã ngừng sử dụng trước đó'});
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updatedRoom = getRoomWithStats(id);
    return send(response, 200, {ok: true, room: updatedRoom, cancelledBookingsCount});
  }

  if (request.method === 'GET' && url.pathname === '/api/bookings') {
    const includeCancelled = url.searchParams.get('includeCancelled') === 'true';
    const owner = url.searchParams.get('owner');
    const roomIdParam = url.searchParams.get('roomId');

    const conditions = [];
    const params = [];

    if (!includeCancelled) {
      conditions.push('b.cancelled_at IS NULL');
    }
    if (owner) {
      conditions.push('b.owner = ?');
      params.push(owner);
    }
    if (roomIdParam) {
      const roomId = Number(roomIdParam);
      if (!Number.isInteger(roomId) || roomId <= 0) {
        return send(response, 400, {error: 'Mã phòng không hợp lệ'});
      }
      conditions.push('b.room_id = ?');
      params.push(roomId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(`${BOOKING_SELECT} ${whereClause} ORDER BY b.date ASC, b.start_time ASC, b.id ASC`)
      .all(...params);
    return send(response, 200, rows);
  }

  if (request.method === 'POST' && url.pathname === '/api/bookings') {
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const {roomId, owner, title, date, startTime, endTime} = body || {};
    const numericRoomId = Number(roomId);
    if (
      !Number.isInteger(numericRoomId) ||
      numericRoomId <= 0 ||
      !owner ||
      !String(owner).trim() ||
      !title ||
      !String(title).trim() ||
      !date ||
      !startTime ||
      !endTime ||
      endTime <= startTime
    ) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }

    const room = db.prepare('SELECT id, retired_at FROM rooms WHERE id = ?').get(numericRoomId);
    if (!room) {
      return send(response, 404, {error: 'Không tìm thấy phòng'});
    }
    if (room.retired_at !== null) {
      return send(response, 409, {error: 'Phòng đã ngừng sử dụng, không thể đặt lịch mới'});
    }

    const clash = db
      .prepare(
        'SELECT id FROM bookings WHERE room_id = ? AND date = ? AND cancelled_at IS NULL AND start_time < ? AND end_time > ?',
      )
      .get(numericRoomId, date, endTime, startTime);
    if (clash) {
      return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
    }

    db.prepare(
      'INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(numericRoomId, String(owner).trim(), String(title).trim(), date, startTime, endTime);
    return send(response, 201, {ok: true});
  }

  const cancelMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/cancel$/);
  if (request.method === 'PATCH' && cancelMatch) {
    const id = Number(cancelMatch[1]);
    const result = db
      .prepare('UPDATE bookings SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
      .run(new Date().toISOString(), id);
    if (result.changes === 0) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    return send(response, 200, {ok: true});
  }

  const rescheduleMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/reschedule$/);
  if (request.method === 'PATCH' && rescheduleMatch) {
    const id = Number(rescheduleMatch[1]);
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const {startTime, endTime} = body || {};
    if (!startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }

    const existing = db
      .prepare(`
        SELECT b.id, b.room_id, b.owner, b.title, b.date, b.cancelled_at, r.retired_at AS room_retired_at
        FROM bookings b
        JOIN rooms r ON r.id = b.room_id
        WHERE b.id = ?
      `)
      .get(id);
    if (!existing) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    if (existing.room_retired_at !== null) {
      return send(response, 409, {error: 'Phòng đã ngừng sử dụng, không thể đổi giờ'});
    }
    if (existing.cancelled_at !== null) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }

    const clash = db
      .prepare(
        'SELECT id FROM bookings WHERE room_id = ? AND date = ? AND cancelled_at IS NULL AND id != ? AND start_time < ? AND end_time > ?',
      )
      .get(existing.room_id, existing.date, id, endTime, startTime);
    if (clash) {
      return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
    }

    let newId;
    db.exec('BEGIN');
    try {
      const updated = db
        .prepare('UPDATE bookings SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
        .run(new Date().toISOString(), id);
      if (updated.changes === 0) {
        db.exec('ROLLBACK');
        return send(response, 404, {error: 'Không tìm thấy'});
      }
      const inserted = db
        .prepare('INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)')
        .run(existing.room_id, existing.owner, existing.title, existing.date, startTime, endTime);
      newId = Number(inserted.lastInsertRowid);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const booking = db.prepare(`${BOOKING_SELECT} WHERE b.id = ?`).get(newId);
    return send(response, 200, {ok: true, booking});
  }

  return send(response, 404, {error: 'Không tìm thấy'});
}).listen(port, () => console.log(`API: http://localhost:${port}`));
