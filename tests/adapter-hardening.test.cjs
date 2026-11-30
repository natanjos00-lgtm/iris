const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

test("UUID fallback usa fonte criptográfica e produz UUID v4 válido", () => {
  const source = fs.readFileSync("adapter.js", "utf8");
  const start = source.indexOf("  const uuid = () => {");
  const end = source.indexOf("\n  const isUuid", start);
  assert.ok(start >= 0 && end > start);
  const implementation = source.slice(start, end) + "\nthis.uuid = uuid;";
  const sandbox = { crypto: { getRandomValues(bytes) { for (let i=0;i<bytes.length;i++) bytes[i]=i; return bytes; } }, Uint8Array };
  vm.runInNewContext(implementation, sandbox);
  const id = sandbox.uuid();
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("fallback criptográfico falha fechado quando não há getRandomValues", () => {
  const source = fs.readFileSync("adapter.js", "utf8");
  const start = source.indexOf("  const uuid = () => {");
  const end = source.indexOf("\n  const isUuid", start);
  const sandbox = { crypto: {}, Uint8Array };
  vm.runInNewContext(source.slice(start, end) + "\nthis.uuid = uuid;", sandbox);
  assert.throws(() => sandbox.uuid(), /gerador criptográfico indisponível/);
});

test("canal Realtime encerrado é removido antes da reconexão", () => {
  const source = fs.readFileSync("adapter.js", "utf8");
  assert.match(source, /Promise\.resolve\(sb\.removeChannel\(ch\)\)\.catch\(\(\) => \{\}\)/);
});
