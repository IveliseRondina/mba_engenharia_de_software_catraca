# Relatório de Avaliação Independente — F06

- **Feature**: `F06` — Cancelamento Irreversível de Evento e Reconciliação com Gateway
- **Data da Avaliação (ISO-8601)**: `2026-12-25T20:20:20Z`
- **Commit Avaliado**: `737ead3a133a2a1e7ed607618bc9829a941e90cf`
- **Ferramenta / Modelo**: Antigravity / Gemini
- **Ambiente**: Docker local (`http://localhost:3000`, modo padrão `GATEWAY_DELAY_SCALE=1`)
- **Veredito Final**: **APPROVED**

---

## Tabela de Veredito por Item do Contrato

| Item do Contrato | Critérios PRD | Regras | Status | Resumo da Evidência |
|---|---|---|---|---|
| `C-F06-01` | `XF-09` | `R13` | **PASS** | `POST /api/organizer/events/evt_80d26b0f5433/cancel` retornou `403 {"error":"forbidden"}` para Organizador B e Participante, e `401 {"error":"unauthorized"}` para visitante; evento permaneceu `published`. |
| `C-F06-02` | `AC-F06-01`, `XF-10` | `R02`, `R05`, `R11` | **PASS** | Cancelamento como Organizador A retornou `200` (`status: "cancelled"`, `availableSeats: 0`); evento sumiu de `GET /api/events` e `GET /api/partner/events`; compras (parceiro e vitrine) retornaram `404 {"error":"event_not_available"}`; `PATCH` e `POST .../publish` retornaram `409 {"error":"event_cancelled"}`; 2º cancelamento retornou `409 {"error":"already_cancelled"}`; UI `/organizer/events/:eventId` oculta formulário de edição/republicação e exibe `Evento cancelado`. |
| `C-F06-03` | `AC-F06-02`, `XF-11` | `R10`, `R11`, `R12` | **PASS** | Com T5 (`0003`, lento) `pending` e T6 (`0001`, rápido) `confirmed`, cancelamento transicionou T6 para `refunded` e T5 para `cancelled` em `0s` (`<= 10s`); após `46s` (resposta tardia do gateway de T5), T5 permaneceu `cancelled` e T6 `refunded`; painel exibiu `confirmed: 0, pending: 0, checkedIn: 0, availableSeats: 0, revenueCents: 0, refunded: 1`; check-in de C6 retornou `{"ok":false,"message":"Evento cancelado"}`. |

---

## Evidências Detalhadas

### Preparação do Evento de Teste (`E3`)
- Login realizado como `org-a@catraca.local` (`usr_org_a`), `org-b@catraca.local` (`usr_org_b`) e `participante@catraca.local` (`usr_part_seed`).
- Evento criado e publicado como Organizador A:
  - `POST /api/organizer/events` -> `id: "evt_80d26b0f5433"`, `name: "F06-Eval-Event-1798229813"`, `capacity: 10`, `priceCents: 5000`, `status: "draft"`.
  - `POST /api/organizer/events/evt_80d26b0f5433/publish` -> `status: "published"`, `availableSeats: 10`.

---

### `C-F06-01` — Autorização para cancelamento (`XF-09` / `R13`) — **PASS**

Comandos executados contra `http://localhost:3000`:
```text
POST /api/organizer/events/evt_80d26b0f5433/cancel (Organizador B):
  HTTP 403 -> {"error":"forbidden"}

POST /api/organizer/events/evt_80d26b0f5433/cancel (Participante):
  HTTP 403 -> {"error":"forbidden"}

POST /api/organizer/events/evt_80d26b0f5433/cancel (Visitante sem sessão):
  HTTP 401 -> {"error":"unauthorized"}

GET /api/organizer/events/evt_80d26b0f5433 (Organizador A):
  HTTP 200 -> {"id":"evt_80d26b0f5433","organizerId":"usr_org_a","name":"F06-Eval-Event-1798229813","startsAt":"2027-06-15T20:00:00.000Z","location":"Auditorio F06","capacity":10,"priceCents":5000,"status":"published","occupiedSeats":0,"availableSeats":10}
```

Resultado: Todas as tentativas não autorizadas foram bloqueadas com os status exatos (`403`/`401`) e o evento manteve `status: "published"`.

---

### `C-F06-02` — Cancelamento irreversível, remoção da vitrine/API e bloqueios (`AC-F06-01`, `XF-10` / `R02`, `R05`, `R11`) — **PASS**

Execução do cancelamento pelo dono (`Organizador A`) e verificações subsequentes:
```text
POST /api/organizer/events/evt_80d26b0f5433/cancel (Organizador A):
  HTTP 200 -> {"id":"evt_80d26b0f5433","organizerId":"usr_org_a","name":"F06-Eval-Event-1798229813","startsAt":"2027-06-15T20:00:00.000Z","location":"Auditorio F06","capacity":10,"priceCents":5000,"status":"cancelled","occupiedSeats":0,"availableSeats":0,"refundedCount":1,"cancelledCount":1}

GET /api/events:
  E3 presente? False

GET /api/partner/events (X-API-Key: catraca-partner-key-dev-2026):
  E3 presente? False

POST /api/partner/events/evt_80d26b0f5433/purchases:
  HTTP 404 -> {"error":"event_not_available"}

POST /api/events/evt_80d26b0f5433/purchases (Participante):
  HTTP 404 -> {"error":"event_not_available"}

PATCH /api/organizer/events/evt_80d26b0f5433 (Organizador A):
  HTTP 409 -> {"error":"event_cancelled"}

POST /api/organizer/events/evt_80d26b0f5433/publish (Organizador A):
  HTTP 409 -> {"error":"event_cancelled"}

POST /api/organizer/events/evt_80d26b0f5433/cancel (2ª tentativa, Organizador A):
  HTTP 409 -> {"error":"already_cancelled"}

GET /api/organizer/events/evt_80d26b0f5433 (Organizador A):
  HTTP 200 -> {"id":"evt_80d26b0f5433",...,"status":"cancelled","occupiedSeats":0,"availableSeats":0}

GET /organizer/events/evt_80d26b0f5433 (SPA):
  HTTP 200
```

