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

function read(run, code) {
  return JSON.parse(run(`JSON.stringify(${code})`));
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
}

test("a prime 1F eel drop gives +0.12 SPD when fed instead of +0.09", () => {
  const run = boot();
  run(`
    state.enemies = spawnEnemiesForSubWave(1, 1);
    const eel = state.enemies.find((enemy) => enemy.sprite === "eel");
    eel.hp = 0;
    Math.random = () => 0.05;
    checkMonsterDeath(eel);
    collectDrop(state.groundDrops[0]);
  `);
  const item = read(run, "state.bag[0]");
  assert.equal(item.baseId, "smoked_eel");
  assert.equal(item.isPrime, true);
  assert.equal(item.hp, -6);
  assert.equal(item.atk, 5);
  assert.equal(item.freshness, 4);
  assert.equal(item.sellPriceBase, 23);
  close(item.spdDelta, 0.1215);
  run("feedMember(state.party[0].id, state.bag[0].uid)");
  assert.equal(run("state.party[0].spd"), 1.17);
});

test("a prime 50F waterfall drop improves both rate stats without floor-scaling them", () => {
  const run = boot();
  run(`
    state.stage = 50;
    state.biomeId = "crimsonfalls";
    state.enemies = spawnEnemiesForSubWave(50, 1);
    const otter = state.enemies.find((enemy) => enemy.dropTable.common === "river_roe");
    otter.hp = 0;
    Math.random = () => 0.20;
    checkMonsterDeath(otter);
    collectDrop(state.groundDrops[0]);
    addIngredientToBag("river_roe");
  `);
  const [prime, ordinary] = read(run, "state.bag");
  assert.equal(prime.baseId, "river_roe");
  assert.equal(prime.isPrime, true);
  assert.equal(prime.tierLv, 5);
  close(prime.spdDelta, 0.135);
  close(prime.critDelta, 0.081);
  assert.equal(ordinary.spdDelta, 0.10);
  assert.equal(ordinary.critDelta, 0.06);
  assert.equal(ordinary.freshness, 2);
  assert.equal(prime.freshness, 3);
  assert.equal(prime.hp, ordinary.hp);
  assert.equal(prime.hp, -14);
  assert.equal(prime.sellPriceBase, 71);
});

test("six prime roe across three feeding windows grant 2.02 SPD and 53.6% crit to Kain", () => {
  const run = boot();
  run(`
    state.party = [instantiateHunter("kain")];
    for (let i = 0; i < 6; i++) {
      if (state.party[0].fullness === MAX_FULLNESS) enterPrepStage(state.stage + 1);
      addIngredientToBag("river_roe", true);
      feedMember("kain", state.bag[0].uid);
    }
  `);
  assert.deepEqual(read(run, "[state.party[0].spd, state.party[0].crit, state.party[0].eaten]"), [2.02, 0.536, 6]);
  assert.equal(run("state.bag.length"), 0);
});

test("ordinary rate stats and prime negative penalties are unchanged", () => {
  const run = boot();
  run(`
    state.stage = 200;
    addIngredientToBag("salt_scallop");
    addIngredientToBag("salt_scallop", true);
    addIngredientToBag("river_roe");
  `);
  const [ordinary, prime, roe] = read(run, "state.bag");
  assert.deepEqual([ordinary.spdDelta, prime.spdDelta, prime.critDelta], [-0.04, -0.04, 0]);
  assert.deepEqual([ordinary.hp, ordinary.def, prime.hp, prime.def], [138, 46, 186, 62]);
  assert.deepEqual([roe.spdDelta, roe.critDelta], [0.10, 0.06]);
});

test("prime rate gains are multiplied by fermentation before rounding", () => {
  const run = boot();
  run(`
    addIngredientToBag("nectar_fig", true);
    state.bag[0].freshness = 1;
    feedMember("bardo", state.bag[0].uid);
  `);
  assert.equal(run("state.party[0].spd"), 1.20);
});

test("the existing feed caps of 2.4 SPD and 85% critical chance still apply", () => {
  const run = boot();
  run(`
    state.party[0].spd = 2.39;
    state.party[0].crit = 0.84;
    addIngredientToBag("river_roe", true);
    feedMember("bardo", state.bag[0].uid);
  `);
  assert.deepEqual(read(run, "[state.party[0].spd, state.party[0].crit]"), [2.4, 0.85]);
});

test("old saved prime stacks keep their stats and fresh stacks merge normally", () => {
  const run = boot();
  run(`
    addIngredientToBag("river_roe", true);
    const existingUid = state.bag[0].uid;
    Object.assign(state.bag[0], { spdDelta: 0.10, critDelta: 0.06 });
    saveRunState();
    loadRunState();
    addIngredientToBag("river_roe", true);
  `);
  let item = read(run, "state.bag[0]");
  assert.equal(item.uid, run("existingUid"));
  assert.deepEqual([item.qty, item.spdDelta, item.critDelta], [2, 0.10, 0.06]);
  run(`
    state.bag = [];
    addIngredientToBag("river_roe", true);
    addIngredientToBag("river_roe", true);
  `);
  item = read(run, "state.bag[0]");
  assert.equal(run("state.bag.length"), 1);
  assert.equal(item.qty, 2);
  close(item.spdDelta, 0.135);
  close(item.critDelta, 0.081);
});
