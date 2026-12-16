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

function boot(biome, hunter = "bardo") {
  const elements = new Map();
  const storage = new Map();
  const timers = [];
  function element() {
    const listeners = {};
    return {
      setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {},
      addEventListener(type, handler) { listeners[type] = handler; },
      click() { if (!this.disabled) listeners.click?.(); },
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
    setTimeout: (fn) => timers.push(fn),
    clearTimeout() {}, requestAnimationFrame() {}, window: {},
    timers,
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const [file, code] of scripts) run(code, file);
  run(`
    state.biomeId = "saltflats";
    state.enemies = spawnEnemiesForSubWave(1, 1);
    state.biomeId = ${JSON.stringify(biome)};
    const u = instantiateHunter(${JSON.stringify(hunter)});
    u.hp = 50;
    state.party = [u];
    state.battleStats = { [u.id]: { dmg: 0, heal: 0 } };
    state.enemies.forEach((e, i) => {
      e.hp = e.maxHp = 1000;
      e.x = u.x + 20 + i * 20;
      e.y = u.y;
    });
  `);
  return run;
}

function read(run, expr) {
  return JSON.parse(run(`JSON.stringify(${expr})`));
}

const regions = [
  { id: "saltflats", regen: 6, tycoon: 15, shock: 48, vamp: 40 },
  { id: "sapforest", regen: 8, tycoon: 19, shock: 60, vamp: 50 },
];

for (const { id, regen, tycoon, shock, vamp } of regions) {
  test(`${id}: ten inherited regeneration hits restore the region-adjusted HP without changing damage`, () => {
    const run = boot(id);
    run(`
      u.passives.push({ ...HUNTER_POOL.mina.legacy });
      for (let i = 0; i < 10; i++) partyAct(u);
    `);
    assert.deepEqual(read(run, "[u.hp, state.battleStats.bardo.heal, state.battleStats.bardo.dmg]"), [50 + 10 * regen, 10 * regen, 230]);
    run("u.hp = u.maxHp - 1; partyAct(u)");
    assert.equal(run("u.hp"), run("u.maxHp"));
  });

  test(`${id}: Tycoon still pays 8G and restores only living allies`, () => {
    const run = boot(id);
    run(`
      state.gold = 60;
      const ally = instantiateHunter("mina");
      ally.hp = 40;
      const fallen = instantiateHunter("serin");
      fallen.hp = 0;
      state.party.push(ally, fallen);
      u.passives.push({ ...LEGACY_RESONANCES.find((p) => p.id === "res_tycoon") });
      state.enemies[0].hp = 5;
      partyAct(u);
    `);
    assert.deepEqual(read(run, "state.party.map((p) => p.hp)"), [50 + tycoon, 40 + tycoon, 0]);
    assert.equal(run("state.gold"), 68);
    assert.equal(run("state.enemies[0].hp"), 0);
  });

  test(`${id}: fourth-hit shock scales only HP restoration, not its damage or trigger`, () => {
    const run = boot(id);
    run(`
      u.maxHp = 400;
      const s = TAG_RECIPES.find((r) => r.augment.id === "aug_shock").augment;
      for (let i = 0; i < 3; i++) addOrStackPassive(u, s);
      u.hitCount = 2;
      partyAct(u);
    `);
    assert.deepEqual(read(run, "[u.hp, state.enemies[1].hp]"), [50, 1000]);
    run("partyAct(u)");
    assert.deepEqual(read(run, "[u.hp, state.battleStats.bardo.heal, state.enemies[0].hp, state.enemies[1].hp]"), [50 + shock, shock, 906, 952]);
  });

  test(`${id}: five ferment stacks scale only lifesteal, not dealt damage`, () => {
    const run = boot(id);
    run(`
      u.maxHp = 400;
      u.atk = 100;
      const s = TAG_RECIPES.find((r) => r.augment.id === "aug_ferment").augment;
      for (let i = 0; i < 5; i++) addOrStackPassive(u, s);
      partyAct(u);
    `);
    assert.deepEqual(read(run, "[u.hp, state.battleStats.bardo.heal, state.battleStats.bardo.dmg]"), [50 + vamp, vamp, 99]);
  });
}

test("Sapforest already-scaled Serin healing keeps a single 25% bonus", () => {
  const run = boot("sapforest", "serin");
  run("partyAct(u)");
  assert.deepEqual(read(run, "[u.hp, state.battleStats.serin.heal, state.enemies[0].hp]"), [86, 36, 1000]);
});

test("open-battle aura, feast, and cooked-dish healing still use the existing one-time biome bonus", () => {
  const run = boot("sapforest");
  run(`
    u.passives.push({ id: "leg_aura" });
    addOrStackPassive(u, TAG_RECIPES.find((r) => r.augment.id === "aug_feast").augment);
    beginBattle();
  `);
  assert.deepEqual(read(run, "[u.hp, state.battleStats.bardo.heal]"), [109, 59]);
  run(`
    u.hp = 50;
    addIngredientToBag("salt_scallop");
    addIngredientToBag("onsen_yolk");
    for (const item of state.bag) addToPot(item.uid);
    el.btnCookNow.click();
    feedMember("bardo", state.selectedBagUid);
  `);
  assert.deepEqual(read(run, "[u.hp, u.maxHp]"), [179, 229]);
});

test("the ordinary 10F boss clear still fully restores only surviving hunters", () => {
  const run = boot("sapforest");
  run(`
    state.stage = 10;
    state.subWave = state.maxSubWaves = 2;
    state.phase = "battle";
    const fallen = instantiateHunter("mina");
    fallen.hp = 0;
    state.party.push(fallen);
    state.enemies.forEach((e) => { e.hp = 0; });
    stepCombat(0);
    timers.shift()();
  `);
  assert.deepEqual(read(run, "state.party.map((p) => [p.id, p.hp])"), [["bardo", 195]]);
  assert.equal(run("state.fallenCount"), 1);
});
