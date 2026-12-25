# Plano — F03: Motor de Compras, Gateway Simulado, Concorrência e "Meus Ingressos"

1. Criar migration `003_tickets.sql` com tabela `tickets` e índices.
2. Atualizar `EventService` (`F02`) para consultar `occupiedSeats` real na tabela `tickets` (`status IN ('pending', 'confirmed')`) e bloquear redução de `capacity` abaixo de `occupiedSeats` sob lock `FOR UPDATE`.
3. Implementar `src/server/services/gatewayService.ts` com validação de 16 dígitos, regras dos finais `0001`/`0002`/`0003`/`0004`/outros e update condicional `WHERE status = 'pending'`.
4. Implementar `src/server/services/purchaseService.ts` com transação `SELECT ... FOR UPDATE`, geração de código único e disparo pós-commit do gateway.
5. Implementar rotas `POST /api/events/:eventId/purchases` e `GET /api/me/tickets` em `src/server/routes/purchases.ts`.
6. Atualizar vitrine (`/`) com fluxo de compra + estado `Ingressos esgotados`, e criar página `/my-tickets` com rótulos de status em português e código único.
7. Escrever testes automatizados incluindo teste de concorrência (30 compras simultâneas em evento de lotação 5 -> 5x 202, 25x 409), fluxo de recusa liberando vaga, snapshot de preço e integração com F01/F02 (XF-02, XF-03).
