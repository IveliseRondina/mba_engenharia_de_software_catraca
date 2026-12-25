# Contrato — F03: Motor de Compras, Gateway Simulado, Concorrência e "Meus Ingressos"

## Pré-requisitos de Ambiente
- Ambiente subido com `./scripts/up.sh` (modo padrão do gateway, `GATEWAY_DELAY_SCALE=1`).
- F01 e F02 implementadas.

## Itens Verificáveis

| Item | Descrição | Verificação | Resultado Esperado |
|---|---|---|---|
| `C-F03-01` | Compra na vitrine, gateway 0001 e "Meus ingressos" (R06, R08, R09 / XF-02) | Participante novo compra evento publicado com `4000000000000001`; consulta `GET /api/me/tickets` imediatamente e após 5s | Resposta imediata `202 pending` com código único; em "Meus ingressos" aparece `pendente` e em <= 5s `confirmado` com evento, status e código. |
| `C-F03-02` | Vaga ocupada enquanto `pending` e liberada após `declined` (R05, R06, R08) | Comprar com cartão `4000000000000002` (ou `0004`); verificar `availableSeats` antes e depois da resposta do gateway | Enquanto `pending`, `availableSeats` decrementa em 1; após gateway recusar (`declined`), `availableSeats` volta ao valor anterior. |
| `C-F03-03` | Esgotado e concorrência sem overselling (R07 / XF-03) | Evento lotação 5 com 30 compras simultâneas; verificar também UI da vitrine com `availableSeats = 0` e tentativa de reduzir lotação abaixo de vagas ocupadas na F02 | Exatamente 5x `202` e 25x `409 sold_out`; vitrine exibe `Ingressos esgotados`; redução de lotação abaixo de vagas ocupadas retorna `422`. |
| `C-F03-04` | Validação de cartão e snapshot de preço (R03, R06) | Tentar comprar com cartão `123` (rejeitado `422` sem criar ticket); comprar a R$ 100, editar evento para R$ 150, comprar outro ingresso | Cartão inválido retorna `422`; primeiro ingresso mantém `priceCents = 10000`, segundo grava `priceCents = 15000`. |

## Mapeamento PRD -> Contrato

| Critério PRD | Regras | Itens do Contrato |
|---|---|---|
| `AC-F03-01` | R06, R08, R09 | `C-F03-01`, `C-F03-02` |
| `AC-F03-02` | R05, R07 | `C-F03-02`, `C-F03-03` |
| `AC-F03-03` | R03 | `C-F03-04` |
| `XF-02` | R06, R09 | `C-F03-01` |
| `XF-03` | R02, R03, R05, R07 | `C-F03-03`, `C-F03-04` |
