# Matriz de implementação — Notion × ÍRIS

**Base documental:** exportação do Notion recebida em 01/12/2026, incluindo Central de Inteligência, Painel de Controle, Central de Conhecimento, Projetos e Iniciativas e Constituição e princípios.
**Repositório auditado:** `natanjos00-lgtm/iris`, branch `main`.
**Regra:** esta matriz distingue o que foi encontrado no código do que ainda precisa de teste em execução. Existência de arquivo ou função não prova funcionamento ponta a ponta.

## 1. Requisitos recuperados do Notion

### Central de Inteligência
O objetivo declarado é construir uma central pessoal e profissional que organize informações, acompanhe projetos, identifique oportunidades, antecipe necessidades e apoie decisões. Diretrizes explícitas: R$ 0 adicional; proatividade; autonomia para tarefas internas; aprovação para ações externas/sensíveis; não inventar nem alegar automação sem teste; privacidade e segurança.

Frentes de desenvolvimento: projetos e iniciativas; memória/base compartilhada; organização pessoal e profissional; estudos e desenvolvimento; negócios e oportunidades; ferramentas gratuitas; rotinas de análise e acompanhamento.

Critério de conclusão: estrutura funcional, documentada e testada, com informação organizada, fluxos claros e limites de autonomia definidos.

### Painel de Controle
O painel do Notion contém duas bases vinculadas:
- **Projetos e Iniciativas** — Nome, Área, Status, Prioridade, Data de início, Prazo, Próxima ação, Última atualização e Autonomia.
- **Central de Conhecimento** — Título, Categoria, Área, Fonte, Data de registro, Importância, Privacidade, Tipo de memória, Confiabilidade e Última revisão.

Registros de projetos exportados:
- Central de Inteligência ÍRIS — Tecnologia e IA — Em andamento — Alta — Autônoma.
- English Academy — English Academy — Planejamento — Média — Autônoma.
- Desenvolvimento profissional — Carreira e profissão — Planejamento — Média — Autônoma.
- ALNR Soluções — ALNR e negócios — Em andamento — Média — Autônoma.
- House to Home — Tecnologia e IA — Em andamento — Média — Autônoma.
- Estudos de Psicologia — Estudos e conhecimento — Planejamento — Média — Autônoma.

A Central de Conhecimento exportada contém a instrução “Constituição e princípios da ÍRIS”, categoria Instrução, importância Essencial, privacidade Sensível, tipo Evolutiva e confiabilidade Pendente de validação, além de um registro vazio classificado como Ideia/Baixa. O campo vazio não deve ser transformado em conteúdo presumido.

## 2. Cruzamento com a base atual

| Requisito | Evidência no repositório | Situação | Lacuna / próximo passo |
|---|---|---|---|
| PWA própria | `index.html`, `manifest.webmanifest`, `sw.js` | Implementada em estrutura | Testar instalação, cache, atualização e offline em dispositivos reais. |
| Painel: prioridades, compromissos, alertas e oportunidades | `js/telas/painel.js`, `js/telas/inicio.js` | Parcialmente implementado | Confirmar oportunidades e alertas além de tarefas/agenda/finanças; testar dados reais. |
| Vida pessoal e organização | `js/telas/area.js`, `js/dados.js` | Implementada em estrutura | Mapear categorias do Notion às áreas atuais sem duplicar dados. |
| Finanças | `js/telas/financeiro.js`, tabelas `fin` e `fintx` | Implementada em estrutura | Testes de cálculo, sincronização, isolamento e exportação. |
| Casa / House to Home | `js/integracoes/casa.js`, adaptador | Integração de leitura prevista no código | Validar autenticação, leitura real e tratamento de falhas; House to Home permanece fonte de verdade. |
| Carreira e profissão | área/configuração atual a mapear | Não comprovada pelo export do código revisado | Verificar se há área própria e se contempla oportunidades, LinkedIn, cursos e inteligência de mercado. |
| English Academy | cadastro de projeto no Notion | Não comprovada como módulo funcional | Criar estrutura de plano, aulas, vocabulário, exercícios e evolução somente após mapear módulos existentes. |
| Estudos e conhecimento | cadastro de projeto no Notion | Parcial / não comprovado | Mapear Psicologia, pesquisas, leituras e Crônicas de Orizon; não presumir dados. |
| ALNR e negócios | cadastro de projeto no Notion | Não comprovada como módulo funcional | Mapear clientes, projetos, Delicatto Sweets e oportunidades; separar dados e permissões por negócio. |
| Projetos e Iniciativas | itens/metas e etapas em `js/dados.js`, `js/telas/area.js` | Parcialmente implementado | Falta confirmar campos do Notion, relações, próxima ação, autonomia e histórico de atualização. |
| Central de Conhecimento | `js/dados.js` e memória contextual da IA | Lacuna estrutural | Criar entidades pesquisáveis e relacionadas, com metadados, revisão, privacidade, confiança e histórico. |
| Constituição da ÍRIS | `docs/CONSTITUICAO_IRIS.md` | Documentada; não integralmente aplicada | Traduzir princípios em políticas de produto e testes automatizados. |
| IA intercambiável | `adapter.js`, Edge Function `chat` | Parcial | Corrigir acoplamento de provedor e validar fallback sem custo; hoje a função exige Gemini antes do fallback Groq. |
| Aprovação antes de ações externas | `js/permissoes.js`, `js/telas/aprovacoes.js`, tabelas `proposals` e `audit_log` | Parcial | Corrigir concorrência/idempotência no servidor; validar estados e auditoria. |
| Google Agenda/Gmail/Drive | `js/integracoes/google.js`, `js/integracoes/conectores.js`, Apps Script e `ingest` | Código presente; integração real não comprovada | Testar autorização, escopos, frequência, deduplicação, revogação e sincronização. |
| ChatGPT e Claude como motores conectáveis | adaptador atual e conectores disponíveis | Parcial / arquitetura ainda dependente do ambiente | Definir contrato de API e autenticação para memória própria, sem depender da sessão de um assistente. |
| Custo adicional R$ 0 | docs de hospedagem e arquitetura existente | Restrição documentada | Desativar caminhos que exijam chave/serviço de custo incerto; confirmar limites gratuitos antes de ativar qualquer integração. |

