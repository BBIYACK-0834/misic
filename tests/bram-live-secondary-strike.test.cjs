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

function prepare({ stage = 6, foeHp = [100, 5, 25], alreadyHit = 3 } = {}) {
  const elements = new Map(), storage = new Map();
  function element() {
    return {
      width: 1060, height: 340, setAttribute() {},
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      addEventListener() {}, getContext: () => ({}), querySelector: () => element(),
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
  run(`
    state.biomeId = "crevasse";
    enterPrepStage(${stage});
    state.gold = 30; state.shopCandidates = ["bram", "serin", "arin"];
    buyHunter("bram");
    const [bardo, bram] = state.party;
    for (const m of BIOMES.crevasse.monsters) {
      const id = m.dropTable.common;
      addIngredientToBag(id);
      addToPot(state.bag.find((x) => x.baseId === id).uid);
    }
    cookNow();
    const meal = state.bag.find((x) => x.isDish);
    feedMember("bram", meal.uid);
    beginBattle();
    Object.assign(bardo, { x: 80, y: 240, atb: 0 });
    Object.assign(bram, { x: 150, y: 240, hp: 100, atb: 99, hitCount: ${alreadyHit} });
    const remainingHp = ${JSON.stringify(foeHp)};
    const positions = [174, 185, 212];
    state.enemies.forEach((e, i) => Object.assign(e, { x: positions[i], y: 240, hp: remainingHp[i], atb: 0 }));
    const [primary, near, farther] = state.enemies;
    state.gold = 0;
    state.floatTexts = [];
    Math.random = () => 0.4;
    const hit = () => stepCombat(1 / 30);
    const hp = () => state.enemies.map((e) => e.hp);
    const secondaryFx = () => state.floatTexts.filter((t) => t.text.startsWith("💥-")).map((t) => [t.x, t.text]);
  `);
  return { run, read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)) };
}

test("6F real cooked shock retargets the native second hit to the other living enemy", () => {
  const game = prepare();
  assert.deepEqual(game.read("[meal.baseDishName, getPassiveStacks(bram, 'aug_shock'), bram.maxHp, bram.atk]"),
    ["빙결 신경 육회", 1, 201, 28]);
  assert.equal(game.run("state.enemies.every((e) => Math.hypot(bram.x - e.x, bram.y - e.y) <= bram.attackRange)"), true);
  game.run("hit();");
  assert.deepEqual(game.read("hp()"), [67, 0, 0]);
  assert.deepEqual(game.read("secondaryFx()"), [[212, "💥-19"]]);
  assert.deepEqual(game.read("[bram.hitCount, bram.hp, state.groundDrops.length, near.dropped, farther.dropped]"),
    [4, 108, 2, true, true]);
});

test("when shock already defeats the only other enemy there is no ghost hit or phantom damage", () => {
  const game = prepare({ stage: 5, foeHp: [100, 5] });
  game.run("hit();");
  assert.deepEqual(game.read("hp()"), [67, 0]);
  assert.deepEqual(game.read("secondaryFx()"), []);
  assert.deepEqual(game.read("[state.battleStats.bram.dmg, state.groundDrops.length]"), [41, 1]);
});

test("when the closer secondary survives shock it still takes the ordinary 75% follow-up", () => {
  const game = prepare({ foeHp: [100, 29, 25] });
  game.run("hit();");
  assert.deepEqual(game.read("hp()"), [67, 2, 17]);
  assert.deepEqual(game.read("secondaryFx()"), [[185, "💥-19"]]);
  assert.equal(game.run("state.groundDrops.length"), 0);
});

test("the existing distance behavior of Bram's separate secondary effect is not retuned", () => {
  const game = prepare({ stage: 5, foeHp: [100, 70], alreadyHit: 0 });
  game.run("near.x = 700; hit();");
  assert.deepEqual(game.read("hp()"), [75, 51]);
  assert.deepEqual(game.read("secondaryFx()"), [[700, "💥-19"]]);
  assert.equal(game.run("bram.hp"), 100);
});

test("a primary kill does not consume the second slot when more than one foe remains", () => {
  const game = prepare({ foeHp: [18, 45, 80] });
  game.run("hit();");
  assert.deepEqual(game.read("hp()"), [0, 18, 72]);
  assert.deepEqual(game.read("secondaryFx()"), [[185, "💥-19"]]);
  assert.equal(game.run("state.groundDrops.length"), 1);
});
