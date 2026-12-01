# Auditoria técnica — 30/11/2026

## Escopo

Leitura do repositório `natanjos00-lgtm/iris`, do projeto Supabase `iris` e das Edge Functions implantadas. Nenhum dado pessoal de negócio foi alterado, nenhuma tabela foi apagada e nenhuma função de produção foi substituída nesta auditoria.

## Estado confirmado

- Repositório GitHub: **privado**.
- Branch principal: `main`.
- Projeto Supabase: ativo e saudável.
- Tabelas principais `items`, `fintx`, `fin`, `proposals`, `audit_log`, `connectors` e `inbox_events` existem; RLS está habilitado nas tabelas consultadas.
- Realtime está publicado para `items`, `fintx` e `fin`.
- Edge Functions ativas no projeto: `chat`, `tts`, `agenda`, `ingest` e `notify`.
- O banco contém dados existentes. A auditoria não leu nem reproduziu valores financeiros ou conteúdo privado.

## Achados prioritários

### P0 — Reprodutibilidade do projeto

O histórico do Supabase contém nove migrações, enquanto o repositório contém apenas duas em `supabase/migrations`. Há, em particular, duas migrações registradas em 30/11/2026 (`iris_realtime_sync_core_tables` e `harden_push_subscription_policies`) que não estão versionadas no GitHub. Isso impede reconstruir com segurança o estado atual do banco a partir do repositório.

**Ação:** recuperar e versionar o histórico completo das migrações antes de novas alterações estruturais. Não recriar tabelas nem reaplicar SQL por aproximação.

### P0 — Código de produção fora do GitHub

As funções `chat`, `tts` e `agenda` estão implantadas no Supabase, mas não aparecem na estrutura versionada consultada. Apenas `ingest` e `notify` têm pastas correspondentes no repositório.

**Ação:** trazer o código implantado dessas funções para `supabase/functions`, registrar versões e manter deploy reproduzível. Não substituir funções ativas antes de comparar e testar o código integral.

### P1 — Fluxo de aprovação

A função `decide` marca a proposta como aprovada no cliente e, em seguida, executa a ferramenta e atualiza o status. O bloqueio contra clique duplo existe apenas na interface atual. Duas sessões ou uma repetição de requisição podem disputar a mesma proposta.

**Ação:** mover a transição de estado para uma operação transacional/idempotente no servidor, com estados e timestamps validados. A execução externa deve ter chave de idempotência.

### P1 — Custos de IA e fallback

A Edge Function `chat` exige `GEMINI_API_KEY` antes de chegar ao fallback Groq. Portanto, mesmo que exista uma chave Groq válida, o modo Groq isolado não funciona sem a chave Gemini. Também é necessário validar limites de uso e evitar qualquer provedor que possa gerar cobrança fora do orçamento acordado.

**Ação:** explicitar provedor ativo, teto de uso e fallback gratuito; não ativar nem trocar provedor sem verificar a condição de custo zero.

### P1 — Conector Google ainda não validado em produção

A tabela `connectors` contém um registro de teste (`teste_ingest`), com última sincronização em 16/11/2026. Não foi encontrado registro `google_apps_script` ativo. Isso não comprova que o conector Gmail/Agenda/Drive da usuária esteja instalado e sincronizando.

**Ação:** preservar o registro de teste até confirmar se pode ser removido; depois validar instalação real, permissões, execução do gatilho e recebimento de eventos.

### P2 — Alertas do Supabase

O advisor de segurança identificou:
- `notif_log` e `push_cfg` com RLS habilitado, mas sem políticas;
- extensão `pg_net` no schema `public`;
- proteção de senha vazada desabilitada.

A ausência de políticas pode ser intencional para tabelas acessadas somente por funções com chave de servidor. Não criar políticas permissivas para eliminar o alerta. Confirmar grants e caminhos de acesso antes de qualquer ajuste. A proteção contra senhas vazadas pode ser ativada nas configurações de Auth, após avaliar impacto no login.

## Notion

A integração Notion está disponível no diretório de apps, mas ainda não está conectada nesta sessão. O plano de evolução registra os eixos já recuperados — Projetos e Iniciativas, Central de Conhecimento e Constituição da ÍRIS — sem presumir propriedades ou relações das páginas originais. A incorporação fiel depende de conectar o workspace ou compartilhar a página/exportação.

## Próximas ações seguras

1. Confirmar que a publicação PWA continua acessível depois da mudança do repositório para privado.
2. Recuperar e versionar o histórico completo de migrações e Edge Functions.
3. Testar o fluxo de login, sincronização, aprovações, entrada Google e notificações em ambiente de teste.
4. Só então implementar a memória independente e importar a estrutura real do Notion.

## Limites desta auditoria

Esta foi uma auditoria estática e de metadados: não foi executado teste end-to-end no navegador, não foi enviado e-mail, não foi criado evento, não foi acionado push e não foi feito deploy de função.
