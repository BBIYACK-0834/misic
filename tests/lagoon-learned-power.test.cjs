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

function boot() {
  const elements = new Map();
  const storage = new Map();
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
    function camp(floor, biome = "biolagoon") {
      state.biomeId = biome;
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function tailDrop() {
      const foe = state.enemies[0];
      // Make the real Lagoon enemy's common drop deterministic.
      foe.hp = 0;
      Math.random = () => 0.4;
      checkMonsterDeath(foe);
      Math.random = () => 0.9;
      const d = state.groundDrops.find((drop) => !drop.collected);
      collectDrop(d);
    }
    function getAntibodyBy4F() {
      camp(1); tailDrop(); decayIngredientFreshness();
      camp(2); tailDrop(); decayIngredientFreshness();
      camp(3);
      const spoiled = state.bag.find((i) => i.baseId === "photon_tail" && i.isSpoiled);
      const fresh = state.bag.find((i) => i.baseId === "photon_tail" && i.freshness === 1);
      Math.random = () => 0.1;
      feedMember("bardo",spoiled.uid);
      Math.random = () => 0.9;
      feedMember("bardo",fresh.uid);
      decayIngredientFreshness();
      camp(4);
    }
    function setupDuel() {
      beginBattle();
      const hunter = state.party[0], target = state.enemies[0];
      Object.assign(target,{x:hunter.x+30,y:hunter.y,atb:0});
      state.enemies.slice(1).forEach((other) => Object.assign(other,{x:995,y:286,atb:0}));
      Math.random = () => 0.5; // zero damage jitter, no critical hit
      return {hunter,target};
    }
    function damageOnce() {
      const {hunter,target} = setupDuel();
      const before = target.hp;
      hunter.atb = 100;
      stepCombat(1/30);
      return before-target.hp;
    }
    function damageToKill() {
      const {hunter,target} = setupDuel();
      const initialHp = target.hp, hits = [];
      while (target.hp > 0 && hits.length < 10) {
        const before = target.hp;
        hunter.atb = 100;
        stepCombat(1/30);
        hits.push(before-target.hp);
      }
      return [initialHp,hits];
    }
  `);
  return {run, read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

test("4F: Bardo with only a real antibody does not get extra Lagoon damage", (t) => {
  const game = boot();
  game.run("getAntibodyBy4F();");
  assert.deepEqual(game.read("[state.stage,state.party[0].atk,state.party[0].maxHp,state.party[0].def,state.party[0].eaten]"),
    [4,26,215,10,2]); // +28 awakening, then -8 from the fresh tail.
  assert.deepEqual(game.read("state.party[0].passives.map((p)=>p.id)"), ["antibody"]);
  const [hp,hits] = game.read("damageToKill()");
  t.diagnostic("4F HP and actual noncritical hits: " + JSON.stringify([hp,hits]));
  // The independent early ramp proposal can change F4 HP; the first hit may not change.
  assert.equal(hits[0],24);
  assert.equal(hits.length,Math.ceil(hp/24));
});

test("6F: an unchanged HP breakpoint takes six rather than five antibody-only attacks", (t) => {
  const game = boot();
  game.run("getAntibodyBy4F(); camp(6);");
  const result = game.read("damageToKill()");
  t.diagnostic("6F HP and actual noncritical hits: " + JSON.stringify(result));
  assert.deepEqual(result,[131,[24,24,24,24,24,11]]);
});

test("an unmodified Bardo in the Lagoon is still not boosted", () => {
  const game = boot();
  game.run("camp(4);");
  assert.equal(game.run("damageOnce()"), 22);
});

test("a real cooked augment still grants exactly one Lagoon multiplier alongside antibody", () => {
  const game = boot();
  game.run(`
    getAntibodyBy4F();
    addIngredientToBag("photon_tail"); addIngredientToBag("ink_sac");
    state.bag.forEach((item) => addToPot(item.uid));
    cookNow();
    feedMember("bardo",state.bag[0].uid);
  `);
  assert.deepEqual(game.read("state.party[0].passives.map((p)=>p.id)"), ["antibody","aug_haste"]);
  assert.equal(game.run("damageOnce()"), game.run("Math.round(state.party[0].atk*1.15)-2"));
});

test("a paid inheritance without food powers or antibody retains Lagoon's advertised multiplier", () => {
  const game = boot();
  game.run(`
    getAntibodyBy4F();
    addIngredientToBag("ink_sac"); feedMember("bardo",state.bag[0].uid);
    state.gold = 22; state.shopCandidates = ["kain"]; switchTab("shop");
    el.shopCards.children[0].querySelector(".shop-inherit-btn").click();
    el.inheritList.children[0].click();
  `);
  assert.equal(game.run("state.party[0].id"),"kain");
  assert.equal(game.run("state.gold"),2);
  assert.deepEqual(game.read("state.party[0].passives.map((p)=>p.id)"), ["leg_crit"]);
  assert.equal(game.run("damageOnce()"), game.run("Math.round(state.party[0].atk*1.15)-2"));
});

test("a prismatic resonance counts as inherited power even when a saved build exposes it alone", () => {
  const game = boot();
  game.run("camp(4); state.party[0].passives = [{...LEGACY_RESONANCES[0]}];");
  assert.equal(game.run("damageOnce()"), 26);
});

test("Sulfur keeps its independent +15% antibody attack and native poison immunity", () => {
  const game = boot();
  game.run("getAntibodyBy4F(); camp(11,'sulfurbadlands');");
  assert.equal(game.run("damageOnce()"), 24); // round(26*1.15) - 6 on actual armadillo.
  game.run(`
    const immune = state.party[0];
    const unprotected = instantiateHunter("serin",0,1);
    state.party.push(unprotected);
    state.biomeTickClock = 4.99;
    const prev = [immune.hp,unprotected.hp];
    stepCombat(1/30);
  `);
  assert.deepEqual(game.read("[prev[0]-immune.hp,prev[1]-unprotected.hp]"), [0,2]);
});

test("plain antibody has no attack multiplier in a normal region", () => {
  const game = boot();
  game.run("getAntibodyBy4F(); camp(4,'saltflats');");
  assert.equal(game.run("damageOnce()"),game.run("state.party[0].atk-state.enemies[0].def"));
});