Verificação de UI (`src/client/pages/EventManagePage.tsx`):
- Quando `event.status === 'cancelled'`, o botão "Publicar evento" (restrito a `draft`) e o botão "Cancelar evento" (restrito a `published`) não são renderizados; o formulário de edição é ocultado (`event.status !== 'cancelled'`) e substituído pelo aviso `Evento cancelado — edição e republicação desabilitadas.`; `availableSeats` é exibido como `0`.

---

### `C-F06-03` — Transição de ingressos e proteção contra resposta tardia do gateway (`AC-F06-02`, `XF-11` / `R10`, `R11`, `R12`) — **PASS**

Fluxo executado em tempo real com gateway padrão (`GATEWAY_DELAY_SCALE=1`):
1. **Compras antes do cancelamento**:
   - `t=0s`: `POST /api/partner/events/evt_80d26b0f5433/purchases` com cartão lento `4000000000000003` (30–40s):
     `HTTP 202 -> {"ticketId":"tkt_a9abfbfb1c3b","code":"EUDU22HW","status":"pending"}` (`T5`)
   - `t=0s`: `POST /api/partner/events/evt_80d26b0f5433/purchases` com cartão rápido `4000000000000001` (2–5s):
     `HTTP 202 -> {"ticketId":"tkt_806dd23e7c2b","code":"XTS4J25Z","status":"pending"}` (`T6`, código `C6=XTS4J25Z`)
2. **Estado antes do cancelamento (`t=7s`)**:
   - `GET /api/partner/tickets/tkt_806dd23e7c2b` (`T6`): `{"ticketId":"tkt_806dd23e7c2b","code":"XTS4J25Z","eventId":"evt_80d26b0f5433","status":"confirmed","checkedIn":false}`
   - `GET /api/partner/tickets/tkt_a9abfbfb1c3b` (`T5`): `{"ticketId":"tkt_a9abfbfb1c3b","code":"EUDU22HW","eventId":"evt_80d26b0f5433","status":"pending","checkedIn":false}`
3. **Cancelamento de E3 e verificação imediata (`dt=0s`, dentro do SLA `<= 10s`)**:
   - `GET /api/partner/tickets/tkt_806dd23e7c2b` (`T6`): `{"ticketId":"tkt_806dd23e7c2b","code":"XTS4J25Z","eventId":"evt_80d26b0f5433","status":"refunded","checkedIn":false}`
   - `GET /api/partner/tickets/tkt_a9abfbfb1c3b` (`T5`): `{"ticketId":"tkt_a9abfbfb1c3b","code":"EUDU22HW","eventId":"evt_80d26b0f5433","status":"cancelled","checkedIn":false}`
4. **Painel e Check-in de `C6` (`XTS4J25Z`)**:
   - `GET /api/organizer/events/evt_80d26b0f5433/dashboard`:
     `HTTP 200 -> {"confirmed":0,"pending":0,"checkedIn":0,"availableSeats":0,"revenueCents":0,"refunded":1}`
   - `POST /api/organizer/events/evt_80d26b0f5433/check-in` (`{"code":"XTS4J25Z"}`):
     `HTTP 200 -> {"ok":false,"message":"Evento cancelado"}`
5. **Verificação após resposta tardia do gateway de `T5` (`t=46s` desde a compra de `T5`, após janela de 30–40s)**:
   - `GET /api/partner/tickets/tkt_a9abfbfb1c3b` (`T5`): `{"ticketId":"tkt_a9abfbfb1c3b","code":"EUDU22HW","eventId":"evt_80d26b0f5433","status":"cancelled","checkedIn":false}` (inalterado!)
   - `GET /api/partner/tickets/tkt_806dd23e7c2b` (`T6`): `{"ticketId":"tkt_806dd23e7c2b","code":"XTS4J25Z","eventId":"evt_80d26b0f5433","status":"refunded","checkedIn":false}`
   - `GET /api/organizer/events/evt_80d26b0f5433/dashboard`:
     `{"confirmed":0,"pending":0,"checkedIn":0,"availableSeats":0,"revenueCents":0,"refunded":1}`

---

### Gates Automatizados (`./scripts/gates.sh`)

```text
> npm run typecheck -> tsc --noEmit (0 errors)
> npm run test -> vitest run
  Test Files  7 passed (7)
       Tests  23 passed (23)
  (incluindo tests/f06-cancellation.test.ts: 4 passed)
[catraca] All gates passed!
```

---

## Veredito Final

**APPROVED** — Todos os itens do contrato (`C-F06-01`, `C-F06-02`, `C-F06-03`) e seus respectivos critérios de PRD (`AC-F06-01`, `AC-F06-02`, `XF-09`, `XF-10`, `XF-11`) foram verificados com sucesso em ambiente real e via gates automatizados.
