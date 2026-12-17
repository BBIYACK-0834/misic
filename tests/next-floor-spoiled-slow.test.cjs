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
  Object.assign(ctx,{ testSettle() {
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("Missing victory timer");
    timers.delete(entry[0]);entry[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="saltflats") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed);beginBattle();
      let frames=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,x.isPrime])};
    }
    function settle(event=null) {
      const rolls=event===null?[]:[.1,event];
      Math.random=()=>rolls.shift()??.9;
      testSettle();
    }
    function dismiss() {
      Math.random=()=>.9;
      el.btnEventContinue.click();
    }
    function choose(id) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function feedAll(id) {
      for(const item of [...state.bag]) for(let i=item.qty;i>0;i--)feedMember(id,item.uid);
      if(state.bag.length)throw Error("expected actual F1/F2 food to fit the stomach budget");
    }
    function bardo(){return state.party.find(p=>p.id==="bardo");}
    function loadout(){return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness,!!p.upsetStomach,!!p.upsetStomachNextFloor]);}
    function initialRun(seed1,seed2,seed3) {
      Math.random=()=>.16;startNewRun();
      if(state.biomeId!=="sporemire")throw Error("expected real Sporemire start");
      const first=fight(seed1);
      if(first.phase!=="transition")return {skip:"F1 did not clear"};
      settle();
      const reserved=state.bag.find(p=>p.baseId==="ferment_tongue");
      if(!reserved)return {skip:"F1 did not drop the authored tongue"};
      const aging=[reserved.freshness];
      const marrow=state.bag.find(p=>p.baseId==="chitin_marrow"&&!p.isSpoiled);
      if(marrow) feedMember("bardo",marrow.uid);
      const second=fight(seed2);
      if(second.phase!=="transition")return {skip:"F2 did not clear"};
      settle();
      aging.push(reserved.freshness);
      if(!choose("serin"))return {skip:"fixed prep could not hire Serin"};
      const stock=state.bag.filter(p=>p.uid!==reserved.uid&&!p.isSpoiled);
      for(const item of stock.slice(0,2))feedMember("bardo",item.uid);
      const third=fight(seed3);
      if(third.phase!=="transition")return {skip:"F3 did not clear"};
      settle();
      aging.push(reserved.freshness);
      const spoiled=state.bag.find(p=>p.uid===reserved.uid&&p.isSpoiled);
      if(!spoiled)return {skip:"reserved natural drop did not rot"};
      return {spoiled,first,second,third,aging};
    }
    function checkArena(){
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid combat arena");
    }
    function spoiledRoll(item,roll) {
      const old=Math.random;
      Math.random=()=>roll;
      feedMember("bardo",item.uid);
      Math.random=old;
    }
    function measureCharge(){
      setSeed(90);beginBattle();
      const p=bardo();
      if(!p)return null;
      Object.assign(p,{x:700,y:240,atb:0});
      Object.assign(state.enemies[0],{x:730,y:240,atb:0});
      const trait=getBiomeTrait();
      stepCombat(1/30);checkArena();
      return {delta:p.atb,base:56/30*p.spd*(trait.allSpdMult||1),slowed:!!p.upsetStomach};
    }
    function route(seed1,seed2,seed3,seed4,seed5,where="late",roll=.9,profile="next") {
      const prior=initialRun(seed1,seed2,seed3);
      if(prior.skip)return prior;
      const initial=loadout();
      let before=null,immediate=null,frameAtFeed=null;
      if(where==="prep"){
        before=loadout();spoiledRoll(prior.spoiled,roll);immediate=loadout();
      }
      setSeed(seed4);beginBattle();
      let frames=0;
      while(state.phase==="battle"&&frames<5400){
        const alive=state.enemies.filter(e=>e.hp>0);
        if(where==="late"&&!immediate&&alive.length===1&&alive[0].hp<=32&&bardo()?.hp>40){
          before=loadout();spoiledRoll(prior.spoiled,roll);immediate=loadout();frameAtFeed=frames;
        }
        stepCombat(1/30);checkArena();frames++;
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      if(!immediate&&where!=="never")return {skip:"not a viable late feeding opportunity"};
      const after4={phase:state.phase,frames,party:loadout(),gold:state.gold};
      let next=null,after5=null,settled5=null;
      if(state.phase==="transition"){
        settle();next=loadout();
        if(profile==="charge"){settled5=measureCharge();}
        else {
          const result=fight(seed5);
          after5={...result,party:loadout()};
          if(state.phase==="transition"){settle();settled5=loadout();}
        }
      }
      return {initial,before,immediate,frameAtFeed,after4,next,after5,settled5,aging:prior.aging};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module){
  const sample = "1061774308,197155665,1013904223,1834819965,303602125";
  const before = "initialRun(1061774308,197155665,1013904223)";

  test("naturally spoiled F1 loot fed before the final F4 kill queues the full F5 penalty",()=>{
    const r=boot().read(`route(${sample})`);
    assert.deepEqual(r.aging,[2,1,0]);
    assert.deepEqual([r.frameAtFeed,r.before[0][1],r.immediate[0][1]],[355,200,146]);
    assert.deepEqual(r.immediate[0].slice(6),[4,1,false,true]);
    assert.deepEqual(r.next[0].slice(8),[true,false]);
    assert.deepEqual([r.after4.phase,r.after5.phase,r.after5.frames],["transition","transition",495]);
    assert.deepEqual(r.settled5[0].slice(8),[false,false]);
  });

  test("the actual 5F attack gauge charges at the existing 72% speed",()=>{
    const r=boot().read(`route(${sample},"late",.9,"charge")`);
    assert.equal(r.settled5.slowed,true);
    assert.equal(r.settled5.base,1.848);
    assert.ok(Math.abs(r.settled5.delta-1.33056)<1e-9);
  });

  test("preparation failure still slows that upcoming battle and expires at its victory",()=>{
    const r=boot().read(`route(${sample},"prep",.9,"charge")`);
    assert.deepEqual([r.before[0][1],r.immediate[0][1],r.after4.frames],[198,144,412]);
    assert.deepEqual(r.immediate[0].slice(8),[true,false]);
    assert.deepEqual(r.next[0].slice(8),[false,false]);
    assert.equal(r.settled5.delta,r.settled5.base);
  });

  test("an actual successful awakening still adds only its existing bonuses, with no slow",()=>{
    const r=boot().read(`route(${sample},"late",.1,"charge")`);
    assert.deepEqual([r.immediate[0][1],r.immediate[0][2]-r.before[0][2],r.immediate[0][4]-r.before[0][4]],[200,28,4]);
    assert.deepEqual(r.next[0].slice(8),[false,false]);
    assert.equal(r.settled5.delta,r.settled5.base);
  });

  test("same-floor reload keeps the pending flag in its real save without applying it until next floor",()=>{
    const a=boot();
    a.run(`const prep=${before};beginBattle();spoiledRoll(prep.spoiled,.9);`);
    const restored=boot(a.storage);
    assert.deepEqual(restored.read("[state.phase,state.stage,bardo().upsetStomach===true,bardo().upsetStomachNextFloor===true]"),["prep",4,false,true]);
    const reached=restored.read(`(()=>{
      const wave=fight(1834819965);
      if(wave.phase!=="transition")throw Error("restored floor should clear");
      settle();
      return [state.phase,state.stage,bardo().upsetStomach===true,bardo().upsetStomachNextFloor===true];
    })()`);
    assert.deepEqual(reached,["prep",5,true,false]);
  });

  test("intact food and older save snapshots without a pending flag keep normal behavior",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      const prep=${before};
      const raw=state.bag.find(it=>it.uid!==prep.spoiled.uid&&!it.isSpoiled);
      beginBattle();
      if(!raw) throw Error("expected ordinary loot");
      feedMember("bardo",raw.uid);
      return [!!bardo().upsetStomach,!!bardo().upsetStomachNextFloor];
    })()`);
    assert.deepEqual(r,[false,false]);
    const restored=boot(g.storage);
    assert.equal(restored.run("bardo().upsetStomachNextFloor === undefined"),true);
  });

  test("a pending failure survives the 10F wave boundary, then begins after boss healing",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      const prep=${before};
      camp(10,"sporemire");beginBattle();
      spoiledRoll(prep.spoiled,.9);
      state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
      const second=[state.subWave,state.phase,!!bardo().upsetStomach,!!bardo().upsetStomachNextFloor];
      state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
      state.biomeTransitionDone.add(11);
      settle();
      return [second,[state.stage,state.phase,bardo().hp===bardo().maxHp,!!bardo().upsetStomach,!!bardo().upsetStomachNextFloor]];
    })()`);
    assert.deepEqual(r,[[2,"battle",false,true],[11,"prep",true,true,false]]);
  });
}
