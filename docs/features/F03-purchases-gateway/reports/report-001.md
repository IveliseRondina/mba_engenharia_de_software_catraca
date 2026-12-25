# Relatório de Avaliação Independente — F03: Motor de Compras, Gateway Simulado, Concorrência e "Meus Ingressos"

- **Feature**: `F03` — Motor de Compras, Gateway Simulado, Concorrência e "Meus Ingressos"
- **Data da Avaliação**: `2026-12-25T20:00:26Z`
- **Commit Avaliado**: `cff9063523c0aa2b19be4eaeec557856792a3cd1`
- **Ferramenta / Modelo**: Antigravity / Gemini
- **Contrato de Referência**: `docs/features/F03-purchases-gateway/contract.md`
- **Veredito Final**: **APPROVED**

---

## Tabela de Veredito por Item do Contrato

| Item do Contrato | Critério PRD | Regras | Status | Resumo |
|---|---|---|---|---|
| `C-F03-01` | `AC-F03-01`, `XF-02` | R06, R08, R09 | **PASS** | Participante novo comprou evento publicado com cartão `4000000000000001` recebendo `202` imediato (`16ms`) em `pending` com código único de 8 caracteres (`VUX4T7NN`). `GET /api/me/tickets` exibiu `pending` imediatamente e `confirmed` após 6s (`GATEWAY_DELAY_SCALE=1`). Rota `/my-tickets` retornou `200` e traduz status (`pendente`/`confirmado`) exibindo evento, status e código. |
| `C-F03-02` | `AC-F03-01`, `AC-F03-02` | R05, R06, R08 | **PASS** | Compra com cartão `4000000000000002` retornou `202 pending` e decrementou `availableSeats` imediatamente de `9` para `8` (`occupiedSeats: 2`). Após 6s, o ingresso transicionou para `declined` em `GET /api/me/tickets` e `availableSeats` retornou para `9` (`occupiedSeats: 1`). |
| `C-F03-03` | `AC-F03-02`, `XF-03` | R02, R03, R05, R07 | **PASS** | Evento em rascunho recusou compra com `404 event_not_available`. Em evento publicado com `capacity: 5`, rajada de 30 compras simultâneas (`seq 30 \| xargs -P 30`) resultou em exatamente **5x `202`** e **25x `409 sold_out`**, deixando `availableSeats: 0`. Vitrine (`HomePage.tsx`) exibe `Ingressos esgotados` quando `availableSeats === 0` ou `409 sold_out`. Tentativa do organizador de reduzir lotação para `4` via `PATCH` foi rejeitada com `422 capacity_below_occupied`. |
| `C-F03-04` | `AC-F03-03`, `XF-03` | R03, R06 | **PASS** | Cartão inválido `"123"` foi rejeitado com `422 invalid_request` sem criar ingresso (`GET /api/me/tickets` permaneceu `[]`). Compra #1 a R$ 100 (`10000`), seguida de edição do evento para R$ 150 (`15000`) e Compra #2 preservou `priceCents: 10000` no primeiro ingresso e gravou `priceCents: 15000` no segundo. |

---

## Evidências de Verificação

### Pré-requisitos e Ambiente (`GATEWAY_DELAY_SCALE=1`)
Ambiente iniciado via `./scripts/up.sh` (`catraca-db-1` e `catraca-app-1` em estado `Healthy`):

```text
COMMIT=cff9063523c0aa2b19be4eaeec557856792a3cd1
DATE_UTC=2026-12-25T20:00:26Z
GATEWAY_DELAY_SCALE=1
```

```http
GET http://localhost:3000/health
HTTP_STATUS:200
{"status":"ok"}
```

Eventos de teste criados como Organizador A (`org-a@catraca.local`):
- Rascunho (`evt_06480c59df86`): `Evento Draft QA F03`, `status: "draft"`, `capacity: 10`, `priceCents: 10000`.
- Publicado (`evt_ecf0f9aa379a`): `Show QA F03 Main`, `status: "published"`, `capacity: 10`, `priceCents: 10000`, `availableSeats: 10`.

---

### `C-F03-01` — Compra na vitrine, gateway `0001` e "Meus ingressos" (`AC-F03-01`, `XF-02`, R06, R08, R09)

1. **Cadastro de novo participante (`POST /api/auth/register`)**:
   ```http
   HTTP_STATUS:201
   {"user":{"id":"usr_e238bbf16a45","name":"Participante QA F03","email":"qa-f03-1798228826@catraca.local","role":"participant"}}
   ```
2. **Compra em evento publicado com cartão `4000000000000001` (`POST /api/events/evt_ecf0f9aa379a/purchases`)**:
   - Tempo de resposta imediato: `16 ms` (sem aguardar o gateway).
   ```http
   HTTP_STATUS:202
   {"ticketId":"tkt_fa373d5e966c","code":"VUX4T7NN","status":"pending"}
   ```
