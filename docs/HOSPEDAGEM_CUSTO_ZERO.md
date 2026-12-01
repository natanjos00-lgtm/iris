# Hospedagem da ÍRIS — regra de custo zero

## Estado atual confirmado

A ÍRIS está acessível em:

- Produção: https://iris.natanjos00.workers.dev
- Repositório fonte: `natanjos00-lgtm/iris` (privado)
- Plataforma: Cloudflare Workers com assets estáticos (não Cloudflare Pages)
- Branch observada no painel: `main`

O painel do Cloudflare mostrou uma implantação vinculada ao commit da branch `main` com status **Ready**. Isso confirma que o vínculo GitHub → Cloudflare está ativo e que houve pelo menos uma implantação acionada pelo repositório. Ainda é necessário observar um novo commit normal para comprovar o ciclo completo de atualização automática.

## Configuração observada no painel

- Diretório raiz: `/`
- Comando de build: nenhum
- Comando de implantação: `npx wrangler deploy`
- Variáveis de build: nenhuma
- URL `workers.dev` ativa.

**Importante:** o script `npm run build` e a pasta `dist/` existem no repositório, mas o painel não estava executando esse comando na última captura. Não mudar o comando de build nem adicionar configuração Wrangler sem validar primeiro como os assets estáticos atuais estão sendo empacotados. Não criar outro Worker nem trocar o endereço de produção sem plano de rollback.

## Custos e limites

- Manter somente recursos gratuitos e assets estáticos.
- O painel informou que requisições para esse tipo de Worker com assets estáticos são servidas sem cobrança.
- Não ativar Workers Paid, R2, domínio pago, add-ons, serviços por uso ou qualquer upgrade.
- Não cadastrar cartão nem habilitar faturamento.
- O Supabase e os provedores de IA são serviços separados: a gratuidade total depende dos respectivos planos, limites e consumo. Isso ainda não foi auditado integralmente.
- Se a plataforma solicitar upgrade ou método de pagamento, interromper.

## Testes já realizados

- Repositório privado confirmado.
- URL `workers.dev` abre a tela de autenticação.
- Login Google concluído: os logs do Supabase registraram autorização e callback com resposta HTTP 302 e o ID do usuário existente.
- Após a autenticação, a usuária abriu diretamente a URL de produção e confirmou que o painel abriu.
- Após o callback, foram observadas leituras HTTP 200 das tabelas `items` e `fin` no Supabase.

Consulte [Validação pós-publicação](VALIDACAO_POS_PUBLICACAO_2026-12-01.md) para o escopo e as pendências.

## Próximas verificações seguras

1. Fazer um commit documental pequeno e confirmar que o Cloudflare inicia uma implantação da branch `main` e termina em **Ready**.
2. Confirmar que a URL de produção continua abrindo depois dessa implantação.
3. Validar, com a usuária, leitura e gravação controlada de um item de teste e sua remoção.
4. Validar separadamente financeiro, aprovações, IA, Gmail/Agenda, House to Home e notificações. Não presumir que estão funcionais apenas porque o painel abre.
5. Antes de alterar a configuração de build, inspecionar os arquivos de assets e testar o artefato fora da produção.

## Regra permanente

**Teto de custo adicional: R$ 0,00.** Nenhuma conveniência, integração, hospedagem ou modelo de IA justifica violar esse limite.
