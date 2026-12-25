# Contrato — F02: Gestão de Eventos e Vitrine Pública

## Pré-requisitos de Ambiente
- Ambiente subido com `./scripts/up.sh`.
- F01 implementada e seed carregada (Organizador A, Organizador B, Participante).

## Itens Verificáveis

| Item | Descrição | Verificação | Resultado Esperado |
|---|---|---|---|
| `C-F02-01` | Validação de campos e data futura (R01) | `POST /api/organizer/events` e `PATCH` com data de ontem, lotação 0 e preço 0 | Todos rejeitados com `422`. Evento válido retorna `201` em status `draft`. |
| `C-F02-02` | Ciclo rascunho -> publicado e vitrine (R02, R05) | Criar evento E1 sem publicar -> consultar `GET /api/events` -> publicar E1 -> consultar `GET /api/events` | E1 não aparece enquanto `draft`; após `publish`, aparece em `GET /api/events` e na vitrine `/` com `availableSeats` igual à lotação. |
| `C-F02-03` | Página de gestão com URL própria e edição (R03, R04) | Acessar `/organizer/events/:eventId` como Organizador A; editar preço e aumentar lotação; tentar reduzir lotação abaixo das vagas ocupadas | Edição de preço e aumento de lotação aceitos (`200`); redução abaixo das vagas ocupadas rejeitada (`422`). |
| `C-F02-04` | Isolamento entre organizadores e bloqueio a não-organizadores (R13 / XF-01) | Como Organizador B, listar `GET /api/organizer/events` e acessar `GET /api/organizer/events/:E1` e UI `/organizer/events/:E1`; repetir como Participante e visitante | Lista de B não mostra E1; acesso direto retorna `403` (B e participante) ou `401` (visitante) e UI não exibe nenhum dado de E1. |

## Mapeamento PRD -> Contrato

| Critério PRD | Regras | Itens do Contrato |
|---|---|---|
| `AC-F02-01` | R01 | `C-F02-01` |
| `AC-F02-02` | R02, R05 | `C-F02-02` |
| `AC-F02-03` | R04 | `C-F02-03` |
| `AC-F02-04` | R03 | `C-F02-03` |
| `XF-01` | R13 | `C-F02-04` |