3. **Consulta imediata em `GET /api/me/tickets`**:
   ```http
   HTTP_STATUS:200
   [{"ticketId":"tkt_fa373d5e966c","eventId":"evt_ecf0f9aa379a","eventName":"Show QA F03 Main","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Central","priceCents":10000,"status":"pending","code":"VUX4T7NN","checkedIn":false}]
   ```
4. **Consulta em `GET /api/me/tickets` após 6 segundos (`sleep 6`)**:
   ```http
   HTTP_STATUS:200
   [{"ticketId":"tkt_fa373d5e966c","eventId":"evt_ecf0f9aa379a","eventName":"Show QA F03 Main","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Central","priceCents":10000,"status":"confirmed","code":"VUX4T7NN","checkedIn":false}]
   ```
5. **Interface "Meus ingressos" (`GET /my-tickets`)**:
   - Retornou `HTTP_STATUS:200`.
   - Em `src/client/pages/MyTicketsPage.tsx`, `TICKET_STATUS_LABELS` traduz `pending -> pendente`, `confirmed -> confirmado`, `declined -> recusado`, `cancelled -> cancelado`, `refunded -> estornado`, exibindo nome do evento, status e código único.

---

### `C-F03-02` — Vaga ocupada enquanto `pending` e liberada após `declined` (`AC-F03-01`, `AC-F03-02`, R05, R06, R08)

1. **`GET /api/events/evt_ecf0f9aa379a` antes da compra com `0002`**:
   ```http
   HTTP_STATUS:200
   {"id":"evt_ecf0f9aa379a","organizerId":"usr_org_a","name":"Show QA F03 Main","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Central","capacity":10,"priceCents":10000,"status":"published","occupiedSeats":1,"availableSeats":9}
   ```
2. **Compra com cartão `4000000000000002` (`POST /api/events/evt_ecf0f9aa379a/purchases`)**:
   ```http
   HTTP_STATUS:202
   {"ticketId":"tkt_1805f504cbf9","code":"EZJ2K4UF","status":"pending"}
   ```
3. **`GET /api/events/evt_ecf0f9aa379a` imediatamente enquanto `pending`**:
   ```http
   HTTP_STATUS:200
   {"id":"evt_ecf0f9aa379a","organizerId":"usr_org_a","name":"Show QA F03 Main","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Central","capacity":10,"priceCents":10000,"status":"published","occupiedSeats":2,"availableSeats":8}
   ```
4. **Após 6 segundos (`sleep 6`) — `GET /api/me/tickets` e `GET /api/events/evt_ecf0f9aa379a`**:
   ```http
   GET /api/me/tickets -> HTTP_STATUS:200
   [{"ticketId":"tkt_1805f504cbf9","eventId":"evt_ecf0f9aa379a","eventName":"Show QA F03 Main","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Central","priceCents":10000,"status":"declined","code":"EZJ2K4UF","checkedIn":false},{"ticketId":"tkt_fa373d5e966c","eventId":"evt_ecf0f9aa379a","eventName":"Show QA F03 Main","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Central","priceCents":10000,"status":"confirmed","code":"VUX4T7NN","checkedIn":false}]
   ```
   ```http
   GET /api/events/evt_ecf0f9aa379a -> HTTP_STATUS:200
   {"id":"evt_ecf0f9aa379a","organizerId":"usr_org_a","name":"Show QA F03 Main","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Central","capacity":10,"priceCents":10000,"status":"published","occupiedSeats":1,"availableSeats":9}
   ```

---

### `C-F03-03` — Esgotado, concorrência sem overselling e proteção de lotação (`AC-F03-02`, `XF-03`, R02, R03, R05, R07)

1. **Bloqueio de compra em evento `draft` (`POST /api/events/evt_06480c59df86/purchases`)**:
   ```http
   HTTP_STATUS:404
   {"error":"event_not_available"}
   ```
2. **Evento publicado com lotação 5 (`evt_aebada067a90`, `Show Concorrencia QA F03`) submetido a 30 compras simultâneas (`seq 30 | xargs -P 30`)**:
   ```text
   CONCURRENCY HTTP STATUS COUNTS:
         5 202
        25 409
   ```
   - Amostra `202`:
     ```http
     {"ticketId":"tkt_cbb6bbbb4807","code":"Y7Z2JP2Z","status":"pending"}
     ```
   - Amostra `409`:
     ```http
     {"error":"sold_out"}
     ```
3. **Estado público do evento após a rajada (`GET /api/events/evt_aebada067a90`)**:
   ```http
   HTTP_STATUS:200
   {"id":"evt_aebada067a90","organizerId":"usr_org_a","name":"Show Concorrencia QA F03","startsAt":"2027-06-20T20:00:00.000Z","location":"Bar Lotado","capacity":5,"priceCents":5000,"status":"published","occupiedSeats":5,"availableSeats":0}
   ```
   - Na UI (`src/client/pages/HomePage.tsx`), quando `evt.availableSeats === 0` (ou em resposta `409 sold_out`), a vitrine exibe `Ingressos esgotados` e oculta o formulário de compra.
