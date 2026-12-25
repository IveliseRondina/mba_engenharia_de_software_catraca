# Plano — F01: Identidade, Autenticação e Controle de Acesso

1. Criar migration `001_users.sql` com tabela `users` e índice único em `LOWER(email)`.
2. Implementar utilitários de senha (`scrypt`) e token de sessão HMAC em `src/server/auth/crypto.ts`.
3. Implementar middlewares `attachUser`, `requireAuth`, `requireOrganizer` e `requireParticipant` em `src/server/auth/middleware.ts`.
4. Implementar rotas `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me` em `src/server/routes/auth.ts`.
5. Implementar script de seed idempotente `src/server/db/seed.ts` com Organizador A, Organizador B e Participante da seed, executável no boot do container e via `npm run seed`.
6. Implementar frontend base (`AuthContext`, `Navbar`, páginas `/login` e `/register`, guarda de rota para `/organizer/*`).
7. Escrever testes automatizados cobrindo cadastro, login, logout, idempotência da seed e bloqueio de acesso à área de organizador (R13).
