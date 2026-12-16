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
const canvasTag = html.match(/<canvas id="battle-canvas" width="(\d+)" height="(\d+)">/);
const [width, height] = canvasTag.slice(1).map(Number);

function boot() {
  const elements = new Map(), storage = new Map(), ellipses = [];
  const drawContext = new Proxy({ ellipse(...args) { ellipses.push(args); } }, {
    get(target, key) { return target[key] ?? (() => {}); },
  });
  function element() {
    return {
      width, height, setAttribute() {},
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      addEventListener() {}, getContext: () => drawContext, querySelector: () => element(),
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
    function advanceToReinforcement(stage, x, y, hp, mode = "classic") {
      state.biomeId = "saltflats";
      state.mode = mode;
      enterPrepStage(stage);
      beginBattle();
      state.enemies.forEach((e) => { e.hp = 0; });
      Object.assign(state.party[0], { x, y, hp, maxHp: hp, atb: 0 });
      stepCombat(1 / 30);
      return state.enemies;
    }
    const stats = (wave) => wave.map((e) => [e.id, e.y, e.hp, e.atk, e.attackRange, e.atb, e.dropTable]);
  `);
  return { run, ellipses, read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)) };
}

test("10F actual wave transition puts a ranged guard and its fired projectile on the visible canvas", () => {
  const game = boot();
  game.run("const [boss, melee, ranged] = advanceToReinforcement(10, 900, 240, 195);");
  assert.deepEqual(game.read("[state.phase, state.subWave, state.enemies.map(e => e.x)]"), ["battle", 2, [950, 960, 1015]]);
  game.run("ranged.atb = 99; stepCombat(1 / 30); drawMonster(ranged);");
  const [, body] = game.ellipses;
  assert.ok(body[0] - body[2] >= 0 && body[0] + body[2] < width, "actual eel body fits even during recoil");
  assert.deepEqual(game.read("[ranged.x, ranged.isWalking, state.projectiles.map(p => p.x), state.party[0].hp]"),
    [1015, false, [993], 171]);
});

test("50F retains the group shape and both ranged guards can still attack an advanced hunter", () => {
  const game = boot();
  game.run("const wave = advanceToReinforcement(50, 900, 250, 1200);");
  assert.deepEqual(game.read("wave.map(e => [e.x, e.y])"), [[950, 240], [960, 192], [1015, 224], [960, 256], [1015, 288]]);
  assert.deepEqual(game.read("wave.map(e => [e.hp, e.atk])"), [[780, 28], [918, 133], [739, 155], [918, 133], [739, 155]]);
  game.run("wave.filter(e => e.rangeType === 'ranged').forEach(e => { e.atb = 99; }); stepCombat(1 / 30);");
  assert.deepEqual(game.read("[state.projectiles.map(p => p.x), state.party[0].hp]"), [[993, 993], 900]);
});

test("boss and guard positioning changes do not change combat stats, range, initial ATB or loot", () => {
  const game = boot();
  for (const stage of [10, 50, 100, 150, 200, 250]) {
    const wave = game.read(`spawnEnemiesForSubWave(${stage}, 2, true).map(e => e.x)`);
    assert.deepEqual(wave, stage === 10 ? [950, 960, 1015] : [950, 960, 1015, 960, 1015]);
    assert.equal(game.run(`JSON.stringify(stats(spawnEnemiesForSubWave(${stage}, 2, true))) ===
      JSON.stringify(stats(spawnEnemiesForSubWave(${stage}, 2, false)))`), true);
  }
});

test("new spawn still requires the ranged guard to walk if the hunter waits beyond 330px", () => {
  const game = boot();
  game.run("const [boss, melee, ranged] = advanceToReinforcement(10, 650, 224, 195, 'endless');");
  game.run("state.party[0].moveSpeed = 0; ranged.atb = 99; stepCombat(1 / 30);");
  assert.deepEqual(game.read("[ranged.isWalking, ranged.attackRange, state.projectiles.length, state.party[0].hp]"), [true, 330, 0, 195]);
  assert.ok(game.run("ranged.x < 1015"));
});

test("at the newly visible range edge, the guard begins charging on its first frame", () => {
  const game = boot();
  game.run(`
    const [boss, melee, ranged] = advanceToReinforcement(10, 700, 224, 195);
    state.party[0].moveSpeed = 0;
    let frames = 0;
    while (state.projectiles.length === 0 && frames < 30) { stepCombat(1 / 30); frames++; }
  `);
  assert.deepEqual(game.read("[frames, ranged.x, state.projectiles[0].x, state.party[0].hp]"), [17, 1015, 993, 171]);
});

test("ordinary first waves and non-reinforcement boss previews keep their starting placement", () => {
  const game = boot();
  assert.deepEqual(game.read("spawnEnemiesForSubWave(10, 1).map(e => [e.x, e.y])"),
    [[775, 190], [940, 227], [900, 264]]);
  assert.deepEqual(game.read("spawnEnemiesForSubWave(50, 2, false).map(e => e.x)"), [840, 900, 955, 900, 955]);
});
