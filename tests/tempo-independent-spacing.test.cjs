const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot() {
  const elements = new Map(), storage = new Map(), timers = new Map();
  let nextTimer = 0;
  function element() {
    let html = "";
    const events = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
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
    setTimeout(fn, delay) { timers.set(++nextTimer, { fn, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame() {}, window: {},
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  run(`
    const hero = state.party[0];
    function prepare(biome, floor = 11, speed = 1) {
      state.biomeId = biome;
      state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
      state.speed = speed;
      beginBattle();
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

// 3/128 at 1× and 1/128 at 3× give exactly the same binary simulation time per frame.
// These tests isolate spacing rather than claiming identical timing at arbitrary display FPS.
function fight(region, floor, seed, others, speed, fed) {
  const game = boot();
  game.run(`
    state.gold = 200; // Fixture for buying the same real hunters in each trial.
    ${JSON.stringify(others)}.forEach(buyHunter);
    if (${fed}) {
      const bonusFood = (member, id) => {
        addIngredientToBag(id);
        feedMember(member, state.bag.find((x) => x.baseId === id).uid);
      };
      bonusFood("bardo","salt_scallop");
      bonusFood("bardo","salt_scallop");
      for (const id of ${JSON.stringify(others)}) {
        bonusFood(id,"obsidian_rib");
        bonusFood(id,"frost_nerve");
      }
    }
    let seedValue = ${seed};
    Math.random = () => {
      seedValue = (Math.imul(seedValue, 1664525) + 1013904223) >>> 0;
      return seedValue / 4294967296;
    };
    state.visitedEvents.add(${floor});
    prepare("${region}", ${floor}, ${speed});
  `);
  const result = game.read(`
    (() => {
      let frames = 0;
      for (; state.phase === "battle" && frames < 2300; frames++) stepCombat(${3 / (128 * speed)});
      return {
        phase: state.phase,
        frames,
        subWave: state.subWave,
        party: state.party.map((p) => [p.id, p.hp, Number(p.x.toFixed(6)), Number(p.y.toFixed(6))]),
        loot: state.groundDrops.map((d) => [d.ingId, d.isPrime]),
      };
    })()
  `);
  if (result.phase === "transition") game.fire(750);
  result.after = game.read("[state.stage, state.fallenCount, state.party.map((p) => p.id)]");
  return result;
}

test("same simulated frame means the same separation, without changing 1× displacement", () => {
  for (const speed of [1, 2, 3]) {
    const game = boot();
    game.run(`
      state.biomeId = "saltflats";
      state.speed = ${speed};
      const unit = { id: "front", x: 100, y: 240, hp: 9, moveSpeed: 0, rangeType: "melee", walkPhase: 0};
      const ally = { id: "rear", x: 100, y: 256, hp: 9 };
      moveUnitToward(unit, {x: 180, y: 240}, ${3 / (128 * speed)}, [unit, ally]);
    `);
    assert.equal(game.run("unit.y"), 239.1796875);
    assert.equal(game.run("unit.x"), 100);
  }
});

test("dead or distant allies still cause no separation; lane bounds are unchanged", () => {
  const game = boot();
  game.run(`
    state.biomeId = "saltflats";
    state.speed = 3;
    const unit = { id: "unit", x: 100, y: 240, hp: 9, moveSpeed: 0, rangeType: "melee", walkPhase: 0 };
    moveUnitToward(unit, {x: 180, y: 240}, 1/128, [
      unit, { id: "dead", x: 100, y: 250, hp: 0 }, { id: "far", x: 100, y: 290, hp: 9 }
    ]);
  `);
  assert.equal(game.run("unit.y"), 240);
  game.run(`
    unit.y = 185.2;
    moveUnitToward(unit, {x: 180, y: 185.2}, 1/128, [unit, {id: "near", x: 100, y: 186, hp: 9 }]);
  `);
  assert.equal(game.run("unit.y"), 185);
});

test("real enemy formation gets the same spacing under the paired speed setting", () => {
  function sample(speed) {
    const game = boot();
    return game.read(`
      (() => {
        state.visitedEvents.add(6);
        prepare("saltflats", 6, ${speed});
        const [a,b,...rest] = state.enemies;
        Object.assign(a, {x:800,y:235});
        Object.assign(b, {x:807,y:251});
        rest.forEach((e) => { e.hp = 0; });
        hero.moveSpeed = 0;
        for (let i=0;i<8;i++) stepCombat(${3 / (128 * speed)});
        return [a,b].map((e) => [Number(e.x.toFixed(6)), Number(e.y.toFixed(6))]);
      })()
    `);
  }
  assert.deepEqual(sample(3), sample(1));
});

test("6F Caldera actual prepared duo has the same result, including Mina's permanent status", () => {
  const a = fight("caldera", 6, 781, ["mina"], 1, true);
  const accelerated = fight("caldera", 6, 781, ["mina"], 3, true);
  assert.equal(a.phase, "transition");
  assert.equal(a.after[0], 7);
  assert.deepEqual(accelerated, a);
});

test("Crevasse actual duo and three-hunter boss wave match with equal simulation steps", () => {
  for (const [region, floor, seed, others] of [
    ["crevasse", 6, 17, ["mina"]], ["crevasse", 6, 277, ["mina"]],
    ["crevasse", 6, 781, ["mina"]], ["saltflats", 10, 781, ["mina", "arin"]],
  ]) {
    const normal = fight(region, floor, seed, others, 1, true);
    assert.notEqual(normal.phase, "battle");
    if (floor === 10) assert.equal(normal.subWave, 2);
    assert.deepEqual(fight(region, floor, seed, others, 3, true), normal, `${region} floor ${floor}, seed ${seed}`);
  }
});
