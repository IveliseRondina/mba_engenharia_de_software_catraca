# Catraca — MVP de Venda de Ingressos

Plataforma de venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construída em modo agente com Spec-Driven Development (SDD), Harness Engineering, entrega em waves com paralelismo via PRs e avaliação independente por contrato.

---

## Como rodar

### Pré-requisitos
- Linux ou macOS (ou Windows via WSL 2)
- Docker e Docker Compose v2
- Git
- Node.js LTS (opcional no host; todo o runtime e testes executam via Docker)

### Subir o ambiente completo (clone limpo -> Postgres + App + migrations + seed)
```bash
./scripts/up.sh
```
Não é necessário nenhum outro passo nem nenhuma chave externa de pagamento. O produto sobe no modo padrão com gateway simulado (`GATEWAY_DELAY_SCALE=1`) e a seed idempotente carregada automaticamente.

### Derrubar o ambiente completo
```bash
./scripts/down.sh
```
Encerra e remove todos os containers e redes do projeto. Nenhuma porta do produto continua respondendo.

### Executar os gates (typecheck + testes automatizados)
```bash
./scripts/gates.sh
```
Executa `tsc --noEmit` e toda a suíte Vitest (`tests/`) contra um banco de testes isolado (`catraca_test`), sem interferir nos dados do ambiente principal.

---

## Endereços

- **Produto (`$WEB`)**: `http://localhost:3000`
- **API de Parceiros (`$API`)**: `http://localhost:3000`
- **Healthcheck**: `http://localhost:3000/health`

---

## Credenciais (Seed) e Chave de Parceiro

A seed é executada automaticamente no startup e pode ser reexecutada sem erro (`ON CONFLICT DO UPDATE`).

| Perfil | E-mail | Senha |
|---|---|---|
| **Organizador A** | `org-a@catraca.local` | `orgA123!` |
| **Organizador B** | `org-b@catraca.local` | `orgB123!` |
| **Participante da seed** | `participante@catraca.local` | `part123!` |

- **Chave da API de Parceiros (`$KEY` / cabeçalho `X-Api-Key`)**:
  ```
  catraca-partner-key-dev-2026
  ```

---

## Mapa dos Artefatos

- **Entrada dos agentes**: [`AGENTS.md`](AGENTS.md)
- **PRD (features, Provides/Consumes, grafo, waves, R01–R13, critérios cross-feature, fora de escopo)**: [`docs/prd.md`](docs/prd.md)
- **Estado do projeto**: [`docs/state.json`](docs/state.json)

### Features (Spec, Plano, Contrato e Relatórios Imutáveis)

| Feature | Wave | Spec | Plano | Contrato | Relatório Mais Recente |
|---|---|---|---|---|---|
| `F01` — Identidade, Autenticação e Acesso | 1 | [`spec.md`](docs/features/F01-auth-access/spec.md) | [`plan.md`](docs/features/F01-auth-access/plan.md) | [`contract.md`](docs/features/F01-auth-access/contract.md) | [`report-001.md`](docs/features/F01-auth-access/reports/report-001.md) |
| `F02` — Gestão de Eventos e Vitrine | 2 | [`spec.md`](docs/features/F02-events-catalog/spec.md) | [`plan.md`](docs/features/F02-events-catalog/plan.md) | [`contract.md`](docs/features/F02-events-catalog/contract.md) | [`report-001.md`](docs/features/F02-events-catalog/reports/report-001.md) |
| `F03` — Compras, Gateway e Concorrência | 3 | [`spec.md`](docs/features/F03-purchases-gateway/spec.md) | [`plan.md`](docs/features/F03-purchases-gateway/plan.md) | [`contract.md`](docs/features/F03-purchases-gateway/contract.md) | [`report-001.md`](docs/features/F03-purchases-gateway/reports/report-001.md) |
| `F04` — API de Parceiros | 4 (paralela) | [`spec.md`](docs/features/F04-partner-api/spec.md) | [`plan.md`](docs/features/F04-partner-api/plan.md) | [`contract.md`](docs/features/F04-partner-api/contract.md) | [`report-001.md`](docs/features/F04-partner-api/reports/report-001.md) |
| `F05` — Check-in e Painel do Organizador | 4 (paralela) | [`spec.md`](docs/features/F05-checkin-dashboard/spec.md) | [`plan.md`](docs/features/F05-checkin-dashboard/plan.md) | [`contract.md`](docs/features/F05-checkin-dashboard/contract.md) | [`report-001.md`](docs/features/F05-checkin-dashboard/reports/report-001.md) |
| `F06` — Cancelamento Irreversível | 4 (paralela) | [`spec.md`](docs/features/F06-event-cancellation/spec.md) | [`plan.md`](docs/features/F06-event-cancellation/plan.md) | [`contract.md`](docs/features/F06-event-cancellation/contract.md) | [`report-001.md`](docs/features/F06-event-cancellation/reports/report-001.md) |

