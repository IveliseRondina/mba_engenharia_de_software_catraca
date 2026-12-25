# Spec — F04: API de Parceiros (`/api/partner/*`)

## Decisões Técnicas
- **Autenticação (`requirePartnerApiKey`)**:
  - Valida o cabeçalho `X-Api-Key` (case-insensitive via Fastify `request.headers['x-api-key']`) contra a variável de ambiente `PARTNER_API_KEY` (valor padrão local documentado no README: `catraca-partner-key-dev-2026`).
  - Se ausente ou diferente, responde imediatamente `401` com `{"error":"unauthorized"}`.
- **Rotas (contrato fixo do brief)**:
  1. `GET /api/partner/events`
     - Lista eventos com `status = 'published'` ordenados por `starts_at ASC`.
     - Resposta `200`: array de objetos:
       ```json
       {
         "id": "evt_...",
         "name": "Jazz no Porão",
         "startsAt": "2026-12-05T21:00:00.000Z",
         "priceCents": 10000,
         "availableSeats": 2
       }
       ```
     - `availableSeats` segue R05 (`capacity - count(pending + confirmed)`).
  2. `POST /api/partner/events/:eventId/purchases`
     - Ordem estrita de validação após `X-Api-Key`:
       1. Corpo inválido (`buyerEmail` ausente ou mal formado, ou `cardNumber` ausente ou não correspondente a `/^\d{16}$/`) -> `422` com `{"error":"invalid_request"}`.
       2. Evento inexistente, em `draft` ou `cancelled` -> `404` com `{"error":"event_not_available"}`.
       3. Falta de vaga disponível (`occupied >= capacity` sob lock `FOR UPDATE`) -> `409` com `{"error":"sold_out"}`.
     - Reutiliza `PurchaseService.purchaseTicket({ eventId, userId: null, buyerEmail, cardNumber })` da `F03`.
     - Resposta `202`:
       ```json
       { "ticketId": "tkt_...", "code": "K7Q2M9XA", "status": "pending" }
       ```
  3. `GET /api/partner/tickets/:ticketId`
     - Consulta qualquer ingresso em `tickets` (independente de ter sido comprado pela vitrine ou pela API de parceiros).
     - Se não existir -> `404` com `{"error":"ticket_not_found"}`.
     - Resposta `200`:
       ```json
       {
         "ticketId": "tkt_...",
         "code": "K7Q2M9XA",
         "eventId": "evt_...",
         "status": "confirmed",
         "checkedIn": false
       }
       ```
- **Isolamento de conta**: Compras pela API gravam `user_id = NULL`, não aparecem em "Meus ingressos" de nenhum participante, mas participam integralmente de lotação, painel, check-in e cancelamento.
