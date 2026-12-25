# Relatório de Avaliação — F04: API de Parceiros (`/api/partner/*`)

- **Feature**: `F04` — API de Parceiros (`/api/partner/*`)
- **Data da Avaliação**: `2026-12-25T20:18:05Z`
- **Commit Avaliado**: `737ead3a133a2a1e7ed607618bc9829a941e90cf`
- **Ferramenta / Modelo**: Antigravity / Gemini
- **Ambiente**: Docker local (`http://localhost:3000`, modo padrão `GATEWAY_DELAY_SCALE=1`, chave `catraca-partner-key-dev-2026`)
- **Veredito Final**: **APPROVED**

## Tabela de Veredito (Contrato -> PRD)

| Item do Contrato | Critérios PRD | Regras | Resultado | Resumo da Evidência |
|---|---|---|---|---|
| `C-F04-01` | `AC-F04-01` | - | **PASS** | Todas as 3 rotas retornaram `401 {"error":"unauthorized"}` tanto sem cabeçalho `X-Api-Key` quanto com chave inválida (`wrong-key-123`). |
| `C-F04-02` | `AC-F04-02`, `XF-04` | R02, R05 | **PASS** | Evento em `draft` (`evt_40651e1ff77a`) ficou oculto em `GET /api/partner/events` e recusou compra com `404 {"error":"event_not_available"}`; após publicação, apareceu com os campos exatos `{ id, name, startsAt, priceCents, availableSeats }`. |
| `C-F04-03` | `AC-F04-03` | R06, R07, R08 | **PASS** | Cartão `"123"` e e-mail inválido em evento inexistente retornaram `422 {"error":"invalid_request"}`; payload válido em evento inexistente retornou `404 {"error":"event_not_available"}`; `GET` em ingresso inexistente retornou `404 {"error":"ticket_not_found"}`; `GET` em ingresso comprado pela vitrine (`tkt_dc5f86e5db8f`) retornou `200` com `{ ticketId, code, eventId, status, checkedIn }`. |
| `C-F04-04` | `AC-F04-03`, `XF-05` | R06, R07, R08 | **PASS** | Rajada de 30 compras simultâneas em evento lotação 5 (`evt_b55f88e4314e`) resultou em exatamente `5x 202` (`pending` -> `confirmed`) e `25x 409 {"error":"sold_out"}` com `availableSeats: 0`. Compra com cartão `4000000000000002` em `evt_60a54a646df7` reduziu `availableSeats` de `2` para `1` em `pending` e liberou para `2` após transição para `declined`. |

---

## Evidências Detalhadas

### 1. `C-F04-01` — Autenticação `X-Api-Key` nas 3 rotas

Verificação via `curl` contra `http://localhost:3000` sem `X-Api-Key` e com `X-Api-Key: wrong-key-123`:

```text
=== C-F04-01: Missing X-Api-Key ===
GET /api/partner/events -> {"error":"unauthorized"} [HTTP 401]
POST /api/partner/events/evt_any/purchases -> {"error":"unauthorized"} [HTTP 401]
GET /api/partner/tickets/tkt_any -> {"error":"unauthorized"} [HTTP 401]
=== C-F04-01: Wrong X-Api-Key ===
GET /api/partner/events -> {"error":"unauthorized"} [HTTP 401]
POST /api/partner/events/evt_any/purchases -> {"error":"unauthorized"} [HTTP 401]
GET /api/partner/tickets/tkt_any -> {"error":"unauthorized"} [HTTP 401]
```

**Resultado**: **PASS**.

---

### 2. `C-F04-02` — Listagem de eventos e bloqueio de rascunho (R02, R05 / XF-04)

Evento rascunho criado como `Organizador A` (`org-a@catraca.local`) e testado antes e depois da publicação:

```text
=== C-F04-02: Create draft event ===
Created: {"id":"evt_40651e1ff77a","organizerId":"usr_org_a","name":"QA-F04-DraftPub-1798229787","startsAt":"2027-07-01T21:00:00.000Z","location":"Bar QA F04","capacity":8,"priceCents":12500,"status":"draft","occupiedSeats":0,"availableSeats":8}

=== C-F04-02: GET /api/partner/events while draft ===
Draft found in partner list? false | Total events listed: 3

=== C-F04-02: POST /api/partner/events/:id/purchases while draft ===
{"error":"event_not_available"} [HTTP 404]

=== C-F04-02: Publish event ===
{"id":"evt_40651e1ff77a","organizerId":"usr_org_a","name":"QA-F04-DraftPub-1798229787","startsAt":"2027-07-01T21:00:00.000Z","location":"Bar QA F04","capacity":8,"priceCents":12500,"status":"published","occupiedSeats":0,"availableSeats":8} [HTTP 200]

=== C-F04-02: GET /api/partner/events after publish ===
HTTP 200
Published event object: {"id":"evt_40651e1ff77a","name":"QA-F04-DraftPub-1798229787","startsAt":"2027-07-01T21:00:00.000Z","priceCents":12500,"availableSeats":8}
Exact keys: availableSeats,id,name,priceCents,startsAt
```

**Resultado**: **PASS**.

---

### 3. `C-F04-03` — Ordem de validação na compra e consulta de ingresso

Validação de ordem estrita (`422` antes de `404`), consulta de ingresso inexistente (`404`) e consulta de ingresso comprado via vitrine (`200` com `checkedIn`):

