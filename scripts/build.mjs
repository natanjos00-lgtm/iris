import { cp, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";

const root = process.cwd();
const out = new URL("../dist/", import.meta.url);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

// Publica somente os arquivos necessários para executar a PWA.
// Código de Edge Functions, migrações, documentação e arquivos ZIP
// permanecem fora do artefato público.
const files = [
  "index.html",
  "config.js",
  "adapter.js",
  "oauth.html",
  "manifest.webmanifest",
  "sw.js",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png"
];
const dirs = ["css", "js", "assets"];

for (const file of files) {
  if (existsSync(new URL("../" + file, import.meta.url))) {
    await cp(new URL("../" + file, import.meta.url), new URL("../dist/" + file, import.meta.url));
  }
}
for (const dir of dirs) {
  if (existsSync(new URL("../" + dir, import.meta.url))) {
    await cp(new URL("../" + dir, import.meta.url), new URL("../dist/" + dir, import.meta.url), { recursive: true });
  }
}
console.log("ÍRIS: artefato estático preparado em dist/.");
