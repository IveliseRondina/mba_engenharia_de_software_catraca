import React, { useEffect, useState } from 'react';
import { apiFetch, formatCents } from '../api';

export interface EventDashboardData {
  confirmed: number;
  pending: number;
  checkedIn: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

interface EventDashboardProps {
  eventId: string;
  refreshKey: number;
}

export function EventDashboard({ eventId, refreshKey }: EventDashboardProps) {
  const [data, setData] = useState<EventDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setError('');
    try {
      const res = await apiFetch<EventDashboardData | { error: string }>(
        `/api/organizer/events/${eventId}/dashboard`
      );
      if (!res.ok) {
        setError('Não foi possível carregar o painel do evento.');
        return;
      }
      setData(res.data as EventDashboardData);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, [eventId, refreshKey]);

  const metrics = data
    ? [
        { label: 'Confirmados', value: String(data.confirmed), testId: 'metric-confirmed' },
        { label: 'Pendentes', value: String(data.pending), testId: 'metric-pending' },
        { label: 'Check-ins', value: String(data.checkedIn), testId: 'metric-checked-in' },
        {
          label: 'Vagas disponíveis',
          value: String(data.availableSeats),
          testId: 'metric-available-seats'
        },
        {
          label: 'Receita',
          value: formatCents(data.revenueCents),
          testId: 'metric-revenue'
        },
        { label: 'Estornados', value: String(data.refunded), testId: 'metric-refunded' }
      ]
    : [];

  return (
    <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 16, marginBottom: 24 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12
        }}
      >
        <h3 style={{ margin: 0 }}>Painel do Evento</h3>
        <button type="button" onClick={() => void loadDashboard()}>
          Atualizar
        </button>
      </div>
      {loading && !data ? (
        <p>Carregando painel...</p>
      ) : error ? (
        <p style={{ color: 'crimson' }}>{error}</p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 12
          }}
        >
          {metrics.map((m) => (
            <div
              key={m.label}
              data-testid={m.testId}
              style={{
                border: '1px solid #e5e5e5',
                borderRadius: 6,
                padding: 12,
                background: '#fafafa'
              }}
            >
              <div style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>{m.label}</div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{m.value}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
