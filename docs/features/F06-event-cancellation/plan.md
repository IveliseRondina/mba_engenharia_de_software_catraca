# Plano — F06: Cancelamento Irreversível de Evento e Reconciliação com Gateway

1. Implementar `src/server/services/cancellationService.ts` com transação `SELECT ... FOR UPDATE` transicionando evento para `cancelled`, tickets `confirmed` -> `refunded` e `pending` -> `cancelled`.
2. Reforçar `gatewayService.ts` (se necessário) garantindo que o `UPDATE` de resposta do gateway só altere tickets `pending` de eventos `published`.
3. Implementar rota `POST /api/organizer/events/:eventId/cancel` em `src/server/routes/cancellation.ts` e registrá-la em `src/server/app.ts`.
4. Atualizar página de gestão `/organizer/events/:eventId` (`EventManagePage.tsx`) com botão de cancelar evento publicado e estado bloqueado (sem edição) para evento cancelado.
5. Escrever testes automatizados validando:
   - Autorização (XF-09: apenas organizador dono cancela);
   - Irreversibilidade, saída da vitrine/API, `404 event_not_available` em novas compras e bloqueio de edição/republicação (XF-10);
   - Transição `confirmed -> refunded` e `pending -> cancelled` em <= 10s, imunidade a resposta tardia do gateway (cartão `0003`), painel zerado com estornados corretos e check-in `Evento cancelado` (XF-11).
