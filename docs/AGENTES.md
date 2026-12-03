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

## Conteúdo (ativo desde 02/12/2026)
- Tela `#conteudo` (`js/telas/conteudo.js`). Você dá a ideia; a IA do chat (mesma função `chat`, com a máscara de privacidade) escreve um texto por rede, a frase da imagem e uma sugestão de imagem.
- Imagem: sua foto, card desenhado no próprio aparelho (custo zero) ou imagem gerada por IA em `/api/imagem` (`worker/index.js`, Workers AI, modelo FLUX.1 schnell, cota gratuita diária; no plano gratuito, ao esgotar, falha em vez de cobrar). Só a dona logada pode gerar.
- Publicação: a ÍRIS copia o texto e abre a rede (folha de compartilhar do celular ou o site da rede). **Quem publica é a usuária.** Nada é postado automaticamente. Publicação direta pela API oficial do LinkedIn exigiria um app de desenvolvedora criado por ela (não feito).
- Rascunhos e histórico na tabela `posts` (RLS: só a dona). As imagens não são guardadas no banco.

## Triagem do WhatsApp (ativo desde 02/12/2026)
- Não há leitura automática do WhatsApp pessoal: a API oficial é só para números comerciais e é paga; ferramentas não oficiais violam as regras e arriscam banimento.
- Caminho usado: "Compartilhar com a ÍRIS" (Web Share Target no `manifest.webmanifest` + `sw.js`, funciona com o app instalado no Android) ou "Trazer do WhatsApp" (colar texto/print, funciona também no iPhone).
- A IA resume, sugere ação, remetente e data; vai para `inbox_events` com `source = 'whatsapp'`. A usuária decide na Entrada se vira item. A ÍRIS nunca responde ninguém.

## Worker da Cloudflare
- `wrangler.jsonc` passou a existir: assets estáticos continuam servidos direto; `worker/index.js` só atende `/api/*`. `.assetsignore` tira do ar `docs/`, `supabase/`, `scripts/`, `worker/`, `*.md`, `*.zip` (antes, sem configuração, esses arquivos podiam ser baixados pelo endereço público).

## Ideias do Trello (ativo desde 02/12/2026)
- Função `trello` (Edge Function, `verify_jwt` false, autenticação própria: só a dona ou o cron). API do Trello gratuita.
- A usuária cria uma chave de API num Power-Up dela e autoriza um token **só de leitura** (`scope=read`, `expiration=never`). Chave e token ficam em `conector_segredos` (RLS sem políticas; acesso revogado para anon/authenticated), e o app nunca lê o token de volta.
- Ela escolhe até 60 listas (tocar no nome do quadro marca todas dele). Os cartões abertos vão para a tabela `ideias` (upsert por `external_id`, sem mexer no status). "Usar" preenche a ideia do post e, quando o post é guardado, a ideia fica como `usada`. "Arquivar" só vale na ÍRIS; no Trello nada muda.
- Agenda: `iris-trello-ideias`, às 06:40 e 18:40 em Salvador (`supabase/sql/trello_cron.sql`).

## Post da semana: o agente toma a iniciativa (ativo desde 02/12/2026)
- Função `agente-conteudo`, agendada para **toda terça às 08:00** em Salvador (`supabase/sql/post_da_semana_cron.sql`).
- O agente escolhe uma ideia nova do Trello: prefere as listas de ordem de postagem, evita Reels, fotos e listas pessoais, e não repete a lista das últimas 3 semanas. Ele escreve o texto do LinkedIn e o do Instagram com a IA do projeto (Gemini, com reserva no Groq), cria o rascunho em `posts` (`origem = 'agente'`) e uma proposta `publicar_post` em `proposals`, e manda uma notificação no celular: "Post da semana pronto. Posso publicar?".
- Se o post anterior ainda está esperando decisão, o agente não cria outro: só lembra dele.
- **Nunca publica sozinho.** No app, a usuária revisa e escolhe entre "Aprovar e publicar no LinkedIn", "Pedir outra versão" e "Recusar este post".
- Função `linkedin`: OAuth com o app de desenvolvedora da própria usuária (Share on LinkedIn + OpenID Connect, ambos gratuitos), endereço de retorno `…/functions/v1/linkedin`, token de cerca de 60 dias guardado em `conector_segredos`. A ação `publicar` envia a imagem e cria o post pela Posts API (`LinkedIn-Version` 202609, texto no formato "little text"). O publicar exige dois toques.
- Instagram continua com o compartilhamento: a API oficial só publica em contas profissionais ligadas a uma página do Facebook.

