# Spec — F01: Identidade, Autenticação e Controle de Acesso

## Decisões Técnicas
- **Persistência**: Tabela `users` no PostgreSQL com colunas: `id` (`TEXT PRIMARY KEY`, ex: `usr_...`), `name` (`TEXT NOT NULL`), `email` (`TEXT NOT NULL UNIQUE`), `password_hash` (`TEXT NOT NULL`, scrypt com salt via `node:crypto`), `role` (`TEXT NOT NULL CHECK (role IN ('organizer', 'participant'))`), `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT NOW()`).
- **Sessão**: Cookie `HttpOnly`, `SameSite=Lax`, `Path=/` chamado `catraca_session` contendo token assinado HMAC-SHA256 (`base64url(payload).sig`) com `userId`, `role`, `email`, `name` e `exp` (7 dias), usando segredo `SESSION_SECRET` (com fallback seguro apenas para ambiente local padrão).
- **Rotas de API**:
  - `POST /api/auth/register`: cria usuário com `role = 'participant'`, valida nome não vazio, e-mail válido e senha >= 6 caracteres. Rejeita e-mail duplicado com `409 {"error":"email_already_exists"}`. Já autentica via cookie e retorna `201`.
  - `POST /api/auth/login`: valida `email` e `password`, retorna `200` com `{ id, name, email, role }` e seta cookie `catraca_session`; credenciais inválidas retornam `401 {"error":"invalid_credentials"}`.
  - `POST /api/auth/logout`: limpa cookie e retorna `200 {"ok":true}`.
  - `GET /api/auth/me`: retorna `200 { user }` se autenticado ou `200 { user: null }` se visitante.
- **Middlewares**:
  - `attachUser`: lê cookie válido e popula `request.user`.
  - `requireAuth`: exige `request.user`, senão `401 {"error":"unauthorized"}`.
  - `requireOrganizer`: exige `request.user?.role === 'organizer'`; sem login retorna `401`, com papel diferente retorna `403 {"error":"forbidden"}`.
  - `requireParticipant`: exige `request.user?.role === 'participant'`; sem login retorna `401`, com papel diferente retorna `403 {"error":"forbidden"}`.
- **Seed Idempotente (`src/server/db/seed.ts`)**:
  - Usa `INSERT ... ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role` para garantir idempotência.
  - Contas fixas documentadas no README:
    - Organizador A: `org-a@catraca.local` / `orgA123!` (`id: 'usr_org_a'`)
    - Organizador B: `org-b@catraca.local` / `orgB123!` (`id: 'usr_org_b'`)
    - Participante Seed: `participante@catraca.local` / `part123!` (`id: 'usr_part_seed'`)
- **Interface**:
  - Páginas `/login` e `/register`, barra de navegação global exibindo estado autenticado, link "Meus ingressos" (participante), link "Área do Organizador" (organizador) e botão "Sair".
  - Proteção de rota no cliente para `/organizer/*`: visitante ou participante vê mensagem de acesso negado / redirecionamento sem expor dados.
