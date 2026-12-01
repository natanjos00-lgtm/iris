# Plano de evolução da ÍRIS

> Documento vivo de arquitetura e execução. Requisitos do Notion importados e cruzados com o repositório em `docs/MATRIZ_NOTION_IMPLEMENTACAO.md`; princípios estruturados em `docs/CONSTITUICAO_IRIS.md`.

## Princípios inegociáveis

1. **Custo adicional: R$ 0.** Não contratar assinaturas, APIs, servidores, automações ou serviços com cobrança futura. Priorizar recursos gratuitos e open source. Qualquer recurso que possa gerar cobrança fica desativado até existir alternativa gratuita comprovada.
2. **Aplicativo independente.** A ÍRIS deve funcionar como produto próprio em computador e celular, sem depender da sessão do Claude ou do ChatGPT para abrir, guardar dados ou executar suas funções essenciais.
3. **IA intercambiável.** Claude e ChatGPT são motores que podem ser conectados; nenhum deles é a dona da memória nem o único lugar onde o contexto existe.
4. **Memória sob controle da usuária.** Local-first sempre que possível, persistente, exportável, pesquisável e com possibilidade de correção/remoção.
5. **Privacidade por padrão.** Segredos apenas no servidor; RLS no banco; conectores com escopo mínimo; leitura separada de escrita; ações externas sempre confirmadas.
6. **Nada de reconstruir o que já funciona.** Evoluir a base atual, preservar dados e validar cada mudança antes de publicar.

## Organização funcional

- **Pessoal:** rotina, tarefas, hábitos, compromissos e decisões.
- **Trabalho:** projetos, entregas, reuniões, processos e acompanhamento.
- **Faculdade:** disciplinas, leituras, atividades, provas e referências.
- **Financeiro:** lançamentos, orçamento, metas, previsões e alertas.
- **Casa:** leitura do House to Home, sem duplicar a fonte de verdade.
- **Projetos e Iniciativas:** ideias, objetivos, responsáveis, etapas, prazos, decisões e próximos passos.
- **Central de Conhecimento:** notas, documentos, referências, aprendizados e conexões entre assuntos.
- **Constituição da ÍRIS:** identidade, princípios, limites, preferências de comunicação e regras permanentes de atuação.

## Arquitetura-alvo

- **Aplicativo:** PWA própria, responsiva, instalável e utilizável em desktop e celular.
- **Dados:** Supabase já existente como persistência sincronizada; exportação independente em formatos abertos. Evitar dependência exclusiva de fornecedor.
- **Memória:** camada própria com fatos, preferências, projetos, decisões e histórico, com origem/data e controles de revisão.
- **IA:** camada de adaptadores para provedores diferentes. A troca de modelo não pode apagar memória nem alterar os dados centrais.
- **Arquivos:** Google Drive como fonte conectada, sem copiar conteúdo indiscriminadamente; GitHub para código e documentação.
- **Integrações:** começar por Google Agenda, Gmail e Drive em leitura; depois Google Sheets. WhatsApp e LinkedIn só após verificar opções oficiais, permissões e custo zero.
- **Ações:** classificação de risco, prévia, aprovação explícita, execução e trilha de auditoria.
- **Proatividade:** lembretes e alertas configuráveis, com limites para não gerar ruído.

## Auditoria inicial da base atual

### Já existe

- PWA/HTML estático com interface por áreas.
- Adaptador Supabase e autenticação.
- Tabelas de itens, finanças, preferências e dados auxiliares.
- Camada de privacidade para mascarar CPF, cartões e valores antes de enviar texto à IA.
- Camada de permissões, propostas e auditoria.
- Central de Entrada e função `ingest` para Gmail, Agenda e metadados do Drive via Apps Script.
- Funções ativas no Supabase para chat, voz, agenda, notificações e ingestão.
- RLS habilitado nas tabelas principais.

### Pontos que precisam ser resolvidos antes de ampliar integrações

1. **Sincronização de propostas:** a decisão e a execução de uma proposta são operações separadas no cliente. Evoluir para uma operação transacional/idempotente no servidor, evitando dupla execução e estados inconsistentes.
2. **Auditoria confiável:** manter trilha append-only e reduzir a possibilidade de o cliente registrar eventos com autoria arbitrária.
3. **Privacidade da memória:** revisar a máscara de valores e dados sensíveis em objetos aninhados, anexos, imagens e respostas de ferramentas; testar com casos reais sintéticos.
4. **Segredos e provedores:** validar configuração das chaves no Supabase, limites e eventuais cobranças. Nunca colocar service-role, chave de IA ou chave privada VAPID no frontend.
5. **Conectores Google:** validar instalação real do Apps Script, escopos, frequência, deduplicação, tratamento de falhas e revogação do token.
6. **Documentação e migrações:** há duas migrações registradas no Supabase em 30/11/2026 que não aparecem na pasta `supabase/migrations` do GitHub. Reconciliar o histórico para que o repositório seja a fonte reproduzível do banco.
7. **Testes automatizados:** criar testes de autenticação, isolamento RLS, permissões, mascaramento, sincronização e recuperação após falhas antes de publicar mudanças maiores.

## Sequência de execução

### Etapa 1 — Segurança e reprodutibilidade
- Confirmar visibilidade privada do repositório.
- Reconciliar migrações GitHub/Supabase.
- Revisar políticas RLS, Edge Functions e segredos.
- Criar testes básicos e fluxo de backup/exportação.
- Não alterar nem apagar dados existentes.

### Etapa 2 — Memória independente
- Definir esquema de memória: fatos, preferências, projetos, iniciativas, decisões, referências e eventos.
- Registrar origem, data, confiança e possibilidade de correção.
- Implementar busca e recuperação contextual.
- Criar exportação/importação em formato aberto.
- Garantir que Claude e ChatGPT leiam/escrevam através de uma interface comum, com permissões.

### Etapa 3 — Integrações essenciais
- Estabilizar Google Agenda, Gmail e Drive em leitura.
- Adicionar Google Sheets conforme caso de uso.
- Definir conectores e permissões por serviço.
- Não habilitar WhatsApp/LinkedIn sem solução oficial, segura e sem custo adicional.

### Etapa 4 — Projetos, conhecimento e proatividade
- Trazer para dentro da ÍRIS os fluxos de Projetos e Iniciativas.
- Estruturar a Central de Conhecimento.
- Incorporar a Constituição da ÍRIS.
- Criar alertas e acompanhamentos configuráveis, sempre com controle da usuária.

### Etapa 5 — Validação e publicação
- Testes funcionais e de segurança.
- Testes em Android, iOS e desktop.
- Verificar instalação PWA, funcionamento offline básico e sincronização posterior.
- Documentar restauração, exportação e desligamento de conectores.

## Regra de mudança

Toda alteração deve:
1. ter escopo pequeno e motivo documentado;
2. preservar dados existentes;
3. ser validada em ambiente seguro;
4. atualizar a documentação e a migração correspondente;
5. só então ser publicada na versão em uso.

## Integração com Notion — requisitos recuperados

A exportação recebida contém a Central de Inteligência, o Painel de Controle, as bases CSV de Projetos e Iniciativas e Central de Conhecimento, seis páginas de projetos e a Constituição da ÍRIS. Os requisitos e lacunas foram documentados em `docs/MATRIZ_NOTION_IMPLEMENTACAO.md`. As páginas de cinco projetos trazem somente título e metadados; o Painel não inclui visualizações/fórmulas e um registro da Central de Conhecimento está vazio. Não preencher essas lacunas por suposição.