```text
=== C-F04-03: POST invalid card (123) on nonexistent event ===
{"error":"invalid_request"} [HTTP 422]

=== C-F04-03: POST invalid email on nonexistent event ===
{"error":"invalid_request"} [HTTP 422]

=== C-F04-03: POST valid payload on nonexistent event ===
{"error":"event_not_available"} [HTTP 404]

=== C-F04-03: GET nonexistent ticketId ===
{"error":"ticket_not_found"} [HTTP 404]

=== C-F04-03: Buy ticket via vitrine as Participante ===
{"user":{"id":"usr_part_seed","name":"Participante Seed","email":"participante@catraca.local","role":"participant"}} [HTTP 200]
Vitrine purchase response: {"ticketId":"tkt_dc5f86e5db8f","code":"NKUREQZU","status":"pending"}

=== C-F04-03: GET /api/partner/tickets/:id (immediately after vitrine buy) ===
{"ticketId":"tkt_dc5f86e5db8f","code":"NKUREQZU","eventId":"evt_40651e1ff77a","status":"pending","checkedIn":false} [HTTP 200]

=== Waiting 6s for gateway confirmation (0001) ===
=== C-F04-03: GET /api/partner/tickets/:id (after 6s) ===
{"ticketId":"tkt_dc5f86e5db8f","code":"NKUREQZU","eventId":"evt_40651e1ff77a","status":"confirmed","checkedIn":false} [HTTP 200]
Exact keys: checkedIn,code,eventId,status,ticketId
```

**Resultado**: **PASS**.

---

### 4. `C-F04-04` — Concorrência e ciclo assíncrono do gateway via API (R06, R07, R08 / XF-05)

#### Parte 1: 30 compras simultâneas (`seq 30 | xargs -P 30 ...`) em evento lotação 5 (`evt_b55f88e4314e`)

```text
Published concurrency event: evt_b55f88e4314e (capacity=5)
Status code summary:
      5 202
     25 409
Sample 202 responses:
202|{"ticketId":"tkt_36917b019a7b","code":"PZWPKXQQ","status":"pending"}
202|{"ticketId":"tkt_7062d36402f5","code":"A9LA4PUX","status":"pending"}
202|{"ticketId":"tkt_0d00fb7f2fff","code":"YNDA3NZC","status":"pending"}
202|{"ticketId":"tkt_92943382ff86","code":"AYV5GXCC","status":"pending"}
202|{"ticketId":"tkt_8da8c3db9284","code":"V9MDJMYF","status":"pending"}
Distinct 409 bodies:
     25 {"error":"sold_out"}
availableSeats immediately after burst: 0
Waiting 6s for gateway confirmations (0001)...
Checking all 5 accepted tickets via GET /api/partner/tickets/:id:
{"ticketId":"tkt_36917b019a7b","code":"PZWPKXQQ","eventId":"evt_b55f88e4314e","status":"confirmed","checkedIn":false} [HTTP 200]
{"ticketId":"tkt_7062d36402f5","code":"A9LA4PUX","eventId":"evt_b55f88e4314e","status":"confirmed","checkedIn":false} [HTTP 200]
{"ticketId":"tkt_0d00fb7f2fff","code":"YNDA3NZC","eventId":"evt_b55f88e4314e","status":"confirmed","checkedIn":false} [HTTP 200]
{"ticketId":"tkt_92943382ff86","code":"AYV5GXCC","eventId":"evt_b55f88e4314e","status":"confirmed","checkedIn":false} [HTTP 200]
{"ticketId":"tkt_8da8c3db9284","code":"V9MDJMYF","eventId":"evt_b55f88e4314e","status":"confirmed","checkedIn":false} [HTTP 200]
```

#### Parte 2: Cartão recusado (`4000000000000002`) — reserva durante `pending` e liberação em `declined`

```text
Published decline event: evt_60a54a646df7 (capacity=2)
availableSeats before purchase: 2
Purchase with 0002 -> {"ticketId":"tkt_1c569fc8689d","code":"QZ59DA42","status":"pending"} [HTTP 202]
availableSeats during pending: 1
Ticket status during pending: {"ticketId":"tkt_1c569fc8689d","code":"QZ59DA42","eventId":"evt_60a54a646df7","status":"pending","checkedIn":false} [HTTP 200]
Waiting 6s for gateway decline (0002)...
Ticket status after 6s: {"ticketId":"tkt_1c569fc8689d","code":"QZ59DA42","eventId":"evt_60a54a646df7","status":"declined","checkedIn":false} [HTTP 200]
availableSeats after declined: 2
```

**Resultado**: **PASS**.

---

### 5. Gates Automatizados (`./scripts/gates.sh`)

```text
> catraca@1.0.0 typecheck
> tsc --noEmit

> catraca@1.0.0 test
> vitest run

 ✓ tests/f05-checkin-dashboard.test.ts (3 tests) 2453ms
 ✓ tests/f04-partner-api.test.ts (5 tests) 2422ms
 ✓ tests/f03-purchases.test.ts (4 tests) 2338ms
 ✓ tests/f06-cancellation.test.ts (4 tests) 1952ms
 ✓ tests/f01-auth.test.ts (3 tests) 1664ms
 ✓ tests/f02-events.test.ts (3 tests) 852ms
 ✓ tests/health.test.ts (1 test) 228ms

 Test Files  7 passed (7)
      Tests  23 passed (23)
[catraca] All gates passed!
```

---

## Veredito Final

**APPROVED** — Todos os 4 itens do contrato de `F04` (`C-F04-01`, `C-F04-02`, `C-F04-03`, `C-F04-04`), os critérios de aceite do PRD (`AC-F04-01`, `AC-F04-02`, `AC-F04-03`), os critérios cross-feature (`XF-04`, `XF-05`) e os gates automatizados (`./scripts/gates.sh`) foram verificados com evidência real e aprovados sem ressalvas.
