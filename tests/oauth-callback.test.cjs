const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("oauth.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/i)?.[1];
if (!script) throw new Error("script OAuth não encontrado");

function callback({ hash = "#state=state-ok&access_token=token-123&expires_in=3600", storedState = "state-ok" } = {}) {
  const values = new Map(storedState ? [["iris.gstate", storedState]] : []);
  const calls = { replaced: null, redirected: null };
  const localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
  const location = { hash, pathname: "/oauth.html", replace: value => { calls.redirected = value; } };
  vm.runInNewContext(script, {
    URLSearchParams, Date, localStorage, location,
    history: { replaceState: (...args) => { calls.replaced = args; } }
  });
  return { values, calls };
}

test("OAuth só guarda o token quando o state confere", () => {
  const { values, calls } = callback();
  const token = JSON.parse(values.get("iris.gtok"));
  assert.equal(token.tok, "token-123");
  assert.ok(token.exp > Date.now());
  assert.equal(values.has("iris.gerr"), false);
  assert.equal(calls.redirected, "./");
  assert.equal(calls.replaced[2], "/oauth.html");
});

test("OAuth rejeita callback com state diferente", () => {
  const { values } = callback({ hash: "#state=attacker&access_token=evil-token" });
  assert.equal(values.has("iris.gtok"), false);
  assert.equal(values.get("iris.gerr"), "state");
});

test("OAuth registra recusa de autorização sem guardar token", () => {
  const { values } = callback({ hash: "#state=state-ok&error=access_denied" });
  assert.equal(values.has("iris.gtok"), false);
  assert.equal(values.get("iris.gerr"), "access_denied");
});

test("OAuth rejeita resposta sem token", () => {
  const { values } = callback({ hash: "#state=state-ok" });
  assert.equal(values.has("iris.gtok"), false);
  assert.equal(values.get("iris.gerr"), "sem_token");
});

test("OAuth usa expiração segura quando expires_in é inválido", () => {
  const { values } = callback({ hash: "#state=state-ok&access_token=token-123&expires_in=-30" });
  const token = JSON.parse(values.get("iris.gtok"));
  assert.equal(token.tok, "token-123");
  assert.ok(token.exp > Date.now());
});

test("OAuth usa expiração padrão quando expires_in não é numérico", () => {
  const { values } = callback({ hash: "#state=state-ok&access_token=token-123&expires_in=abc" });
  const token = JSON.parse(values.get("iris.gtok"));
  assert.ok(token.exp > Date.now());
});

test("o state OAuth é gerado com nonce criptograficamente seguro", () => {
  const source = fs.readFileSync("js/integracoes/google.js", "utf8");
  const start = source.indexOf("function gRedirect(pending){");
  const end = source.indexOf("\n}", start) + 2;
  assert.ok(start >= 0 && end > 2);
  const code = source.slice(start, end) + "\nthis.gRedirect = gRedirect;";
  const values = new Map();
  let assigned = "";
  const sandbox = {
    crypto: { getRandomValues: bytes => { for (let i=0;i<bytes.length;i++) bytes[i]=i; return bytes; } },
    localStorage: { setItem:(k,v)=>values.set(k,String(v)), removeItem:k=>values.delete(k) },
    window: { IRIS_CONFIG:{ GOOGLE_CLIENT_ID:"client-id" } },
    gHintVal: undefined,
    G_SCOPE: "https://www.googleapis.com/auth/calendar.events",
    location: { href:"https://example.test/app/", assign:v=>{assigned=v;} },
    URL, URLSearchParams, Uint8Array, Array
  };
  vm.runInNewContext(code, sandbox);
  sandbox.gRedirect({ kind:"event" });
  const state = values.get("iris.gstate");
  assert.match(state, /^[a-f0-9]{64}$/);
  assert.match(assigned, /state=[a-f0-9]{64}/);
  assert.equal(values.has("iris.gpending"), true);
});
