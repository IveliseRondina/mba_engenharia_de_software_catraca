# PRD — Catraca (MVP)

## 1. Visão Geral

A **Catraca** é uma plataforma de venda de ingressos para eventos pequenos (shows em bar, workshops, meetups). Este PRD traduz o brief da fundadora em um conjunto de features independentes, porém fortemente acopladas por contratos explícitos, com foco em garantir integridade de ponta a ponta quando as features interagem (concorrência de lotação, ciclo de vida de eventos, gateway assíncrono, cancelamento irreversível, check-in, painel financeiro e isolamento de acesso).

## 2. Perfis de Usuário

- **Visitante**: acessa sem login a vitrine pública de eventos publicados e não cancelados.
- **Participante**: cria a própria conta (nome, e-mail e senha), realiza login/logout, compra ingressos na vitrine e acompanha seus ingressos em "Meus ingressos".
- **Organizador**: contas pré-criadas pela seed (não há cadastro pelo produto). Cria, edita, publica, cancela, acompanha o painel e realiza check-in exclusivamente dos próprios eventos.
- **Parceiro**: sistema externo autenticado pelo cabeçalho `X-Api-Key` que consulta eventos à venda, realiza compras e consulta ingressos pela API de parceiros.

## 3. Regras de Negócio (R01–R13)

- **R01**: Evento possui nome, data/hora de início (no futuro ao criar e ao editar), local, lotação (inteiro >= 1) e preço (em reais, > 0).
- **R02**: Todo evento nasce como `draft` (rascunho). Apenas eventos `published` (publicados e não cancelados) aparecem na vitrine e na API de parceiros e aceitam compras.
- **R03**: Lotação nunca pode ficar menor que as vagas ocupadas (R05). Alteração de preço vale apenas para compras futuras.
- **R04**: Cada evento possui página de gestão com URL própria (`/organizer/events/:eventId`), onde o organizador edita, publica, cancela, faz check-in e vê o painel.
- **R05**: Vagas ocupadas = ingressos `pending` + `confirmed`. Vagas disponíveis = `capacity - occupied`; em evento cancelado, são `0`.
- **R06**: Cada compra é de 1 ingresso (vitrine ou API). Nasce `pending`, já ocupa vaga e responde sem aguardar o gateway.
- **R07**: Sem vaga disponível, vitrine exibe `Ingressos esgotados` e API responde `409` com `{"error":"sold_out"}`. Vagas ocupadas nunca excedem lotação, mesmo sob compras simultâneas.
- **R08**: Gateway aprova -> `confirmed`; recusa -> `declined` e libera vaga.
- **R09**: Cada ingresso tem código único usado no check-in. Em "Meus ingressos", participante vê evento, status e código.
- **R10**: Check-in avalia nesta ordem exata:
  1. Código inexistente ou de outro evento -> `Ingresso inválido para este evento`
  2. Evento cancelado -> `Evento cancelado` (pode substituir o campo de check-in ou ser exibida ao tentar validar)
  3. Ingresso não está confirmado -> `Ingresso não confirmado`
  4. Ingresso já passou pelo check-in -> `Ingresso já utilizado`
  5. Caso contrário -> `Entrada liberada`
- **R11**: Cancelamento de evento publicado é irreversível: sai da vitrine e da API, não vende, não pode ser editado nem republicado. Em até 10s, `confirmed` -> `refunded` e `pending` -> `cancelled`. Resposta tardia do gateway não muda o status.
- **R12**: Painel soma vendas da vitrine e da API: Confirmados (incluindo check-ins), Pendentes, Check-ins, Vagas disponíveis (R05), Receita (soma do valor pago pelos confirmados no preço vigente da compra), Estornados.
- **R13**: Na área de organizador, cada organizador só vê e opera os próprios eventos (inclusive via URL direta). Participante e visitante não acessam a área de organizador.

## 4. Divisão em Features (`Provides` / `Consumes`)

