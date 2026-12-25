# Plano — F04: API de Parceiros (`/api/partner/*`)

1. Criar middleware `requirePartnerApiKey` em `src/server/auth/partnerAuth.ts`.
2. Implementar rotas `GET /api/partner/events`, `POST /api/partner/events/:eventId/purchases` e `GET /api/partner/tickets/:ticketId` em `src/server/routes/partner.ts`.
3. Registrar o plugin de rotas de parceiros no servidor Fastify (`src/server/app.ts`).
4. Escrever testes automatizados cobrindo:
   - `401 unauthorized` sem chave e com chave inválida nas 3 rotas;
   - Ordem de erros na compra (`422 invalid_request` -> `404 event_not_available` -> `409 sold_out`);
   - Contrato JSON exato das 3 rotas e `404 ticket_not_found`;
   - Integração com F02 (rascunho oculto, publicado visível com `availableSeats`) e F03 (rajada de 30 compras simultâneas -> 5x `202` + 25x `409`, atualização via gateway e liberação de vaga na recusa).
