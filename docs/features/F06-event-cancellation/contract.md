# Contrato — F06: Cancelamento Irreversível de Evento e Reconciliação com Gateway

## Pré-requisitos de Ambiente
- Ambiente subido com `./scripts/up.sh`.
- F01, F02 e F03 implementadas (e integração com F04/F05 verificada).

## Itens Verificáveis

| Item | Descrição | Verificação | Resultado Esperado |
|---|---|---|---|
| `C-F06-01` | Autorização para cancelamento (R13 / XF-09) | Chamar `POST /api/organizer/events/:E3/cancel` como Organizador B, Participante e visitante | `403` para B e Participante; `401` para visitante; evento permanece `published`. |
| `C-F06-02` | Cancelamento irreversível, remoção da vitrine/API e bloqueios (R02, R05, R11 / XF-10) | Como Organizador A, cancelar evento publicado E3; checar `GET /api/events`, `GET /api/partner/events`, `POST /api/partner/events/:E3/purchases`, `PATCH /api/organizer/events/:E3`, `POST .../publish` e UI `/organizer/events/:E3` | E3 sai da vitrine e da API; nova compra retorna `404 {"error":"event_not_available"}`; edição e republicação retornam `409`; UI não permite editar; `availableSeats` é `0`. |
| `C-F06-03` | Transição de ingressos e proteção contra resposta tardia do gateway (R10, R11, R12 / XF-11) | Comprar T5 com cartão `0003` (lento) e T6 com `0001` (rápido); esperar T6 `confirmed`; cancelar E3 antes de T5 responder; verificar status em <= 10s e novamente após resposta tardia do gateway; verificar painel e check-in de C6 | T6 vira `refunded` e T5 vira `cancelled` em <= 10s; após o gateway de T5 responder, T5 continua `cancelled`; painel exibe `confirmed: 0, pending: 0, checkedIn: 0, availableSeats: 0, revenueCents: 0, refunded: 1`; check-in de C6 retorna `Evento cancelado`. |

## Mapeamento PRD -> Contrato

| Critério PRD | Regras | Itens do Contrato |
|---|---|---|
| `AC-F06-01` | R11, R02, R05 | `C-F06-02` |
| `AC-F06-02` | R11 | `C-F06-03` |
| `XF-09` | R13 | `C-F06-01` |
| `XF-10` | R02, R05, R11 | `C-F06-02` |
| `XF-11` | R10, R11, R12 | `C-F06-03` |
