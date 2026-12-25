# Contrato — F05: Check-in e Painel do Organizador

## Pré-requisitos de Ambiente
- Ambiente subido com `./scripts/up.sh`.
- F01, F02 e F03 implementadas.

## Itens Verificáveis

| Item | Descrição | Verificação | Resultado Esperado |
|---|---|---|---|
| `C-F05-01` | Precedência e mensagens exatas do check-in (R10 / XF-08) | Executar `POST /api/organizer/events/:E1/check-in` com: (a) código `ZZZZZZZZ` e código de outro evento E2; (b) ingresso `declined`/`pending`; (c) ingresso `confirmed` C1 (1ª vez); (d) C1 (2ª vez); (e) ingresso em evento cancelado | Retorna exatamente: `Ingresso inválido para este evento`, `Ingresso não confirmado`, `Entrada liberada`, `Ingresso já utilizado`, `Evento cancelado`. |
| `C-F05-02` | Painel de métricas somando vitrine + API e receita por preço vigente (R03, R05, R12 / XF-07, XF-08) | Comprar 2 ingressos a R$ 100 (1 vitrine + 1 API), alterar preço para R$ 150, comprar 1 ingresso a R$ 150, fazer check-in em 1; consultar `GET /api/organizer/events/:E1/dashboard` e UI `/organizer/events/:E1` | `confirmed: 3`, `pending: 0`, `checkedIn: 1`, `availableSeats: 0`, `revenueCents: 35000` (R$ 350,00), `refunded: 0`. |
| `C-F05-03` | Autorização no painel e check-in (R13 / XF-06) | Chamar `/dashboard` e `/check-in` do evento de Organizador A como Organizador B, Participante e visitante | `403` para Organizador B e Participante, `401` para visitante. |

## Mapeamento PRD -> Contrato

| Critério PRD | Regras | Itens do Contrato |
|---|---|---|
| `AC-F05-01` | R10 | `C-F05-01` |
| `AC-F05-02` | R12, R03, R05 | `C-F05-02` |
| `XF-06` | R13 | `C-F05-03` |
| `XF-07` | R03, R04, R12 | `C-F05-02` |
| `XF-08` | R09, R10, R12 | `C-F05-01`, `C-F05-02` |
