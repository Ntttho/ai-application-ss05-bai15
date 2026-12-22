import {useEffect, useState} from 'react';

const empty = {roomId: '', owner: 'Nam', title: '', date: '2026-12-16', startTime: '09:00', endTime: '10:00'};

export default function BookingForm({initialRoomId}) {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({...empty, roomId: initialRoomId ? String(initialRoomId) : ''});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/rooms')
      .then((response) => {
        if (!response.ok) throw new Error('Không tải được danh sách phòng');
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setRooms(data);
        setForm((prev) => {
          const preferredId = initialRoomId ? String(initialRoomId) : prev.roomId;
          const validPreferred = data.some((room) => String(room.id) === preferredId);
          const nextRoomId = validPreferred ? preferredId : data[0] ? String(data[0].id) : '';
          return {...prev, roomId: nextRoomId};
        });
        setLoading(false);
      })
      .catch((err) => {
        if (active) {
          setLoadError(err.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [initialRoomId]);

  const field = (name) => ({
    value: form[name],
    onChange: (event) => {
      setError('');
      setSuccess('');
      setForm({...form, [name]: event.target.value});
    },
  });

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({...form, roomId: Number(form.roomId)}),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(result.error || 'Không thể đặt phòng');
        return;
      }
      setSuccess('Đã đặt phòng');
      setForm((prev) => ({...prev, title: ''}));
    } catch {
      setError('Không thể kết nối máy chủ');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <p className="status-text">Đang tải danh sách phòng...</p>;
  }

  if (loadError) {
    return <p className="error-text">{loadError}</p>;
  }

  if (rooms.length === 0) {
    return (
      <div className="empty-state">
        <p>Hiện không có phòng họp nào đang hoạt động.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit}>
      <label>
        Phòng
        <select {...field('roomId')}>
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Nội dung
        <input {...field('title')} placeholder="Ví dụ: Họp kế hoạch tuần" />
      </label>
      <label>
        Ngày
        <input type="date" {...field('date')} />
      </label>
      <label>
        Từ
        <input type="time" {...field('startTime')} />
      </label>
      <label>
        Đến
        <input type="time" {...field('endTime')} />
      </label>
      <button type="submit" className="btn-primary" disabled={submitting || !form.roomId}>
        Đặt phòng
      </button>
      {error && <p className="error-text form-feedback">{error}</p>}
      {success && <p className="success-text form-feedback">{success}</p>}
    </form>
  );
}