### PRs da Wave Paralela (Wave 4)

As features `F04`, `F05` e `F06` foram implementadas simultaneamente por 3 subagentes independentes em 3 `git worktree`s e branches separadas, integradas à `main` com resolução real de conflitos em `src/server/app.ts` e `src/client/pages/EventManagePage.tsx`:

- **PR #1 (`F04` — API de Parceiros)**: https://github.com/IveliseRondina/mba_engenharia_de_software_catraca/pull/1
- **PR #2 (`F05` — Check-in e Painel do Organizador)**: https://github.com/IveliseRondina/mba_engenharia_de_software_catraca/pull/2
- **PR #3 (`F06` — Cancelamento Irreversível e Reconciliação)**: https://github.com/IveliseRondina/mba_engenharia_de_software_catraca/pull/3

---

## Decisões Técnicas

### 1. Stack e por quê
- **Backend**: Node.js 22 LTS + TypeScript + **Fastify** + **PostgreSQL 16** (em container Docker).
- **Frontend**: **React + Vite + TypeScript**, compilado no build da imagem e servido pelo próprio Fastify na mesma origem (`http://localhost:3000`), eliminando problemas de CORS e permitindo sessões via cookie `HttpOnly` com `SameSite=Lax`.
- **Testes**: **Vitest** executando testes de integração reais contra PostgreSQL (`catraca_test`).
- **Por quê**: apenas Docker e Node.js são necessários no ambiente do avaliador; uma única porta serve produto e API; PostgreSQL fornece transações ACID e bloqueios pessimistas nativos para concorrência forte.

### 2. Como R07 (lotação sob compras simultâneas) foi garantida
Toda compra — tanto pela vitrine quanto pela API de parceiros — executa `purchaseTicket` em uma transação PostgreSQL que adquire um **lock pessimista de linha** no evento antes de contar as vagas ocupadas:
```sql
SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE;
```
Com a linha do evento bloqueada, requisições concorrentes para o mesmo evento são serializadas pelo PostgreSQL: cada transação conta `tickets` com `status IN ('pending', 'confirmed')`, rejeita com `409 sold_out` se `occupied >= capacity`, ou insere o novo ingresso `pending` gravando o snapshot de `price_cents` vigente (R03) antes do `COMMIT`.

### 3. Como a resposta assíncrona do gateway foi implementada
Após o `COMMIT` da transação de compra, o endpoint responde imediatamente `202 Accepted` com `status: "pending"` (R06) e agenda o processamento simulado em `src/server/services/gatewayService.ts` respeitando os finais de cartão (`0001`, `0002`, `0003`, `0004`, demais) e seus intervalos (`2–5s` ou `30–40s`, escaláveis apenas em testes via `GATEWAY_DELAY_SCALE`, com valor padrão `1` em produção/Docker).

Para garantir a **irreversibilidade do cancelamento (R11)** mesmo quando uma resposta lenta (`0003`/`0004`) chega depois do cancelamento do evento, o callback do gateway executa uma atualização condicional atômica:
```sql
UPDATE tickets t
SET status = $2, updated_at = NOW()
FROM events e
WHERE t.id = $1
  AND t.event_id = e.id
  AND t.status = 'pending'
  AND e.status = 'published';
```
Se o evento já foi cancelado (`events.status = 'cancelled'`) e os ingressos já foram transicionados atomicamente na transação de cancelamento (`confirmed -> refunded`, `pending -> cancelled`), o callback tardio afeta `0` linhas e nunca sobrescreve o status final.

### 4. Como a avaliação foi isolada do implementador
Cada feature foi avaliada por um **subagente avaliador separado em contexto vazio** (`evaluator`), sem acesso ao histórico de implementação, lendo apenas `AGENTS.md`, `docs/prd.md` e o `contract.md` da feature. Cada avaliador executou comandos reais (`curl`, rajadas concorrentes e `./scripts/gates.sh`) contra o ambiente Docker rodando na porta `3000` e gravou um relatório imutável (`report-001.md`) com data, commit avaliado, ferramenta/modelo e evidências reais por item. Nenhum relatório foi editado após o commit que o criou.
