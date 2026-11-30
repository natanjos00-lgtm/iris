const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("oauth.html", "utf8");
const script = html.match(/<script>([\\s\\S]*?)<\\/script>/i)?.[1];
if (!script) throw new Error("script OAuth não encontrado");

function callback({ state = "state-ok", hash = "#state=state-ok&access_token=token-123&expires_in=3600", storedState = "state-ok" } = {}) {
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
