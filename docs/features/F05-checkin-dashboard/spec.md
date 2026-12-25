# Spec — F05: Check-in e Painel do Organizador

## Decisões Técnicas
- **Autorização (R13)**:
  - Ambas as rotas abaixo exigem `requireOrganizer` e verificação de que `event.organizer_id === request.user.id`; caso contrário `403 {"error":"forbidden"}` (ou `404` se evento inexistente).
- **Rota de Check-in (`POST /api/organizer/events/:eventId/check-in`)**:
  - Body: `{ "code": "K7Q2M9XA" }` (normalizado com `.trim().toUpperCase()`).
  - Executada em transação com `SELECT ... FROM tickets WHERE code = $1 AND event_id = $2 FOR UPDATE` após carregar o evento, avaliando **estritamente na ordem de R10**:
    1. Se o ticket não existe ou pertence a outro evento -> `200` (ou payload padronizado com `ok: false`) `{ "ok": false, "message": "Ingresso inválido para este evento" }`.
    2. Se `event.status === 'cancelled'` -> `{ "ok": false, "message": "Evento cancelado" }`.
    3. Se `ticket.status !== 'confirmed'` -> `{ "ok": false, "message": "Ingresso não confirmado" }`.
    4. Se `ticket.checked_in === true` -> `{ "ok": false, "message": "Ingresso já utilizado" }`.
    5. Caso contrário -> `UPDATE tickets SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW() WHERE id = $1` e retorna `{ "ok": true, "message": "Entrada liberada" }`.
- **Rota de Painel (`GET /api/organizer/events/:eventId/dashboard`)**:
  - Agrega **todos** os ingressos de `tickets` do evento (vitrine + API de parceiros — R12):
    - `confirmed`: `COUNT(*) FILTER (WHERE status = 'confirmed')` (inclui `checked_in = true`)
    - `pending`: `COUNT(*) FILTER (WHERE status = 'pending')`
    - `checkedIn`: `COUNT(*) FILTER (WHERE status = 'confirmed' AND checked_in = TRUE)`
    - `availableSeats`: `0` se `event.status === 'cancelled'`, senão `Math.max(0, event.capacity - (confirmed + pending))` (R05)
    - `revenueCents`: `COALESCE(SUM(price_cents) FILTER (WHERE status = 'confirmed'), 0)` (soma do preço vigente pago em cada compra confirmada — R03, R12; nunca inclui `refunded`, `cancelled`, `declined` ou `pending`)
    - `refunded`: `COUNT(*) FILTER (WHERE status = 'refunded')`
- **Interface (Página de Gestão `/organizer/events/:eventId` — R04)**:
  - Seção **Painel do Evento** exibindo os 6 indicadores claramente rotulados: `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` (formatada em `R$ X,XX`) e `Estornados`.
  - Seção **Check-in** com input de código + botão "Validar" que exibe a mensagem exata retornada pela API e recarrega o painel após `Entrada liberada`.
  - Quando o evento está `cancelled`, pode exibir `Evento cancelado` no lugar do formulário ou continuar permitindo o envio retornando `Evento cancelado` (vamos manter o formulário disponível **e** exibir um banner `Evento cancelado` — ou melhor: seguir exatamente R10, exibindo a mensagem `Evento cancelado` claramente no bloco de check-in e também retornando `Evento cancelado` na API quando o código pertencer ao evento!).
