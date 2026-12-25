# Spec — F06: Cancelamento Irreversível de Evento e Reconciliação com Gateway

## Decisões Técnicas
- **Rota de Cancelamento (`POST /api/organizer/events/:eventId/cancel`)**:
  - Requer `requireOrganizer` e verificação de ownership (`event.organizer_id === request.user.id`, senão `403`).
  - Executa em transação PostgreSQL com lock pessimista na linha do evento (`SELECT ... FROM events WHERE id = $1 FOR UPDATE`):
    1. Se `event.status === 'draft'`, retorna `409 {"error":"cannot_cancel_draft"}` (R11 especifica cancelamento de evento publicado).
    2. Se `event.status === 'cancelled'`, é idempotente ou retorna `409 {"error":"already_cancelled"}` (vamos retornar `409 {"error":"already_cancelled"}` para reforçar irreversibilidade).
    3. Atualiza `events SET status = 'cancelled', updated_at = NOW() WHERE id = $1`.
    4. Atualiza em lote na mesma transação:
       - `UPDATE tickets SET status = 'refunded', updated_at = NOW() WHERE event_id = $1 AND status = 'confirmed'`
       - `UPDATE tickets SET status = 'cancelled', updated_at = NOW() WHERE event_id = $1 AND status = 'pending'`
    5. `COMMIT`.
  - Como a transição ocorre atomicamente dentro da transação do cancelamento, o SLA de "em até 10 segundos" (R11) é cumprido em milissegundos, sem depender de fila externa.
- **Proteção contra Resposta Tardia do Gateway (R11)**:
  - No callback do gateway (`gatewayService.ts`), a atualização executa em transação ou query condicional reforçada:
    ```sql
    UPDATE tickets t
    SET status = $2, updated_at = NOW()
    FROM events e
    WHERE t.id = $1
      AND t.event_id = e.id
      AND t.status = 'pending'
      AND e.status = 'published'
    ```
  - Assim, mesmo que uma compra com cartão lento (`0003` ou `0004`, 30–40s) esteja em voo no momento do cancelamento, quando o timer do gateway disparar depois, `t.status` já será `'cancelled'` e `e.status` já será `'cancelled'`, fazendo o `UPDATE` afetar 0 linhas — status final preservado!
- **Irreversibilidade e Bloqueios (R02, R05, R11)**:
  - `PATCH /api/organizer/events/:eventId` e `POST /api/organizer/events/:eventId/publish` rejeitam eventos `cancelled` com `409 {"error":"event_cancelled"}`.
  - `GET /api/events` e `GET /api/partner/events` filtram `status = 'published'`, removendo automaticamente o evento cancelado.
  - `POST /api/events/:eventId/purchases` e `POST /api/partner/events/:eventId/purchases` retornam `404 {"error":"event_not_available"}`.
  - `availableSeats` em evento cancelado é sempre `0`.
- **Interface (`/organizer/events/:eventId`)**:
  - Botão "Cancelar evento" (visível apenas quando `status === 'published'`, com confirmação explícita).
  - Quando `status === 'cancelled'`: oculta/desabilita o formulário de edição e o botão de publicar, exibe aviso claro `Evento cancelado` e atualiza o painel imediatamente (mostrando Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 0,00 e Estornados = N).
