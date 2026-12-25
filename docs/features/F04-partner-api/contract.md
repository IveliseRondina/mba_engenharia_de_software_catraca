# Contrato — F04: API de Parceiros (`/api/partner/*`)

## Pré-requisitos de Ambiente
- Ambiente subido com `./scripts/up.sh`.
- F01, F02 e F03 implementadas.
- Chave de parceiro configurada (`X-Api-Key`).

## Itens Verificáveis

| Item | Descrição | Verificação | Resultado Esperado |
|---|---|---|---|
| `C-F04-01` | Autenticação `X-Api-Key` nas 3 rotas | Chamar `GET /api/partner/events`, `POST /api/partner/events/:id/purchases` e `GET /api/partner/tickets/:id` sem cabeçalho e com chave errada | Todas retornam `401` com `{"error":"unauthorized"}`. |
| `C-F04-02` | Listagem de eventos e bloqueio de rascunho (R02, R05 / XF-04) | Criar evento rascunho -> `GET /api/partner/events` e `POST .../purchases` -> publicar -> `GET /api/partner/events` | Rascunho não aparece na listagem e `POST` retorna `404 {"error":"event_not_available"}`; publicado aparece com `{ id, name, startsAt, priceCents, availableSeats }`. |
| `C-F04-03` | Ordem de validação na compra e consulta de ingresso | `POST` com cartão `"123"` (mesmo em evento inexistente) -> `422 invalid_request`; `POST` em evento inexistente com payload válido -> `404 event_not_available`; `GET /api/partner/tickets/inexistente` -> `404 ticket_not_found`; `GET` de ticket da vitrine -> `200` com `checkedIn` | Todos os códigos HTTP e payloads JSON seguem o contrato fixo. |
| `C-F04-04` | Concorrência e ciclo assíncrono do gateway via API (R06, R07, R08 / XF-05) | Disparar 30 compras simultâneas em evento lotação 5; testar também cartão `0002`/`0004` verificando `availableSeats` durante `pending` e após `declined` | Exatamente 5x `202` e 25x `409 {"error":"sold_out"}`; `GET /api/partner/tickets/:id` transiciona para `confirmed`/`declined` e vaga é liberada em caso de recusa. |

## Mapeamento PRD -> Contrato

| Critério PRD | Regras | Itens do Contrato |
|---|---|---|
| `AC-F04-01` | - | `C-F04-01` |
| `AC-F04-02` | R02, R05 | `C-F04-02` |
| `AC-F04-03` | R06, R07, R08 | `C-F04-03`, `C-F04-04` |
| `XF-04` | R02, R05 | `C-F04-02` |
| `XF-05` | R06, R07, R08 | `C-F04-04` |
