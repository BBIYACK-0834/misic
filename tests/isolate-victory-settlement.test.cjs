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
    function camp(floor) {
      state.biomeId = "saltflats";
      state.visitedEvents.add(floor);
      state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function playUntilClear() {
      beginBattle();
      for (let i=0; i<2000 && state.phase==="battle"; i++) stepCombat(1/30);
      if (state.phase !== "transition") throw new Error("Controlled party failed to clear floor " + state.stage);
    }
    function oldClear() {
      camp(4);
      state.gold = 25;
      state.shopCandidates = ["kain"];
      buyHunter("kain");
      Math.random = () => 0.4;
      playUntilClear();
    }
    function resetThrough(button) {
      Math.random = () => 0.01; // pick Saltflats for the real new-run setup.
      button.click();
      Math.random = () => 0.4;
    }
    function current() {
      return [state.stage,state.phase,state.gold,state.party.map(p=>[p.id,p.hp]),state.bag.length,state.mode];
    }
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")")),
    fireVictory() {
      const entry = [...timers].find(([,t]) => t.delay === 750);
      assert.ok(entry,"A real victory timer should be pending");
      const [id,timer] = entry;
      timers.delete(id);
      timer.fn();
    },
  };
}

test("a confirmed reset cannot skip the next run's first floor or rewrite its 1F checkpoint", (t) => {
  const game = boot();
  game.run("oldClear(); resetThrough(el.btnReset);");
  const initial = game.read("current()");
  assert.deepEqual(initial,[1,"prep",15,[["bardo",195]],0,"classic"]);
  game.fireVictory();
  const after = game.read("current()");
  t.diagnostic("new run immediately/after old callback: " + JSON.stringify([initial,after]));
  assert.deepEqual(after,initial);
  assert.equal(JSON.parse(game.storage.get("gourmet_rogue_run_v6")).stage,1);
});

test("switching to Endless during a Classic victory doesn't carry the previous advance", () => {
  const game = boot();
  game.run("oldClear(); resetThrough(el.btnMode);");
  assert.equal(game.run("state.mode"),"endless");
  game.fireVictory();
  assert.deepEqual(game.read("current()"),[1,"prep",15,[["bardo",195]],0,"endless"]);
});

test("the old callback does not interrupt a newly started first fight", (t) => {
  const game = boot();
  game.run("oldClear(); resetThrough(el.btnReset); el.btnStartBattle.click();");
  assert.deepEqual(game.read("[state.stage,state.phase]"),[1,"battle"]);
  const before = game.read("state.enemies.map((e)=>[e.id,e.hp])");
  game.fireVictory();
  const after = game.read("[state.stage,state.phase,state.gold]");
  t.diagnostic("first fight after old callback: " + JSON.stringify(after));
  assert.deepEqual(after,[1,"battle",15]);
  assert.deepEqual(game.read("state.enemies.map((e)=>[e.id,e.hp])"),before);
});

test("the first floor pays a real clear and funds the next hire instead of being silently skipped", (t) => {
  const game = boot();
  game.run("oldClear(); resetThrough(el.btnReset);");
  game.fireVictory();

  // Run the legitimate new 1F only if the previous callback did not erase it.
  if (game.run("state.stage") === 1) {
    game.run("playUntilClear();");
    game.fireVictory();
  }
  const camp = game.read("current()");
  game.run(`
    const ingredient = state.bag.find((item)=>item.baseId==="salt_scallop");
    if (ingredient) sellItem(ingredient.uid);
  `);
  const saleGold = game.run("state.gold");
  game.run("buyHunter(state.shopCandidates[0]);");
  const actual = game.read("[state.stage,state.gold,state.party.length]");
  t.diagnostic("next camp pre-sale, post-sale G, after hire: " + JSON.stringify([camp,saleGold,actual]));
  assert.equal(camp[0],2);
  assert.equal(camp[2],22);
  assert.equal(saleGold,35);
  assert.deepEqual(actual,[2,10,2]);
});

test("a new pending victory is not mistaken for the previous run's paused victory", () => {
  const game = boot();
  game.run("oldClear(); resetThrough(el.btnReset); playUntilClear();");
  const freshVictory = game.read("current()");
  assert.deepEqual(freshVictory.slice(0,3),[1,"transition",22]);
  game.fireVictory();
  assert.deepEqual(game.read("current()"),freshVictory);
  game.fireVictory();
  assert.deepEqual(game.read("current()").slice(0,3),[2,"prep",22]);
});

test("declining the real reset confirmation still allows the original victory to finish", () => {
  const game = boot();
  game.run("oldClear(); window.confirm = () => false; el.btnReset.click();");
  assert.deepEqual(game.read("[state.stage,state.phase]"),[4,"transition"]);
  game.fireVictory();
  assert.deepEqual(game.read("[state.stage,state.phase,state.party.length]"),[5,"prep",2]);
});

test("ordinary boss settlement still heals survivors once, but not the replacement run after reset", () => {
  const stayed = boot(), reset = boot();
  for (const game of [stayed,reset]) {
    game.run(`
      camp(10); beginBattle();
      state.enemies.forEach(e=>e.hp=0); stepCombat(1/30);
      state.party[0].hp=70;
      state.enemies.forEach(e=>e.hp=0); stepCombat(1/30);
    `);
    assert.deepEqual(game.read("[state.stage,state.subWave,state.phase]"),[10,2,"transition"]);
  }
  stayed.fireVictory();
  assert.deepEqual(stayed.read("[state.stage,state.party[0].hp]"),[11,195]);
  reset.run("resetThrough(el.btnReset); beginBattle(); state.party[0].hp=100;");
  reset.fireVictory();
  assert.deepEqual(reset.read("[state.stage,state.phase,state.party[0].hp]"),[1,"battle",100]);
});
