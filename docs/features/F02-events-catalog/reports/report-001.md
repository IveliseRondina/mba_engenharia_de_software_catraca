# Relatório de Avaliação Independente — F02: Gestão de Eventos e Vitrine Pública

- **Feature**: `F02` — Gestão de Eventos e Vitrine Pública
- **Data da Avaliação**: `2026-12-25T19:54:32Z`
- **Commit Avaliado**: `1d16abb33fd55c9044ec98ff9fd410c5bedb533b`
- **Ferramenta / Modelo**: Antigravity / Gemini
- **Contrato de Referência**: `docs/features/F02-events-catalog/contract.md`
- **Veredito Final**: **APPROVED**

---

## Tabela de Veredito por Item do Contrato

| Item do Contrato | Critério PRD | Regras | Status | Resumo |
|---|---|---|---|---|
| `C-F02-01` | `AC-F02-01` | R01 | **PASS** | `POST /api/organizer/events` e `PATCH /api/organizer/events/:eventId` rejeitaram data no passado (`422 starts_at_must_be_future`), lotação `0` (`422 invalid_capacity`) e preço `0` (`422 invalid_price`). Evento válido retornou `201` em status `draft`. |
| `C-F02-02` | `AC-F02-02` | R02, R05 | **PASS** | Evento `E1` em `draft` não apareceu em `GET /api/events` (`[]`) e retornou `404 event_not_found` em `GET /api/events/:E1`. Após `POST /api/organizer/events/:E1/publish` (`200`, `status: "published"`), passou a constar em `GET /api/events` com `availableSeats: 20` (igual à lotação) e vitrine `/` respondeu `200` consumindo `/api/events`. |
| `C-F02-03` | `AC-F02-03`, `AC-F02-04` | R03, R04 | **PASS** | Página de gestão `/organizer/events/:E1` (URL própria) e `GET /api/organizer/events/:E1` responderam `200` para Organizador A. Edição de preço (`4500 -> 6000`) e aumento de lotação (`20 -> 35`) via `PATCH` retornaram `200` com `availableSeats: 35`. A proteção contra redução abaixo das vagas ocupadas (`422 capacity_below_occupied`) foi verificada em `src/server/services/eventService.ts` sob transação com `SELECT * FROM events WHERE id = $1 FOR UPDATE` e `getOccupiedSeats` (a tabela `tickets` é introduzida na `F03`, onde o cenário ponta a ponta com ingressos ocupados também é coberto por `XF-03`). |
| `C-F02-04` | `XF-01` | R13 | **PASS** | Organizador B recebeu `[]` em `GET /api/organizer/events` e `403 {"error":"forbidden"}` ao acessar/editar `E1` diretamente. Participante recebeu `403 {"error":"forbidden"}` e visitante recebeu `401 {"error":"unauthorized"}` nas rotas de organizador. O HTML retornado em `/organizer/events/:E1` não vaza nenhum dado do evento, e a UI (`OrganizerGuard` + `EventManagePage`) bloqueia a exibição sem renderizar dados de `E1`. |

---

## Evidências de Verificação

### Pré-requisitos e Healthcheck
Ambiente iniciado via `./scripts/up.sh` (`catraca-db-1` e `catraca-app-1` em estado `Healthy`):

```http
GET http://localhost:3000/health
HTTP/1.1 200 OK
content-type: application/json; charset=utf-8

{"status":"ok"}
```

Contas da seed autenticadas (`POST /api/auth/login`):
- Organizador A (`org-a@catraca.local`): `{"user":{"id":"usr_org_a","name":"Organizador A","email":"org-a@catraca.local","role":"organizer"}}`
- Organizador B (`org-b@catraca.local`): `{"user":{"id":"usr_org_b","name":"Organizador B","email":"org-b@catraca.local","role":"organizer"}}`
- Participante (`participante@catraca.local`): `{"user":{"id":"usr_part_seed","name":"Participante Seed","email":"participante@catraca.local","role":"participant"}}`

---

### `C-F02-01` — Validação de campos e data futura (`AC-F02-01`, R01)

Datas utilizadas na execução: `YESTERDAY=2026-12-24T19:53:41Z`, `FUTURE=2027-01-04T18:00:00Z`.