### F01 — Identidade, Autenticação e Controle de Acesso
- **Provides**:
  - Persistência de usuários (`users`) com papéis `organizer` e `participant` e autenticação por cookie `HttpOnly` (`sessions` / JWT assinado em cookie).
  - Endpoints `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`.
  - Middlewares `requireAuth`, `requireParticipant`, `requireOrganizer`.
  - Seed idempotente criando Organizador A, Organizador B e Participante da seed.
  - Telas de Login, Cadastro de Participante e cabeçalho de navegação com controle de acesso à área `/organizer/*`.
- **Consumes**: Nenhuma.
- **Critérios de Aceite**:
  - `AC-F01-01`: Participante consegue se cadastrar (nome, e-mail, senha), fazer login e logout, e `/api/auth/me` reflete o usuário autenticado.
  - `AC-F01-02`: Seed cria Organizador A, Organizador B e Participante padrão e pode ser reexecutada sem erro ou duplicação.
  - `AC-F01-03` (**R13**): Visitante sem login e participante autenticado não acessam rotas `/api/organizer/*` (401/403) nem a área `/organizer/*` na interface.

### F02 — Gestão de Eventos e Vitrine Pública
- **Provides**:
  - Tabela `events` (`id`, `organizer_id`, `name`, `starts_at`, `location`, `capacity`, `price_cents`, `status`: `draft | published | cancelled`).
  - Serviço `EventService` com validação de R01, publicação (R02), edição com proteção de lotação mínima (R03) e cálculo de vagas ocupadas/disponíveis (R05).
  - Endpoints de organizador: `GET /api/organizer/events`, `POST /api/organizer/events`, `GET /api/organizer/events/:eventId`, `PATCH /api/organizer/events/:eventId`, `POST /api/organizer/events/:eventId/publish`.
  - Endpoints públicos: `GET /api/events`, `GET /api/events/:eventId`.
  - Interface: Vitrine pública (`/`), lista de eventos do organizador (`/organizer`) e página de gestão com URL própria (`/organizer/events/:eventId`).
- **Consumes**:
  - `F01`: `requireOrganizer`, usuário autenticado (`req.user.id`, `req.user.role`) e proteção da área `/organizer/*`.
- **Critérios de Aceite**:
  - `AC-F02-01` (**R01**): Criação e edição exigem nome, data/hora futura, local, lotação inteira >= 1 e preço > 0; datas no passado são rejeitadas com 422.
  - `AC-F02-02` (**R02**, **R05**): Evento nasce como `draft` e não aparece na vitrine (`GET /api/events` e `/`); após publicação, aparece na vitrine com `availableSeats` = `capacity - occupied`.
  - `AC-F02-03` (**R04**): Cada evento tem página de gestão em `/organizer/events/:eventId` onde o organizador pode editar e publicar o evento.
  - `AC-F02-04` (**R03**): Organizador consegue aumentar lotação e alterar preço; redução de lotação abaixo das vagas ocupadas é rejeitada com 422.

### F03 — Motor de Compras, Gateway Simulado, Concorrência e "Meus Ingressos"
- **Provides**:
  - Tabela `tickets` (`id`, `event_id`, `user_id` nullable, `buyer_email`, `code` único, `price_cents`, `status`: `pending | confirmed | declined | cancelled | refunded`, `checked_in`, `checked_in_at`).
  - Serviço transacional `PurchaseService` com lock pessimista por evento (`SELECT ... FROM events WHERE id = $1 FOR UPDATE`) garantindo R07 sob concorrência.
  - Gateway simulado assíncrono com regras por final do cartão (`0001` aprovado 2–5s, `0002` recusado 2–5s, `0003` aprovado 30–40s, `0004` recusado 30–40s, demais recusados 2–5s; validação estrita de 16 dígitos).
  - Endpoints de participante: `POST /api/events/:eventId/purchases` e `GET /api/me/tickets`.
  - Fluxo de compra na vitrine (exibindo `Ingressos esgotados` quando `availableSeats === 0` ou 409) e página "Meus ingressos" (`/my-tickets`).
