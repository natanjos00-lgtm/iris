# ÍRIS

Assistente pessoal (Pessoal, Trabalho, Faculdade e Financeiro). Aplicativo web/PWA com frontend estático e backend Supabase. O código-fonte é mantido em repositório privado.

## Publicação (Cloudflare Workers — assets estáticos)

A ÍRIS está publicada em **https://iris.natanjos00.workers.dev**, com o repositório privado `natanjos00-lgtm/iris` conectado ao fluxo de builds do Cloudflare Workers. A tela de produção mostrou uma implantação automática da branch `main` com status **Ready**. O projeto aparece como Worker com assets estáticos; o painel informou que requisições desse tipo de Worker são servidas sem cobrança.

Configuração observada no painel: diretório raiz `/`, sem comando de build e comando de implantação `npx wrangler deploy`. Não confundir com Cloudflare Pages: o endereço atual é `workers.dev`, não `pages.dev`. O script `npm run build` existe no repositório, mas não estava configurado como etapa do build no painel na última verificação.

Consulte [Hospedagem — regra de custo zero](docs/HOSPEDAGEM_CUSTO_ZERO.md) e [Validação pós-publicação](docs/VALIDACAO_POS_PUBLICACAO_2026-12-01.md).

**Regra obrigatória:** não contratar plano, não cadastrar cartão, não ativar recurso pago. Teto de custo adicional: R$ 0,00.

## Estrutura

- `index.html`: o app (mesmo da versão do Claude).
- `adapter.js`: faz o Supabase responder à interface de dados que o app já usa.
- `config.js`: URL e chave **pública** do Supabase. A chave de verdade (service_role) e a do Gemini nunca entram aqui.
- `supabase/schema.sql`: tabelas `items`, `fintx` e `fin`, com segurança por linha (cada pessoa só enxerga o que é dela).

## O que ainda não funciona nesta versão

- Gmail e Google Agenda (dependiam do Claude). Exigem login do Google próprio.
- Chat com IA e leitura de faturas (dependiam do Claude). Previsto: função do Supabase guardando a chave do Gemini como segredo.

## Estrutura do código (fase 0, nov/2026)

O `index.html` só tem a estrutura da página. O resto fica separado por camada:

| Camada | Arquivos |
| --- | --- |
| Configuração e perfil da dona | `config.js` (chaves públicas e `PERFIL`) |
| Permissões e privacidade | `js/privacidade.js` (esconde CPF, cartões e valores antes da IA), `js/permissoes.js` (o que a IA faz sozinha e o que vira proposta) |
| Memória e banco | `adapter.js` (Supabase), `js/dados.js` |
| Integrações | `js/integracoes/conectores.js` (registro de conectores), `js/integracoes/google.js`, `js/integracoes/casa.js`, `js/integracoes/avisos.js`; `apps-script/` (conector do Google); `supabase/functions/ingest` (recebe o que os conectores leem) |
| Núcleo de inteligência | `js/inteligencia.js` |
| Interface | `js/base.js`, `js/voz.js`, `js/telas/*.js`, `css/iris.css` |
| Inicialização | `js/iniciar.js` |

Os scripts são carregados em ordem, sem ferramenta de build. Mudanças no banco ficam em `supabase/migrations/`.

**Google no app instalado:** a permissão do Google volta pela página `oauth.html`. Ela precisa estar em
"URIs de redirecionamento autorizados" do cliente OAuth no Google Cloud:
`https://SEU-PROJETO.pages.dev/oauth.html`.

## Conectores e central de entrada (fase 1)

O conector do Google roda no Apps Script, na conta da dona, só com permissões de leitura
(`apps-script/appsscript.json`). A cada 30 minutos ele envia e-mails recentes, compromissos dos
próximos 14 dias e arquivos alterados no Drive para a função `ingest`, que confere o token e grava em
`inbox_events`. A tela **Entrada** mostra o que chegou e tem o passo a passo de instalação.

Para um conector novo: uma entrada em `CONECTORES` (`js/integracoes/conectores.js`), uma origem nova
aceita na função `ingest` e na restrição `source` de `inbox_events`.


## Documentação de evolução

- [Plano de evolução da ÍRIS](docs/PLANO_EVOLUCAO_IRIS.md)
- [Auditoria técnica inicial](docs/STATUS_AUDITORIA_2026-11-30.md)

## Créditos
- Avatar 3D da ÍRIS: modelo de exemplo "brunette.glb" do projeto [TalkingHead](https://github.com/met4citizen/TalkingHead), criado no Ready Player Me, licença [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) (uso pessoal, não comercial).
- three.js r128 (MIT).
