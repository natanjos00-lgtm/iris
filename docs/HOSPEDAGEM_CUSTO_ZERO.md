# Hospedagem da ÍRIS — regra de custo zero

## Decisão

Usar **Cloudflare Pages no plano Free**, conectado diretamente ao repositório privado `natanjos00-lgtm/iris`.

A documentação oficial confirma:
- Pages aceita repositórios GitHub privados e públicos na integração Git.
- O plano Free oferece até 500 builds por mês e um build simultâneo.
- O domínio `*.pages.dev` é fornecido sem necessidade de comprar domínio próprio.

Referências oficiais:
- https://developers.cloudflare.com/pages/configuration/git-integration/
- https://developers.cloudflare.com/pages/platform/limits/
- https://developers.cloudflare.com/pages/

## Configuração do projeto

Ao criar o projeto Pages:
- Provedor: GitHub
- Repositório: `natanjos00-lgtm/iris`
- Branch de produção: `main`
- Framework preset: None
- Build command: `npm run build`
- Build output directory: `dist`
- Root directory: `/`
- Variáveis de ambiente: nenhuma necessária para o build estático atual.

O script `scripts/build.mjs` copia somente a PWA e seus recursos estáticos para `dist/`. O código de Edge Functions, migrações, documentação e arquivos ZIP não é publicado.

## Limites de custo

- Selecionar somente o plano Free.
- Não adicionar cartão ou contratar Workers Paid, R2, domínio pago ou qualquer add-on.
- Não ativar produto que possa gerar cobrança por uso.
- Não migrar banco ou IA por causa da hospedagem.
- Se o provedor solicitar upgrade, método de pagamento ou ativação de recurso pago, interromper e reavaliar antes de continuar.

## Dependências existentes

O Supabase continua sendo o backend atual. A gratuidade total da operação depende de permanecer dentro dos limites gratuitos do projeto Supabase e dos provedores de IA já configurados. O build/hospedagem estática no Cloudflare Pages não deve introduzir nova cobrança.

## Pendências para concluir a publicação

A criação do projeto e a autorização do GitHub exigem login na conta Cloudflare da proprietária. Após conectar:
1. Confirmar que o repositório privado aparece.
2. Criar o projeto com os parâmetros acima.
3. Esperar o primeiro deploy.
4. Testar a URL `pages.dev`, login, rotas, recursos, service worker e OAuth Google.
5. Atualizar os URIs autorizados do Google somente após confirmar o domínio final.
6. Não considerar concluído até passar os testes no celular e desktop.

## Regra permanente

**Teto de custo adicional: R$ 0,00.** Nenhuma conveniência, integração, hospedagem ou modelo de IA justifica violar esse limite.