- **Consumes**:
  - `F01`: `requireParticipant` e `req.user` para vincular compras da vitrine ao participante.
  - `F02`: Tabela/serviço `events` (`status`, `capacity`, `price_cents`) e atualização das vagas disponíveis exibidas na vitrine.
- **Critérios de Aceite**:
  - `AC-F03-01` (**R06**, **R08**, **R09**): Compra pela vitrine valida cartão de 16 dígitos, nasce `pending` imediatamente ocupando 1 vaga, gera código único, aparece em "Meus ingressos" (evento, status, código) e transiciona para `confirmed` (cartão `0001`, 2–5s) ou `declined` (cartão `0002`/`0004`, liberando vaga).
  - `AC-F03-02` (**R05**, **R07**): Quando não há vaga disponível, a compra é recusada (`409 sold_out`) e a vitrine exibe `Ingressos esgotados`. Sob compras simultâneas, vagas ocupadas nunca excedem `capacity`.
  - `AC-F03-03` (**R03**): Cada ingresso grava `price_cents` vigente no momento da compra; mudanças posteriores de preço no evento não alteram o valor de ingressos já comprados.

### F04 — API de Parceiros (`/api/partner/*`)
- **Provides**:
  - Middleware `requirePartnerApiKey` validando cabeçalho `X-Api-Key` (retorna `401 {"error":"unauthorized"}` se ausente ou inválido).
  - `GET /api/partner/events`: retorna lista de eventos publicados e não cancelados com `{ id, name, startsAt, priceCents, availableSeats }`.
  - `POST /api/partner/events/:eventId/purchases`: valida na ordem exata `422 invalid_request` -> `404 event_not_available` -> `409 sold_out`, retornando `202 { ticketId, code, status: "pending" }`.
  - `GET /api/partner/tickets/:ticketId`: retorna `200 { ticketId, code, eventId, status, checkedIn }` para ingressos de qualquer canal, ou `404 {"error":"ticket_not_found"}`.
- **Consumes**:
  - `F02`: Consulta de eventos publicados e cálculo de `availableSeats`.
  - `F03`: `PurchaseService` (validação, lock de concorrência, criação de ticket sem `user_id` e disparo do gateway) e consulta de `tickets`.
- **Critérios de Aceite**:
  - `AC-F04-01`: Todas as 3 rotas retornam `401 {"error":"unauthorized"}` sem `X-Api-Key` ou com chave inválida.
  - `AC-F04-02` (**R02**, **R05**): `GET /api/partner/events` retorna apenas eventos publicados e não cancelados com `availableSeats` conforme R05.
  - `AC-F04-03` (**R06**, **R07**, **R08**): `POST /api/partner/events/:eventId/purchases` valida erros na ordem exata (`422` -> `404` -> `409`), retorna `202 pending`, garante 5x `202` e 25x `409` em rajada de 30 compras simultâneas para lotação 5, e `GET /api/partner/tickets/:ticketId` reflete o status atualizado e `checkedIn` (ou `404 ticket_not_found`).

### F05 — Check-in e Painel do Organizador
- **Provides**:
  - `POST /api/organizer/events/:eventId/check-in`: valida código do ingresso seguindo exatamente a precedência de R10 e marca `checked_in = true` quando válido.
  - `GET /api/organizer/events/:eventId/dashboard`: retorna `{ confirmed, pending, checkedIn, availableSeats, revenueCents, refunded }` somando vitrine e API (R12).
  - Componentes de Painel de Métricas e Formulário de Check-in integrados à página de gestão `/organizer/events/:eventId` (R04).
