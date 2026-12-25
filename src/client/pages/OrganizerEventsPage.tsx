import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, formatCents, formatDateTime } from '../api';

export interface OrganizerEvent {
  id: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  status: 'draft' | 'published' | 'cancelled';
  occupiedSeats: number;
  availableSeats: number;
}

const STATUS_LABELS: Record<OrganizerEvent['status'], string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  cancelled: 'Cancelado'
};

export function OrganizerEventsPage() {
  const [events, setEvents] = useState<OrganizerEvent[]>([]);
  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState('10');
  const [priceReais, setPriceReais] = useState('50.00');
  const [error, setError] = useState('');

  const loadEvents = async () => {
    const res = await apiFetch<OrganizerEvent[]>('/api/organizer/events');
    if (res.ok && Array.isArray(res.data)) {
      setEvents(res.data);
    }
  };

  useEffect(() => {
    void loadEvents();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsedPrice = Math.round(Number(priceReais.replace(',', '.')) * 100);
    const parsedCap = Number(capacity);
    const isoDate = startsAt ? new Date(startsAt).toISOString() : '';

    const res = await apiFetch<OrganizerEvent | { error: string }>('/api/organizer/events', {
      method: 'POST',
      body: JSON.stringify({
        name,
        startsAt: isoDate,
        location,
        capacity: parsedCap,
        priceCents: parsedPrice
      })
    });

    if (!res.ok) {
      const code = (res.data as { error?: string })?.error;
      if (code === 'starts_at_must_be_future') {
        setError('A data de início precisa estar no futuro.');
      } else {
        setError('Não foi possível criar o evento. Verifique os campos informados.');
      }
      return;
    }

    setName('');
    setStartsAt('');
    setLocation('');
    setCapacity('10');
    setPriceReais('50.00');
    await loadEvents();
  };

  return (
    <section>
      <h2>Área do Organizador — Meus Eventos</h2>

      <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 16, marginBottom: 24 }}>
        <h3 style={{ marginTop: 0 }}>Criar novo evento</h3>
        {error && <p style={{ color: 'crimson' }}>{error}</p>}
        <form onSubmit={handleCreate} style={{ display: 'grid', gap: 10, maxWidth: 480 }}>
          <label>
            Nome do evento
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
          <button type="submit">Criar rascunho</button>
        </form>
      </div>

      <h3>Eventos cadastrados</h3>
      {events.length === 0 ? (
        <p>Você ainda não criou nenhum evento.</p>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {events.map((evt) => (
            <article
              key={evt.id}
              style={{
                border: '1px solid #ddd',
                borderRadius: 8,
                padding: 16,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <div>
                <strong>{evt.name}</strong> — <span>{STATUS_LABELS[evt.status]}</span>
                <div>
                  {formatDateTime(evt.startsAt)} | {evt.location} | {formatCents(evt.priceCents)} |
                  Lotação: {evt.capacity} (Disponíveis: {evt.availableSeats})
                </div>
              </div>
              <Link to={`/organizer/events/${evt.id}`}>Gerenciar</Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
