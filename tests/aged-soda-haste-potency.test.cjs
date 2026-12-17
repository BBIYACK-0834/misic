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
      getContext: () => ({}), querySelectorAll: () => [],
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
    function camp(floor, biome) {
      state.biomeId=biome; state.biomeTransitionDone.add(floor); state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function replaceWithKain() {
      state.party=[instantiateHunter("kain",1,1)];
      state.selectedHunterId="kain";
      return state.party[0];
    }
    function pickupLocal(id) {
      const monster=BIOMES[state.biomeId].monsters.find(m=>m.dropTable.common===id);
      if(!monster) throw Error("not a local ingredient: "+id);
      spawnGroundDrop(monster.dropTable.common,810,240,false);
      collectDrop(state.groundDrops.at(-1));
      return state.bag.find(i=>i.baseId===id);
    }
    function cookLocalRecipe(first,second) {
      for(const id of [first,second]) addToPot(pickupLocal(id).uid);
      el.btnCookNow.click();
      return state.bag.find(i=>i.isDish);
    }
    function cookSoda() {
      return cookLocalRecipe("photon_tail","ink_sac");
    }
    function carryTo(lastFloor,nextBiome) {
      while(state.stage<lastFloor) {
        const next=state.stage+1;
        decayIngredientFreshness();
        camp(next,next>=31?nextBiome:state.biomeId);
      }
    }
    function consumeSoda() {
      const dish=state.bag.find(i=>i.baseDishName==="발효 탄산 절임"&&!i.isSpoiled);
      const info=[dish.baseDishName,dish.qualityLabel,dish.freshness,state.stage,state.biomeId];
      feedMember("kain",dish.uid);
      return info;
    }
    function simulateCharge(hits) {
      const k=state.party.find(p=>p.id==="kain");
      const e=state.enemies[0];
      Object.assign(k,{x:550,y:240,hitCount:hits,atb:0});
      Object.assign(e,{x:760,y:240,atb:0});
      state.enemies.slice(1).forEach(v=>Object.assign(v,{x:930,y:280,atb:0}));
      stepCombat(1/30);
      if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y))) throw Error("invalid arena geometry");
      return +k.atb.toFixed(5);
    }
    function fullTempoCharges() {
      beginBattle();
      return [simulateCharge(0),simulateCharge(1),simulateCharge(5),simulateCharge(8)];
    }
    function summary() {
      const k=state.party.find(p=>p.id==="kain");
      const p=getPassive(k,"aug_haste");
      return [k.spd,k.eaten,p?.stacks??0,p?.bonusStacks??0];
    }
    function partyCase(wounded=null) {
      Math.random=()=>0.9;
      startNewRun();
      state.gold=70;
      state.shopCandidates=["kain"]; buyHunter("kain");
      state.shopCandidates=["serin"]; buyHunter("serin");
      const meal=(hunter,raw)=>feedMember(hunter,pickupLocal(raw).uid);
      for(const floor of [8,9]){
        camp(floor,"caldera");
        meal("kain","ember_husk"); meal("bardo","onsen_yolk");
      }
      for(const floor of [12,13,15]){
        camp(floor,"saltflats");
        meal("bardo","salt_scallop"); meal("bardo","salt_scallop"); meal("kain","smoked_eel");
      }
      for(const floor of [23,24,25,27]){
        camp(floor,"biolagoon");
        meal("serin","ink_sac"); meal("kain","ink_sac");
      }
      camp(29,"biolagoon"); cookSoda();
      carryTo(31,"sporemire");
      meal("bardo","chitin_marrow"); meal("bardo","chitin_marrow");
      carryTo(32,"sporemire");
      meal("bardo","chitin_marrow"); meal("bardo","chitin_marrow");
      carryTo(33,"sporemire"); consumeSoda();
      const [b,k,s]=state.party;
      Object.assign(b,{gridCol:1,gridRow:1,hp:wounded??b.maxHp});
      Object.assign(k,{gridCol:0,gridRow:0,hp:k.maxHp});
      Object.assign(s,{gridCol:0,gridRow:2,hp:s.maxHp});
    }
    function playActualBattle(seed) {
      Math.random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
      beginBattle();
      let steps=0;
      while(steps<2400 && state.phase==="battle") {
        steps++;
        stepCombat(1/30);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y))) throw Error("invalid arena geometry");
      }
      return [state.phase,steps,state.party.map(p=>[p.id,p.hp,p.hitCount])];
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

module.exports={boot};

function sodaAt(floor,biome) {
  const game=boot();
  game.run(`
    replaceWithKain(); camp(29,"biolagoon"); const cooked=cookSoda();
    carryTo(${floor},"${biome}"); const details=consumeSoda();
  `);
  return game;
}

