# Plano — F02: Gestão de Eventos e Vitrine Pública

1. Criar migration `002_events.sql` definindo a tabela `events` (e índice por `organizer_id` e `status`).
2. Implementar serviço `src/server/services/eventService.ts` com criação, listagem pública, listagem do organizador, busca por id com ownership check, edição (R01, R03) e publicação (R02).
3. Implementar rotas `/api/events*` e `/api/organizer/events*` em `src/server/routes/events.ts`.
4. Implementar páginas frontend:
   - Vitrine pública (`/`)
   - Lista e criação de eventos do organizador (`/organizer`)
   - Página de gestão de evento (`/organizer/events/:eventId`) com edição e publicação
5. Escrever testes automatizados validando R01, R02, R03, R04, R05 e R13 (incluindo XF-01 com Organizador B e Participante).
