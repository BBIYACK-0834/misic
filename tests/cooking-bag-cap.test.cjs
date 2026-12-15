const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) =>
  fs.readFileSync(path.join(root, file), "utf8")
);

function boot() {
  const elements = new Map(), storage = new Map();
  function element() {
    return {
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      addEventListener() {}, getContext: () => ({}),
      querySelector: () => element(), querySelectorAll: () => [], appendChild() {},
    };
  }
  const ctx = vm.createContext({
    document: {
      createElement: element, querySelectorAll: () => [],
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
      },
    },
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    setTimeout() {}, clearTimeout() {}, requestAnimationFrame() {}, window: {},
  });
  const run = (code) => vm.runInContext(code, ctx);
  run("Math.random = () => 0.9");
  scripts.forEach(run);
  run(`
    const keys = Object.keys(INGREDIENTS);
    keys.slice(0, 8).forEach((key) => addIngredientToBag(key));
    const [a, b] = state.bag;
    a.qty = b.qty = 2;
    state.potUids = [a.uid, b.uid];
    renderCookTab();
  `);
  return run;
}

test("full bag rejects a ninth slot without consuming ingredients or saving discovery", () => {
  const run = boot();
  const snapshot = () => run(`JSON.stringify([state.bag, state.uidCounter, state.cooksLeftThisStage,
    [...state.discoveredDishes], state.potUids, localStorage.getItem(STORAGE_RUN_KEY),
    localStorage.getItem(STORAGE_CODEX_KEY)])`);
  const before = snapshot();
  run("cookNow()");
  assert.equal(run("state.bag.length"), 8);
  assert.equal(snapshot(), before);
  assert.equal(run("el.btnCookNow.disabled"), true);
  assert.match(run("el.potResultBox.textContent"), /담을 칸/);
});

test("consuming a whole input stack leaves space for the output", () => {
  const run = boot();
  run("a.qty = 1; renderCookTab()");
  assert.equal(run("el.btnCookNow.disabled"), false);
  run("cookNow()");
  assert.equal(run("state.bag.length"), 8);
  assert.equal(run("state.bag.some((item) => item.uid === a.uid)"), false);
  assert.equal(run("state.cooksLeftThisStage"), 0);
});

test("the same stack used twice only frees a slot at exactly two ingredients", () => {
  const run = boot();
  run("state.potUids = [a.uid, a.uid]; a.qty = 3; cookNow()");
  assert.equal(run("a.qty"), 3);
  run("a.qty = 2; cookNow()");
  assert.equal(run("state.bag.length"), 8);
  assert.equal(run("state.bag.some((item) => item.uid === a.uid)"), false);
});

test("a matching dish can stack at capacity, with the same freshness rule as insertion", () => {
  const run = boot();
  run(`state.bag.pop();
    const res = getRecipeResult(a, b), q = getFreshnessQuality(a, b);
    state.party.push(instantiateHunter("marco", 0, 0));
    const dish = addDishToBag(res, q.mult, q.label);
    renderCookTab();
  `);
  assert.equal(run("el.btnCookNow.disabled"), false);
  run("cookNow()");
  assert.equal(run("state.bag.length"), 8);
  assert.equal(run("state.bag.find((item) => item.uid === dish).qty"), 2);
});

test("a dish with less remaining freshness does not count as an available stack", () => {
  const run = boot();
  run(`state.bag.pop();
    const res = getRecipeResult(a, b), q = getFreshnessQuality(a, b);
    const uid = addDishToBag(res, q.mult, q.label);
    state.bag.find((item) => item.uid === uid).freshness--;
    cookNow();
  `);
  assert.equal(run("state.bag.length"), 8);
  assert.equal(run("state.cooksLeftThisStage"), 1);
});

test("a stale pot selection cannot consume a fresh ingredient alongside spoiled food", () => {
  const run = boot();
  run("state.bag.pop(); convertToSpoiled(b); cookNow()");
  assert.equal(run("a.qty"), 2);
  assert.equal(run("b.qty"), 2);
  assert.equal(run("state.cooksLeftThisStage"), 1);
});

test("a legacy over-cap bag can cook when the action strictly reduces slot use", () => {
  const run = boot();
  run("addIngredientToBag(keys[8]); a.qty = b.qty = 1;");
  // Simulate an existing save that reached 10 slots before the guard.
  run("state.bag.push({ ...a, uid: 801 }, { ...b, uid: 802 }); cookNow()");
  assert.equal(run("state.bag.length"), 9);
  assert.equal(run("state.cooksLeftThisStage"), 0);
});
