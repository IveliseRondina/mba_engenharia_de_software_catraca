import React, { useEffect, useState } from 'react';
import { apiFetch, formatCents, formatDateTime } from '../api';
import { useAuth } from '../context/AuthContext';

export interface MyTicket {
  ticketId: string;
  eventId: string;
  eventName: string;
  startsAt: string;
  location: string;
  priceCents: number;
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
  code: string;
  checkedIn: boolean;
}

const TICKET_STATUS_LABELS: Record<MyTicket['status'], string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado'
};

export function MyTicketsPage() {
  const { user, loading: authLoading } = useAuth();
  const [tickets, setTickets] = useState<MyTicket[]>([]);
  const [loading, setLoading] = useState(true);

  const loadTickets = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<MyTicket[]>('/api/me/tickets');
      if (res.ok && Array.isArray(res.data)) {
        setTickets(res.data);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'participant') {
      void loadTickets();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [user, authLoading]);

  if (authLoading || loading) return <p>Carregando ingressos...</p>;

  if (!user || user.role !== 'participant') {
    return (
      <section>
        <h2>Meus ingressos</h2>
        <p>Faça login como participante para ver seus ingressos.</p>
      </section>
    );
  }

  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>Meus ingressos</h2>
        <button type="button" onClick={() => void loadTickets()}>
          Atualizar
        </button>
      </div>

      {tickets.length === 0 ? (
        <p>Você ainda não comprou nenhum ingresso.</p>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {tickets.map((t) => (
            <article
              key={t.ticketId}
              style={{
                border: '1px solid #ddd',
                borderRadius: 8,
                padding: 16,
                background: '#fff'
              }}
            >
              <h3 style={{ marginTop: 0 }}>{t.eventName}</h3>
              <p>
                <strong>Status:</strong> {TICKET_STATUS_LABELS[t.status]}
              </p>
              <p>
                <strong>Código:</strong> <code>{t.code}</code>
              </p>
              <p>
                <strong>Data:</strong> {formatDateTime(t.startsAt)} | <strong>Local:</strong>{' '}
                {t.location} | <strong>Valor pago:</strong> {formatCents(t.priceCents)}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
