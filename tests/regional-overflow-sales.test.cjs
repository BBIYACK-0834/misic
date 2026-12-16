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

function boot(stage = 31, biome = "abyssreef") {
  const elements = new Map(), storage = new Map(), timers = new Map();
  let nextTimer = 0;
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
    setTimeout(fn, delay) { timers.set(++nextTimer, { fn, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame() {}, window: {},
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const [file, code] of scripts) run(code, file);
  run(`
    state.biomeId = ${JSON.stringify(biome)};
    state.biomeTransitionDone.add(${stage});
    enterPrepStage(${stage});
    state.gold = 0;
    function fillExcept(ingredient, slots = 8) {
      Object.keys(INGREDIENTS).filter((id) => id !== ingredient).slice(0, slots).forEach((id) => addIngredientToBag(id));
    }
    function pickup(id, prime = false) {
      spawnGroundDrop(id, 600, 240, prime);
      const drop = state.groundDrops[state.groundDrops.length - 1];
      collectDrop(drop);
      return drop;
    }
  `);
  return {
    run,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
    fire(delay) {
      const [id, timer] = [...timers].find(([, t]) => t.delay === delay);
      timers.delete(id);
      timer.fn();
    },
  };
}

test("31F prime Abyssreef overflow reaches the third hire cost and rounds only once", () => {
  const game = boot();
  game.run(`
    state.party.push(instantiateHunter("arin", 0, 1));
    const liver = BIOMES.abyssreef.monsters[1].dropTable.rare;
    fillExcept(liver);
    const before = JSON.stringify(state.bag);
    const drop = pickup(liver, true);
    collectDrop(drop);
  `);
  assert.deepEqual(game.read("[state.gold, getNextRecruitCost(), getFloorTierMult(), state.bag.length, drop.collected]"), [46, 45, 2.05, 8, true]);
  assert.equal(game.run("JSON.stringify(state.bag) === before"), true);
  assert.match(game.run("el.logTicker.textContent"), /자동 처분\(\+46G\)/);
});

test("normal Abyssreef overflow changes at the floor tier boundary without double-rounding", () => {
  for (const [stage, expected] of [[10, 17], [11, 23], [31, 34]]) {
    const game = boot(stage);
    game.run('fillExcept("glow_liver"); pickup("glow_liver");');
    assert.equal(game.run("state.gold"), expected);
  }
});

test("151F prime Abyssreef payout applies the same regional factor and original floor tier", () => {
  const game = boot(151);
  game.run('fillExcept("glow_liver"); pickup("glow_liver", true);');
  assert.deepEqual(game.read("[state.gold, getFloorTierMult()]"), [142, 6.25]);
});

test("Ambercanyon's separate 10% trait works with its real prime drop and freshness stay intact", () => {
  const game = boot(51, "ambercanyon");
  game.run(`
    const jerky = BIOMES.ambercanyon.monsters[0].dropTable.rare;
    fillExcept(jerky);
    const fresh = state.bag.find((x) => x.baseId === "onsen_yolk").freshness;
    pickup(jerky, true);
  `);
  assert.deepEqual(game.read("[jerky, fresh, state.gold, getFloorTierMult()]"), ["sun_jerky", 3, 41, 2.75]);
});

test("every ingredient keeps its original normal and prime overflow price in a neutral biome", () => {
  const game = boot(31, "saltflats");
  const mismatches = game.read(`Object.values(INGREDIENTS).flatMap((item) => [false, true].flatMap((prime) => {
    state.bag = []; state.gold = 0;
    fillExcept(item.id);
    pickup(item.id, prime);
    const expected = Math.round(item.basePrice * getFloorTierMult() * (prime ? 1.35 : 1) * 0.5);
    return state.gold === expected ? [] : [[item.id, prime, state.gold, expected]];
  }))`);
  assert.deepEqual(mismatches, []);
});

test("full-bag matching fresh grade still stacks without a sale; different grade overflows", () => {
  const game = boot();
  game.run('pickup("glow_liver", true); fillExcept("glow_liver", 7); pickup("glow_liver", true);');
  assert.deepEqual(game.read("[state.bag.length, state.bag[0].qty, state.bag[0].freshness, state.gold]"), [8, 2, 3, 0]);
  game.run('pickup("glow_liver");');
  assert.deepEqual(game.read("[state.bag.length, state.bag[0].qty, state.gold]"), [8, 2, 34]);
});

test("free space stores the real drop and manual sale keeps its separate freshness pricing", () => {
  for (const [prime, expectedFreshness, expectedPrice] of [[false, 2, 55], [true, 3, 92]]) {
    const game = boot();
    game.run(`fillExcept("glow_liver", 7); pickup("glow_liver", ${prime});
      const item = state.bag.find((x) => x.baseId === "glow_liver");
      const before = [state.bag.length, item.freshness, getSellPrice(item), state.gold]; sellItem(item.uid);`);
    assert.deepEqual(game.read("before"), [8, expectedFreshness, expectedPrice, 0]);
    assert.deepEqual(game.read("[state.bag.length, state.gold]"), [7, expectedPrice]);
  }
});

test("battle victory pickup and clear gold remain separate rewards", () => {
  const game = boot();
  game.run(`
    fillExcept("glow_liver"); beginBattle();
    spawnGroundDrop("glow_liver", 600, 240, true);
    state.enemies.forEach((e) => { e.hp = 0; });
    stepCombat(0);
  `);
  assert.deepEqual(game.read("[state.phase, state.gold]"), ["transition", 27]);
  game.fire(750);
  assert.deepEqual(game.read("[state.stage, state.phase, state.gold, state.bag.length]"), [32, "prep", 73, 8]);
});

test("event-provided overflow uses the same sale premium without altering its fixed gold reward", () => {
  const game = boot();
  game.run(`
    fillExcept("glow_liver");
    SURVIVAL_EVENTS.find((e) => e.id === "waterfall_encounter").choices[1].run();
  `);
  assert.deepEqual(game.read("[state.gold, state.bag.length]"), [44, 8]);
});
