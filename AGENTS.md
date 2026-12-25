# AGENTS.md — Catraca

Este arquivo é a porta de entrada para qualquer agente que trabalhe no repositório **Catraca**.

## Comandos do Harness

- **Subir ambiente completo (clone limpo -> app + Postgres + migrations + seed)**:
  ```bash
  ./scripts/up.sh
  ```
- **Derrubar ambiente completo (encerra todos os containers e portas)**:
  ```bash
  ./scripts/down.sh
  ```
- **Executar gates (typecheck + testes automatizados)**:
  ```bash
  ./scripts/gates.sh
  ```

Endereços padrão locais:
- Produto (`$WEB`): `http://localhost:3000`
- API de Parceiros (`$API`): `http://localhost:3000`
- Healthcheck: `http://localhost:3000/health`

## Regras do Projeto

1. **Modo padrão sem chaves reais**: O gateway de pagamento roda em modo simulado por padrão (`GATEWAY_DELAY_SCALE=1`), respeitando os tempos e regras por final do cartão (`0001`, `0002`, `0003`, `0004`, demais). Nunca exigir chaves externas reais.
2. **Concorrência (R07)**: Toda compra executa em transação PostgreSQL com `SELECT ... FROM events WHERE id = $1 FOR UPDATE` antes de contar vagas ocupadas (`pending` + `confirmed`) e inserir o ingresso.
3. **Cancelamento irreversível (R11)**: Cancelar evento transiciona `confirmed -> refunded` e `pending -> cancelled` na mesma transação. O callback do gateway usa `UPDATE ... WHERE status = 'pending'` e verifica `events.status = 'published'`, impedindo sobrescrita tardia.
4. **Contrato fixo da API de Parceiros**: Nunca alterar os caminhos, status HTTP ou códigos de erro de `/api/partner/events`, `/api/partner/events/:eventId/purchases` e `/api/partner/tickets/:ticketId`.
5. **Avaliação independente e relatórios imutáveis**:
   - Quem implementou uma feature **nunca** avalia a própria feature.
   - Cada avaliação é feita por um agente em contexto isolado contra o `contract.md` da feature e gera um novo arquivo `report-XXX.md` em `docs/features/<feature>/reports/`.
   - **Nunca editar um relatório depois de commitado.** Se houver reprovação, corrija o código e crie um novo relatório (`report-002.md`, etc.).
   - Atualizar `docs/state.json` sempre que uma feature mudar de status ou receber novo relatório.

## Mapa dos Artefatos

- **PRD**: `docs/prd.md`
- **Estado do projeto**: `docs/state.json`
- **Features (spec, plan, contract, reports)**:
  - `F01`: `docs/features/F01-auth-access/`
  - `F02`: `docs/features/F02-events-catalog/`
  - `F03`: `docs/features/F03-purchases-gateway/`
  - `F04`: `docs/features/F04-partner-api/`
  - `F05`: `docs/features/F05-checkin-dashboard/`
  - `F06`: `docs/features/F06-event-cancellation/`
- **Código-fonte**:
  - Backend (Fastify + PostgreSQL): `src/server/`
  - Frontend (React + Vite): `src/client/`
  - Testes automatizados (Vitest): `tests/`
- **Harness**:
  - `docker-compose.yml`, `Dockerfile`
  - `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh`
