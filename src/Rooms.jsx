import {useCallback, useEffect, useState} from 'react';

const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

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

export default function Rooms({onBookRoom}) {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmingId, setConfirmingId] = useState(null);
  const [retiringId, setRetiringId] = useState(null);
  const [actionError, setActionError] = useState('');

  const loadRooms = useCallback(async () => {
    const response = await fetch('/api/rooms?includeRetired=true');
    if (!response.ok) {
      throw new Error('Không tải được danh sách phòng');
    }
    return response.json();
  }, []);

  useEffect(() => {
    let active = true;
    loadRooms()
      .then((data) => {
        if (active) {
          setRooms(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [loadRooms]);

  const retireRoom = async (room) => {
    setRetiringId(room.id);
    setActionError('');
    try {
      const response = await fetch(`/api/rooms/${room.id}/retire`, {
        method: 'PATCH',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({confirm: true, cancelUpcoming: true}),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Không thể ngừng dùng phòng');
      }
      const updated = await loadRooms();
      setRooms(updated);
      setConfirmingId(null);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setRetiringId(null);
    }
  };

  if (loading) {
    return <p className="status-text">Đang tải danh sách phòng...</p>;
  }

  if (error) {
    return <p className="error-text">{error}</p>;
  }

  const activeRooms = rooms.filter((room) => !room.retiredAt);
  const retiredRooms = rooms.filter((room) => Boolean(room.retiredAt));

  return (
    <section aria-label="Danh sách phòng họp">
      <p className="rooms-subtitle">Chọn phòng họp phù hợp và đặt lịch nhanh chóng</p>
      {actionError && <p className="error-text">{actionError}</p>}

      {activeRooms.length === 0 ? (
        <div className="empty-state">
          <p>Hiện không có phòng họp nào đang hoạt động.</p>
        </div>
      ) : (
        <div className="room-grid">
          {activeRooms.map((room) => {
            const isConfirming = confirmingId === room.id;
            const isRetiring = retiringId === room.id;
            const activeCount = Number(room.activeBookingsCount || 0);

            return (
              <article key={room.id} className="room-card">
                <div className="room-card-info">
                  <h2 className="room-name">{room.name}</h2>
                  <p className="room-capacity">Sức chứa: {room.capacity} người</p>
                  <p className="room-bookings-meta">
                    {activeCount > 0 ? `Đang có ${activeCount} lịch hiệu lực` : 'Chưa có lịch hiệu lực'}
                  </p>
                </div>

                {isConfirming ? (
                  <div className="room-retire-confirm" role="alert">
                    <p className="room-retire-title">Ngừng dùng {room.name}?</p>
                    <p className="room-retire-warning">
                      {activeCount > 0
                        ? `Phòng đang có ${activeCount} lịch hiệu lực. Xác nhận sẽ hủy mềm các lịch này (ghi cancelled_at) và khóa đặt mới. Toàn bộ lịch sử vẫn được giữ nguyên cho kế toán.`
                        : 'Phòng sẽ bị ẩn khỏi danh sách đặt mới. Toàn bộ lịch sử đặt phòng vẫn được giữ nguyên cho kế toán.'}
                    </p>
                    <div className="room-retire-actions">
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={isRetiring}
                        onClick={() => retireRoom(room)}
                      >
                        Chắc chắn ngừng dùng
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={isRetiring}
                        onClick={() => {
                          setConfirmingId(null);
                          setActionError('');
                        }}
                      >
                        Giữ lại
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="room-card-actions">
                    <button
                      type="button"
                      className="btn-primary room-book-btn"
                      onClick={() => onBookRoom(room.id)}
                    >
                      Đặt phòng này
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setActionError('');
                        setConfirmingId(room.id);
                      }}
                    >
                      Ngừng dùng
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {retiredRooms.length > 0 && (
        <div className="rooms-section-retired">
          <h2 className="rooms-section-title">Phòng đã ngừng sử dụng</h2>
          <div className="room-grid">
            {retiredRooms.map((room) => (
              <article key={room.id} className="room-card room-card-retired">
                <div className="room-card-info">
                  <div className="room-card-header">
                    <h3 className="room-name">{room.name}</h3>
                    <span className="badge badge-retired">Đã ngừng dùng</span>
                  </div>
                  <p className="room-capacity">Sức chứa: {room.capacity} người</p>
                  <p className="room-retired-time">Ngừng dùng lúc: {formatDateTime(room.retiredAt)}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
