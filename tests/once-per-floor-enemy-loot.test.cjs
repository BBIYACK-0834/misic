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
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1060, height: 340 });
    const hero = state.party[0];
    function arena(floor = 1) {
      state.biomeId = "saltflats";
      state.visitedEvents.add(floor);
      state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function winTurn(slot, rng = 0.4) {
      const target = state.enemies[slot];
      state.enemies.forEach((foe) => {
        if (foe !== target && foe.hp > 0) Object.assign(foe,{x:995,y:288,atb:0});
      });
      Object.assign(target,{hp:3,x:hero.x+20,y:hero.y,atb:0});
      hero.atb = 100;
      Math.random = () => rng;
      stepCombat(1/30);
      Math.random = () => 0.9;
    }
    function pick(slot) {
      const d = state.groundDrops[slot];
      checkCanvasPickup({clientX:d.x,clientY:d.y});
    }
    const drops = () => state.groundDrops.map((d)=>[d.ingId,d.collected]);
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
    fire(delay) {
      const [id,timer] = [...timers].find(([,t]) => t.delay === delay);
      timers.delete(id);
      timer.fn();
    },
  };
}

test("a collected 1F slot cannot pay a second drop after a normal sale and fresh reload", () => {
  const game = boot();
  game.run("arena(); rerollShop(); beginBattle(); winTurn(0);");
  assert.deepEqual(game.read("drops()"), [["salt_scallop",false]]);
  game.run("pick(0); sellItem(state.bag[0].uid);");
  assert.deepEqual(game.read("[state.gold,state.bag.length,getNextRecruitCost()]"), [21,0,25]);

  const reload = boot(game.storage);
  reload.run("beginBattle(); winTurn(0);");
  assert.equal(reload.run("state.enemies[0].hp"), 0);
  assert.deepEqual(reload.read("drops()"), []);
  assert.equal(reload.run("state.gold"), 21);
  reload.run("buyHunter(state.shopCandidates[0]);");
  assert.equal(reload.run("state.party.length"), 1);

  // The other, unclaimed slot still pays out normally. New floors do not inherit a claim.
  reload.run("winTurn(1);");
  assert.deepEqual(reload.read("drops()"), [["smoked_eel",false]]);
  reload.run("stepCombat(1/30);");
  reload.fire(750);
  assert.equal(reload.run("state.stage"), 2);
  reload.run("beginBattle(); winTurn(0);");
  assert.equal(reload.run("state.groundDrops.filter((d) => !d.collected && d.ingId === 'salt_scallop').length"), 1);
});

test("uncollected drops and manual collections rolled back with an unsaved battle are still eligible", () => {
  for (const collected of [false, true]) {
    const game = boot();
    game.run("arena(); beginBattle(); winTurn(0);");
    if (collected) game.run("pick(0);");
    const reload = boot(game.storage);
    assert.equal(reload.run("state.bag.length"), 0);
    reload.run("beginBattle(); winTurn(0);");
    assert.deepEqual(reload.read("drops()"), [["salt_scallop",false]]);
  }
});

test("last-foe guaranteed drop remains, but does not add a second guarantee to an already-paid floor", () => {
  const newFloor = boot();
  newFloor.run("arena(); beginBattle(); winTurn(0,0.95); winTurn(1,0.95);");
  assert.deepEqual(newFloor.read("drops()"), [["smoked_eel",false]]);

  const game = boot();
  game.run("arena(); beginBattle(); winTurn(0); pick(0); rerollShop();");
  const reload = boot(game.storage);
  assert.equal(reload.run("state.bag[0].baseId"), "salt_scallop");
  reload.run("beginBattle(); winTurn(0,0.95); winTurn(1,0.95);");
  assert.deepEqual(reload.read("drops()"), []);
});

test("10F boss and first-wave slots have separate claims, and restoring still replays wave one", () => {
  const first = boot();
  first.run("arena(10); beginBattle(); winTurn(0); pick(0);");
  first.run("state.enemies.slice(1).forEach((e)=>{e.hp=0;e.dropped=true;}); stepCombat(1/30);");
  assert.equal(first.run("state.subWave"), 2);
  first.run("winTurn(0,0.7); pick(1); sellItem(state.bag.find((x)=>x.baseId==='aged_loin').uid);");

  const reload = boot(first.storage);
  assert.equal(reload.run("state.subWave"), 1);
  reload.run("beginBattle(); winTurn(0);");
  assert.deepEqual(reload.read("drops()"), []);
  reload.run("state.enemies.slice(1).forEach((e)=>{e.hp=0;e.dropped=true;}); stepCombat(1/30);");
  assert.equal(reload.run("state.subWave"), 2);
  reload.run("winTurn(0);");
  assert.deepEqual(reload.read("drops()"), []);
  reload.run("winTurn(1);");
  assert.deepEqual(reload.read("drops()"), [["salt_scallop",false]]);
});

test("full bag automatic disposition is still a paid claim even if no item enters inventory", () => {
  const game = boot();
  game.run(`
    arena();
    ["smoked_eel","aged_loin","frost_nerve","ember_husk","onsen_yolk","ferment_tongue","chitin_marrow","aurora_blubber"].forEach((id)=>addIngredientToBag(id));
    beginBattle(); winTurn(0); pick(0);
  `);
  assert.deepEqual(game.read("[state.bag.length,state.gold]"), [8,23]);
  game.run("rerollShop();"); // Existing save after auto-sale.
  const reload = boot(game.storage);
  reload.run("beginBattle(); winTurn(0);");
  assert.deepEqual(reload.read("[state.bag.length,state.gold,drops()]"), [8,13,[]]);
});

test("legacy saves without claims and stale other-floor IDs do not suppress a fresh slot", () => {
  const game = boot();
  game.run("arena();");
  const key = game.run("STORAGE_RUN_KEY");
  const old = JSON.parse(game.storage.get(key));
  delete old.claimedEnemyDrops;
  for (const saved of [old, {...old, claimedEnemyDrops:["e-2-1-0","bad",7]}]) {
    const reload = boot(new Map([[key,JSON.stringify(saved)]]));
    reload.run("beginBattle(); winTurn(0);");
    assert.deepEqual(reload.read("drops()"), [["salt_scallop",false]]);
  }
});
