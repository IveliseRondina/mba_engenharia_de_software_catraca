# Contrato — F01: Identidade, Autenticação e Controle de Acesso

## Pré-requisitos de Ambiente
- Ambiente subido com `./scripts/up.sh` (PostgreSQL + App acessíveis em `http://localhost:3000`).
- Banco migrado e seed executada automaticamente no startup.

## Itens Verificáveis

| Item | Descrição | Verificação | Resultado Esperado |
|---|---|---|---|
| `C-F01-01` | Cadastro, login, sessão e logout de participante | `POST /api/auth/register`, `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/login` | Cadastro retorna `201`, `/me` retorna o participante com `role: "participant"`, logout limpa sessão (`/me` retorna `null`), login volta a autenticar. |
| `C-F01-02` | Idempotência da seed e login das contas padrão | Rodar seed 2x consecutivas + `POST /api/auth/login` com Organizador A, Organizador B e Participante da seed | Seed completa sem erro nas 2 execuções; os 3 logins retornam `200` com os papéis corretos (`organizer`, `organizer`, `participant`). |
| `C-F01-03` | Bloqueio da área de organizador para visitante e participante (R13) | Acessar rota protegida `GET /api/organizer/events` (ou rota protegida de organizador) sem cookie e com cookie de participante; verificar guarda de UI em `/organizer` | Visitante recebe `401`, participante recebe `403`, e UI não exibe conteúdo de organizador para ambos. |

## Mapeamento PRD -> Contrato

| Critério PRD | Regras | Itens do Contrato |
|---|---|---|
| `AC-F01-01` | - | `C-F01-01` |
| `AC-F01-02` | - | `C-F01-02` |
| `AC-F01-03` | R13 | `C-F01-03` |
