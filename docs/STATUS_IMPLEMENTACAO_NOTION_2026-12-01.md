# Execução após importação do Notion — 01/12/2026

## Entregas concluídas

- Lida a exportação recebida: Central de Inteligência, Painel de Controle, CSVs das bases Central de Conhecimento e Projetos e Iniciativas, seis páginas de projetos e Constituição e princípios.
- Criada `docs/CONSTITUICAO_IRIS.md` com síntese estruturada da Constituição e metadados de origem.
- Criada `docs/MATRIZ_NOTION_IMPLEMENTACAO.md` cruzando requisitos, arquivos/tabelas existentes, lacunas, sequência e critérios de aceite.
- Atualizado `docs/PLANO_EVOLUCAO_IRIS.md` para refletir a importação real do Notion.
- Documentação publicada em `main`; nenhum dado de produção, schema, segredo, Edge Function ou configuração de deploy foi alterado.
- Criada branch `fix/approval-idempotency` e PR draft #2: https://github.com/natanjos00-lgtm/iris/pull/2.

## Correção proposta no PR #2

O fluxo de aprovação anterior atualizava a proposta sem condicionar a transição ao estado pendente, permitindo que duas sessões concorrentes tentassem executar a mesma ação. O PR altera a decisão para uma atualização condicional `pendente → aprovada/recusada`, verifica conflito e evita classificar como falha uma ação já executada quando apenas o registro do resultado falha.

O PR está aberto como draft, não foi mesclado nem publicado. Não há status checks reportados pelo GitHub. A validação funcional no navegador ainda é necessária antes do merge.

## Bloqueios que impedem mudanças maiores com segurança

1. O Supabase registra nove migrações, mas apenas duas estão versionadas no repositório. Não é seguro adicionar tabelas de memória/projetos antes de recuperar e reconciliar o histórico completo.
2. O código de `ingest` e `notify` precisa ser comparado com as versões ativas antes de qualquer deploy de funções.
3. A função `chat` exige `GEMINI_API_KEY` antes do fallback Groq; não foi ativado nenhum provedor, chave ou serviço, respeitando R$ 0,00.
4. O conector Google consta no código, mas a sincronização real ainda não foi comprovada.
5. Os projetos exportados do Notion, exceto Central de Inteligência ÍRIS, não contêm objetivos, prazos ou próximas ações. Esses campos permanecem sem preenchimento.

## Integridade e custo

- Nenhuma linha de dados foi alterada ou apagada.
- Nenhuma migração foi aplicada.
- Nenhuma Edge Function foi substituída.
- Nenhum deploy foi executado.
- Nenhum serviço pago, teste com cobrança, API paga ou assinatura foi ativado.
- Custo adicional desta etapa: R$ 0,00.

## Próximos passos técnicos

1. Testar PR #2 com duas sessões/duplo clique e testar recusa, execução bem-sucedida e falha.
2. Recuperar e versionar as migrações ausentes sem reaplicá-las cegamente.
3. Reconciliar `ingest` e `notify` com o código ativo.
4. Projetar a Central de Conhecimento e memória independente sobre schema reproduzível.
5. Implementar projetos/áreas sem duplicar o modelo de itens existente.
6. Incorporar políticas da Constituição no motor de permissões e em testes automatizados.
