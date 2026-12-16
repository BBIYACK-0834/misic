const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) =>
  [file, fs.readFileSync(path.join(root, file), "utf8")]
);

function boot() {
  const elements = new Map();
  const storage = new Map();
  function element() {
    const listeners = {};
    let content = "";
    return {
      children: [], setAttribute() {},
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      set innerHTML(value) { content = value; this.children.length = 0; },
      get innerHTML() { return content; },
      addEventListener(type, handler) { listeners[type] = handler; },
      click() { if (!this.disabled) listeners.click?.(); },
      getContext: () => ({}), querySelector: () => element(),
      querySelectorAll: () => [], appendChild(child) { this.children.push(child); },
    };
  }
  const ctx = vm.createContext({
    document: {
      createElement: element,
      querySelectorAll: () => [],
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
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const [file, code] of scripts) run(code, file);
  run(`
    state.biomeId = "saltflats";
    state.recentBiomes = [];
    const elsewhere = Object.keys(BIOMES).filter((id) => id !== state.biomeId);
    const notOwned = Object.keys(HUNTER_POOL).filter((id) => id !== "bardo");
    function measureCandidates(keys, draw, count) {
      let seed = 968747;
      Math.random = () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const totals = Object.fromEntries(keys.map((id) => [id, 0]));
      for (let i = 0; i < 50000; i++) {
        const ids = draw();
        if (ids.length !== count || new Set(ids).size !== count) throw new Error("Invalid sample size or duplicate");
        for (const id of ids) {
          if (!Object.hasOwn(totals, id)) throw new Error("Ineligible candidate: " + id);
          totals[id]++;
        }
      }
      return Object.fromEntries(Object.entries(totals).map(([id, n]) => [id, +(n / 500).toFixed(3)]));
    }
  `);
  return run;
}

function read(run, expr) {
  return JSON.parse(run(`JSON.stringify(${expr})`));
}

function assertNearExpected(probabilities, expected, tolerance) {
  for (const [id, chance] of Object.entries(probabilities)) {
    assert.ok(Math.abs(chance - expected) < tolerance, `${id} sampled ${chance}% vs ${expected.toFixed(3)}% target`);
  }
}

test("actual shop offerings are uniform among seven unowned hunters over 50,000 seeded rolls", () => {
  const run = boot();
  const rates = read(run, `measureCandidates(notOwned, () => {
    rollShopCandidates();
    return state.shopCandidates;
  }, 3)`);
  assert.equal(Object.keys(rates).length, 7);
  assertNearExpected(rates, 300 / 7, 1.0);
});

test("actual one-biome draws are uniform across the 21 eligible regions over 50,000 seeded rolls", () => {
  const run = boot();
  const rates = read(run, "measureCandidates(elsewhere, () => pickCandidateBiomes(1).map((b) => b.id), 1)");
  assert.equal(Object.keys(rates).length, 21);
  assertNearExpected(rates, 100 / 21, 0.55);
});

test("two-region draws remain distinct and uniform after excluding the 14-region history", () => {
  const run = boot();
  run("state.recentBiomes = elsewhere.slice(0, 14)");
  const rates = read(run, "measureCandidates(elsewhere.slice(14), () => pickCandidateBiomes(2).map((b) => b.id), 2)");
  assert.equal(Object.keys(rates).length, 7);
  assertNearExpected(rates, 200 / 7, 1.0);
  assert.deepEqual(read(run, "state.recentBiomes"), read(run, "elsewhere.slice(0, 14)"));
});

test("the real 11F transition still offers Marco two legal choices and records the chosen route", () => {
  const run = boot();
  run(`
    state.party.push(instantiateHunter("marco", 0, 0));
    state.recentBiomes = elsewhere.slice(0, 13);
    enterPrepStage(11);
    const allowed = elsewhere.slice(13);
    const cards = el.biomeChoiceCards.children;
    const offered = cards.map((card) => Object.values(BIOMES).find((b) => card.innerHTML.includes(b.name))?.id);
  `);
  assert.equal(run("state.phase"), "biomeChoice");
  assert.equal(run("state.recentBiomes.length"), 14);
  assert.equal(run('state.recentBiomes.includes("saltflats")'), true);
  assert.equal(run("offered.length === 2 && offered[0] !== offered[1] && offered.every((id) => allowed.includes(id))"), true);
  run("cards[0].click()");
  assert.equal(run("state.biomeId"), run("offered[0]"));
  assert.equal(run("state.stage"), 11);
  assert.equal(run("state.phase"), "prep");
});

test("the fallback for an exhausted old history still excludes the active biome", () => {
  const run = boot();
  run("state.recentBiomes = [...elsewhere]");
  assert.equal(run(`
    Array.from({ length: 20 }, () => pickCandidateBiomes(2)).every(
      (pairs) => pairs.length === 2 && pairs[0].id !== pairs[1].id &&
        pairs.every((b) => b.id !== state.biomeId)
    )
  `), true);
  assert.deepEqual(read(run, "state.recentBiomes"), read(run, "elsewhere"));
});

test("free and paid rerolls keep three distinct unowned candidates and their original cost", () => {
  const run = boot();
  run(`
    state.gold = 25;
    state.freeRerollAvailable = true;
    const owned = ["bardo", "mina", "serin", "kain", "bram"];
    state.party = owned.map((id) => instantiateHunter(id));
    rerollShop();
    const afterFree = state.gold;
  `);
  assert.equal(run("afterFree"), 25);
  assert.equal(run("state.freeRerollAvailable"), false);
  assert.deepEqual(read(run, "[...state.shopCandidates].sort()"), ["arin", "luna", "marco"]);
  run("rerollShop()");
  assert.equal(run("state.gold"), 15);
  assert.deepEqual(read(run, "[...state.shopCandidates].sort()"), ["arin", "luna", "marco"]);
});