4. **Tentativa de reduzir lotação abaixo das vagas ocupadas (`PATCH /api/organizer/events/evt_aebada067a90` com `{"capacity": 4}`)**:
   ```http
   HTTP_STATUS:422
   {"error":"capacity_below_occupied"}
   ```

---

### `C-F03-04` — Validação de cartão e snapshot de preço (`AC-F03-03`, `XF-03`, R03, R06)

1. **Novo participante (`qa-f03-snap-1798228826@catraca.local`) tenta comprar no evento publicado `evt_b6d2517299d8` (`priceCents: 10000`) com cartão `"123"`**:
   ```http
   POST /api/events/evt_b6d2517299d8/purchases -> HTTP_STATUS:422
   {"error":"invalid_request"}
   ```
   ```http
   GET /api/me/tickets -> HTTP_STATUS:200
   []
   ```
2. **Compra #1 a R$ 100 (`priceCents: 10000`)**:
   ```http
   HTTP_STATUS:202
   {"ticketId":"tkt_3476526fa8a4","code":"AQM6AV32","status":"pending"}
   ```
3. **Edição do evento pelo organizador para R$ 150 (`PATCH /api/organizer/events/evt_b6d2517299d8` com `{"priceCents": 15000}`)**:
   ```http
   HTTP_STATUS:200
   {"id":"evt_b6d2517299d8","organizerId":"usr_org_a","name":"Show Preco Snapshot QA F03","startsAt":"2027-06-25T20:00:00.000Z","location":"Bar Preco","capacity":10,"priceCents":15000,"status":"published","occupiedSeats":1,"availableSeats":9}
   ```
4. **Compra #2 a R$ 150 (`priceCents: 15000`)**:
   ```http
   HTTP_STATUS:202
   {"ticketId":"tkt_26e9162cfc0e","code":"DZQ9YS7V","status":"pending"}
   ```
5. **Verificação em `GET /api/me/tickets`**:
   ```http
   HTTP_STATUS:200
   [{"ticketId":"tkt_26e9162cfc0e","eventId":"evt_b6d2517299d8","eventName":"Show Preco Snapshot QA F03","startsAt":"2027-06-25T20:00:00.000Z","location":"Bar Preco","priceCents":15000,"status":"pending","code":"DZQ9YS7V","checkedIn":false},{"ticketId":"tkt_3476526fa8a4","eventId":"evt_b6d2517299d8","eventName":"Show Preco Snapshot QA F03","startsAt":"2027-06-25T20:00:00.000Z","location":"Bar Preco","priceCents":10000,"status":"pending","code":"AQM6AV32","checkedIn":false}]
   ```
   - Primeiro ingresso (`tkt_3476526fa8a4`) preservou `priceCents: 10000`; segundo ingresso (`tkt_26e9162cfc0e`) gravou `priceCents: 15000`.

---

### Gates Automatizados (`./scripts/gates.sh`)

```text
[catraca] Ensuring test database exists...
[catraca] Running typecheck and automated tests...

> catraca@1.0.0 gates:internal
> npm run typecheck && npm run test

> catraca@1.0.0 typecheck
> tsc --noEmit

> catraca@1.0.0 test
> vitest run

 RUN  v3.2.7 /app

 ✓ tests/f03-purchases.test.ts (4 tests) 2195ms
   ✓ F03 — Motor de Compras, Gateway Simulado, Concorrência e Meus Ingressos > AC-F03-01 & XF-02 (R06, R08, R09): compra nasce pending, confirma com 0001 e aparece em Meus ingressos  352ms
   ✓ F03 — Motor de Compras, Gateway Simulado, Concorrência e Meus Ingressos > AC-F03-01 & AC-F03-02 (R05, R06, R08): recusa com 0004 ocupa vaga enquanto pending e libera após declined  1050ms
 ✓ tests/f01-auth.test.ts (3 tests) 1018ms
   ✓ F01 — Identidade, Autenticação e Controle de Acesso > AC-F01-02: seed é idempotente e cria 2 organizadores e 1 participante  390ms
 ✓ tests/f02-events.test.ts (3 tests) 651ms
 ✓ tests/health.test.ts (1 test) 210ms

 Test Files  4 passed (4)
      Tests  11 passed (11)

[catraca] All gates passed!
```

---

## Conclusão

Todos os itens do contrato (`C-F03-01`, `C-F03-02`, `C-F03-03`, `C-F03-04`), os critérios de aceite e cross-feature (`AC-F03-01`..`AC-F03-03`, `XF-02`, `XF-03`) e os gates automatizados (`tsc --noEmit` + `vitest run`) passaram integralmente no commit `cff9063523c0aa2b19be4eaeec557856792a3cd1`.

**Veredito Final: `APPROVED`**
