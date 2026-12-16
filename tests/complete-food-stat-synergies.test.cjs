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
    state.biomeId = "saltflats"; enterPrepStage(5);
    const equip = (...ids) => state.party = ids.map((id, i) => instantiateHunter(id, i === 0 ? 1 : 0, i));
    const rawUid = (id) => state.bag.find((x) => x.baseId === id && !x.isSpoiled)?.uid;
    function eatRaw(hunter, id) {
      addIngredientToBag(id);
      feedMember(hunter, rawUid(id));
    }
    function cookThenFeed(hunter, a, b) {
      addIngredientToBag(a); addIngredientToBag(b);
      addToPot(rawUid(a)); addToPot(rawUid(b)); cookNow();
      feedMember(hunter, state.bag.find((x) => x.isDish).uid);
    }
    const stats = (index = 0) => {
      const p = state.party[index];
      return [p.hp, p.maxHp, p.atk, p.def, p.spd, p.crit, p.fullness];
    };
  `);
  return { run, read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)) };
}

test("early Bardo umami meals boost actual DEF and crit as well as original HP and ATK", () => {
  const game = boot();
  game.run('eatRaw("bardo", "onsen_yolk");');
  assert.deepEqual(game.read("stats()"), [195, 257, 24, 9, 1.05, 0.05, 1]);
  game.run('eatRaw("bardo", "prism_roe");');
  assert.deepEqual(game.read("stats()"), [195, 306, 27, 9, 1.05, 0.118, 2]);
});

test("Mina cooked skewers boost the authored SPD and crit gains, with the same 25 party heal", () => {
  const game = boot();
  game.run(`
    equip("mina", "bardo", "arin");
    state.party[0].hp = 60; state.party[1].hp = 80; state.party[2].hp = 0;
    cookThenFeed("mina", "smoked_eel", "ember_husk");
  `);
  assert.deepEqual(game.read("stats()"), [85, 132, 35, 3, 1.31, 0.104, 2]);
  assert.deepEqual(game.read("[state.party[1].hp, state.party[2].hp, getPassiveStacks(state.party[0], 'aug_pierce')]"), [105, 0, 1]);
});

test("two actual aged normal Aurora gels give Serin the full fermented crit bonus", () => {
  const game = boot();
  game.run(`
    state.biomeId = "aurorasea";
    equip("serin");
    addIngredientToBag("starlight_gel"); addIngredientToBag("starlight_gel");
    decayIngredientFreshness();
    const uid = rawUid("starlight_gel");
    const freshness = state.bag[0].freshness;
    feedMember("serin", uid);
    const firstCrit = state.party[0].crit;
    feedMember("serin", uid);
  `);
  assert.equal(game.run("freshness"), 1);
  assert.equal(game.run("firstCrit"), 0.277);
  assert.deepEqual(game.read("stats()"), [115, 205, 31, 3, 1.08, 0.504, 2]);
});

test("Serin's crit and DEF bonuses compose with the existing pantry aging and Sporemire stat modifiers", () => {
  const game = boot();
  game.run(`
    state.biomeId = "abyssreef"; equip("serin");
    addIngredientToBag("glow_liver"); decayIngredientFreshness();
    state.biomeId = "sporemire";
    feedMember("serin", rawUid("glow_liver"));
    eatRaw("serin", "ferment_tongue");
  `);
  assert.deepEqual(game.read("stats()"), [115, 150, 40, 7, 1.08, 0.302, 2]);
});

test("a fresh Sapforest fermented fruit applies Serin's SPD stat bonus immediately", () => {
  const game = boot();
  game.run('state.biomeId = "sapforest"; equip("serin"); eatRaw("serin", "nectar_fig");');
  assert.deepEqual(game.read("stats()"), [115, 151, 20, 3, 1.16, 0.05, 1]);
});

test("a Mina recovery dish preserves both the party bonus and the independent recipe heal", () => {
  const game = boot();
  game.run(`
    equip("mina", "bardo");
    state.party[0].hp = 30; state.party[1].hp = 80;
    cookThenFeed("mina", "salt_scallop", "onsen_yolk");
  `);
  assert.deepEqual(game.read("stats()"), [135, 178, 27, 6, 1.24, 0.05, 2]);
  assert.equal(game.run("state.party[1].hp"), 105);
});

test("food bonuses still respect the existing stacked SPD and crit caps", () => {
  const game = boot();
  game.run(`
    equip("mina");
    state.party[0].spd = 2.39; state.party[0].crit = 0.82;
    cookThenFeed("mina", "smoked_eel", "ember_husk");
  `);
  assert.deepEqual(game.read("stats().slice(4, 6)"), [2.4, 0.85]);
});

test("a synthetic signed recipe preserves the stronger tradeoff under Mina's stat multiplier", () => {
  const game = boot();
  game.run(`
    equip("mina"); state.party[0].def = 10;
    const recipe = TAG_RECIPES.find((r) => r.name === "탄화 향신 꼬치");
    const uid = addDishToBag({ ...recipe, def: -4, spdDelta: -0.12, critDelta: -0.02 }, 1, "★★");
    feedMember("mina", uid);
  `);
  assert.deepEqual(game.read("stats()"), [132, 132, 35, 5, 1.08, 0.023, 2]);
});

test("Bardo on non-umami food and Serin on fermented-tag cooked dishes do not gain a new class bonus", () => {
  const game = boot();
  game.run(`
    equip("bardo", "serin");
    eatRaw("bardo", "smoked_eel");
    cookThenFeed("serin", "smoked_eel", "ferment_tongue");
  `);
  assert.deepEqual(game.read("stats(0)"), [189, 189, 28, 6, 1.14, 0.05, 1]);
  assert.deepEqual(game.read("stats(1)"), [115, 125, 21, 3, 1.17, 0.075, 2]);
});

test("Kain, Arin and Bram retain their directed flat bonuses", () => {
  const game = boot();
  game.run(`
    equip("kain", "arin", "bram");
    eatRaw("kain", "ember_husk");
    eatRaw("arin", "salt_scallop");
    eatRaw("bram", "salt_scallop");
  `);
  assert.deepEqual(game.read("stats(0)"), [110, 110, 45, 1, 1.18, 0.11, 1]);
  assert.deepEqual(game.read("stats(1)"), [180, 198, 18, 18, 0.96, 0.05, 1]);
  assert.deepEqual(game.read("stats(2)"), [170, 206, 23, 11, 0.92, 0.05, 1]);
});
