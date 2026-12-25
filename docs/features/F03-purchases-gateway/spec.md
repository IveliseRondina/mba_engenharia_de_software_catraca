# Spec — F03: Motor de Compras, Gateway Simulado, Concorrência e "Meus Ingressos"

## Decisões Técnicas
- **Persistência**: Tabela `tickets` (`003_tickets.sql`):
  - `id TEXT PRIMARY KEY` (ex: `tkt_<8-hex>`)
  - `event_id TEXT NOT NULL REFERENCES events(id)`
  - `user_id TEXT NULL REFERENCES users(id)` (preenchido em compras pela vitrine; `NULL` em compras pela API de parceiros)
  - `buyer_email TEXT NOT NULL`
  - `code TEXT NOT NULL UNIQUE` (8 caracteres alfanuméricos maiúsculos sem ambiguidade, ex: `K7Q2M9XA`)
  - `price_cents INTEGER NOT NULL CHECK (price_cents > 0)` (snapshot do preço vigente do evento no momento da compra — R03)
  - `status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded'))`
  - `checked_in BOOLEAN NOT NULL DEFAULT FALSE`
  - `checked_in_at TIMESTAMPTZ NULL`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - Índice em `(event_id, status)` para contagem rápida de vagas ocupadas e dashboard.
- **Garantia de Lotação sob Concorrência (R07)**:
  - Toda compra executa em transação PostgreSQL (`BEGIN`):
    1. `SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE` — adquire lock pessimista de linha no evento, serializando todas as compras simultâneas para o mesmo evento.
    2. Se não encontrado ou `status !== 'published'`, faz `ROLLBACK` e lança `event_not_available` (404).
    3. `SELECT COUNT(*)::int AS occupied FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`.
    4. Se `occupied >= event.capacity`, faz `ROLLBACK` e lança `sold_out` (409).
    5. Gera `ticketId` e `code` único, insere o ticket com `status = 'pending'` e `price_cents = event.price_cents`.
    6. `COMMIT`.
  - Somente **após o `COMMIT`** dispara o processamento assíncrono do gateway simulado (resposta HTTP `202` imediata sem aguardar o gateway — R06).
- **Gateway de Pagamento Simulado (`src/server/services/gatewayService.ts`)**:
  - Validação prévia obrigatória: `cardNumber` deve casar `/^\d{16}$/` (senão rejeita `422 invalid_request` antes de criar ticket).
  - Regras por final (últimos 4 dígitos):
    - `0001`: `approved`, atraso aleatório entre `2000` e `5000` ms (padrão).
    - `0002`: `declined`, atraso entre `2000` e `5000` ms.
    - `0003`: `approved`, atraso entre `30000` e `40000` ms.
    - `0004`: `declined`, atraso entre `30000` e `40000` ms.
    - Qualquer outro: `declined`, atraso entre `2000` e `5000` ms.
  - Configurabilidade para testes: variável de ambiente `GATEWAY_DELAY_SCALE` (default `1`; em testes unitários/rápidos pode ser `0.02`, mas no Docker Compose / modo padrão é `1`, respeitando integralmente os intervalos do brief).
  - Ao completar o timer, atualiza o ticket de forma condicional:
    `UPDATE tickets SET status = $2, updated_at = NOW() WHERE id = $1 AND status = 'pending'`
    (garantindo atomicamente que se o ingresso já saiu de `pending` — ex: cancelado pela F06 — a resposta tardia do gateway nunca sobrescreve o status!).
- **Rotas de API (Vitrine / Participante)**:
  - `POST /api/events/:eventId/purchases`: requer `participant`, body `{ cardNumber }`, usa `PurchaseService.purchaseTicket({ eventId, userId: req.user.id, buyerEmail: req.user.email, cardNumber })`, retorna `202 { ticketId, code, status: 'pending' }`.
  - `GET /api/me/tickets`: requer `participant`, lista ingressos do participante logado com `ticketId`, `eventId`, `eventName`, `startsAt`, `location`, `priceCents`, `status`, `code`, `checkedIn`.
- **Interface**:
  - Na Vitrine (`/`): cada evento publicado mostra vagas disponíveis; se `availableSeats === 0`, exibe `Ingressos esgotados` (sem botão de compra ou ao tentar comprar); se autenticado como participante, permite informar cartão de 16 dígitos e comprar, redirecionando ou mostrando link para `/my-tickets`.
  - Página "Meus ingressos" (`/my-tickets`): exibe tabela/cards com nome do evento, status traduzido (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e código único (R09).
