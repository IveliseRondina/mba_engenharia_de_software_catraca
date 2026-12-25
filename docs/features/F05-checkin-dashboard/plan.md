# Plano — F05: Check-in e Painel do Organizador

1. Implementar `src/server/services/dashboardService.ts` com a query agregada de R12 (`confirmed`, `pending`, `checkedIn`, `availableSeats`, `revenueCents`, `refunded`).
2. Implementar `src/server/services/checkinService.ts` com a transação e árvore de decisão exata de R10.
3. Implementar rotas `GET /api/organizer/events/:eventId/dashboard` e `POST /api/organizer/events/:eventId/check-in` em `src/server/routes/organizerOps.ts` e registrá-las em `src/server/app.ts`.
4. Criar componentes frontend `EventDashboard.tsx` e `EventCheckIn.tsx` e integrá-los na página de gestão `/organizer/events/:eventId` (`EventManagePage.tsx`).
5. Escrever testes automatizados validando:
   - Todos os 5 casos de R10 na ordem exata (inclusive código de outro evento, evento cancelado, ingresso recusado/pendente, reutilização e liberação);
   - Todos os 6 campos de R12 somando vitrine + API e respeitando preço vigente por compra (R03);
   - Isolamento de acesso (XF-06) e integração com F02/F03 (XF-07, XF-08).
