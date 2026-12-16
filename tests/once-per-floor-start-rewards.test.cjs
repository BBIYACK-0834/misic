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

function boot(storage = new Map()) {
  const elements = new Map(), timers = new Map();
  let nextTimer = 0;
  function element() {
    const events = new Map();
    return {
      width: 1060, height: 340, setAttribute() {},
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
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
    setTimeout(fn, delay) { timers.set(++nextTimer, { fn, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame() {}, window: { confirm: () => true },
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const [file, code] of scripts) run(code, file);
  run(`
    const hero = state.party.find((p) => p.id === "bardo");
    const stats = () => [state.gold, ...state.party.map((p) => p.hp)];
    const startClick = () => el.btnStartBattle.click();
    function feedRaw(id, ingredient) {
      addIngredientToBag(ingredient);
      feedMember(id, state.bag.find((i) => i.baseId === ingredient).uid);
    }
    function prepare(biomeId) {
      state.biomeId = "saltflats";
      state.gold = 100;
      buyHunter("serin");
      feedRaw("serin", "salt_scallop");
      feedRaw("serin", "salt_scallop");
      enterPrepStage(2);
      feedRaw("serin", "salt_scallop");
      executeInheritance("serin", "kain", 20);
      // A real cooked meal gives Bardo one feast stack. Stage/health are fixture inputs.
      addIngredientToBag("aged_loin");
      addIngredientToBag("ferment_tongue");
      state.potUids = ["aged_loin", "ferment_tongue"].map((id) => state.bag.find((i) => i.baseId === id).uid);
      cookNow();
      feedMember("bardo", state.selectedBagUid);
      addIngredientToBag("salt_scallop");
      state.biomeId = biomeId;
      state.biomeTransitionDone.add(11);
      state.gold = 23;
      hero.hp = 45;
      state.party[1].hp = 50;
      enterPrepStage(11);
    }
    function sellScallop() {
      const ing = state.bag.find((i) => i.baseId === "salt_scallop");
      const price = getSellPrice(ing);
      sellItem(ing.uid);
      return price;
    }
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
    fire(delay) {
      const [id, timer] = [...timers].find(([, t]) => t.delay === delay);
      timers.delete(id);
      timer.fn();
    },
  };
}

test("actual midbattle sale and a fresh page keep 11F Stormeye +5G, aura and feast from reapplying", () => {
  const first = boot();
  first.run('prepare("monsoonarch"); startClick();');
  assert.deepEqual(first.read("[hero.maxHp, getPassiveStacks(hero, 'aug_feast'), hasPassive(state.party[1], 'leg_aura')]"), [245, 1, true]);
  assert.deepEqual(first.read("stats()"), [28, 95, 85]);
  assert.equal(first.run("sellScallop()"), 16);
  assert.deepEqual(first.read("stats()"), [44, 95, 85]);
  const second = boot(first.storage);
  assert.equal(second.run("state.phase"), "prep");
  assert.deepEqual(second.read("stats()"), [44, 95, 85]);
  second.run("startClick();");
  assert.deepEqual(second.read("stats()"), [44, 95, 85]); // Bug: [49, 145, 120].
  assert.equal(second.run("getNextRecruitCost()"), 45);
  assert.equal(second.run("state.gold < getNextRecruitCost()"), true);
  assert.deepEqual(second.read("Object.values(state.battleStats).map(({dmg, heal}) => [dmg, heal])"), [[0, 0], [0, 0]]);
});

test("reloading an older checkpoint rolls back an unsaved grant and allows its normal reapplication", () => {
  const first = boot();
  first.run('prepare("monsoonarch");');
  const before = JSON.stringify([...first.storage]);
  first.run("startClick();");
  assert.deepEqual(first.read("stats()"), [28, 95, 85]);
  assert.equal(JSON.stringify([...first.storage]), before);
  const second = boot(first.storage);
  assert.deepEqual(second.read("stats()"), [23, 45, 50]);
  second.run("startClick();");
  assert.deepEqual(second.read("stats()"), [28, 95, 85]);
});

test("advancing and rebooting on 12F gives the new floor's legitimate rewards", () => {
  const first = boot();
  first.run('prepare("monsoonarch"); startClick(); sellScallop();');
  first.run("state.enemies.forEach((e) => { e.hp = 0; }); stepCombat(1 / 30);");
  first.fire(750);
  assert.equal(first.run("state.stage"), 12);
  const second = boot(first.storage);
  assert.equal(second.run("state.stage"), 12);
  const [gold, bardo, kain] = second.read("stats()");
  assert.equal(second.run("state.party[1].maxHp"), 137);
  second.run("startClick();");
  assert.deepEqual(second.read("stats()"), [gold + 5, bardo + 50, Math.min(137, kain + 35)]);
});

test("Sapforest keeps its aura and feast boosts once, and saves a real turn's post-hit HP", () => {
  const first = boot();
  first.run('prepare("sapforest"); startClick();');
  assert.deepEqual(first.read("stats()"), [23, 107, 94]);
  first.run(`
    const foe = state.enemies[0];
    Object.assign(foe, { x: hero.x + 25, y: hero.y, atb: 100 });
    state.party.forEach((p) => { p.atb = 0; });
    state.enemies.slice(1).forEach((e) => { e.atb = 0; });
    stepCombat(1 / 30);
  `);
  assert.ok(first.run("hero.hp < 107"));
  first.run("sellScallop();");
  const afterHit = first.read("stats()");
  const second = boot(first.storage);
  second.run("startClick();");
  assert.deepEqual(second.read("stats()"), afterHit);
});

test("v6 checkpoints without a marker still open; a new run clears the previous run's marker", () => {
  const first = boot();
  first.run('prepare("monsoonarch");');
  const key = first.run("STORAGE_RUN_KEY");
  const saved = JSON.parse(first.storage.get(key));
  delete saved.battleStartRewardsStage;
  first.storage.set(key, JSON.stringify(saved));
  const second = boot(first.storage);
  second.run("startClick(); sellScallop();");
  assert.equal(second.run("state.gold"), 44);
  // Start two genuine different runs on the same region and floor.
  second.run('Math.random = () => 0.999; startNewRun(); startClick();');
  assert.equal(second.run("state.biomeId"), "monsoonarch");
  assert.deepEqual(second.read("stats()"), [20, 195]);
  second.run("startNewRun(); startClick();");
  assert.deepEqual(second.read("stats()"), [20, 195]);
});

test("a boss reinforcement does not reapply the start rewards; the next floor and boss heal remain normal", () => {
  const first = boot();
  first.run('prepare("monsoonarch"); enterPrepStage(20); startClick();');
  assert.deepEqual(first.read("stats()"), [28, 95, 85]);
  first.run("state.enemies.forEach((e) => { e.hp = 0; }); stepCombat(1 / 30);");
  assert.equal(first.run("state.subWave"), 2);
  assert.deepEqual(first.read("stats()"), [28, 95, 85]);
  first.run("state.enemies.forEach((e) => { e.hp = 0; }); stepCombat(1 / 30);");
  first.fire(750);
  assert.deepEqual(first.read("[state.stage, ...state.party.map((p) => p.hp === p.maxHp)]"), [21, true, true]);
});
