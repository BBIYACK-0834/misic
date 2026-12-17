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
    function stateOf(id) {return state.party.find(p=>p.id===id);}
    function pickupLocal(id) {
      const m=BIOMES[state.biomeId].monsters.find(e=>e.dropTable.common===id);
      if(!m)throw Error("not an authored local ingredient: "+id);
      spawnGroundDrop(m.dropTable.common,810,240);
      collectDrop(state.groundDrops.at(-1));
      return state.bag.find(x=>x.baseId===id&&!x.isSpoiled&&x.freshness===INGREDIENTS[id].shelfLife);
    }
    function makeStew() {
      for(const id of ["chitin_marrow","ferment_tongue"])addToPot(pickupLocal(id).uid);
      el.btnCookNow.click();
      const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(dish?.baseDishName!=="삭힌 발효 찜"||dish.qualityLabel!=="★★★")throw Error("expected crafted ★★★ stew");
      return dish;
    }
    function prepare(healStacks=3,immune=true,combatRegion="sporemire",train=3,budget=70,tankHp=null,combatFloor=8) {
      Math.random=()=>.9;
      const firstFloor=combatFloor>=21 ? 11 : 1;
      camp(firstFloor,"sporemire");
      state.gold=budget;
      state.shopCandidates=["serin","kain"];choose("serin");
      if(budget>=70)choose("kain");
      const b=stateOf("bardo"),s=stateOf("serin"),k=stateOf("kain");
      const early=pickupLocal("ferment_tongue");
      for(let i=1;i<=4;i++){
        const floor=firstFloor+i;
        decayIngredientFreshness();camp(floor,"sporemire");
        if(i<=train) {
          feedMember("bardo",pickupLocal(floor%2?"ferment_tongue":"chitin_marrow").uid);
          if(k)feedMember("kain",pickupLocal("ferment_tongue").uid);
        }
      }
      if(!early.isSpoiled)throw Error("real ingredient should have decayed");
      if(immune){
        Math.random=()=>.1;feedMember("serin",early.uid);
        if(!hasPassive(s,"antibody"))throw Error("failed actual antibody roll");
      }
      Math.random=()=>.9;
      for(let i=0;i<healStacks;i++){
        camp(firstFloor+5+i,"sporemire");
        feedMember("serin",makeStew().uid);
        if(i<train-4){
          feedMember("bardo",pickupLocal(i%2?"ferment_tongue":"chitin_marrow").uid);
          if(k)feedMember("kain",pickupLocal("ferment_tongue").uid);
        }
      }
      if(state.stage!==combatFloor||state.biomeId!==combatRegion)camp(combatFloor,combatRegion);
      Object.assign(b,{gridCol:1,gridRow:1,hp:tankHp??b.maxHp});
      Object.assign(s,{gridCol:0,gridRow:1,hp:s.maxHp});
      if(k)Object.assign(k,{gridCol:0,gridRow:2,hp:k.maxHp});
      state.groundDrops=[];
      return {b,s,k};
    }
    function measure(stacks=3,immune=true,terrain="sporemire",hp=40,onlyAttack=false,healed="bardo",train=3) {
      const {b,s}=prepare(stacks,immune,terrain,train,70);
      const patient=stateOf(healed);
      beginBattle();
      if(onlyAttack)state.party.forEach(p=>p.hp=p.maxHp);
      else patient.hp=hp;
      state.party.forEach(p=>Object.assign(p,{atb:0}));
      Object.assign(b,{x:400,y:240});
      Object.assign(s,{x:125,y:240,atb:99});
      state.enemies.forEach((e,i)=>Object.assign(e,{x:onlyAttack?400+10*i:850-i*30,y:240,atb:0}));
      const before=patient.hp;
      Math.random=()=>.5;stepCombat(1/30);checkArena();
      return {atk:s.atk,recovery:patient.hp-before,stats:state.battleStats.serin,damage:s.hitCount,
        full:patient.maxHp,quote:state.floatTexts.findLast(f=>/^[+][0-9]+$/.test(f.text))?.text??null};
    }
    function checkArena() {
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
    }
    function briefing(){return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,getPassiveStacks(p,"aug_ferment"),hasPassive(p,"antibody")]);}
    function combat(seed,maxFrames=4200) {
      setSeed(seed);beginBattle();
      let frames=0;
      while(state.phase==="battle"&&frames<maxFrames){
        stepCombat(1/30);frames++;checkArena();
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,party:briefing(),stats:state.battleStats,drop:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function profile(seed,terrain,stacks,immune,train,budget,tankHp,floor,more=false) {
      setSeed(seed ^ 0x3cacff01);
      prepare(stacks,immune,terrain,train,budget,tankHp,floor);
      setSeed(seed ^ 0x716523be);
      state.enemies=spawnEnemiesForSubWave(state.stage,1,false);
      const start=briefing();
      const first=combat(seed);
      let second=null;
      if(more&&first.phase==="transition"){
        state.visitedEvents.add(state.stage+1);
        settle();
        second=combat((seed+0x8b2051e3)>>>0);
      }
      return {start,first,second};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module){
  test("actual antibody and three separate ★★★ stews affect one distant support cast, not base attack",()=>{
    const r=boot().read("measure()");
    assert.deepEqual([r.atk,r.recovery,r.stats,r.damage,r.quote],[29,65,{dmg:0,heal:65},0,"+65"]);
  });

  test("neither stew alone nor an antibody alone changes Serin's old skill",()=>{
    const stew=boot().read("measure(3,false)");
    const immune=boot().read("measure(0,true)");
    assert.deepEqual([stew.atk,stew.recovery,immune.atk,immune.recovery],[29,49,17,29]);
  });

  test("one prepared stew uses its own 10 percent bonus and the existing attack rounding",()=>{
    const r=boot().read("measure(1,true)");
    assert.deepEqual([r.atk,r.recovery,r.damage],[21,39,0]);
  });

  test("Sapforest's healing multiplier still applies, but Sulfur's separate attack bonus does not",()=>{
    const sap=boot().read('measure(3,true,"sapforest")');
    const sulfur=boot().read('measure(3,true,"sulfurbadlands")');
    assert.deepEqual([sap.recovery,sulfur.recovery],[81,65]);
  });

  test("actual healing still cannot overflow an injured untrained hunter's maximum HP",()=>{
    const r=boot().read('measure(3,true,"sporemire",60,false,"kain",0)');
    assert.deepEqual([r.full,r.recovery],[110,50]);
  });

  test("when no one needs the healing skill, offensive stew damage and lifesteal remain unchanged",()=>{
    const r=boot().read('measure(3,true,"sporemire",40,true)');
    assert.deepEqual([r.atk,r.recovery,r.stats,r.damage],[29,0,{dmg:35,heal:8},1]);
  });

  test("a prepared full-health Bamboo 21F run can actually settle and clear 22F with the same surviving lineup",()=>{
    const r=boot().read('profile(2654435761,"bamboogale",3,true,7,70,null,21,true)');
    assert.deepEqual(r.start.map(x=>[x[0],x[1],x[3]]),[["bardo",425,51],["serin",281,29],["kain",348,93]]);
    assert.deepEqual([r.first.phase,r.first.party[0][1],r.second.phase,r.second.frames],["transition",298,"transition",580]);
    assert.deepEqual(r.second.party.map(x=>[x[0],x[1]]),[["bardo",202],["serin",281],["kain",348]]);
  });
}
