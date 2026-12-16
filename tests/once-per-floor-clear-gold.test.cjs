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
    function camp(floor, biome = "saltflats") {
      state.biomeId=biome;
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function ready() {
      Math.random=()=>0.4;
      camp(4);
      rerollShop(); // real paid reroll leaves 5G.
      addIngredientToBag("salt_scallop");
      decayIngredientFreshness(); decayIngredientFreshness();
      addIngredientToBag("salt_scallop"); addIngredientToBag("salt_scallop");
      for(let i=0;i<2;i++) feedMember("bardo",state.bag.find(item=>item.freshness===3).uid);
    }
    function win() {
      Math.random=()=>0.4;
      beginBattle();
      for(let i=0;i<2000 && state.phase==="battle";i++) {
        stepCombat(1/30);
        if (![...state.party,...state.enemies].every(u=>Number.isFinite(u.x) && Number.isFinite(u.y))) {
          throw new Error("Non-finite combat coordinates");
        }
      }
      if(state.phase!=="transition") throw new Error("Prepared hunter did not win");
    }
    function sellExisting() {
      const old=state.bag.find(i=>i.baseId==="salt_scallop" && i.freshness===1);
      if(!old) throw new Error("Missing staged old food");
      const amount=getSellPrice(old);
      sellItem(old.uid);
      return amount;
    }
    const balance=()=>[state.stage,state.gold,state.party.length];
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")")),
    fireVictory() {
      const [id,timer] = [...timers].find(([,t]) => t.delay === 750);
      timers.delete(id);
      timer.fn();
    },
  };
}

test("ordinary sale during a real 4F win persists the gold grant but doesn't create a second one on replay", (t) => {
  const game = boot();
  game.run("ready();");
  assert.deepEqual(game.read("balance()"),[4,5,1]);
  game.run("win();");
  assert.equal(game.run("state.gold"),13);
  assert.equal(game.run("sellExisting()"),8);
  const saved = JSON.parse(game.storage.get("gourmet_rogue_run_v6"));
  assert.deepEqual([saved.stage,saved.gold],[4,21]);

  const reload = boot(game.storage);
  reload.run("win();");
  const replay = reload.read("balance()");
  reload.fireVictory();
  const next = reload.read("balance()");
  reload.run("buyHunter(state.shopCandidates[0]);");
  const buy = reload.read("balance()");
  t.diagnostic("saved G, replay G, next camp G, after purchase attempt G/party: " +
    JSON.stringify([saved.gold,replay[1],next[1],buy.slice(1)]));
  assert.deepEqual(replay,[4,21,1]);
  assert.deepEqual(next,[5,21,1]);
  assert.deepEqual(buy,[5,21,1]);
  assert.equal(saved.clearGoldPaidForStage,4);
});

test("an earlier checkpoint without the payout rolls back cash and still awards the legitimate clear", () => {
  const game = boot();
  game.run("ready(); win();");
  assert.equal(game.run("state.gold"),13);
  const prev = JSON.parse(game.storage.get("gourmet_rogue_run_v6"));
  assert.equal(prev.gold,5);
  const reload = boot(game.storage);
  reload.run("win();");
  assert.equal(reload.run("state.gold"),13);
  reload.fireVictory();
  assert.deepEqual(reload.read("balance()"),[5,13,1]);
});

test("the next floor awards its own normal clear bonus", () => {
  const game = boot();
  game.run("ready(); win();");
  game.fireVictory();
  assert.deepEqual(game.read("balance()"),[5,13,1]);
  game.run("win();");
  game.fireVictory();
  assert.deepEqual(game.read("balance()"),[6,21,1]);
});

test("10F still fully heals live hunters after a replay even when that boss floor already paid", () => {
  const game = boot();
  game.run(`
    Math.random=()=>0.4; camp(10); addIngredientToBag("salt_scallop");
    beginBattle();
    state.enemies.forEach(e=>e.hp=0); stepCombat(1/30);
    state.party[0].hp=70;
    state.enemies.forEach(e=>e.hp=0); stepCombat(1/30);
    sellItem(state.bag[0].uid);
  `);
  const saved = boot(game.storage);
  saved.run(`
    Math.random=()=>0.4; beginBattle();
    state.enemies.forEach(e=>e.hp=0); stepCombat(1/30);
    state.enemies.forEach(e=>e.hp=0); stepCombat(1/30);
  `);
  assert.equal(saved.run("state.gold"),40); // 15 seed + 9 clear + 16 normal sale.
  saved.fireVictory();
  assert.equal(saved.run("state.stage"),11);
  assert.equal(saved.run("state.party[0].hp"),195);
});

test("reset removes the clear marker even when the next run is on the same first floor", () => {
  const game = boot();
  game.run(`
    Math.random=()=>0.01;
    startNewRun();
    Math.random=()=>0.4; win();
    Math.random=()=>0.01;
    el.btnReset.click();
    Math.random=()=>0.4; win();
  `);
  assert.deepEqual(game.read("balance()"),[1,22,1]);
});

test("an older checkpoint with no marker and a mismatched legacy floor both still pay once", () => {
  const game = boot();
  game.run("ready();");
  const base = JSON.parse(game.storage.get("gourmet_rogue_run_v6"));
  for(const stale of [undefined,3]) {
    const data = {...base,clearGoldPaidForStage:stale};
    const storage = new Map([["gourmet_rogue_run_v6",JSON.stringify(data)]]);
    const reload = boot(storage);
    reload.run("win();");
    assert.equal(reload.run("state.gold"),13);
    assert.equal(reload.run("state.clearGoldPaidForStage"),4);
  }
});

test("an unhandled material from another source and its legitimate sale remain independent", () => {
  const game = boot();
  game.run("ready(); win(); sellExisting();");
  const reload = boot(game.storage);
  reload.run("win();");
  assert.ok(reload.run("state.groundDrops.some(d=>!d.collected)"));
  reload.fireVictory();
  const before = reload.run("state.gold");
  reload.run("sellItem(state.bag[0].uid);");
  assert.ok(reload.run("state.gold")>before);
});