- **Consumes**:
  - `F01`: `requireOrganizer` e isolamento de acesso (R13).
  - `F02`: Evento e página de gestão `/organizer/events/:eventId` (R04).
  - `F03`: Tabela `tickets` (`code`, `status`, `price_cents`, `checked_in`) incluindo vendas da vitrine e da API (`F04`).
- **Critérios de Aceite**:
  - `AC-F05-01` (**R10**): Check-in retorna exatamente as mensagens na ordem: `Ingresso inválido para este evento` -> `Evento cancelado` -> `Ingresso não confirmado` -> `Ingresso já utilizado` -> `Entrada liberada`.
  - `AC-F05-02` (**R12**, **R03**, **R05**): Painel soma vendas da vitrine e da API exibindo Confirmados (incluindo check-ins), Pendentes, Check-ins, Vagas disponíveis, Receita (soma do `price_cents` pago pelos confirmados) e Estornados.

### F06 — Cancelamento Irreversível de Evento e Reconciliação com Gateway
- **Provides**:
  - `POST /api/organizer/events/:eventId/cancel`: marca evento como `cancelled` de forma irreversível e transiciona em transação (em < 10s, efetivamente imediato) ingressos `confirmed` -> `refunded` e `pending` -> `cancelled`.
  - Guarda de idempotência/reconciliação no callback do gateway: se o ingresso já estiver `cancelled` ou `refunded` (ou evento `cancelled`), a resposta tardia do gateway é ignorada e nunca altera o status.
  - Bloqueios de evento cancelado: edição/republicação rejeitadas (`409`/`422`), ocultação do formulário de edição na página de gestão, botão de cancelamento na página de gestão `/organizer/events/:eventId` e tratamento de `Evento cancelado` no check-in.
- **Consumes**:
  - `F01`: `requireOrganizer` e verificação de ownership (R13).
  - `F02`: Tabela `events`, página de gestão `/organizer/events/:eventId`, listagem da vitrine e bloqueio de edição/republicação.
  - `F03`: Tabela `tickets` e worker/callback do gateway simulado (para impedir overwrite tardio).
- **Critérios de Aceite**:
  - `AC-F06-01` (**R11**, **R02**, **R05**): Organizador dono cancela evento publicado; evento sai da vitrine e da API de parceiros, recusa novas compras (`404 event_not_available`), não pode ser editado nem republicado e tem `availableSeats = 0`.
  - `AC-F06-02` (**R11**): Em até 10 segundos após o cancelamento, ingressos `confirmed` viram `refunded` e `pending` viram `cancelled`; respostas tardias do gateway (ex.: cartão `0003` após 30–40s) não alteram o status.

## 5. Grafo de Dependências e Waves

```mermaid
flowchart TD
  F01["F01: Auth & Acesso (Wave 1)"]
  F02["F02: Eventos & Vitrine (Wave 2)"]
  F03["F03: Compras, Gateway & Concorrência (Wave 3)"]
  F04["F04: API de Parceiros (Wave 4 - Paralela)"]
  F05["F05: Check-in & Painel (Wave 4 - Paralela)"]
  F06["F06: Cancelamento & Reconciliação (Wave 4 - Paralela)"]

  F01 --> F02
  F01 --> F03
  F02 --> F03
  F02 --> F04
  F03 --> F04
  F01 --> F05
  F02 --> F05
  F03 --> F05
  F01 --> F06
  F02 --> F06
  F03 --> F06
```

### Planejamento de Waves
- **Wave 1**: `F01` (base de autenticação, seed e RBAC)
- **Wave 2**: `F02` (eventos, ciclo rascunho/publicado, vitrine e página de gestão)
- **Wave 3**: `F03` (motor transacional de compra com lock R07, gateway assíncrono e "Meus ingressos")
- **Wave 4 (Execução Paralela em branches/worktrees separadas + PRs no GitHub)**: `F04`, `F05`, `F06`

## 6. Critérios Cross-Feature (1 por dependência do grafo)

