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
    function camp(floor, biome = "caldera") {
      state.biomeId=biome;
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function hireMina() {
      state.gold=25; state.shopCandidates=["mina"]; buyHunter("mina");
      return state.party.find(p=>p.id==="mina");
    }
    function actualCalderaDrops(prime) {
      for(const e of state.enemies.slice(0,2)) {
        e.hp=0;
        Math.random=()=>prime?0.05:0.4;
        checkMonsterDeath(e);
      }
      state.groundDrops.filter(d=>!d.collected).forEach(collectDrop);
    }
    function cookSelected(a,b) {
      addToPot(state.bag.find(i=>i.baseId===a).uid);
      addToPot(state.bag.find(i=>i.baseId===b).uid);
      cookNow();
      return state.bag.find(i=>i.isDish);
    }
    function primeCarpaccio() {
      camp(6);
      const mina=hireMina();
      actualCalderaDrops(true);
      return cookSelected("onsen_yolk","ember_husk");
    }
    function strikeTurtle(mina) {
      // A fresh authored encounter at the same floor, with one close target to isolate the hit.
      state.enemies=spawnEnemiesForSubWave(state.stage,1);
      beginBattle();
      const turtle=state.enemies[0];
      Object.assign(turtle,{x:mina.x+35,y:mina.y,atb:0});
      state.enemies.slice(1).forEach(e=>Object.assign(e,{x:965,y:286,atb:0}));
      const before=turtle.hp;
      mina.atb=100;
      state.party[0].atb=0;
      Math.random=()=>0.5;
      stepCombat(1/30);
      if (![...state.party,...state.enemies].every(u=>Number.isFinite(u.x) && Number.isFinite(u.y))) {
        throw new Error("Non-finite actual combat geometry");
      }
      return before-turtle.hp;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

test("a real 6F prime Carpaccio lets full-start Mina use her own 80% pressure buff", (t) => {
  const game=boot();
  game.run(`
    const meal=primeCarpaccio();
    const mina=state.party.find(p=>p.id==="mina");
    state.party[0].hp=100;
    feedMember("mina",meal.uid);
    const stateAfterMeal=[meal.baseDishName,meal.qualityLabel,mina.hp,mina.maxHp,mina.atk,state.party[0].hp];
    const damage=strikeTurtle(mina);
  `);
  const result=game.read("[stateAfterMeal,damage]");
  t.diagnostic("6F dish/quality/Mina HP-max-ATK/ally HP, real noncrit damage: " + JSON.stringify(result));
  assert.deepEqual(result,[["고압 혈류 카르파초","★★★",157,173,35,125],39]);
});

test("aged ordinary local drops produce the same pressure distinction at 12F", (t) => {
  const game=boot();
  game.run(`
    camp(11);
    const mina=hireMina();
    actualCalderaDrops(false);
    decayIngredientFreshness();
    camp(12);
    const meal=cookSelected("onsen_yolk","ember_husk");
    feedMember("mina",meal.uid);
    const fed=[meal.qualityLabel,mina.hp,mina.maxHp,mina.atk];
    const damage=strikeTurtle(mina);
  `);
  const result=game.read("[fed,damage]");
  t.diagnostic("12F ordinary-drops quality/Mina HP-max-ATK and hit: " + JSON.stringify(result));
  assert.deepEqual(result,[["★",157,167,34],38]);
});

test("a non-capped wounded Mina gets unchanged total healing from both party passive and recovery dish", () => {
  const game=boot();
  game.run(`
    camp(6);
    const mina=hireMina();
    addIngredientToBag("salt_scallop"); addIngredientToBag("onsen_yolk");
    const meal=cookSelected("salt_scallop","onsen_yolk");
    state.party[0].hp=100; mina.hp=50;
    feedMember("mina",meal.uid);
  `);
  assert.deepEqual(game.read("[meal.baseDishName,meal.qualityLabel,mina.hp,mina.maxHp,state.party[0].hp]"),
    ["온천수 수란 탕","★★",155,178,125]);
});

test("Sapforest applies the existing +25% heal factor once against the new cap", () => {
  const game=boot();
  game.run(`
    const meal=primeCarpaccio();
    const mina=state.party.find(p=>p.id==="mina");
    state.party[0].hp=100;
    state.biomeId="sapforest";
    feedMember("mina",meal.uid);
  `);
  assert.deepEqual(game.read("[mina.hp,mina.maxHp,state.party[0].hp]"),[163,173,131]);
});

test("the party heal still skips fallen allies and clamps other living party members", () => {
  const game=boot();
  game.run(`
    const meal=primeCarpaccio();
    const mina=state.party.find(p=>p.id==="mina");
    const fallen=state.party[0], wounded=instantiateHunter("kain",0,1);
    fallen.hp=0; wounded.hp=108;
    state.party.push(wounded);
    feedMember("mina",meal.uid);
  `);
  assert.deepEqual(game.read("[fallen.hp,wounded.hp,wounded.maxHp,mina.hp]"),[0,110,110,157]);
});

test("raw feeding on Mina still isn't a party heal", () => {
  const game=boot();
  game.run(`
    camp(6);
    const mina=hireMina();
    addIngredientToBag("onsen_yolk");
    state.party[0].hp=100;
    feedMember("mina",state.bag[0].uid);
  `);
  assert.deepEqual(game.read("[mina.hp,mina.maxHp,state.party[0].hp]"),[132,178,100]);
});

test("saved HP from the materialized party heal persists without applying it again on reload", () => {
  const game=boot();
  game.run(`
    const meal=primeCarpaccio();
    state.party[0].hp=100;
    feedMember("mina",meal.uid);
  `);
  const reload=boot(game.storage);
  assert.deepEqual(reload.read("state.party.map(p=>[p.id,p.hp,p.maxHp])"),
    [["bardo",125,195],["mina",157,173]]);
});
