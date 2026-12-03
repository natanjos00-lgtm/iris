// Copia o código financeiro do app (js/dados.js) para dentro da função "agentes",
// para o agente calcular exatamente como o app. Rode depois de mudar js/dados.js:  npm run agentes:sync
import { readFile, writeFile } from "node:fs/promises";
const src = await readFile(new URL("../js/dados.js", import.meta.url), "utf8");
const out = `// GERADO por scripts/agentes-sync.mjs a partir de js/dados.js. Não edite à mão.\nexport default ${JSON.stringify(src)};\n`;
await writeFile(new URL("../supabase/functions/agentes/dados_src.ts", import.meta.url), out);
console.log("agentes: dados_src.ts atualizado (" + src.length + " caracteres).");
