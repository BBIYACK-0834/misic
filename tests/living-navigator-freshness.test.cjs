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
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1060, height: 340 });
    const bardo = state.party[0];
    state.shopCandidates = ["marco"];
    state.gold = 100;
    function prepare(withMarco = true) {
      if (withMarco) buyHunter("marco");
      state.biomeId = "caldera";
      state.biomeTransitionDone.add(11);
      enterPrepStage(11);
      beginBattle();
      const marco = state.party.find((u) => u.id === "marco");
      if (marco) marco.hp = 1;
      const [melee, ranged, extra] = state.enemies;
      extra.hp = 0;
      extra.dropped = true;
      state.party.forEach((u) => { u.atb = 0; });
      ranged.atb = 0;
      return { marco, melee, ranged };
    }
    function defeatMarco({ marco, melee }) {
      Object.assign(melee, { x: marco.x + 20, y: marco.y, atb: 100 });
      stepCombat(1 / 30);
    }
    function finishFoe(enemy, other) {
      Object.assign(enemy, { x: bardo.x + 18, y: bardo.y, hp: 3, atb: 0 });
      if (other && other.hp > 0) Object.assign(other, { x: 900, y: 288, atb: 0 });
      bardo.atb = 100;
      Math.random = () => 0.4; // Ordinary ground drop, noncritical strike.
      stepCombat(1 / 30);
      Math.random = () => 0.9;
    }
    function mousePick(ingId) {
      const drop = state.groundDrops.find((d) => !d.collected && d.ingId === ingId);
      checkCanvasPickup({ clientX: drop.x, clientY: drop.y });
    }
    function cook(a, b) {
      for (const id of [a,b]) {
        if (!state.bag.some((i) => i.baseId === id)) addIngredientToBag(id);
      }
      state.potUids = [a,b].map((id) => state.bag.find((i) => i.baseId === id).uid);
      cookNow();
      return state.bag.find((i) => i.uid === state.selectedBagUid);
    }
    const rawSummary = () => state.bag.map((i) => [i.baseId, i.freshness, getSellPrice(i)]);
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

test("11F Caldera victory auto-pickup stops extending loot after Marco falls", () => {
  const game = boot();
  game.run(`
    const wave = prepare();
    defeatMarco(wave);
    finishFoe(wave.melee, wave.ranged);
    finishFoe(wave.ranged);
    stepCombat(1 / 30);
  `);
  assert.deepEqual(game.read("[wave.marco.hp, state.phase, state.bag.length, state.groundDrops.map((d) => d.ingId)]"),
    [0, "transition", 0, ["onsen_yolk", "ember_husk"]]);
  const gold = game.run("state.gold");
  assert.equal(gold, 86); // 100 - 25 hire + 11 clear reward.
  game.fire(750);
  assert.deepEqual(game.read("[state.stage, state.fallenCount, state.party.map((p) => p.id), state.gold]"),
    [12, 1, ["bardo"], gold]);
  assert.deepEqual(game.read("rawSummary()"), [["onsen_yolk", 1, 12], ["ember_husk", 1, 13]]);
  assert.deepEqual(game.read('(() => {const stew = cook("onsen_yolk","ember_husk"); return [stew.baseDishName, stew.qualityLabel, stew.hp, stew.atk];})()'),
    ["고압 혈류 카르파초", "★", 26, 5]);
});

test("a surviving 1HP navigator keeps the same freshness, sale and cook-quality bonuses", () => {
  const game = boot();
  game.run(`
    const wave = prepare();
    finishFoe(wave.melee, wave.ranged);
    finishFoe(wave.ranged);
    stepCombat(1 / 30);
  `);
  game.fire(750);
  assert.deepEqual(game.read("[wave.marco.hp, state.fallenCount]"), [1, 0]);
  assert.deepEqual(game.read("rawSummary()"), [["onsen_yolk", 2, 19], ["ember_husk", 2, 21]]);
  assert.deepEqual(game.read('(() => {const stew = cook("onsen_yolk","ember_husk"); return [stew.qualityLabel, stew.hp, stew.atk, stew.freshness];})()'),
    ["★★", 33, 7, 3]);
});

test("manual pickup before death retains the freshness already granted; pickup after death does not", () => {
  const game = boot();
  game.run(`
    const wave = prepare();
    finishFoe(wave.ranged, wave.melee);
    mousePick("ember_husk");
    defeatMarco(wave);
    finishFoe(wave.melee);
    mousePick("onsen_yolk");
  `);
  assert.equal(game.run("wave.marco.hp"), 0);
  assert.deepEqual(game.read("rawSummary()"), [["ember_husk", 3, 26], ["onsen_yolk", 2, 19]]);
});

test("cooking at battle time uses a living navigator only; permanent dish is independent", () => {
  for (const [hasMarco, fallen, freshness] of [[false, false, 2], [true, true, 2], [true, false, 3]]) {
    const game = boot();
    game.run(`const wave = prepare(${hasMarco});`);
    if (fallen) game.run("defeatMarco(wave);");
    assert.equal(game.run('cook("onsen_yolk","ember_husk").freshness'), freshness);
  }
  for (const fallen of [false, true]) {
    const game = boot();
    game.run("const wave = prepare();");
    if (fallen) game.run("defeatMarco(wave);");
    assert.deepEqual(game.read("(() => {const dish = cook('smoked_eel','ember_husk'); return [dish.isPermanent, dish.freshness];})()"), [true, 99]);
  }
});

test("Caldera raw freshness with no Marco is unchanged", () => {
  const game = boot();
  game.run('prepare(false); addIngredientToBag("onsen_yolk");');
  assert.deepEqual(game.read("rawSummary()"), [["onsen_yolk", 2, 19]]);
});
