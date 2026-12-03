# Agentes da ÍRIS

Agentes são rotinas que trabalham sozinhas no que é **interno** (ler, calcular, organizar, comparar) e deixam o resultado na tela **Agentes** do app. Seguem a Constituição: nada externo sem aprovação, custo adicional R$ 0,00, prestação de contas do que foi e do que não foi feito.

## Como funciona

1. A função `supabase/functions/agentes` roda por agendamento (`pg_cron`, 07:10 e 19:10) ou pelo botão "Verificar agora".
2. Lê os dados da própria usuária no Supabase com a chave de servidor.
3. Calcula com **o mesmo código do app**: a cada execução baixa `js/dados.js` da versão publicada (https://iris.natanjos00.workers.dev, ou `IRIS_APP_URL`). Assim o agente nunca discorda da tela de Finanças.
4. Grava o relatório em `fin` (chave `agentes`), que o app já escuta em tempo real. **Nenhuma tabela nova.**
5. Só manda aviso no celular quando aparece um alerta **novo** de gravidade alta (o mesmo alerta com outro valor não repete).

## Agentes

| Agente | Situação | Faz sozinho | Pede aprovação para |
| --- | --- | --- | --- |
| Finanças | Ativo desde 02/12/2026 (função `agentes` v1, cron `iris-agente-financas`) | Confere limites, parcelas, metas, mês no vermelho, faturas | Nada: só analisa |
| Triagem da Entrada | Planejado | Classificar Gmail, Agenda e Drive em tarefas | Responder, aceitar convites |
| Projetos | Planejado | Apontar projetos parados e próxima ação | Mudar prazos e prioridades |
| Agenda e rotina | Planejado | Resumo do dia, conflitos | Criar ou mover eventos |
| Conhecimento | Planejado | Registrar decisões com origem, data e confiança | Guardar dado sensível |

## Implantação do agente de Finanças

1. `npm run agentes:test`
2. Implantar a função `agentes` (`index.ts`), com verificação de JWT desligada como em `notify` (a função valida o usuário e o segredo de cron por conta própria).
3. Rodar "Verificar agora" no app e conferir o relatório.
4. Aplicar `supabase/sql/agentes_cron.sql`.

Depende do conector do Supabase com acesso ao projeto da ÍRIS. Não usa IA nem serviço pago.
