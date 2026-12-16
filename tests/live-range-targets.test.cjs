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
    state.phase = "battle";
    state.speed = 1;
    const [scorpion, eel] = spawnEnemiesForSubWave(1, 1);
    state.enemies = [scorpion, eel];
    function position(unit, x, hp, atb) {
      Object.assign(unit, { x, y: 240, hp, atb });
      return unit;
    }
  `);
  return run;
}

function read(run, expr) {
  return JSON.parse(run(`JSON.stringify(${expr})`));
}

function partyGoesFirst(run, eelX = 650) {
  run(`
    const bardo = position(instantiateHunter("bardo"), 150, 195, 99);
    const arin = position(instantiateHunter("arin"), 165, 180, 99);
    state.party = [bardo, arin];
    position(scorpion, 185, 1, 0);
    position(eel, ${eelX}, 100, 0);
    eel.maxHp = 100;
  `);
}

function enemiesGoFirst(run, serinX = 100) {
  run(`
    const arin = position(instantiateHunter("arin"), 500, 1, 0);
    const serin = position(instantiateHunter("serin"), ${serinX}, 115, 0);
    state.party = [arin, serin];
    position(scorpion, 525, 50, 99);
    position(eel, 550, 50, 99);
  `);
}

test("a front enemy killed early in the frame no longer lets the next melee hunter hit 485px away", () => {
  const run = boot();
  partyGoesFirst(run);
  run("stepCombat(1 / 30)");
  assert.equal(run("bardo.hitCount"), 1);
  assert.equal(run("scorpion.hp"), 0);
  assert.equal(run("arin.hitCount"), 0);
  assert.equal(run("eel.hp"), 100);
  assert.equal(run("arin.isWalking"), true);
});

test("a front hunter killed early in the frame no longer lets the next ranged enemy hit 450px away", () => {
  const run = boot();
  enemiesGoFirst(run);
  run("stepCombat(1 / 30)");
  assert.equal(run("arin.hp"), 0);
  assert.equal(run("serin.hp"), 115);
  assert.equal(run("eel.isWalking"), true);
});

test("a second hunter still attacks the living target when that target is actually in range", () => {
  const run = boot();
  partyGoesFirst(run, 210);
  run("stepCombat(1 / 30)");
  assert.deepEqual(read(run, "[scorpion.hp, arin.hitCount, eel.hp]"), [0, 1, 81]);
});

test("a second enemy still attacks the living target when that target is actually in range", () => {
  const run = boot();
  enemiesGoFirst(run, 400);
  run("stepCombat(1 / 30)");
  assert.deepEqual(read(run, "[arin.hp, serin.hp]"), [0, 108]);
});

test("the second hunter does not spend charge on the dead last target before a boss reinforcement", () => {
  const run = boot();
  partyGoesFirst(run);
  run(`
    state.stage = 10;
    state.subWave = 1;
    state.maxSubWaves = 2;
    state.enemies = [scorpion];
    stepCombat(1 / 30);
  `);
  assert.equal(run("arin.atb"), 99);
  run("stepCombat(0)");
  assert.equal(run("state.subWave"), 2);
  assert.equal(run("state.enemies.some((e) => e.isBoss)"), true);
  assert.equal(run("arin.atb"), 99);
});

test("Serin can still heal a hurt ally when every enemy is outside Serin's attack range", () => {
  const run = boot();
  run(`
    const bardo = position(instantiateHunter("bardo"), 150, 60, 0);
    const serin = position(instantiateHunter("serin"), 165, 115, 99);
    state.party = [bardo, serin];
    state.battleStats = { serin: { heal: 0, dmg: 0 } };
    position(scorpion, 650, 100, 0);
    position(eel, 700, 100, 0);
    stepCombat(1 / 30);
  `);
  assert.deepEqual(read(run, "[bardo.hp, state.battleStats.serin.heal, scorpion.hp]"), [89, 29, 100]);
});

test("intentional fourth-hit shock still reaches a distant secondary enemy", () => {
  const run = boot();
  partyGoesFirst(run);
  run(`
    state.party = [bardo];
    scorpion.hp = 100;
    bardo.hitCount = 3;
    addOrStackPassive(bardo, TAG_RECIPES.find((r) => r.augment.id === "aug_shock").augment);
    stepCombat(1 / 30);
  `);
  assert.deepEqual(read(run, "[bardo.hitCount, scorpion.hp, eel.hp]"), [4, 69, 92]);
});
