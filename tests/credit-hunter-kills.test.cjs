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
    return {
      width: 1060, height: 340,
      setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {},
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
    state.biomeId = "saltflats";
    enterPrepStage(5);
    state.gold = 0;
    const position = (unit, x, hp, atb) => Object.assign(unit, { x, y: 240, hp, atb });
    const rewards = () => state.floatTexts.filter((t) => /^\\+4G$|👑\\+8G/.test(t.text));
  `);
  return { run, read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)) };
}

function setBattle(game, ids, hpA, hpB) {
  game.run(`
    state.party = ${JSON.stringify(ids)}.map((id, i) => instantiateHunter(id, 1 - i, 1));
    beginBattle();
    const [hero, ally, fallen] = state.party;
    const [foeA, foeB] = state.enemies;
    position(hero, 150, hero.hp, 99);
    if (ally) position(ally, 82, ally.hp, 0);
    if (fallen) position(fallen, 58, 0, 0);
    position(foeA, 170, ${hpA}, 0);
    position(foeB, 330, ${hpB}, 0);
  `);
}

test("a normal primary kill credits the victim position exactly once even without a drop", () => {
  const game = boot();
  setBattle(game, ["bardo"], 3, 100);
  game.run(`
    hero.passives.push({ id: "leg_gold" });
    stepCombat(1 / 30);
    checkMonsterDeath(foeA, hero);
    checkMonsterDeath(foeB, hero);
  `);
  assert.deepEqual(game.read("[state.gold, foeA.dropped, foeB.dropped, state.dropsThisStage]"), [4, true, false, 0]);
  assert.deepEqual(game.read("rewards().map(({x,y}) => [x,y])"), [[170, 170]]);
});

test("5F Bram with a legally inherited Luna ability credits both kills and reaches the next hire cost", () => {
  const game = boot();
  game.run(`
    enterPrepStage(4);
    state.gold = 82;
    state.shopCandidates = ["luna", "bram", "arin"];
    buyHunter("luna");
    for (let i = 0; i < 3; i++) addIngredientToBag("smoked_eel");
    const uid = state.bag[0].uid;
    feedMember("luna", uid);
    feedMember("luna", uid);
    enterPrepStage(5);
    feedMember("luna", uid);
    state.shopCandidates = ["bram", "arin", "mina"];
    executeInheritance("luna", "bram", 20);
    beginBattle();
    const [bardo, bram] = state.party;
    const [foeA, foeB] = state.enemies;
    position(bardo, 80, bardo.hp, 0);
    position(bram, 150, bram.hp, 99);
    position(foeA, 170, 3, 0);
    position(foeB, 210, 3, 0);
  `);
  assert.deepEqual(game.read("[state.gold, getNextRecruitCost(), hasPassive(bram, 'leg_gold')]"), [37, 45, true]);
  game.run("stepCombat(1 / 30);");
  assert.deepEqual(game.read("[state.gold, foeA.hp, foeB.hp, state.dropsThisStage]"), [45, 0, 0, 1]);
  assert.deepEqual(game.read("rewards().map((r) => r.x)"), [170, 210]);
});

test("shock and direct hits award Tycoon instead of stacking Luna gold, without reviving a fallen hunter", () => {
  const game = boot();
  setBattle(game, ["bardo", "arin", "luna"], 3, 7);
  game.run(`
    hero.hp = 50; ally.hp = 50;
    hero.hitCount = 3;
    hero.passives.push({ id: "leg_gold" }, { id: "res_tycoon" }, { id: "aug_shock" });
    stepCombat(1 / 30);
    checkMonsterDeath(foeA, hero);
    checkMonsterDeath(foeB, hero);
  `);
  assert.deepEqual(game.read("[state.gold, hero.hp, ally.hp, fallen.hp, foeA.hp, foeB.hp]"), [16, 88, 80, 0, 0, 0]);
  assert.deepEqual(game.read("rewards().map((r) => [r.x, r.text])"), [[170, "👑+8G & 힐!"], [330, "👑+8G & 힐!"]]);
});

test("cooked splash grants gold when only the secondary enemy dies", () => {
  const game = boot();
  setBattle(game, ["bardo"], 200, 4);
  game.run(`
    hero.passives.push({ id: "leg_gold" }, { id: "aug_splash", stacks: 3 });
    stepCombat(1 / 30);
  `);
  assert.equal(game.run("foeA.hp > 0"), true);
  assert.deepEqual(game.read("[state.gold, foeA.dropped, foeB.dropped]"), [4, false, true]);
  assert.deepEqual(game.read("rewards().map((r) => r.x)"), [330]);
});

test("Frostguard during the enemy turn credits the defending hunter", () => {
  const game = boot();
  setBattle(game, ["arin"], 3, 100);
  game.run(`
    hero.atb = 0; foeA.atb = 99;
    hero.passives.push({ id: "leg_gold" }, { id: "aug_frostguard" });
    stepCombat(1 / 30);
  `);
  assert.deepEqual(game.read("[state.gold, foeA.hp, foeA.dropped, state.battleStats.arin.dmg]"), [4, 0, true, 5]);
});

test("Fortress primary retaliation still pays a single reward when Frostguard is also equipped", () => {
  const game = boot();
  setBattle(game, ["bardo"], 8, 100);
  game.run(`
    hero.atb = 0; foeA.atb = 99;
    hero.passives.push({ id: "leg_gold" }, { id: "res_fortress" }, { id: "aug_frostguard" });
    stepCombat(1 / 30);
  `);
  assert.deepEqual(game.read("[state.gold, foeA.hp, foeA.dropped, state.battleStats.bardo.dmg]"), [4, 0, true, 17]);
  assert.equal(game.run("rewards().length"), 1);
});

test("a fatal blow can still produce the existing last retaliation without healing the fallen defender", () => {
  const game = boot();
  setBattle(game, ["arin", "bardo"], 3, 100);
  game.run(`
    hero.hp = 1; hero.atb = 0; foeA.atb = 99; ally.hp = 80;
    hero.passives.push({ id: "leg_gold" }, { id: "res_tycoon" }, { id: "aug_frostguard" });
    stepCombat(1 / 30);
  `);
  assert.deepEqual(game.read("[state.gold, hero.hp, ally.hp, foeA.hp, foeA.dropped]"), [8, 0, 95, 0, true]);
});

test("an environmental kill does not award Hunter gold even if rechecked with a hunter later", () => {
  const game = boot();
  game.run('state.biomeId = "magmariver"; enterPrepStage(5);');
  setBattle(game, ["bardo"], 1, 1);
  game.run(`
    hero.hp = 70;
    hero.passives.push({ id: "leg_gold" }, { id: "res_tycoon" });
    state.biomeTickClock = 3.99;
    stepCombat(0.03);
    checkMonsterDeath(foeA, hero);
  `);
  assert.deepEqual(game.read("[state.gold, hero.hp, foeA.dropped, foeB.dropped, state.dropsThisStage]"), [0, 64, true, true, 1]);
  assert.equal(game.run("rewards().length"), 0);
});

test("a hunter without a kill reward passive still resolves drops and does not receive extra gold", () => {
  const game = boot();
  setBattle(game, ["bram"], 2, 2);
  game.run("stepCombat(1 / 30);");
  assert.deepEqual(game.read("[state.gold, foeA.dropped, foeB.dropped, state.dropsThisStage]"), [0, true, true, 1]);
});
