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
      width: 1060, height: 340,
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

function startStationaryEncounter(run, hunter, heal = false) {
  run(`
    state.phase = "battle";
    state.stage = 1;
    const player = instantiateHunter(${JSON.stringify(hunter)});
    player.hp = ${heal ? 200000 : 1000000};
    player.maxHp = 1000000;
    player.atb = 0;
    const eel = spawnEnemiesForSubWave(1, 1).find((e) => e.sprite === "eel");
    eel.x = player.x + 20;
    eel.y = player.y;
    eel.hp = eel.maxHp = 1000000;
    eel.atb = 0;
    state.party = [player];
    state.enemies = [eel];
    state.battleStats = { [player.id]: { dmg: 0, heal: 0 } };
    let enemyTurns = 0;
    const realEnemyAct = enemyAct;
    enemyAct = (enemy) => { enemyTurns++; realEnemyAct(enemy); };
  `);
}

function duel({ hunter = "kain", fps, speed, heal = false, capped = false }) {
  const run = boot();
  startStationaryEncounter(run, hunter, heal);
  const simulatedSeconds = 120;
  return JSON.parse(run(`
    state.speed = ${speed};
    if (${capped}) player.spd = 2.4;
    for (let i = 0; i < ${simulatedSeconds * fps / speed}; i++) stepCombat(${1 / fps});
    JSON.stringify([player.hitCount, enemyTurns, state.battleStats[player.id].heal, player.atb, eel.atb]);
  `));
}

for (const fps of [30, 60]) {
  test(`at ${fps} FPS, Kain and the eel retain the same action count across 1×, 2×, and 3×`, () => {
    for (const speed of [1, 2, 3]) {
      const [kainAttacks, eelAttacks] = duel({ fps, speed });
      assert.deepEqual([kainAttacks, eelAttacks], [79, 81], `speed ${speed}`);
    }
  });
}

test("the same elapsed game time yields equal Serin heals at 1×, 2× and 3×", () => {
  for (const speed of [1, 2, 3]) {
    const [serinAttacks, eelAttacks, totalHealing] = duel({ hunter: "serin", fps: 30, speed, heal: true });
    assert.equal(serinAttacks, 0);
    assert.equal(eelAttacks, 81);
    assert.equal(totalHealing, 72 * 29);
  }
});

test("a capped-speed hunter does not lose more attacks when accelerated", () => {
  const [normalAttacks] = duel({ fps: 30, speed: 1, capped: true });
  const [fastAttacks] = duel({ fps: 30, speed: 3, capped: true });
  assert.deepEqual([normalAttacks, fastAttacks], [161, 161]);
});

test("on both sides a fractional remainder survives an action", () => {
  const run = boot();
  startStationaryEncounter(run, "kain");
  run("player.atb = eel.atb = 99; state.speed = 3; stepCombat(1 / 30)");
  assert.equal(run("player.hitCount"), 1);
  assert.equal(run("enemyTurns"), 1);
  assert.ok(Math.abs(run("player.atb") - 5.608) < 1e-9);
  assert.ok(Math.abs(run("eel.atb") - 5.832) < 1e-9);
});

test("extreme haste still permits only one turn per frame and retains no backlog of full turns", () => {
  const run = boot();
  startStationaryEncounter(run, "kain");
  run(`
    state.speed = 3;
    player.spd = 2.4;
    player.hitCount = 5;
    player.atb = 90;
    player.passives.push({ id: "leg_swift" }, { id: "res_storm" }, { id: "aug_haste", stacks: 20 });
    stepCombat(0.045);
  `);
  assert.equal(run("player.hitCount"), 6);
  assert.ok(run("player.atb > 0 && player.atb < 100"));
});

test("units moving out of range retain the existing 92-point charge cap", () => {
  const run = boot();
  startStationaryEncounter(run, "kain");
  run("eel.x += 500; player.atb = eel.atb = 91; state.speed = 3; stepCombat(1 / 30)");
  assert.equal(run("player.hitCount"), 0);
  assert.equal(run("enemyTurns"), 0);
  assert.equal(run("player.atb"), 92);
  assert.equal(run("eel.atb"), 92);
});
