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
    return {
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      addEventListener(type, handler) { listeners[type] = handler; },
      click() { listeners.click?.(); },
      getContext: () => ({}), querySelector: () => element(),
      querySelectorAll: () => [], appendChild() {},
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
  run('state.biomeId = "saltflats"');
  return run;
}

function cook(run, a, b = a) {
  const result = run(`
    addToPot(${a});
    addToPot(${b});
    el.btnCookNow.click();
    JSON.stringify(state.bag.find((item) => item.uid === state.selectedBagUid && item.isDish));
  `);
  assert.ok(result, "the real cook button creates a dish");
  return JSON.parse(result);
}

function stats(dish) {
  return [dish.hp, dish.atk, dish.def];
}

for (const [floor, expectedStats, sale] of [
  [1, [40, 4, 15], 43],
  [50, [96, 4, 35], 104],
  [100, [169, 4, 63], 180],
  [200, [310, 4, 115], 333],
]) {
  test(`${floor}F same-taste stew uses real ingredient stats once, plus quality`, () => {
    const run = boot();
    const uid = run(`
      state.stage = ${floor};
      addIngredientToBag("salt_scallop");
      addIngredientToBag("salt_scallop");
      state.bag[0].uid;
    `);
    const dish = cook(run, uid);
    assert.equal(dish.baseDishName, "야전 미식 전골");
    assert.equal(dish.qualityLabel, "★★★");
    assert.deepEqual(stats(dish), expectedStats);
    assert.equal(dish.sellPrice, sale);
    assert.equal(run("getSellPrice(state.bag[0])"), sale);
    assert.equal(dish.healPct, 0.31);
    assert.equal(dish.freshness, 3);
    assert.equal(dish.augment, null);
    assert.equal(run("state.cooksLeftThisStage"), 0);
    assert.equal(run("state.bag.length"), 1);
  });
}

test("a carried normal tier-1 ingredient and a new prime tier-2 ingredient keep actual gains", () => {
  const run = boot();
  const [a, b] = JSON.parse(run(`
    state.stage = 10;
    addIngredientToBag("salt_scallop");
    decayIngredientFreshness();
    state.stage = 11;
    addIngredientToBag("salt_scallop", true);
    JSON.stringify(state.bag.map((item) => item.uid));
  `));
  const dish = cook(run, a, b);
  assert.deepEqual(stats(dish), [58, 4, 21]);
  assert.equal(dish.sellPrice, 50);
  assert.equal(dish.healPct, 0.31);
});

test("high-floor ATK from two spicy ingredients does not double scale either", () => {
  const run = boot();
  const uid = run(`
    state.stage = 200;
    addIngredientToBag("star_suctionpad");
    addIngredientToBag("star_suctionpad");
    state.bag[0].uid;
  `);
  assert.deepEqual(stats(cook(run, uid)), [15, 155, 1]);
});

test("cross-taste recipes retain their tier scaling, quality, augment, and price", () => {
  const run = boot();
  const [a, b] = JSON.parse(run(`
    state.stage = 200;
    addIngredientToBag("salt_scallop");
    addIngredientToBag("smoked_eel");
    JSON.stringify(state.bag.map((item) => item.uid));
  `));
  const dish = cook(run, a, b);
  assert.equal(dish.baseDishName, "결정 젤리 냉채");
  assert.deepEqual(stats(dish), [274, 0, 39]);
  assert.equal(dish.sellPrice, 441);
  assert.equal(dish.spdDelta, 0.05);
  assert.equal(dish.augment.id, "aug_frostguard");
  assert.equal(dish.augment.stacks, 1);
});