1. **`POST /api/organizer/events` com data de ontem**:
   ```http
   HTTP_STATUS:422
   {"error":"starts_at_must_be_future"}
   ```
2. **`POST /api/organizer/events` com `capacity: 0`**:
   ```http
   HTTP_STATUS:422
   {"error":"invalid_capacity"}
   ```
3. **`POST /api/organizer/events` com `priceCents: 0`**:
   ```http
   HTTP_STATUS:422
   {"error":"invalid_price"}
   ```
4. **`POST /api/organizer/events` válido (`E1`)**:
   ```http
   HTTP_STATUS:201
   {"id":"evt_abfca9f8df82","organizerId":"usr_org_a","name":"Show QA F02","startsAt":"2027-01-04T18:00:00.000Z","location":"Bar da Esquina","capacity":20,"priceCents":4500,"status":"draft","occupiedSeats":0,"availableSeats":20}
   ```
5. **`PATCH /api/organizer/events/evt_abfca9f8df82` com data de ontem**:
   ```http
   HTTP_STATUS:422
   {"error":"starts_at_must_be_future"}
   ```
6. **`PATCH /api/organizer/events/evt_abfca9f8df82` com `capacity: 0`**:
   ```http
   HTTP_STATUS:422
   {"error":"invalid_capacity"}
   ```
7. **`PATCH /api/organizer/events/evt_abfca9f8df82` com `priceCents: 0`**:
   ```http
   HTTP_STATUS:422
   {"error":"invalid_price"}
   ```

---

### `C-F02-02` — Ciclo rascunho -> publicado e vitrine (`AC-F02-02`, R02, R05)

1. **`GET /api/events` enquanto `E1` está em `draft`**:
   ```http
   HTTP_STATUS:200
   []
   ```
2. **`GET /api/events/evt_abfca9f8df82` enquanto `E1` está em `draft`**:
   ```http
   HTTP_STATUS:404
   {"error":"event_not_found"}
   ```
3. **Publicação (`POST /api/organizer/events/evt_abfca9f8df82/publish`)**:
   ```http
   HTTP_STATUS:200
   {"id":"evt_abfca9f8df82","organizerId":"usr_org_a","name":"Show QA F02","startsAt":"2027-01-04T18:00:00.000Z","location":"Bar da Esquina","capacity":20,"priceCents":4500,"status":"published","occupiedSeats":0,"availableSeats":20}
   ```
4. **`GET /api/events` após publicação**:
   ```http
   HTTP_STATUS:200
   [{"id":"evt_abfca9f8df82","organizerId":"usr_org_a","name":"Show QA F02","startsAt":"2027-01-04T18:00:00.000Z","location":"Bar da Esquina","capacity":20,"priceCents":4500,"status":"published","occupiedSeats":0,"availableSeats":20}]
   ```
5. **Vitrine pública (`GET /`)**:
   - Retornou `HTTP_STATUS:200`.
   - Em `src/client/pages/HomePage.tsx`, a vitrine consulta `GET /api/events` e exibe nome, data, local, preço formatado em `R$` e `Vagas disponíveis: {evt.availableSeats}`.

---

### `C-F02-03` — Página de gestão com URL própria e edição (`AC-F02-03`, `AC-F02-04`, R03, R04)

1. **Acesso à API e URL própria como Organizador A**:
   - `GET /api/organizer/events/evt_abfca9f8df82`:
     ```http
     HTTP_STATUS:200
     {"id":"evt_abfca9f8df82","organizerId":"usr_org_a","name":"Show QA F02","startsAt":"2027-01-04T18:00:00.000Z","location":"Bar da Esquina","capacity":20,"priceCents":4500,"status":"published","occupiedSeats":0,"availableSeats":20}
     ```
   - `GET /organizer/events/evt_abfca9f8df82`: `HTTP_STATUS:200` (rota registrada em `src/client/App.tsx` apontando para `<EventManagePage />`).
2. **Edição de preço e aumento de lotação (`PATCH /api/organizer/events/evt_abfca9f8df82` com `{"priceCents":6000,"capacity":35}`)**:
   ```http
   HTTP_STATUS:200
   {"id":"evt_abfca9f8df82","organizerId":"usr_org_a","name":"Show QA F02","startsAt":"2027-01-04T18:00:00.000Z","location":"Bar da Esquina","capacity":35,"priceCents":6000,"status":"published","occupiedSeats":0,"availableSeats":35}
   ```
