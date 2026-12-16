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
const runKey = "gourmet_rogue_run_v6";
const courseKey = "gourmet_rogue_course_v5";

function boot(storage, sample = 0.9) {
  const elements = new Map();
  const timers = new Map();
  let nextTimer = 0;
  function element() {
    const listeners = new Map();
    return {
      style: {}, width: 1060, height: 340, children: [],
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute() {},
      addEventListener(type, fn) { listeners.set(type, fn); },
      click() { if (!this.disabled) listeners.get("click")?.(); },
      set innerHTML(_) { this.children = []; },
      getContext: () => ({}), querySelector: () => element(), querySelectorAll: () => [],
      appendChild(el) { this.children.push(el); },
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
  run(`Math.random = () => ${sample}`);
  for (const [file, code] of scripts) run(code, file);
  return {
    run,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
    fire(delay) {
      const [id, timer] = [...timers].find(([, timer]) => timer.delay === delay);
      timers.delete(id);
      timer.fn();
    },
  };
}

const withFourSet = () => new Map([[courseKey, '{"a":"1","b":"2","c":"3","d":"4"}']]);

test("browser refresh cannot cook another dish or feed beyond the same floor's two slots", () => {
  const storage = new Map();
  const camp = boot(storage);
  camp.run(`
    state.biomeId = "saltflats";
    enterPrepStage(5);
    for (let i = 0; i < 4; i++) addIngredientToBag("salt_scallop");
    for (let i = 0; i < 2; i++) addIngredientToBag("chitin_marrow");
    const scallop = state.bag.find((b) => b.baseId === "salt_scallop").uid;
    const marrow = state.bag.find((b) => b.baseId === "chitin_marrow").uid;
    switchTab("cook");
    addToPot(scallop);
    addToPot(marrow);
    el.btnCookNow.click();
    feedMember("bardo", scallop);
    feedMember("bardo", scallop);
  `);
  assert.deepEqual(camp.read("[state.cooksLeftThisStage, state.party[0].fullness, state.party[0].eaten]"), [0, 2, 2]);

  const reload = boot(storage);
  reload.run('switchTab("cook")');
  assert.deepEqual(reload.read("[state.stage, state.cooksLeftThisStage, state.party[0].fullness, el.btnCookNow.disabled]"), [5, 0, 2, true]);
  const savedBag = reload.read("state.bag");
  reload.run(`
    const scallop = state.bag.find((b) => b.baseId === "salt_scallop").uid;
    const marrow = state.bag.find((b) => b.baseId === "chitin_marrow").uid;
    addToPot(scallop);
    addToPot(marrow);
    el.btnCookNow.click();
    feedMember("bardo", scallop);
  `);
  assert.deepEqual(reload.read("state.bag"), savedBag);
  assert.equal(reload.run("state.party[0].eaten"), 2);
});

test("refresh keeps spent free reroll and exactly the saved offers; another reroll costs 10G", () => {
  const storage = withFourSet();
  const camp = boot(storage);
  camp.run(`
    enterPrepStage(2);
    state.gold = 25;
    switchTab("shop");
    el.btnShopReroll.click();
  `);
  assert.deepEqual(camp.read("[state.gold, state.freeRerollAvailable]"), [25, false]);
  const savedOffers = camp.read("state.shopCandidates");
  const reload = boot(storage, 0.1);
  assert.deepEqual(reload.read("state.shopCandidates"), savedOffers);
  assert.equal(reload.run("state.freeRerollAvailable"), false);
  reload.run('switchTab("shop"); el.btnShopReroll.click();');
  assert.deepEqual(reload.read("[state.gold, state.freeRerollAvailable]"), [15, false]);
});

test("unused cook and four-course reroll are still available after refresh", () => {
  const storage = withFourSet();
  const camp = boot(storage);
  camp.run("enterPrepStage(2);");
  const reload = boot(storage);
  assert.deepEqual(reload.read("[state.cooksLeftThisStage, state.freeRerollAvailable, state.party[0].fullness]"), [1, true, 0]);
});

test("empty offer array is preserved but an old save without an array gets replacement offers", () => {
  const storage = new Map();
  const camp = boot(storage);
  camp.run(`
    state.party.push(instantiateHunter("marco", 0, 1));
    enterPrepStage(2);
    state.gold = 250;
    state.shopCandidates.slice().forEach(buyHunter);
  `);
  assert.deepEqual(camp.read("[state.party.length, state.shopCandidates]"), [5, []]);
  const empty = boot(storage);
  assert.deepEqual(empty.read("state.shopCandidates"), []);
  const old = JSON.parse(storage.get(runKey));
  delete old.shopCandidates;
  delete old.party[0].fullness;
  storage.set(runKey, JSON.stringify(old));
  const migrated = boot(storage);
  assert.equal(migrated.run("state.shopCandidates.length"), 3);
  assert.equal(migrated.run("state.party[0].fullness"), 0);
});

test("refreshing a completed camp checkpoint does not draw another event, but new entry still can", () => {
  const storage = new Map();
  const camp = boot(storage);
  camp.run("enterPrepStage(3);");
  const reload = boot(storage, 0.1);
  assert.deepEqual(reload.read("[state.stage, state.phase, state.visitedEvents.has(3)]"), [3, "prep", false]);
  reload.run("enterPrepStage(4);");
  assert.deepEqual(reload.read("[state.stage, state.phase, state.visitedEvents.has(4)]"), [4, "event", true]);
  reload.run("el.eventChoices.children[0].click(); el.btnEventContinue.click();");
  assert.equal(reload.run("state.phase"), "prep");
});

test("genuine victory into the next floor grants a new camp budget", () => {
  const storage = withFourSet();
  const camp = boot(storage);
  camp.run(`
    enterPrepStage(2);
    for (let i = 0; i < 4; i++) addIngredientToBag("salt_scallop");
    const raw = state.bag[0].uid;
    addToPot(raw);
    addToPot(raw);
    cookNow();
    feedMember("bardo", raw);
    feedMember("bardo", raw);
    rerollShop();
  `);
  assert.deepEqual(camp.read("[state.cooksLeftThisStage, state.freeRerollAvailable, state.party[0].fullness]"), [0, false, 2]);
  camp.run('el.btnStartBattle.click(); state.enemies.forEach((e) => { e.hp = 0; }); stepCombat(0);');
  camp.fire(750);
  assert.deepEqual(camp.read("[state.stage, state.phase, state.cooksLeftThisStage, state.freeRerollAvailable, state.party[0].fullness]"), [3, "prep", 1, true, 0]);
});

test("save after a midbattle action still restarts at wave one without restoring spent resources", () => {
  const storage = new Map();
  const camp = boot(storage);
  camp.run(`
    state.biomeId = "saltflats";
    enterPrepStage(10);
    addIngredientToBag("salt_scallop");
    feedMember("bardo", state.bag[0].uid);
    el.btnStartBattle.click();
    state.subWave = 2;
    state.party[0].hp = 71;
    rerollShop();
  `);
  const reload = boot(storage, 0.1);
  assert.deepEqual(reload.read("[state.stage, state.phase, state.subWave, state.maxSubWaves, state.party[0].hp, state.party[0].fullness, state.gold]"),
    [10, "prep", 1, 2, 71, 1, 5]);
  assert.equal(reload.run('state.enemies[0].id.startsWith("e-10-1-")'), true);
});

test("a resolved Marco checkpoint keeps its biome and history without a fresh entry lottery", () => {
  const storage = new Map();
  const camp = boot(storage);
  camp.run(`
    state.biomeId = "saltflats";
    state.party.push(instantiateHunter("marco", 0, 1));
    enterPrepStage(11);
  `);
  assert.equal(camp.run("state.phase"), "biomeChoice");
  camp.run("el.biomeChoiceCards.children[0].click()");
  assert.equal(camp.run("state.phase"), "prep");
  const currentBiome = camp.run("state.biomeId");
  assert.notEqual(currentBiome, "saltflats");
  const reload = boot(storage, 0.1);
  assert.deepEqual(reload.read("[state.phase, state.biomeId, state.recentBiomes]"), ["prep", currentBiome, ["saltflats"]]);
});
