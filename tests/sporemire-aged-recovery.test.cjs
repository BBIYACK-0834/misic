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
    state.biomeId = "sporemire";
    enterPrepStage(5);
    const equip = (...ids) => { state.party = ids.map((id, i) => instantiateHunter(id, i === 0 ? 1 : 0, i)); };
    function cook(a, b) {
      addToPot(state.bag.find((x) => x.baseId === a).uid);
      addToPot(state.bag.find((x) => x.baseId === b).uid);
      cookNow();
      return state.bag.find((x) => x.isDish);
    }
    function cookLocalFerment() {
      const [a, b] = BIOMES.sporemire.monsters.map((m) => m.dropTable.common);
      for (const id of [a, b]) {
        spawnGroundDrop(id, 610, 245);
        collectDrop(state.groundDrops[state.groundDrops.length - 1]);
      }
      return cook(a, b);
    }
    const age = (turns) => { for (let i = 0; i < turns; i++) decayIngredientFreshness(); };
    const hp = (i = 0) => [state.party[i].hp, state.party[i].maxHp];
    const healTexts = () => state.floatTexts.filter((t) => t.text.startsWith("💚")).map((t) => t.text);
  `);
  return { run, read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)) };
}

test("5F local ★★★ fermented braise at peak recovers 191 HP with unchanged max HP gain and value", () => {
  const game = boot();
  game.run(`
    state.party[0].hp = 25;
    const dish = cookLocalFerment(); age(3);
    const before = [dish.baseDishName, dish.qualityLabel, dish.freshness, dish.healPct, getSellPrice(dish)];
    feedMember("bardo", dish.uid);
  `);
  assert.deepEqual(game.read("before"), ["삭힌 발효 찜", "★★★", 1, 0.38, 88]);
  assert.deepEqual(game.read("hp()"), [216, 251]);
  assert.deepEqual(game.read("healTexts()"), ["💚+191"]);
  assert.equal(game.run("getPassiveStacks(state.party[0], 'aug_ferment')"), 1);
});

test("fresh fermented braise receives the region bonus without receiving the peak bonus early", () => {
  const game = boot();
  game.run('state.party[0].hp = 25; const dish = cookLocalFerment(); feedMember("bardo", dish.uid);');
  assert.equal(game.run("dish.freshness"), 4);
  assert.deepEqual(game.read("hp()"), [134, 230]);
  assert.deepEqual(game.read("healTexts()"), ["💚+109"]);
});

test("an aged 32F braise retains ordinary tier scaling and receives the regional healing bonus once", () => {
  const game = boot();
  game.run('enterPrepStage(32); state.party[0].hp = 35; const dish = cookLocalFerment(); age(3); feedMember("bardo", dish.uid);');
  assert.deepEqual(game.read("hp()"), [270, 309]);
  assert.deepEqual(game.read("healTexts()"), ["💚+235"]);
});

test("when eaten outside Sporemire the same cooked item retains existing neutral and Sapforest recovery", () => {
  for (const [biome, expectedHp, expectedHeal] of [["saltflats", 171, 146], ["sapforest", 207, 182]]) {
    const game = boot();
    game.run(`state.party[0].hp = 25; const dish = cookLocalFerment(); age(3);
      state.biomeId = "${biome}"; feedMember("bardo", dish.uid);`);
    assert.deepEqual(game.read("hp()"), [expectedHp, 240]);
    assert.deepEqual(game.read("healTexts()"), [`💚+${expectedHeal}`]);
  }
});

test("non-aging self and permanent party recovery recipes keep their existing Sporemire rates", () => {
  const game = boot();
  game.run(`
    state.party[0].hp = 25;
    addIngredientToBag("salt_scallop"); addIngredientToBag("onsen_yolk");
    const broth = cook("salt_scallop", "onsen_yolk"); feedMember("bardo", broth.uid);
  `);
  assert.deepEqual(game.read("hp()"), [128, 229]);
  game.run(`
    enterPrepStage(6);
    equip("bardo", "arin", "mina");
    state.party[0].hp = 25; state.party[1].hp = 40; state.party[2].hp = 0;
    addIngredientToBag("ferment_tongue"); addIngredientToBag("onsen_yolk");
    const soup = cook("ferment_tongue", "onsen_yolk"); feedMember("bardo", soup.uid);
  `);
  assert.deepEqual(game.read("[soup.isPermanent, soup.isAgingDish, hp(0), hp(1), hp(2)]"), [true, false, [84, 235], [85, 180], [0, 132]]);
});

test("Mina's separate party heal is still 25, even when the fermented dish heals her more", () => {
  const game = boot();
  game.run(`
    equip("mina", "bardo");
    state.party[0].hp = 25; state.party[1].hp = 30;
    const dish = cookLocalFerment(); feedMember("mina", dish.uid);
  `);
  assert.deepEqual(game.read("[hp(0), hp(1)]"), [[135, 179], [55, 195]]);
});

test("the amplified self heal still caps at current maximum HP", () => {
  const game = boot();
  game.run('const dish = cookLocalFerment(); age(3); feedMember("bardo", dish.uid);');
  assert.deepEqual(game.read("hp()"), [251, 251]);
});

test("Sporemire does not modify stand-alone aura or Serin battle healing", () => {
  const game = boot();
  game.run(`
    equip("serin", "bardo");
    state.party[0].hp = 85; state.party[1].hp = 55;
    state.party[1].passives.push({ id: "leg_aura" });
    beginBattle();
    const start = [hp(0), hp(1)];
    partyAct(state.party[0]);
  `);
  assert.deepEqual(game.read("start"), [[115, 115], [90, 195]]);
  assert.deepEqual(game.read("hp(1)"), [119, 195]);
});

test("synthetic aging-party recipe follows the same multiplier and still cannot heal a fallen hunter", () => {
  const game = boot();
  game.run(`
    equip("bardo", "arin", "mina");
    state.party[0].hp = 40; state.party[1].hp = 35; state.party[2].hp = 0;
    const soup = TAG_RECIPES.find((r) => r.name === "백년 숙성 사골곰탕");
    const uid = addDishToBag({ ...soup, preserveType: "aging", shelfLife: 4 }, 1, "★★");
    age(3); feedMember("bardo", uid);
  `);
  assert.deepEqual(game.read("[hp(0), hp(1), hp(2)]"), [[178, 275], [125, 180], [0, 132]]);
  assert.match(game.run("el.logTicker.textContent"), /파티 회복 \+50%/);
});