if(require.main===module) {
  test("fresh Lagoon soda keeps one ordinary stack and the original five-hit maximum",()=>{
    const game=sodaAt(29,"biolagoon");
    assert.deepEqual(game.read("[details,summary(),fullTempoCharges()]"),[
      ["발효 탄산 절임","★★",5,29,"biolagoon"],[1.25,1,1,0],
      [2.33333,2.40333,2.68333,2.68333]
    ]);
  });

  test("neutral peak dish stores ×1.6 strength without changing its meal count or existing sheet SPD",(t)=>{
    const game=sodaAt(33,"saltflats");
    const observed=game.read("[details,summary(),fullTempoCharges()]");
    t.diagnostic("actual neutral aged, SPD / portion / bonus and ATB steps: "+JSON.stringify(observed));
    assert.deepEqual(observed,[
      ["발효 탄산 절임","★★",1,33,"saltflats"],[1.29,1,1,0.6],
      [2.408,2.52358,2.98592,2.98592]
    ]);
    assert.match(game.run("el.partyGrid.children[0].innerHTML"),/공격당 \+4.8% · 최대 5회 · 1접시/);
  });

  test("fresh Sporemire soda receives ×1.25, not peak ×1.6",()=>{
    const game=sodaAt(31,"sporemire");
    assert.deepEqual(game.read("[details,summary(),fullTempoCharges()]"),[
      ["발효 탄산 절임","★★",3,31,"sporemire"],[1.27,1,1,0.25],
      [2.37067,2.45957,2.81517,2.81517]
    ]);
  });

  test("age plus Sporemire multiply once at feeding and do not recalculate after leaving",(t)=>{
    const game=sodaAt(33,"sporemire");
    game.run("camp(34,'saltflats');");
    const observed=game.read("[details,summary(),fullTempoCharges()]");
    t.diagnostic("actual aged plus spores, sheet SPD / portion / bonus and ATB steps: "+JSON.stringify(observed));
    assert.deepEqual(observed,[
      ["발효 탄산 절임","★★",1,33,"sporemire"],[1.32,1,1,1],
      [2.464,2.61184,3.2032,3.2032]
    ]);
    assert.match(game.run("el.partyGrid.children[0].innerHTML"),/공격당 \+6% · 최대 5회 · 1접시/);
  });

  test("fresh and aged portions keep their own strength in one augment, including after reload",()=>{
    const game=boot();
    game.run(`
      replaceWithKain(); camp(28,"biolagoon"); cookSoda(); carryTo(29,"biolagoon"); cookSoda();
      carryTo(31,"sporemire"); const first=consumeSoda(); carryTo(33,"sporemire"); const second=consumeSoda();
    `);
    assert.deepEqual(game.read("[first[2],second[2],summary()]"),[2,1,[1.41,2,2,1.25]]);
    const restored=boot(game.storage);
    assert.deepEqual(restored.read("[state.biomeId,summary(),getPassivePower(state.party[0],'aug_haste')]"),["sporemire",[1.41,2,2,1.25],3.25]);
    assert.match(restored.run("el.partyGrid.children[0].innerHTML"),/공격당 \+9.75% · 최대 5회 · 2접시/);
  });

  test("old saves with two unweighted dishes retain both ordinary stacks after an enhanced serving",()=>{
    const game=boot();
    game.run(`
      replaceWithKain(); camp(29,"biolagoon");
      addOrStackPassive(state.party[0],{...TAG_RECIPES.find(r=>r.augment?.id==="aug_haste").augment,stacks:2});
      cookSoda(); carryTo(33,"sporemire"); saveRunState();
    `);
    const restored=boot(game.storage);
    assert.deepEqual(restored.read("summary()"),[1.18,0,2,0]);
    assert.equal(restored.run("getPassivePower(state.party[0],'aug_haste')"),2);
    restored.run("consumeSoda()");
    assert.deepEqual(restored.read("summary()"),[1.32,1,3,1]);
    assert.equal(restored.run("getPassivePower(state.party[0],'aug_haste')"),4);
  });

  test("another aged Sporemire recipe keeps exactly one ordinary augment stack",()=>{
    const game=boot();
    game.run(`
      replaceWithKain(); camp(31,"sporemire"); const meal=cookLocalRecipe("chitin_marrow","ferment_tongue");
      carryTo(34,"sporemire"); const initial=[meal.baseDishName,meal.freshness,getSellPrice(meal)];
      feedMember("kain",meal.uid); const aug=getPassive(state.party[0],"aug_ferment");
    `);
    assert.deepEqual(game.read("[initial,aug.stacks,aug.bonusStacks||0,getPassiveStacks(state.party[0],'aug_haste')]"),
      [["삭힌 발효 찜",1,182],1,0,0]);
  });

  test("actual moving 33F party clears faster with the same food stats and first seed", (t)=>{
    const enhanced=boot(), plain=boot();
    enhanced.run("partyCase(450);");
    plain.run("partyCase(450); delete getPassive(state.party[1],'aug_haste').bonusStacks;");
    assert.deepEqual(enhanced.read("summary()"),[1.59,10,1,1]);
    assert.deepEqual(plain.read("summary()"),[1.59,10,1,0]);
    const cases=[plain.read("playActualBattle(1)"),enhanced.read("playActualBattle(1)")];
    t.diagnostic("real six-enemy 33F plain/stronger outcomes: "+JSON.stringify(cases));
    for(const [phase,,party] of cases){
      assert.equal(phase,"transition");
      assert.ok(party.every(p=>p[1]>0));
    }
    assert.ok(cases[1][1]<cases[0][1]);
  });
}
