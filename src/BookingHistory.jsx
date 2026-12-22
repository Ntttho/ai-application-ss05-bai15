import {useEffect, useState} from 'react';

const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

function formatDate(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const weekday = WEEKDAYS[date.getDay()];
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return `${weekday}, ${dd}/${mm}`;
}

function formatDateTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const weekday = WEEKDAYS[date.getDay()];
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${weekday}, ${dd}/${mm}/${yyyy} · ${hh}:${min}`;
}

export default function BookingHistory() {
  const [rooms, setRooms] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/rooms?includeRetired=true')
      .then((response) => {
        if (!response.ok) throw new Error('Không tải được danh sách phòng');
        return response.json();
      })
      .then((data) => {
        if (active) {
          setRooms(data);
          setLoadingRooms(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message);
          setLoadingRooms(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingBookings(true);
    const params = new URLSearchParams({includeCancelled: 'true'});
    if (selectedRoomId) {
      params.set('roomId', selectedRoomId);
    }

    fetch(`/api/bookings?${params.toString()}`)
      .then((response) => {
        if (!response.ok) throw new Error('Không tải được lịch sử đặt phòng');
        return response.json();
      })
      .then((data) => {
        if (active) {
          setBookings(data);
          setLoadingBookings(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message);
          setLoadingBookings(false);
        }
      });
    return () => {
      active = false;
    };
  }, [selectedRoomId]);

  if (loadingRooms && loadingBookings) {
    return <p className="status-text">Đang tải lịch sử đặt phòng...</p>;
  }

  const totalCount = bookings.length;
  const cancelledCount = bookings.filter((item) => Boolean(item.cancelledAt)).length;
  const activeCount = totalCount - cancelledCount;

  return (
    <section className="booking-history" aria-label="Lịch sử đặt phòng">
      {error && <p className="error-text">{error}</p>}

      <div className="history-controls">
        <label className="history-filter">
          Lọc theo phòng
          <select value={selectedRoomId} onChange={(event) => setSelectedRoomId(event.target.value)}>
            <option value="">Tất cả phòng</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.retiredAt ? `${room.name} (Đã ngừng dùng)` : room.name}
              </option>
            ))}
          </select>
        </label>
        <p className="history-summary">
          Tổng: {totalCount} lịch — {activeCount} đang hiệu lực, {cancelledCount} đã hủy
        </p>
      </div>

      {loadingBookings ? (
        <p className="status-text">Đang tải dữ liệu...</p>
      ) : bookings.length === 0 ? (
        <div className="empty-state">
          <p>Chưa có lịch sử đặt phòng phù hợp.</p>
        </div>
      ) : (
        <div className="booking-list">
          {bookings.map((booking) => {
            const isCancelled = Boolean(booking.cancelledAt);
            const isRoomRetired = Boolean(booking.roomRetiredAt);

            return (
              <article
                key={booking.id}
                className={isCancelled ? 'booking-card booking-card-cancelled' : 'booking-card'}
              >
                <div className="booking-card-header">
                  <h2 className="booking-title">{booking.title}</h2>
                  <span className={isCancelled ? 'badge badge-cancelled' : 'badge badge-active'}>
                    {isCancelled ? 'Đã hủy' : 'Đang hiệu lực'}
                  </span>
                </div>
                <div className="booking-meta-row">
                  <p className="booking-room">
                    {booking.roomName}
                    {isRoomRetired && <span className="badge badge-retired">Phòng đã ngừng</span>}
                  </p>
                  <p className="booking-owner">Người đặt: {booking.owner}</p>
                </div>
                <p className="booking-time">
                  {formatDate(booking.date)} · {booking.startTime}–{booking.endTime}
                </p>
                {isCancelled && (
                  <p className="booking-cancelled-time">
                    Đã hủy lúc: {formatDateTime(booking.cancelledAt)}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
