import type { Pool } from 'pg';

const CARD_RE = /^\d{16}$/;

export interface GatewayDecision {
  outcome: 'confirmed' | 'declined';
  minMs: number;
  maxMs: number;
}

export function isValidCardNumber(value: unknown): value is string {
  return typeof value === 'string' && CARD_RE.test(value);
}

export function evaluateCard(cardNumber: string): GatewayDecision {
  const last4 = cardNumber.slice(-4);
  switch (last4) {
    case '0001':
      return { outcome: 'confirmed', minMs: 2000, maxMs: 5000 };
    case '0002':
      return { outcome: 'declined', minMs: 2000, maxMs: 5000 };
    case '0003':
      return { outcome: 'confirmed', minMs: 30000, maxMs: 40000 };
    case '0004':
      return { outcome: 'declined', minMs: 30000, maxMs: 40000 };
    default:
      return { outcome: 'declined', minMs: 2000, maxMs: 5000 };
  }
}

const activeTimers = new Set<NodeJS.Timeout>();

export function scheduleGatewayProcessing(
  db: Pool,
  ticketId: string,
  cardNumber: string,
  delayScale = 1
): void {
  const decision = evaluateCard(cardNumber);
  const baseDelay = decision.minMs + Math.random() * (decision.maxMs - decision.minMs);
  const delayMs = Math.max(10, Math.round(baseDelay * delayScale));

  const timer = setTimeout(() => {
    activeTimers.delete(timer);
    void db
      .query(
        `UPDATE tickets t
         SET status = $2, updated_at = NOW()
         FROM events e
         WHERE t.id = $1
           AND t.event_id = e.id
           AND t.status = 'pending'
           AND e.status = 'published'`,
        [ticketId, decision.outcome]
      )
      .catch((err) => {
        console.error('[catraca] Gateway callback error:', err);
      });
  }, delayMs);

  timer.unref();
  activeTimers.add(timer);
}

export function clearPendingGatewayTimers(): void {
  for (const timer of activeTimers) {
    clearTimeout(timer);
  }
  activeTimers.clear();
}
