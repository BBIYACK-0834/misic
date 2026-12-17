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
    const classes = new Set(["hidden"]), events = new Map(), queries = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        toggle(c, yes) { if (yes) classes.add(c); else classes.delete(c); },
      },
      style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; queries.clear(); },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      getContext: () => ({}), getBoundingClientRect: () => ({left:0, top:0, width:1060, height:340}), querySelectorAll: () => [],
      querySelector(selector) {
        if (!queries.has(selector)) queries.set(selector, element());
        return queries.get(selector);
      },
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
    function setSeed(seed) {
      Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    }

    function camp(floor, biome = "saltflats") {
      state.biomeId = biome;
      state.visitedEvents.add(floor);
      state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }

    function choose(id) {
      switchTab("shop");
      const i = state.shopCandidates.indexOf(id);
      if (i >= 0 && getNextRecruitCost() <= state.gold) {
        el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      }
      return state.party.some((p) => p.id === id);
    }

    function startBattle(seed) {
      setSeed(seed);
      beginBattle();
      let i = 0;
      while (state.phase === "battle" && i++ < 5400) {
        // Fix only the victory reward pick to the same first local monster.
        // Incoming attacks, damage, movement, kills, and enemy loot use the seeded stream.
        if (state.subWave === state.maxSubWaves && !state.enemies.some((e) => e.hp > 0)) Math.random = () => 0;
        stepCombat(1/30);
        if (![...state.party, ...state.enemies].every((u) => Number.isFinite(u.x) && Number.isFinite(u.y))) {
          throw Error("Non-finite position");
        }
      }
      if (state.phase !== "transition") throw Error("Fixture failed to win: " + state.stage + "F " + state.phase);
      return i;
    }

    function harvest() {
      // Stock Luna bonus spawns at this exact point. Enemy drop coordinates are distinct in this case.
      return state.groundDrops.find((d) => d.x === 620 && d.y === 215 && d.ingId === "salt_scallop");
    }

    function claimLuna(drop = harvest()) {
      if (!drop) return 0;
      const before = state.bag.reduce((sum, x) => sum + x.qty, 0);
      checkCanvasPickup({ clientX: drop.x, clientY: drop.y });
      if (state.bag.reduce((sum, x) => sum + x.qty, 0) !== before + 1) throw Error("Pickup did not collect exactly the Luna bonus");
      const item = state.bag.find((x) => x.baseId === drop.ingId && x.freshness === 3 && !x.isPrime);
      if (!item) throw Error("Luna bonus not saleable");
      const g = state.gold;
      sellItem(item.uid);
      return state.gold - g;
    }

    function prepareNaturally(seed) {
      Math.random = () => 0;
      startNewRun(); // first biome is Saltflats; true starting 15G and solo front Bardo
      startBattle(seed);
      Math.random = () => 0; // show Luna in the actual 2F shop draw
      settle();
      const firstSale = state.bag.find((x) => !x.isPrime && x.freshness === 2);
      if (!firstSale) throw Error("Fixture requires one normal 1F hunting drop");
      sellItem(firstSale.uid);
      if (!choose("luna")) throw Error("Fixture failed to hire Luna");
      return [state.gold, ...state.party.map((p) => p.hp)];
    }

    function replayScenario(seed, secondSeed = seed + 1) {
      const opening = prepareNaturally(seed);
      startBattle(secondSeed);
      const first = claimLuna();
      if (!first) throw Error("Fixture requires a living Luna at first 2F clear");
      return [opening, first, state.gold];
    }
  `);
  const fire = (delay = 750) => {
    const hit = [...timers].find(([, t]) => t.delay === delay);
    if (!hit) throw Error("No timer " + delay);
    timers.delete(hit[0]);
    hit[1].fn();
  };
  Object.assign(ctx, { testFire: fire });
  run("function settle(){ testFire(750); }");
  return { run, fire, storage, read: (s) => JSON.parse(run("JSON.stringify(" + s + ")")) };
}

module.exports = { boot };

test("same 2F reward cannot fund a third hunter after pickup, sale and actual reload", () => {
  const first = boot();
  assert.deepEqual(first.read("replayScenario(4)"), [[10, 169, 116], 16, 33]);
  const reload = boot(first.storage);
  reload.run("startBattle(6);");
  assert.equal(reload.run("state.stage"), 2);
  assert.equal(reload.run("!!harvest()"), false);
  assert.equal(reload.run("getNextRecruitCost()"), 45);
  assert.equal(reload.run("choose(state.shopCandidates[0])"), false);
  assert.equal(reload.run("state.gold"), reload.run("'clearGoldPaidForStage' in state") ? 33 : 40);
});

test("a visible but unclaimed bonus survives a saved same-floor restart", () => {
  const first = boot();
  first.run("prepareNaturally(4); startBattle(5); rerollShop();");
  assert.equal(first.run("!!harvest()"), true);
  const reload = boot(first.storage);
  reload.run("startBattle(6)");
  assert.equal(reload.run("claimLuna()"), 16);
});

test("a clicked bonus that was not saved still exists after discarding that attempt", () => {
  const first = boot();
  first.run("prepareNaturally(4); startBattle(5); const unpaid = harvest(); checkCanvasPickup({clientX:unpaid.x,clientY:unpaid.y});");
  assert.equal(first.run("unpaid.collected"), true);
  const reload = boot(first.storage);
  assert.equal(reload.run("state.bag.some(x=>x.baseId==='salt_scallop')"), false);
  reload.run("startBattle(6)");
  assert.equal(reload.run("claimLuna()"), 16);
});

test("ordinary automatic settlement still collects and the next floor still has a bonus", () => {
  const first = boot();
  first.run("prepareNaturally(4); startBattle(5); const automatic = harvest(); Math.random=()=>0.9; settle();");
  assert.deepEqual(first.read("[automatic.collected,state.stage]"), [true, 3]);
  first.run("startBattle(7);");
  assert.equal(first.run("!!harvest()"), true);
  const reload = boot(first.storage);
  assert.equal(reload.run("state.stage"), 3);
  reload.run("startBattle(7)");
  assert.equal(reload.run("!!harvest()"), true);
});

test("direct overflow sale is a claim even though no item appears in the bag", () => {
  const first = boot();
  first.run(`
    prepareNaturally(4);
    state.bag = [];
    ["smoked_eel","aged_loin","frost_nerve","ember_husk","onsen_yolk","ferment_tongue","chitin_marrow","aurora_blubber"]
      .forEach((id) => addIngredientToBag(id));
    saveRunState();
    startBattle(5);
    const full = harvest(), beforeGold = state.gold;
    checkCanvasPickup({clientX:full.x,clientY:full.y});
  `);
  assert.deepEqual(first.read("[full.collected, state.bag.length, state.gold-beforeGold]"), [true, 8, 8]);
  first.run("rerollShop();");
  const reload = boot(first.storage);
  reload.run("startBattle(6)");
  assert.equal(reload.run("!!harvest()"), false);
});

test("missing, invalid and prior-floor legacy markers do not take a reward away", () => {
  const first = boot();
  first.run("prepareNaturally(4)");
  const key = first.run("STORAGE_RUN_KEY");
  const saved = JSON.parse(first.storage.get(key));
  delete saved.claimedLunaBonusStage;
  for (const data of [saved, {...saved, claimedLunaBonusStage:1}, {...saved, claimedLunaBonusStage:"2"}]) {
    const reload = boot(new Map([[key, JSON.stringify(data)]]));
    reload.run("startBattle(5)");
    assert.equal(reload.run("!!harvest()"), true);
  }
});

test("new same-number floor in a new run has no old claim; dead Luna still spawns no bonus", () => {
  const first = boot();
  first.run("replayScenario(4); prepareNaturally(4); startBattle(5);");
  assert.equal(first.run("!!harvest()"), true);
  const dead = boot();
  dead.run("prepareNaturally(4); state.party.find(p=>p.id==='luna').hp=0; startBattle(5);");
  assert.equal(dead.run("!!harvest()"), false);
});