3. **Verificação da trava de redução de lotação abaixo das vagas ocupadas (R03)**:
   - Como a tabela `tickets` é criada na feature `F03`, a guarda de R03 foi inspecionada diretamente em `src/server/services/eventService.ts` (`updateEvent`, linhas 193–240):
     - Abre transação (`BEGIN`), bloqueia o registro do evento com `SELECT * FROM events WHERE id = $1 FOR UPDATE`, calcula `occupied = await getOccupiedSeats(client, eventId)` (contando ingressos `pending` e `confirmed` na tabela `tickets` quando presente) e rejeita com `throw new AppError(422, 'capacity_below_occupied')` caso `validated.capacity < occupied`.
     - O teste ponta a ponta com ingressos ocupados permanece coberto pelo critério cross-feature `XF-03` na `F03`.

---

### `C-F02-04` — Isolamento entre organizadores e bloqueio a não-organizadores (`XF-01`, R13)

1. **Organizador B**:
   - `GET /api/organizer/events`:
     ```http
     HTTP_STATUS:200
     []
     ```
   - `GET /api/organizer/events/evt_abfca9f8df82`:
     ```http
     HTTP_STATUS:403
     {"error":"forbidden"}
     ```
   - `PATCH /api/organizer/events/evt_abfca9f8df82`:
     ```http
     HTTP_STATUS:403
     {"error":"forbidden"}
     ```
2. **Participante**:
   - `GET /api/organizer/events`:
     ```http
     HTTP_STATUS:403
     {"error":"forbidden"}
     ```
   - `GET /api/organizer/events/evt_abfca9f8df82`:
     ```http
     HTTP_STATUS:403
     {"error":"forbidden"}
     ```
3. **Visitante (sem sessão)**:
   - `GET /api/organizer/events`:
     ```http
     HTTP_STATUS:401
     {"error":"unauthorized"}
     ```
   - `GET /api/organizer/events/evt_abfca9f8df82`:
     ```http
     HTTP_STATUS:401
     {"error":"unauthorized"}
     ```
4. **Proteção na UI (`/organizer/events/:E1`)**:
   - Verificação do HTML retornado em `GET /organizer/events/evt_abfca9f8df82`: `NO_EVENT_DATA_IN_HTML` (nenhum dado de `Show QA F02` no HTML).
   - Em `src/client/App.tsx`, `/organizer/events/:eventId` é envolvido por `<OrganizerGuard>`, bloqueando visitante e participante antes de montar `<EventManagePage />`.
   - Em `src/client/pages/EventManagePage.tsx`, quando `GET /api/organizer/events/:eventId` retorna `403` ou `401` (caso do Organizador B), `event` permanece `null` e apenas a tela de erro `"Acesso indisponível — Você não tem permissão para acessar este evento."` é renderizada, sem exibir nenhum dado de `E1`.

---

### Gates Automatizados (`./scripts/gates.sh`)

```text
> catraca@1.0.0 gates:internal
> npm run typecheck && npm run test

> catraca@1.0.0 typecheck
> tsc --noEmit

> catraca@1.0.0 test
> vitest run

 RUN  v3.2.7 /app

 ✓ tests/f01-auth.test.ts (3 tests) 1281ms
   ✓ F01 — Identidade, Autenticação e Controle de Acesso > AC-F01-02: seed é idempotente e cria 2 organizadores e 1 participante  495ms
 ✓ tests/f02-events.test.ts (3 tests) 761ms
 ✓ tests/health.test.ts (1 test) 216ms

 Test Files  3 passed (3)
      Tests  7 passed (7)

[catraca] All gates passed!
```

---

## Conclusão

Todos os itens do contrato (`C-F02-01`, `C-F02-02`, `C-F02-03`, `C-F02-04`) e os gates automatizados (`tsc --noEmit` + `vitest run`) passaram integralmente no commit `1d16abb33fd55c9044ec98ff9fd410c5bedb533b`.

**Veredito Final: `APPROVED`**
