# Validação pós-publicação da ÍRIS — 2026-12-01

## Resultado geral

A aplicação está publicada e o acesso foi recuperado no endereço Cloudflare Workers:

`https://iris.natanjos00.workers.dev`

O repositório `natanjos00-lgtm/iris` permanece privado.

## Evidências verificadas

| Item | Evidência | Resultado |
|---|---|---|
| Privacidade do repositório | Metadados GitHub retornaram `visibility: private` | Confirmado |
| Implantação Cloudflare | Painel mostrou implantação da branch `main` como `Ready` | Confirmado na captura |
| Frontend | A URL `workers.dev` exibiu a tela de login | Confirmado pela usuária |
| Google OAuth | Supabase registrou `/auth/v1/authorize` com `redirect_to=https://iris.natanjos00.workers.dev/` | Confirmado |
| Callback Google | Supabase registrou `/auth/v1/callback`, HTTP 302, com ID do usuário | Autenticação concluída |
| Dados | Após o callback, leituras REST de `items` e `fin` responderam HTTP 200 | Leituras confirmadas |
| Painel | A usuária abriu novamente a URL de produção e confirmou que o painel abriu | Confirmado |

## Diagnóstico do incidente de login

O endereço antigo do GitHub Pages retornava 404, mas não era o destino solicitado pelo botão Google. Os logs do Supabase demonstraram que o app enviou corretamente o endereço Cloudflare em `redirect_to`, o Google autenticou a conta e o callback do Supabase reconheceu o usuário.

O erro 404 foi observado numa navegação que terminou no domínio antigo do GitHub Pages. A sessão foi posteriormente recuperada ao abrir diretamente a URL Cloudflare. Não foi necessário alterar o provedor Google nem o banco de dados para recuperar o acesso.

## Configuração de publicação observada

- Cloudflare Workers com assets estáticos.
- Diretório raiz `/`.
- Build command: nenhum.
- Deploy command: `npx wrangler deploy`.
- Branch: `main`.
- URL: `iris.natanjos00.workers.dev`.

O painel informou que requisições para Workers com apenas assets estáticos são servidas sem cobrança. Isso não comprova que todos os serviços externos da ÍRIS (Supabase e provedores de IA) tenham custo total zero; seus planos e consumo precisam ser monitorados separadamente.

## Limites desta validação

A autenticação e a abertura do painel foram confirmadas. As leituras HTTP 200 provam acesso de leitura às tabelas consultadas, mas não comprovam todas as operações de escrita nem o funcionamento de cada módulo.

Ainda não foram executados testes funcionais completos de:
- criação, edição e exclusão de tarefas;
- inclusão e edição de lançamentos financeiros;
- persistência e idempotência da central de aprovações;
- chamada de IA pela função `chat`;
- integração Gmail e Google Agenda via OAuth próprio;
- leitura do House to Home (depende de sessão própria);
- notificações push;
- instalação PWA, ícones, modo offline e service worker em diferentes aparelhos.

## Próxima etapa recomendada

Confirmar uma implantação automática após commit documental e depois executar testes funcionais pequenos, reversíveis e com dados identificados como teste. Não alterar configurações de produção nem executar migrações/deploy de backend durante essa validação.