| ID | Dependência | Regras | Critério Cross-Feature | Coberto no Contrato |
|---|---|---|---|---|
| `XF-01` | `F02 -> F01` | R13 | Organizador B e Participante autenticados pela `F01` não veem eventos do Organizador A na lista nem conseguem acessar `/api/organizer/events/:eventId` ou `/organizer/events/:eventId` da `F02`. | `F02` |
| `XF-02` | `F03 -> F01` | R06, R09 | Participante recém-cadastrado na `F01` realiza compra na vitrine pela `F03` e vê apenas seus ingressos em "Meus ingressos" (evento, status e código). | `F03` |
| `XF-03` | `F03 -> F02` | R02, R03, R05, R07 | Compra na `F03` só funciona em evento publicado pela `F02`, reduz `availableSeats` exibido na vitrine da `F02` e impede que `F02` reduza `capacity` abaixo das vagas ocupadas. | `F03` |
| `XF-04` | `F04 -> F02` | R02, R05 | `GET /api/partner/events` da `F04` oculta rascunhos da `F02`, lista publicados com `availableSeats` e `priceCents` exatos, e `POST` rejeita rascunho com `404 event_not_available`. | `F04` |
| `XF-05` | `F04 -> F03` | R06, R07, R08 | Compras simultâneas via `F04` acionam o lock e gateway da `F03`, retornando exatamente 5x `202` e 25x `409 sold_out` em evento de lotação 5, com transição `pending` -> `confirmed`/`declined` visível em `GET /api/partner/tickets/:ticketId` e liberação de vaga na recusa. | `F04` |
| `XF-06` | `F05 -> F01` | R13 | Apenas o organizador autenticado (`F01`) dono do evento consegue consultar o painel e executar check-in (`F05`); outro organizador, participante e visitante recebem erro de autorização. | `F05` |
| `XF-07` | `F05 -> F02` | R03, R04, R12 | A página de gestão `/organizer/events/:eventId` da `F02` renderiza o painel e o check-in da `F05`, refletindo aumentos de lotação e receita calculada com o preço vigente de cada compra antes/depois de edição na `F02`. | `F05` |
| `XF-08` | `F05 -> F03` | R09, R10, R12 | Painel da `F05` contabiliza juntas vendas da vitrine (`F03`) e da API (`F04`), e o check-in valida códigos gerados pela `F03` (inclusive bloqueando código de outro evento e ingresso recusado/pendente conforme R10). | `F05` |
| `XF-09` | `F06 -> F01` | R13 | Apenas o organizador dono do evento (`F01`) consegue cancelar o evento na `F06`; Organizador B, participante e visitante recebem `403`/`401`. | `F06` |
| `XF-10` | `F06 -> F02` | R02, R05, R11 | Após cancelamento na `F06`, o evento desaparece da vitrine (`F02`) e da API (`F04`), bloqueia edição/republicação na `F02`, recusa compras com `404 event_not_available` e exibe `availableSeats = 0`. | `F06` |
| `XF-11` | `F06 -> F03` | R10, R11, R12 | Após cancelamento na `F06`, ingressos `confirmed` da `F03` viram `refunded` e `pending` viram `cancelled` em <= 10s, respostas tardias do gateway da `F03` (cartão `0003`) não alteram o status, o painel (`F05`) zera confirmados/pendentes/receita e contabiliza estornados, e o check-in (`F05`) informa `Evento cancelado`. | `F06` |

## 7. Fora de Escopo

- Deploy em nuvem ou qualquer ambiente além do local via Docker.
- Integração com gateway de pagamento real, envio de e-mails ou notificações push/SMS.
- Aplicativo mobile e requisitos estéticos/visuais avançados.
- Auto-cadastro de organizadores pela interface do produto.
- Compra de múltiplos ingressos em uma única transação, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real via WebSocket/SSE (recarregar a página para ver o novo status é suficiente).
- Conversão avançada de fusos horários (uso de ISO-8601/UTC consistente com datas futuras).