## 3. Bloqueios técnicos que precedem novas funcionalidades

1. **Reprodutibilidade do banco:** auditoria anterior identificou nove migrações no histórico Supabase e apenas duas no repositório. Recuperar o histórico real e versioná-lo; não reconstruir SQL por aproximação.
2. **Código implantado:** comparar as versões implantadas de `ingest` e `notify` com as versionadas. Não substituir funções em produção sem comparação e teste.
3. **Aprovação idempotente:** a aprovação/execução atualmente ocorre em etapas no cliente. Mover a reivindicação/execução para fluxo seguro no servidor, com transição condicional de estado e proteção contra repetição.
4. **Provedor de IA e custo:** não ativar IA remota, voz ou fallback que exija chave ou possa gerar cobrança. A função atual `chat` exige `GEMINI_API_KEY` antes de tentar Groq; precisa de desenho de custo zero verificável.
5. **Privacidade:** revisar mascaramento de dados sensíveis em objetos aninhados, resultados de ferramentas e anexos. Não enviar memória para provedores sem consentimento e minimização.
6. **Conector Google:** confirmar instalação e sincronização real; o código sozinho não comprova a conexão.
7. **Testes:** criar testes de RLS, permissões, privacidade, memória, sincronização e recuperação antes de publicar mudanças de execução.

## 4. Sequência de execução recomendada

### Fase A — Segurança e base reproduzível
- Recuperar e versionar migrações reais.
- Comparar código implantado e código do GitHub.
- Testar RLS, autenticação, privacidade e aprovações.
- Corrigir idempotência de propostas.
- Confirmar que a publicação atual continua acessível e privada no repositório.

### Fase B — Memória e Central de Conhecimento
- Modelar memória como registros tipados: fato, preferência, projeto, decisão, referência, aprendizado e evento.
- Campos mínimos: título/conteúdo, categoria, área, fonte, data de registro, importância, privacidade, tipo de memória, confiabilidade, última revisão, estado e relações.
- Histórico de versões sem apagar decisões anteriores.
- Busca, filtros, vínculo com projetos e exportação/importação aberta.
- Consentimento antes de dados sensíveis e compartilhamento externo.

### Fase C — Projetos e áreas
- Compatibilizar os nove campos da base Projetos e Iniciativas com o modelo existente.
- Relacionar projetos à memória e às áreas.
- Preencher dados somente a partir de fontes confirmadas; deixar prazo/próxima ação vazios quando não informados.
- Criar módulos de carreira, English Academy, estudos e negócios apenas depois de verificar o que já existe.

### Fase D — Constituição aplicada
- Regras de autonomia e risco no motor de permissões.
- Prévia e aprovação para ações externas/sensíveis.
- Separação explícita entre fato, relato, hipótese e inferência.
- Alertas de informação desatualizada/contraditória.
- Controles de privacidade, correção, exportação e exclusão autorizada.
- Testes que comprovem cada regra.

### Fase E — Integrações e proatividade
- Validar primeiro Google Agenda/Gmail/Drive em leitura.
- Só depois habilitar escrita com aprovação.
- WhatsApp, LinkedIn e automações somente se oficiais, seguras e comprovadamente sem custo adicional.
- Proatividade limitada a dados realmente sincronizados e processos ativos.

## 5. Critérios de aceite

- Nenhum dado existente perdido ou duplicado.
- Custo adicional confirmado como R$ 0,00; sem cobrança automática.
- Projetos e registros exportados do Notion representados sem inventar prazos ou próximas ações.
- Central de Conhecimento pesquisável, filtrável, relacionada a projetos e com metadados.
- Constituição aplicada por regras testáveis, não apenas prompt/documentação.
- Ações externas bloqueadas até aprovação explícita.
- Propostas não podem executar duas vezes por cliques/requisições concorrentes.
- Origem, data, confiança e privacidade preservadas nos registros.
- Falha de IA/conector não impede acesso à memória e aos projetos.
- Testes funcionais, de segurança e de recuperação aprovados antes do deploy.

## 6. Limitações do material recebido

O export contém a página principal, página do Painel, CSVs das duas bases e páginas de seis projetos. As páginas dos projetos (exceto Central de Inteligência ÍRIS) contêm apenas título e metadados; não há descrições de objetivos, tarefas, prazos ou próximas ações. O Painel exportado não contém layout, fórmulas, visualizações nem filtros. A Central de Conhecimento possui dois registros, um deles vazio. Nenhum desses campos deve ser preenchido por suposição.
