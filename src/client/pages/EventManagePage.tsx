import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch, formatCents, formatDateTime } from '../api';
import type { OrganizerEvent } from './OrganizerEventsPage';
import { EventDashboard } from '../components/EventDashboard';
import { EventCheckIn } from '../components/EventCheckIn';

function toDateTimeLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventManagePage() {
  const { eventId } = useParams<{ eventId: string }>();
  const [event, setEvent] = useState<OrganizerEvent | null>(null);
  const [accessError, setAccessError] = useState('');
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState('');
  const [priceReais, setPriceReais] = useState('');
  const [feedback, setFeedback] = useState('');
  const [formError, setFormError] = useState('');
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);
  const [cancelling, setCancelling] = useState(false);

  const loadEvent = async () => {
    if (!eventId) return;
    setLoading(true);
    setAccessError('');
    try {
      const res = await apiFetch<OrganizerEvent | { error: string }>(
        `/api/organizer/events/${eventId}`
      );
      if (!res.ok) {
        setEvent(null);
        setAccessError(
          res.status === 403 || res.status === 401
            ? 'Você não tem permissão para acessar este evento.'
            : 'Evento não encontrado.'
        );
        return;
      }
      const data = res.data as OrganizerEvent;
      setEvent(data);
      setName(data.name);
      setStartsAt(toDateTimeLocal(data.startsAt));
      setLocation(data.location);
      setCapacity(String(data.capacity));
      setPriceReais((data.priceCents / 100).toFixed(2));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEvent();
  }, [eventId]);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventId) return;
    setFormError('');
    setFeedback('');
    const res = await apiFetch<OrganizerEvent | { error: string }>(
      `/api/organizer/events/${eventId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          startsAt: new Date(startsAt).toISOString(),
          location,
          capacity: Number(capacity),
          priceCents: Math.round(Number(priceReais.replace(',', '.')) * 100)
        })
      }
    );
    if (!res.ok) {
      const code = (res.data as { error?: string })?.error;
      if (code === 'capacity_below_occupied') {
        setFormError('A lotação não pode ficar menor que as vagas ocupadas.');
      } else if (code === 'starts_at_must_be_future') {
        setFormError('A data de início precisa estar no futuro.');
      } else if (code === 'event_cancelled') {
        setFormError('Eventos cancelados não podem ser editados.');
      } else {
        setFormError('Não foi possível atualizar o evento.');
      }
      return;
    }
    setFeedback('Evento atualizado com sucesso.');
    setDashboardRefreshKey((k) => k + 1);
    await loadEvent();
  };

  const handlePublish = async () => {
    if (!eventId) return;
    setFormError('');
    setFeedback('');
    const res = await apiFetch<OrganizerEvent | { error: string }>(
      `/api/organizer/events/${eventId}/publish`,
      { method: 'POST' }
    );
    if (!res.ok) {
      setFormError('Não foi possível publicar o evento.');
      return;
    }
    setFeedback('Evento publicado!');
    setDashboardRefreshKey((k) => k + 1);
    await loadEvent();
  };

  const handleCancel = async () => {
    if (!eventId || cancelling) return;
    setFormError('');
    setFeedback('');
    setCancelling(true);
    try {
      const res = await apiFetch<OrganizerEvent | { error: string }>(
        `/api/organizer/events/${eventId}/cancel`,
        { method: 'POST' }
      );
      if (!res.ok) {
        const code = (res.data as { error?: string })?.error;
        if (code === 'cannot_cancel_draft') {
          setFormError('Apenas eventos publicados podem ser cancelados.');
        } else if (code === 'already_cancelled') {
          setFormError('Este evento já foi cancelado.');
        } else {
          setFormError('Não foi possível cancelar o evento.');
        }
        return;
      }
      setFeedback('Evento cancelado com sucesso.');
      setDashboardRefreshKey((k) => k + 1);
      await loadEvent();
    } finally {
      setCancelling(false);
    }
  };

  if (loading) return <p>Carregando...</p>;
  if (accessError || !event) {
    return (
      <section>
        <h2>Acesso indisponível</h2>
        <p>{accessError || 'Evento não encontrado.'}</p>
        <Link to="/organizer">Voltar para meus eventos</Link>
      </section>
    );
  }

  return (
    <section>
      <p>
        <Link to="/organizer">← Voltar para meus eventos</Link>
      </p>
      <h2>{event.name}</h2>
      <p>
        <strong>ID:</strong> <code>{event.id}</code> | <strong>Status:</strong>{' '}
        <strong>
          {event.status === 'draft'
            ? 'Rascunho'
            : event.status === 'published'
              ? 'Publicado'
              : 'Cancelado'}
        </strong>
      </p>
      <p>
        {formatDateTime(event.startsAt)} | {event.location} | {formatCents(event.priceCents)} |
        Lotação: {event.capacity} | Vagas disponíveis: {event.availableSeats}
      </p>

      {event.status === 'draft' && (
        <div style={{ marginBottom: 20 }}>
          <button type="button" onClick={handlePublish}>
            Publicar evento
          </button>
        </div>
      )}

      {event.status === 'published' && (
        <div style={{ marginBottom: 20 }}>
          <button
            type="button"
            onClick={handleCancel}
            disabled={cancelling}
            style={{
              backgroundColor: 'crimson',
              color: '#fff',
              border: 'none',
              borderRadius: 4,
              padding: '8px 14px',
              cursor: cancelling ? 'not-allowed' : 'pointer'
            }}
          >
            {cancelling ? 'Cancelando...' : 'Cancelar evento'}
          </button>
        </div>
      )}

      <EventDashboard eventId={event.id} refreshKey={dashboardRefreshKey} />
      <EventCheckIn
        eventId={event.id}
        eventStatus={event.status}
        onCheckedIn={() => setDashboardRefreshKey((k) => k + 1)}
      />

      {event.status !== 'cancelled' ? (
        <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 16, marginBottom: 24 }}>
          <h3 style={{ marginTop: 0 }}>Editar evento</h3>
          {formError && <p style={{ color: 'crimson' }}>{formError}</p>}
          {feedback && <p style={{ color: 'green' }}>{feedback}</p>}
          <form onSubmit={handleUpdate} style={{ display: 'grid', gap: 10, maxWidth: 480 }}>
            <label>
              Nome
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{ display: 'block', width: '100%', padding: 6 }}
              />
            </label>
            <label>
              Data e hora de início
              <input
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                style={{ display: 'block', width: '100%', padding: 6 }}
              />
            </label>
            <label>
              Local
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                style={{ display: 'block', width: '100%', padding: 6 }}
              />
            </label>
            <label>
              Lotação
              <input
                type="number"
                min={1}
                step={1}
                required
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                style={{ display: 'block', width: '100%', padding: 6 }}
              />
            </label>
            <label>
              Preço (R$)
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={priceReais}
                onChange={(e) => setPriceReais(e.target.value)}
                style={{ display: 'block', width: '100%', padding: 6 }}
              />
            </label>
            <button type="submit">Salvar alterações</button>
          </form>
        </div>
      ) : (
        <div style={{ border: '1px solid crimson', borderRadius: 8, padding: 16, marginBottom: 24 }}>
          <strong>Evento cancelado</strong> — edição e republicação desabilitadas.
        </div>
      )}
    </section>
  );
}
