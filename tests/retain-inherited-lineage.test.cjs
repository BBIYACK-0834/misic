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

function boot(existingStorage = new Map()) {
  const elements = new Map();
  const storage = existingStorage;
  const timers = [];
  function element() {
    const listeners = {};
    const queries = new Map();
    let contents = "";
    return {
      children: [], classList: { add() {}, remove() {}, toggle() {} }, style: {},
      set innerHTML(value) {
        contents = value;
        this.children.length = 0;
        queries.clear();
      },
      get innerHTML() { return contents; },
      addEventListener(type, handler) { listeners[type] = handler; },
      click() { if (!this.disabled) listeners.click?.(); },
      getContext: () => ({}),
      querySelector(selector) {
        if (!queries.has(selector)) {
          const child = element();
          child.disabled = contents.includes(`${selector.slice(1)}" disabled`);
          queries.set(selector, child);
        }
        return queries.get(selector);
      },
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
    setTimeout: (fn) => timers.push(fn),
    clearTimeout() {}, requestAnimationFrame() {}, window: {},
    timers,
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const [file, code] of scripts) run(code, file);
  run(`
    function camp(floor) {
      // Controlled Saltflats fixture; let the real camp reset fullness and spawn enemies.
      state.biomeId = "saltflats";
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function eat(itemId) {
      const hunter = state.party[0];
      addIngredientToBag(itemId);
      const item = state.bag.find((i) => i.baseId === itemId && !i.isSpoiled);
      feedMember(hunter.id, item.uid);
    }
    function transfer(to) {
      // Fix the offered hunter rather than making the regression depend on random shop order.
      state.shopCandidates = [to];
      switchTab("shop");
      el.shopCards.children[0].querySelector(".shop-inherit-btn").click();
      el.inheritList.children[0].click();
      if (state.party[0].id !== to) throw new Error("Transfer failed: " + to);
    }
    function chain(count) {
      state.gold = 180;
      const order = ["marco","kain","bram","arin","mina","luna","serin","bardo","marco"];
      for (const [i,to] of order.slice(0,count).entries()) {
        camp(11 + i*2);
        eat("salt_scallop");
        eat("smoked_eel");
        camp(12 + i*2);
        eat("salt_scallop");
        transfer(to);
      }
    }
    function ids() { return state.party[0].passives.map((p) => p.id).sort(); }
    function hit() {
      const p = state.party[0];
      beginBattle();
      p.atb = 100;
      state.enemies.forEach((e,i) => {
        Object.assign(e,{x:p.x+25+i*7,y:p.y,atb:0});
      });
      const hp = state.enemies.map((e) => e.hp);
      Math.random = () => 0.5;
      stepCombat(1/30);
      Math.random = () => 0.9;
      return state.enemies.map((e,i) => hp[i]-e.hp);
    }
  `);
  return {
    run, storage,
    read(expr) { return JSON.parse(run("JSON.stringify(" + expr + ")")); },
  };
}

test("the first two paid generations keep half stats, reset meals and unlock Storm once", () => {
  const game = boot();
  game.run("chain(2);");
  assert.deepEqual(game.read("ids()"), ["leg_crit","leg_swift","res_storm"]);
  assert.deepEqual(game.read("[state.gold,state.party[0].id,state.party[0].eaten,state.party[0].paidCost]"), [140,"kain",0,20]);
  assert.deepEqual(game.read("[...state.discoveredResonances]"), ["res_storm"]);
});

test("at 18F the fourth paid transfer preserves Kain's burn and unlocks Nova with Bram's echo", () => {
  const game = boot();
  game.run("chain(4);");
  assert.deepEqual(game.read("[state.stage,state.gold,state.party[0].id,state.party[0].eaten]"), [18,100,"arin",0]);
  assert.deepEqual(game.read("ids()"),
    ["leg_burn","leg_crit","leg_echo","leg_swift","res_nova","res_storm"]);
  assert.deepEqual(game.read("[...state.discoveredResonances]"), ["res_storm","res_nova"]);
});

test("18F Arin actually strikes the primary and living neighbors with a non-critical Nova", (t) => {
  const game = boot();
  game.run("chain(4);");
  const damage = game.read("hit()");
  t.diagnostic("18F damage by enemy slot: " + JSON.stringify(damage));
  assert.ok(damage[0] >= 35, "Nova adds 24 fixed damage to the direct non-critical hit");
  assert.deepEqual(damage.slice(1), damage.slice(1).map(() => Math.round(damage[0] * 0.75)));
});

test("eight paid handoffs can keep all four distinct resonances; repeat donor cannot stack one", () => {
  const game = boot();
  game.run("chain(8);");
  const expected = [
    "leg_armor","leg_aura","leg_burn","leg_crit","leg_echo","leg_gold","leg_regen","leg_swift",
    "res_fortress","res_nova","res_storm","res_tycoon",
  ];
  assert.deepEqual(game.read("[state.stage,state.gold,state.party[0].id]"), [26,20,"bardo"]);
  assert.deepEqual(game.read("ids()"), expected);
  assert.equal(game.run("state.discoveredResonances.size"), 4);
  game.run("camp(27); eat('salt_scallop'); eat('smoked_eel'); camp(28); eat('salt_scallop'); transfer('marco');");
  assert.deepEqual(game.read("ids()"), expected);
  assert.equal(game.run("state.gold"), 0);
});

test("the full lineage enables one aura and +8G, not another +4G from the base legacy", (t) => {
  const game = boot();
  game.run("chain(8); state.party[0].hp = 70; beginBattle();");
  const start = game.read("[state.party[0].hp,state.gold]");
  game.run("state.enemies[0].hp=1; state.enemies[0].x=state.party[0].x; Math.random=()=>0.5; partyAct(state.party[0]);");
  const kill = game.read("[state.party[0].hp,state.gold]");
  t.diagnostic("26F HP/G on start, on kill: " + JSON.stringify([start,kill]));
  assert.deepEqual(start,[105,20]);
  assert.deepEqual(kill,[126,28]); // +15 Tycoon healing and independent +6 legacy regen.
});

test("persistent lineage survives a real reload and still excludes food augments and antibodies", () => {
  const game = boot();
  game.run(`
    chain(4);
    addIngredientToBag("salt_scallop"); addIngredientToBag("smoked_eel");
    for (const item of state.bag) addToPot(item.uid);
    cookNow();
    feedMember("arin",state.bag[0].uid);
    camp(19);
    addIngredientToBag("salt_scallop"); convertToSpoiled(state.bag[0]);
    Math.random = () => 0.1; feedMember("arin",state.bag[0].uid); Math.random = () => 0.9;
    eat("smoked_eel");
  `);
  assert.ok(game.run("hasPassive(state.party[0],'aug_frostguard')"));
  assert.ok(game.run("hasPassive(state.party[0],'antibody')"));
  game.run("transfer('mina');");
  const reload = boot(game.storage);
  assert.deepEqual(reload.read("ids()"), game.read("ids()"));
  assert.ok(reload.run("hasPassive(state.party[0],'res_nova')"));
  assert.ok(!reload.run("hasPassive(state.party[0],'aug_frostguard') || hasPassive(state.party[0],'antibody')"));
});

test("before the observed cap, the early paid transfer still grants exactly half the food stats", () => {
  const game = boot();
  game.run("chain(1);");
  assert.deepEqual(game.read("ids()"), ["leg_crit"]);
  assert.deepEqual(game.read("[state.gold,state.party[0].foodHp,state.party[0].foodAtk,state.party[0].foodDef]"), [160,20,3,8]);
});

test("Fortress replaces base armor while Storm still compounds existing speed", (t) => {
  const game = boot();
  game.run(`
    chain(8); beginBattle();
    const tanker = state.party[0], foe = state.enemies[0];
    Object.assign(foe, {x:tanker.x+20,y:tanker.y,atb:0});
    tanker.atb = 0;
    stepCombat(1/30);
    const speedFactor = tanker.atb / (56/30 * tanker.spd);
    Math.random = () => 0.5; // zero random variation on enemy damage
    const foeBefore = foe.hp, tankBefore = tanker.hp;
    enemyAct(foe);
    const healthChanges = [tankBefore-tanker.hp, foeBefore-foe.hp];
  `);
  const healthChanges = game.read("healthChanges");
  t.diagnostic("26F incoming and reflected damage: " + JSON.stringify(healthChanges));
  assert.ok(Math.abs(game.run("speedFactor") - 1.25 * 1.35) < 1e-10);
  assert.deepEqual(healthChanges, game.read(
    "[Math.max(2,Math.round(Math.max(3,foe.atk-tanker.def)*0.65)), Math.max(10,Math.round(tanker.def*2.8))]",
  ));
});
