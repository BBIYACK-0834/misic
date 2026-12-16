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
      children: [], width: 1060, height: 340, classList: { add() {}, remove() {}, toggle() {} }, style: {},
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
    let strikes=[];
    const nativeAct=partyAct;
    partyAct=function(u) {
      if(u.humanType!=="bram") return nativeAct(u);
      const alive=state.enemies.filter(e=>e.hp>0);
      if(alive.length<2) return nativeAct(u);
      const p=findClosestTarget(u,alive);
      const s=findClosestTarget(u,alive.filter(e=>e!==p));
      const hp=s.hp;
      const distance=Math.hypot(u.x-s.x,u.y-s.y); const gap=Math.hypot(s.x-p.x,s.y-p.y);
      const primary=Math.hypot(u.x-p.x,u.y-p.y);
      nativeAct(u);
      strikes.push({distance,gap,primary,dmg:hp-s.hp,foe:s.name});
    };
    function arena(floor,biome,hp,seed,food) {
      strikes=[];
      let rng=seed >>> 0;
      Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
      state.party=[instantiateHunter("bardo")];
      state.biomeId=biome;
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      state.gold=25;
      state.groundDrops=[];
      state.floatTexts=[];
      state.projectiles=[];
      state.hitSparks=[];
      state.slashEffects=[];
      state.bag=[];
      timers.length=0;
      enterPrepStage(floor);
      state.shopCandidates=["bram"];
      buyHunter("bram");
      state.party[0].hp=hp;
      if (food) for(const p of state.party) for(const source of BIOMES[biome].monsters) {
        addIngredientToBag(source.dropTable.common);
        feedMember(p.id,state.bag.find(i=>i.baseId===source.dropTable.common).uid);
      }
      beginBattle();
      for(let frame=0; frame<1700 && state.phase==="battle"; frame++) {
        stepCombat(1/30);
        if (![...state.party,...state.enemies].every(u=>Number.isFinite(u.x) && Number.isFinite(u.y))) {
          throw new Error("Non-finite canvas position");
        }
      }
      return {phase:state.phase,hp:state.party.map(p=>p.hp),strikes,breed:state.enemies.map(e=>[e.name,e.maxHp,e.hp])};
    }
  `);
  return {run, read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

test("authored 6F formation no longer cleaves from the melee target into a distant eel", (t) => {
  const game = boot();
  const result = game.read('arena(6,"saltflats",145,7,false)');
  const ratios = result.strikes.slice(0,4).map((s)=>[+s.primary.toFixed(1),+s.gap.toFixed(1),s.dmg]);
  t.diagnostic("6F seed7 phase/HP, primary range and secondary gap/damage: " + JSON.stringify([result.phase,result.hp,ratios]));
  assert.deepEqual(ratios[0],[73.1,207.7,0]);
  assert.deepEqual(ratios[3],[74.9,37.9,18]);
  assert.equal(result.phase,"ended");
});

test("two real local meals per hunter still allow an authored 6F Saltflats clear with paired cleaves", () => {
  const game = boot();
  const result = game.read('arena(6,"saltflats",145,1,true)');
  assert.equal(result.phase,"transition");
  assert.ok(result.strikes.some((s)=>s.dmg>0 && s.gap<=76));
  assert.ok(!result.strikes.some((s)=>s.dmg>0 && s.gap>76));
});

test("exact 76px group reach is inclusive even when the second foe is farther from Bram", () => {
  for (const [offset,expected] of [[76,true],[76.01,false]]) {
    const game = boot();
    game.run(`
      arena(6,"saltflats",145,7,false);
      const bram=instantiateHunter("bram");
      state.party=[bram];
      state.enemies=spawnEnemiesForSubWave(6,1);
      Object.assign(bram,{x:300,y:240});
      Object.assign(state.enemies[0],{x:355,y:240});
      Object.assign(state.enemies[1],{x:355+${offset},y:240});
      Object.assign(state.enemies[2],{x:930,y:240});
      const before=state.enemies.map(e=>e.hp);
      Math.random=()=>0.5;
      partyAct(bram);
      const suffered=state.enemies.map((e,i)=>before[i]-e.hp);
    `);
    const [primary,cleave,untouched] = game.read("suffered");
    assert.equal(cleave,expected ? Math.round(primary*0.75) : 0);
    assert.equal(untouched,0);
  }
});

test("a farther foe inside the target group is chosen over a nearer foe outside it", () => {
  const game = boot();
  game.run(`
    state.biomeId="saltflats"; state.stage=6;
    const bram=instantiateHunter("bram",1,0);
    state.party=[bram]; state.enemies=spawnEnemiesForSubWave(6,1);
    Object.assign(bram,{x:300,y:194});
    Object.assign(state.enemies[0],{x:360,y:194});
    Object.assign(state.enemies[1],{x:300,y:266});
    Object.assign(state.enemies[2],{x:422,y:194});
    const hp=state.enemies.map(e=>e.hp);
    Math.random=()=>0.5;
    partyAct(bram);
    const delta=state.enemies.map((e,i)=>hp[i]-e.hp);
  `);
  const [primary,outside,inside] = game.read("delta");
  assert.equal(outside,0);
  assert.equal(inside,Math.round(primary*0.75));
});

test("the real fourth-hit cooked shock still reaches a distant foe when innate cleave cannot", () => {
  const game = boot();
  game.run(`
    state.biomeId="crevasse"; state.stage=6;
    const bram=instantiateHunter("bram");
    state.party=[bram];
    addIngredientToBag("aged_loin"); addIngredientToBag("frost_nerve");
    state.bag.forEach(i=>addToPot(i.uid));
    cookNow(); feedMember("bram",state.bag[0].uid);
    state.enemies=spawnEnemiesForSubWave(6,1);
    Object.assign(bram,{x:300,y:240,hitCount:3});
    Object.assign(state.enemies[0],{x:350,y:240});
    Object.assign(state.enemies[1],{x:600,y:240});
    Object.assign(state.enemies[2],{x:920,y:240});
    const hp=state.enemies.map(e=>e.hp);
    Math.random=()=>0.5;
    partyAct(bram);
    const dmg=state.enemies.map((e,i)=>hp[i]-e.hp);
  `);
  const damage = game.read("dmg");
  const shock = game.run("Math.max(6,Math.round(bram.maxHp*0.04))");
  assert.ok(damage[0]>shock);
  assert.deepEqual(damage.slice(1),[shock,shock]);
});

test("Nova retains its wide splash exactly once beyond Bram's local cleave", () => {
  const game = boot();
  game.run(`
    state.biomeId="saltflats"; state.stage=6;
    const bram=instantiateHunter("bram");
    bram.passives=[{...LEGACY_RESONANCES.find(r=>r.id==="res_nova")}];
    state.party=[bram]; state.enemies=spawnEnemiesForSubWave(6,1);
    Object.assign(bram,{x:300,y:240});
    Object.assign(state.enemies[0],{x:350,y:240});
    Object.assign(state.enemies[1],{x:600,y:240});
    Object.assign(state.enemies[2],{x:920,y:240});
    const hp=state.enemies.map(e=>e.hp);
    Math.random=()=>0.5;
    partyAct(bram);
    const dmg=state.enemies.map((e,i)=>hp[i]-e.hp);
  `);
  const [primary,...splash] = game.read("dmg");
  assert.deepEqual(splash,[Math.round(primary*0.75),Math.round(primary*0.75)]);
});

test("a regular tank's melee attack still only hits its primary target", () => {
  const game = boot();
  game.run(`
    state.biomeId="saltflats"; state.stage=6;
    const bardo=instantiateHunter("bardo");
    state.party=[bardo]; state.enemies=spawnEnemiesForSubWave(6,1);
    Object.assign(bardo,{x:300,y:240});
    Object.assign(state.enemies[0],{x:355,y:240});
    Object.assign(state.enemies[1],{x:370,y:240});
    Object.assign(state.enemies[2],{x:900,y:240});
    const hp=state.enemies.map(e=>e.hp);
    Math.random=()=>0.5;
    partyAct(bardo);
    const dmg=state.enemies.map((e,i)=>hp[i]-e.hp);
  `);
  assert.deepEqual(game.read("dmg"),[21,0,0]);
});