## Endereço reserva na Vercel (03/12/2026)
- Algumas redes bloqueiam tudo da Cloudflare (`*.workers.dev`, `*.pages.dev`). A ÍRIS também é publicada em **https://iris-natanjos.vercel.app**: plano Hobby gratuito da conta dela, deploy automático do `main`, com os mesmos dados e o mesmo login (Supabase).
- `vercel.json` encaminha `/api/*` (IA de imagem) pelo servidor da Vercel para o Worker da Cloudflare. Assim funciona mesmo numa rede que bloqueia a Cloudflare.
- `.vercelignore` tira do ar os mesmos arquivos internos que o `.assetsignore`.
- A volta do LinkedIn vai para o endereço onde ela começou a conexão (lista fixa de endereços permitidos na função `linkedin`).
- Aviso de vencimento do LinkedIn: a função `linkedin`, chamada pelo cron `iris-linkedin-vencimento` todo dia às 09:00, manda uma notificação no celular quando faltam 7 dias ou menos. O aviso sai uma vez por autorização (`config.avisado`).

## Minha voz (03/12/2026)
- `fin/voz` guarda `{guia, proibidos, exemplos, aprendizados[]}`. O guia foi montado a partir dos posts que ela mesma publicou no LinkedIn (com a autorização dela); os textos do Trello foram descartados porque não são dela.
- Tudo o que escreve post usa esse guia: a tela Conteúdo (`vozPrompt()`) e o agente do post da semana (`voz()`).
- Ela pode editar o guia no card "Minha voz". O campo "Não ficou com a sua cara?" registra a correção em `aprendizados` e reescreve o post na hora.

## Resumo do dia (ativo desde 03/12/2026)
- Função `resumo`, agendada para as 07:00 (`iris-resumo-do-dia`). Substituiu o aviso antigo das 07:30 (`notify` no modo digest), e as faturas e contas fixas que ele avisava continuam no resumo.
- Junta numa notificação: agenda (ICS), itens de hoje, atrasados e de amanhã, WhatsApp na Entrada, post da semana pendente, alerta importante das Finanças, contas que vencem e vencimento do LinkedIn. O documento fica em `fin/resumo` e aparece no Início, no card "Seu dia".
- Iniciativa: cria até 3 sugestões em `proposals` (`origin = 'agente:resumo'`): `remarcar_item` para itens atrasados e `definir_foco` quando ela não escolheu prioridades. Ela aprova ou recusa no próprio Início ("Pode"/"Não") ou em Aprovações. Sugestões do dia anterior sem resposta expiram (vão para recusada com `expirou`), e o que já está esperando não é sugerido de novo.
- Ferramenta nova no app: `remarcar_item` (interna).

## Memória (ativa desde 03/12/2026)
- Tabela `memorias`, com tipo, título, conteúdo, área, fonte, importância, privacidade, confiabilidade e estado. Toda edição ou exclusão guarda a versão anterior em `memorias_versoes`.
- Tela `#memoria`: busca, filtro por tipo, criar, editar, arquivar, apagar e exportar em JSON.
- Chat e voz (`persona()`): entram as memórias essenciais e altas, mais as que têm a ver com as últimas mensagens dela. As sensíveis só entram quando o assunto aparece.
- Ferramenta `guardar_memoria` (interna): a ÍRIS anota preferências e decisões duradouras durante a conversa, avisa com "Anotei na memória" e oferece Desfazer.
- Memórias iniciais (14): perfil (do LinkedIn e do Prompt Mestre), princípios da Constituição, preferências de texto, decisões desta semana, os 6 projetos do Notion e a moto, com a origem de cada uma.

## Agente de Projetos (03/12/2026)
- **O que faz:** toda segunda às 8h30 (cron `iris-agente-projetos`, função `projetos`) olha os projetos em andamento e em planejamento. Encontra os que estão sem próximo passo, parados (14 dias em andamento, 21 em planejamento) ou com prazo em até 7 dias. Para até 3 deles, sugere UM passo pequeno com a IA gratuita (Gemini/Groq), sem inventar fatos: se falta objetivo, o passo é escrevê-lo.
- **Autorização:** cada sugestão vira um pedido em Aprovações (`proximo_passo_projeto`, origem `agente:projetos`) e aparece no painel da área Projetos com "Pode / Não". Ao aprovar, grava o passo no projeto e cria a tarefa na área Projetos. Não repete sugestão enquanto houver uma pendente para o mesmo projeto; "Pausar avisos até" silencia um projeto.
- **Painel:** topo da área Projetos — status, prioridade, prazo, próximo passo, há quantos dias parado, "Mexi hoje", editar, novo projeto, "Revisar agora".
- **Dados:** tabela `projetos` (RLS só da dona); 6 projetos iniciais vieram do Notion.
- **Custo:** R$ 0,00.
