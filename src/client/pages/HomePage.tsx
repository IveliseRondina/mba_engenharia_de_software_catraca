import React, { useEffect, useState } from 'react';
import { apiFetch, formatCents, formatDateTime } from '../api';

export interface PublicEvent {
  id: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  status: 'published';
  availableSeats: number;
}

export function HomePage() {
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const loadEvents = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<PublicEvent[]>('/api/events');
      if (res.ok && Array.isArray(res.data)) {
        setEvents(res.data);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEvents();
  }, []);

  return (
    <section>
      <h2>Vitrine de Eventos</h2>
      {loading && <p>Carregando eventos...</p>}
      {!loading && events.length === 0 && <p>Nenhum evento disponível no momento.</p>}
      <div style={{ display: 'grid', gap: 16 }}>
        {events.map((evt) => (
          <article
            key={evt.id}
            style={{
              border: '1px solid #ddd',
              borderRadius: 8,
              padding: 16,
              background: '#fff'
            }}
          >
            <h3 style={{ marginTop: 0 }}>{evt.name}</h3>
            <p>
              <strong>Data:</strong> {formatDateTime(evt.startsAt)}
            </p>
            <p>
              <strong>Local:</strong> {evt.location}
            </p>
            <p>
              <strong>Preço:</strong> {formatCents(evt.priceCents)}
            </p>
            <p>
              <strong>Vagas disponíveis:</strong> {evt.availableSeats}
            </p>
            {evt.availableSeats === 0 && (
              <p style={{ color: 'crimson', fontWeight: 700 }}>Ingressos esgotados</p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
