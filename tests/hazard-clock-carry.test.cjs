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
    function isolate() {
      const enemy = state.enemies[0];
      state.enemies.slice(1).forEach((e) => { e.hp = 0; });
      // Keep both units out of weapon range to test only the real hazard path.
      hero.moveSpeed = 0;
      enemy.moveSpeed = 0;
      return enemy;
    }
    function measure(biome, speed, fps, horizon) {
      prepare(biome, 11, speed);
      const enemy = isolate();
      const initial = [hero.hp, enemy.hp];
      const frames = Math.ceil(horizon * fps / speed - 1e-9);
      const times = [];
      for (let frame = 1; frame <= frames; frame++) {
        const oldHp = enemy.hp;
        stepCombat(1 / fps);
        if (enemy.hp < oldHp) times.push(frame * speed / fps);
      }
      return { ticks: times, heroLoss: initial[0] - hero.hp, enemyLoss: initial[1] - enemy.hp };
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

test("55s sulfur and 44s lava cadence do not drift across 1× to 3× and 20/30/60 FPS", () => {
  for (const [biome, interval, fraction] of [["sulfurbadlands", 5, 0.02], ["magmariver", 4, 0.03]]) {
    for (const speed of [1, 2, 3]) {
      for (const fps of [20, 30, 60]) {
        const game = boot();
        const { ticks, heroLoss, enemyLoss } = game.read(`measure("${biome}", ${speed}, ${fps}, ${11 * interval})`);
        const label = `${biome} ${speed}× ${fps}fps`;
        assert.equal(ticks.length, 11, label);
        ticks.forEach((time, i) => {
          const boundary = (i + 1) * interval;
          assert.ok(time >= boundary - 1e-9 && time <= boundary + speed / fps + 1e-9, `${label}, tick ${i + 1}: ${time}`);
        });
        assert.equal(heroLoss, 11 * Math.round(195 * fraction), label);
        assert.equal(enemyLoss, 11 * game.run(`Math.round(state.enemies[0].maxHp * ${fraction})`), label);
      }
    }
  }
});

test("a long 20 FPS poison battle no longer depends on the chosen speed at its tenth pulse", () => {
  for (const speed of [1, 2, 3]) {
    const game = boot();
    const { ticks, heroLoss } = game.read(`measure("sulfurbadlands", ${speed}, 20, 50.1)`);
    assert.equal(ticks.length, 10);
    assert.equal(heroLoss, 40);
    assert.ok(ticks[9] >= 50 && ticks[9] <= 50.15);
  }
});

test("a variable frame pace and a live speed switch preserve elapsed time without double ticks", () => {
  const game = boot();
  game.run('prepare("magmariver"); const foe = isolate(); let elapsed = 0;');
  for (let i = 0; i < 745; i++) {
    if ([135, 310, 497, 602].includes(i)) game.run("el.btnSpeed.click();");
    const dt = [0.05, 0.016, 0.031, 0.042, 0.009][i % 5];
    const expected = game.read(`
      (() => {
        const was = hero.hp;
        elapsed += ${dt} * state.speed;
        stepCombat(${dt});
        return [195 - hero.hp, Math.floor((elapsed + 1e-9) / 4) * 6, was - hero.hp];
      })()
    `);
    assert.equal(expected[0], expected[1], `frame ${i}`);
    assert.ok(expected[2] === 0 || expected[2] === 6, `frame ${i}`);
  }
});

test("out-of-combat renderer frames do not advance hazards and a new battle clears old progress", () => {
  const game = boot();
  game.run(`
    prepare("magmariver");
    isolate();
    drawCanvas = () => {};
    state.biomeTickClock = 3.9;
    state.phase = "prep";
    state.lastTime = 1000;
    for (let t = 1050; t <= 6050; t += 50) loop(t);
  `);
  assert.deepEqual(game.read("[state.biomeTickClock, hero.hp]"), [3.9, 195]);
  game.run("beginBattle(); isolate(); loop(6100);");
  assert.ok(Math.abs(game.run("state.biomeTickClock") - 0.05) < 1e-9);
  assert.equal(game.run("hero.hp"), 195);
});

test("the same 10F boss battle carries its timer across reinforcement but not to 11F", () => {
  const game = boot();
  game.run(`
    prepare("magmariver", 10);
    state.biomeTickClock = 3.95;
    state.enemies.forEach((e) => { e.hp = 0; });
    stepCombat(0.05);
  `);
  assert.deepEqual(game.read("[state.subWave, state.biomeTickClock, hero.hp]"), [2, 3.95, 195]);
  game.run("stepCombat(0.05);");
  assert.equal(game.run("hero.hp"), 189);
  game.run("state.biomeTickClock = 1.7; state.enemies.forEach((e) => { e.hp = 0; }); stepCombat(0.05);");
  game.fire(750);
  assert.deepEqual(game.read("[state.stage, hero.hp, state.biomeTickClock]"), [11, 195, 1.7]);
  game.run("beginBattle();");
  assert.equal(game.run("state.biomeTickClock"), 0);
});

test("real antibody still blocks poison only, while enemies still take their periodic damage", () => {
  for (const [biome, interval, heroLoss] of [["sulfurbadlands", 5, 0], ["magmariver", 4, 14]]) {
    const game = boot();
    game.run(`
      addIngredientToBag("onsen_yolk");
      decayIngredientFreshness(); decayIngredientFreshness();
      Math.random = () => 0.39;
      feedMember("bardo", state.bag[0].uid);
      Math.random = () => 0.9;
      prepare("${biome}", 11, 1);
      const foe = isolate();
      const starts = [hero.hp, foe.hp];
      for (let i = 0; i < ${2 * interval * 20}; i++) stepCombat(0.05);
    `);
    assert.equal(game.run("hasPassive(hero, 'antibody')"), true);
    assert.equal(game.run("starts[0] - hero.hp"), heroLoss);
    assert.equal(game.run("starts[1] - foe.hp"), game.run("2 * Math.round(foe.maxHp * getBiomeTrait().hazardPct)"));
  }
});

test("11F lava at the advertised 4s boundary takes precedence over a same-frame final strike", () => {
  const game = boot();
  game.run(`
    prepare("magmariver");
    const foe = isolate();
    for (let i = 0; i < 2; i++) {
      addIngredientToBag("river_roe");
      feedMember("bardo", state.bag.find((it) => it.baseId === "river_roe").uid);
    }
    Object.assign(foe, { x: hero.x + 60, y: hero.y, hp: 55, atb: 0 });
    Object.assign(hero, { hp: 75, atb: 23 });
    for (let i = 0; i < 79; i++) stepCombat(0.05);
  `);
  assert.deepEqual(game.read("[state.phase, hero.hp, foe.hp, hero.hitCount]"), ["battle", 5, 9, 2]);
  game.run("stepCombat(0.05);");
  assert.deepEqual(game.read("[state.phase, hero.hp, foe.hp, hero.hitCount]"), ["ended", 0, 3, 2]);
});
