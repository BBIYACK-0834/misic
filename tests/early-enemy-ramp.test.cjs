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
    state.biomeId = "saltflats";
    const enemyStats = (floor, wave = 1) => spawnEnemiesForSubWave(floor, wave).map((e) => [e.hp, e.atk]);
    function setSeed(seed) {
      let rng = (seed * 2654435761) >>> 0;
      Math.random = () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296;
    }
    function prepare4F(seed, currentHp, fed, mode = "classic") {
      setSeed(seed);
      state.phase = "prep";
      state.mode = mode;
      state.stage = 4;
      state.subWave = 1;
      state.maxSubWaves = 1;
      state.enemies = spawnEnemiesForSubWave(4, 1);
      state.party = [instantiateHunter("bardo")];
      state.bag = [];
      if (fed) {
        addIngredientToBag("salt_scallop"); addIngredientToBag("smoked_eel");
        for (const raw of state.bag.slice()) feedMember("bardo", raw.uid);
      }
      state.party[0].hp = currentHp;
      state.gold = 0;
      beginBattle();
    }
    function playFloor() {
      for (let i = 0; i < 1800 && state.phase === "battle"; i++) {
        stepCombat(1 / 30);
        state.floatTexts.length = 0;
        state.projectiles.length = 0;
        state.slashEffects.length = 0;
        state.hitSparks.length = 0;
      }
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

test("actual Saltflats enemy HP and ATK at 4F/5F bridge the preserved 3F and 6F anchors", () => {
  const game = boot();
  assert.deepEqual(game.read("[1, 2, 3, 4, 5, 6].map((f) => enemyStats(f))"), [
    [[47, 8], [38, 9]],
    [[57, 9], [46, 11]],
    [[67, 11], [54, 13]],
    [[83, 14], [67, 16]],
    [[99, 17], [80, 19]],
    [[115, 19], [93, 22], [93, 22]],
  ]);
});

test("all 22 regions retain their authored early pair, third enemy timing and attack profiles", () => {
  const game = boot();
  const results = game.read(`Object.values(BIOMES).map((b) => {
    state.biomeId = b.id;
    const floors = [3, 4, 5, 6].map((floor) => spawnEnemiesForSubWave(floor, 1));
    return {
      counts: floors.map((enemies) => enemies.length),
      authored: floors.every((enemies) => enemies.slice(0, 2).every((e, i) =>
        e.rangeType === b.monsters[i].rangeType &&
        e.attackRange === (e.rangeType === "melee" ? 76 : 330) &&
        e.spd === b.monsters[i].spd &&
        e.dropTable === b.monsters[i].dropTable)),
    };
  })`);
  assert.equal(results.length, 22);
  for (const result of results) assert.deepEqual(result, { counts: [2, 2, 2, 3], authored: true });
});

test("later bosses, guards and normal wave measurements are unchanged", () => {
  const game = boot();
  assert.deepEqual(game.read("[enemyStats(10), enemyStats(10,2), enemyStats(50,2), enemyStats(200,2), enemyStats(201).slice(0,2)]"), [
    [[150, 25], [121, 29], [121, 29]],
    [[612, 23], [172, 25], [139, 29]],
    [[780, 28], [918, 133], [739, 155], [918, 133], [739, 155]],
    [[1450, 40], [19869, 2880], [16006, 3360], [19869, 2880], [16006, 3360]],
    [[17569, 2928], [14153, 3416]],
  ]);
});

test("a wounded Bardo with two real local meals clears a seeded 4F battle in both modes", () => {
  for (const mode of ["classic", "endless"]) {
    const game = boot();
    game.run(`prepare4F(4, 70, true, "${mode}");`);
    const gear = game.read("state.party.map((p) => [p.hp, p.maxHp, p.atk, p.def, p.spd])");
    assert.deepEqual(gear, [[70, 207, 28, 12, 1.10]]);
    game.run("playFloor();");
    assert.equal(game.run("state.phase"), "transition");
    assert.ok(game.run("state.party[0].hp > 0 && state.party[0].hp < 70"));
  }
});

test("the bridge does not trivialize 4F for an unprepared low-HP solo starter", () => {
  const game = boot();
  game.run("prepare4F(4, 70, false); playFloor();");
  assert.deepEqual(game.read("[state.phase, state.party[0].hp]"), ["ended", 0]);
});

test("4F still pays ordinary clear gold, grants its guaranteed drop and advances camp without healing", () => {
  const game = boot();
  game.run(`
    prepare4F(4, 70, true);
    Math.random = () => 0.9;
    state.enemies.forEach((e) => { e.hp = 0; });
    state.enemies.forEach((e) => checkMonsterDeath(e));
    stepCombat(1 / 30);
  `);
  assert.deepEqual(game.read("[state.phase, state.gold, state.dropsThisStage, state.groundDrops.length]"),
    ["transition", 8, 1, 1]);
  game.fire(750);
  assert.deepEqual(game.read("[state.stage, state.phase, state.gold, state.bag.length, state.party[0].hp, state.cooksLeftThisStage]"),
    [5, "prep", 8, 1, 70, 1]);
});
