import React, { useState } from 'react';
import { apiFetch } from '../api';

interface EventCheckInProps {
  eventId: string;
  eventStatus: 'draft' | 'published' | 'cancelled';
  onCheckedIn: () => void;
}

interface CheckInResponse {
  ok: boolean;
  message: string;
}

export function EventCheckIn({ eventId, eventStatus, onCheckedIn }: EventCheckInProps) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckInResponse | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setResult(null);
    try {
      const res = await apiFetch<CheckInResponse | { error: string }>(
        `/api/organizer/events/${eventId}/check-in`,
        {
          method: 'POST',
          body: JSON.stringify({ code })
        }
      );
      if (!res.ok) {
        setResult({ ok: false, message: 'Não foi possível validar o ingresso.' });
        return;
      }
      const data = res.data as CheckInResponse;
      setResult(data);
      if (data.ok) {
        setCode('');
        onCheckedIn();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 16, marginBottom: 24 }}>
      <h3 style={{ marginTop: 0 }}>Check-in</h3>
      {eventStatus === 'cancelled' && (
        <p style={{ color: 'crimson', fontWeight: 600 }}>Evento cancelado</p>
      )}
      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
      >
        <label htmlFor="checkin-code-input" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span>Código do ingresso:</span>
          <input
            id="checkin-code-input"
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Ex: K7Q2M9XA"
            required
            style={{ padding: 6, textTransform: 'uppercase', width: 180 }}
          />
        </label>
        <button type="submit" disabled={submitting}>
          {submitting ? 'Validando...' : 'Validar'}
        </button>
      </form>
      {result && (
        <p
          role="status"
          style={{
            marginTop: 12,
            marginBottom: 0,
            fontWeight: 600,
            color: result.ok ? 'green' : 'crimson'
          }}
        >
          {result.message}
        </p>
      )}
    </div>
  );
}
