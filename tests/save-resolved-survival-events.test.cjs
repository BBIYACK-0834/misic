const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot(storage = new Map()) {
  const elements = new Map(), timers = new Map();
  let nextTimer = 0;
  function element() {
    let html = "";
    const classes = new Set(["hidden"]), events = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        toggle(c, yes) { if (yes) classes.add(c); else classes.delete(c); },
      },
      style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      getContext: () => ({}), querySelector: () => element(), querySelectorAll: () => [],
      appendChild(child) { this.children.push(child); },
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
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  run(`
    const hero = state.party[0];
    function scout() {
      state.biomeId = "saltflats";
      state.fullCourse = { hors: "a", soup: "b", fish: "c", meat: "d" };
      localStorage.setItem(STORAGE_COURSE_KEY, JSON.stringify(state.fullCourse));
      state.gold = 7;
      enterPrepStage(2);
      ["frost_nerve","aged_loin"].forEach((id) => addIngredientToBag(id));
      state.potUids = ["frost_nerve","aged_loin"].map((id) => state.bag.find((i) => i.baseId === id).uid);
      cookNow();
      feedMember("bardo", state.selectedBagUid);
      rerollShop();
      hero.hp = 150;
      saveRunState();
      beginBattle();
      const [target,...other] = state.enemies;
      other.forEach((u) => { u.hp = 0; u.dropped = true; });
      Object.assign(target,{hp:3,x:hero.x+20,y:hero.y,atb:0});
      hero.atb = 100;
      stepCombat(1/30);
      stepCombat(1/30);
      const rolls = [0.1,0.6]; // Event encounter, then Tomb from the authored event list.
      Math.random = () => rolls.shift() ?? 0.9;
    }
    const budget = () => [state.cooksLeftThisStage, hero.fullness, state.freeRerollAvailable];
    const modalState = () => [el.eventModal.classList.contains("hidden"), el.eventChoices.classList.contains("hidden"), el.eventOutcome.classList.contains("hidden")];
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
    count(delay) { return [...timers.values()].filter((t) => t.delay === delay).length; },
    fire(delay) {
      const [id, timer] = [...timers].find(([, t]) => t.delay === delay);
      timers.delete(id);
      timer.fn();
    },
  };
}

function tomb() {
  const game = boot();
  game.run("scout();");
  game.fire(750);
  assert.deepEqual(game.read("[state.stage,state.phase,hero.hp,state.gold,budget()]"), [3,"event",150,14,[0,2,false]]);
  assert.match(game.run("el.eventTitle.textContent"), /식량고 도굴/);
  return game;
}

test("failed real 3F Tomb choice preserves health cost and modal after reload without a new roll", () => {
  const first = tomb();
  first.run("el.eventChoices.children[0].click();");
  assert.deepEqual(first.read("[state.stage,state.phase,hero.hp,state.gold]"), [3,"event",98,14]);
  const shown = first.run("el.eventOutcomeText.textContent");
  const reload = boot(first.storage);
  assert.deepEqual(reload.read("[state.stage,state.phase,hero.hp,state.gold,budget()]"), [3,"event",98,14,[0,2,false]]);
  assert.equal(reload.run("el.eventOutcomeText.textContent"), shown);
  assert.deepEqual(reload.read("modalState()"), [false,true,false]);
  assert.equal(reload.run("el.eventChoices.children.length"), 0);
  assert.equal(reload.run("state.visitedEvents.has(3)"), true);
});

test("safe choice crosses actual 25G recruit threshold; Continue grants first 3F budgets exactly once", () => {
  const first = tomb();
  first.run("const button = el.eventChoices.children[1]; button.click(); button.click();");
  assert.deepEqual(first.read("[state.gold,getNextRecruitCost(),budget()]"), [29,25,[0,2,false]]);
  assert.match(first.run("el.eventOutcomeText.textContent"), /\+15G/);

  const reload = boot(first.storage);
  assert.deepEqual(reload.read("[state.gold,budget()]"), [29,[0,2,false]]);
  reload.run("el.btnEventContinue.click();");
  assert.deepEqual(reload.read("[state.stage,state.phase,state.gold,budget()]"), [3,"prep",29,[1,0,true]]);
  reload.run("rerollShop(); el.btnEventContinue.click();");
  assert.deepEqual(reload.read("[state.gold,budget()]"), [29,[1,0,false]]);
  const afterward = boot(first.storage);
  assert.deepEqual(afterward.read("[state.stage,state.phase,el.eventModal.classList.contains('hidden'),state.gold]"), [3,"prep",true,29]);
  afterward.run("buyHunter(state.shopCandidates[0]);");
  assert.deepEqual(afterward.read("[state.party.length,state.gold]"), [2,4]);
});

test("success keeps both real ingredients and +30G while automatic play waits for the result", () => {
  const first = tomb();
  first.run("state.autoAdvance = true; Math.random = () => 0.15; el.eventChoices.children[0].click();");
  const bag = first.read("state.bag.map(({baseId,qty,freshness}) => [baseId,qty,freshness])");
  assert.equal(first.run("state.bag.reduce((n,i) => n+i.qty,0)"), 3); // Includes the legitimate previous fight's loot.
  assert.equal(first.run("state.gold"), 44);
  const reload = boot(first.storage);
  assert.deepEqual(reload.read("[state.stage,state.phase,state.gold,state.autoAdvance]"), [3,"event",44,true]);
  assert.deepEqual(reload.read("state.bag.map(({baseId,qty,freshness}) => [baseId,qty,freshness])"), bag);
  assert.equal(reload.count(350), 0);
  reload.run("beginBattle();");
  assert.equal(reload.run("state.phase"), "event");
  reload.run("el.btnEventContinue.click();");
  assert.equal(reload.run("state.phase"), "prep");
  // FB-005 optionally adds an explicit post-event stop; this branch only owns the pending modal.
});

test("leaving before picking an outcome still uses the existing previous checkpoint", () => {
  const first = tomb();
  const reload = boot(first.storage);
  assert.deepEqual(reload.read("[state.stage,state.phase,state.gold,hero.hp]"), [2,"prep",7,150]);
});

test("an older save without any pending result loads normally; resetting clears a saved outcome", () => {
  const first = tomb();
  const key = first.run("STORAGE_RUN_KEY");
  const legacy = JSON.parse(first.storage.get(key));
  delete legacy.pendingEventResult;
  const old = boot(new Map([[key,JSON.stringify(legacy)]]));
  assert.deepEqual(old.read("[state.stage,state.phase]"), [2,"prep"]);
  first.run("el.eventChoices.children[1].click();");
  const reload = boot(first.storage);
  reload.run("startNewRun();");
  assert.deepEqual(reload.read("[state.stage,state.phase,state.gold,state.pendingEventResult]"), [1,"prep",15,null]);
});

test("an unknown event id or a pending result for a different floor cannot open a stale modal", () => {
  const first = tomb();
  first.run("el.eventChoices.children[1].click();");
  const key = first.run("STORAGE_RUN_KEY");
  const saved = JSON.parse(first.storage.get(key));
  for (const patch of [{id:"unknown"}, {stage:4}, {stage:"3"}, {text:5}]) {
    const pendingEventResult = {...saved.pendingEventResult,...patch};
    const reload = boot(new Map([[key,JSON.stringify({...saved,pendingEventResult})]]));
    assert.deepEqual(reload.read("[state.stage,state.phase,state.pendingEventResult,el.eventModal.classList.contains('hidden'),state.gold]"), [3,"prep",null,true,29]);
  }
});
