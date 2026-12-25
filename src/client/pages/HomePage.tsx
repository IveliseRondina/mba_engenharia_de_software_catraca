import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, formatCents, formatDateTime } from '../api';
import { useAuth } from '../context/AuthContext';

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
  const { user } = useAuth();
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [cardByEvent, setCardByEvent] = useState<Record<string, string>>({});
  const [messageByEvent, setMessageByEvent] = useState<
    Record<string, { type: 'ok' | 'error'; text: string }>
  >({});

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

  const handleBuy = async (eventId: string) => {
    const cardNumber = (cardByEvent[eventId] ?? '').trim();
    setMessageByEvent((prev) => ({ ...prev, [eventId]: { type: 'ok', text: 'Processando...' } }));
    const res = await apiFetch<{ ticketId?: string; code?: string; status?: string; error?: string }>(
      `/api/events/${eventId}/purchases`,
      {
        method: 'POST',
        body: JSON.stringify({ cardNumber })
      }
    );

    if (res.status === 409 && res.data?.error === 'sold_out') {
      setMessageByEvent((prev) => ({
        ...prev,
        [eventId]: { type: 'error', text: 'Ingressos esgotados' }
      }));
      await loadEvents();
      return;
    }

    if (!res.ok) {
      setMessageByEvent((prev) => ({
        ...prev,
        [eventId]: {
          type: 'error',
          text:
            res.data?.error === 'invalid_request'
              ? 'Informe um número de cartão válido com 16 dígitos.'
              : 'Não foi possível concluir a compra.'
        }
      }));
      return;
    }

    setMessageByEvent((prev) => ({
      ...prev,
      [eventId]: {
        type: 'ok',
        text: `Compra criada (pendente)! Código: ${res.data.code}`
      }
    }));
    await loadEvents();
  };

  return (
    <section>
      <h2>Vitrine de Eventos</h2>
      {loading && <p>Carregando eventos...</p>}
      {!loading && events.length === 0 && <p>Nenhum evento disponível no momento.</p>}
      <div style={{ display: 'grid', gap: 16 }}>
        {events.map((evt) => {
          const msg = messageByEvent[evt.id];
          return (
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

              {evt.availableSeats === 0 ? (
                <p style={{ color: 'crimson', fontWeight: 700 }}>Ingressos esgotados</p>
              ) : user?.role === 'participant' ? (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    placeholder="Cartão (16 dígitos)"
                    value={cardByEvent[evt.id] ?? ''}
                    onChange={(e) =>
                      setCardByEvent((prev) => ({ ...prev, [evt.id]: e.target.value }))
                    }
                    style={{ padding: 6, width: 200 }}
                  />
                  <button type="button" onClick={() => void handleBuy(evt.id)}>
                    Comprar ingresso
                  </button>
                </div>
              ) : !user ? (
                <p>
                  <Link to="/login">Entre</Link> ou <Link to="/register">crie uma conta</Link> para
                  comprar.
                </p>
              ) : null}

              {msg && (
                <p style={{ color: msg.type === 'error' ? 'crimson' : 'green', marginTop: 8 }}>
                  {msg.text}{' '}
                  {msg.type === 'ok' && <Link to="/my-tickets">Ver em Meus ingressos</Link>}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
