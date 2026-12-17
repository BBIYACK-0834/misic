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
    function ingredient(id,prime=false){
      addIngredientToBag(id,prime);
      const p=state.bag.find(it=>it.baseId===id&&!it.isSpoiled&&!!it.isPrime===prime);
      if(!p)throw Error("missing actual ingredient "+id);
      return p.uid;
    }
    function cookCold(){
      const ids=state.biomeId==="crimsonfalls"?["upstream_belly","river_roe"]:["salt_scallop","smoked_eel"];
      for(const id of ids)addToPot(ingredient(id));
      el.btnCookNow.click();
      const dish=state.bag.find(p=>p.uid===state.selectedBagUid);
      if(dish?.baseDishName!=="결정 젤리 냉채")throw Error("actual frostguard recipe failed");
      return dish.uid;
    }
    function build(stop=199,plan="late",form="solo"){
      Math.random=()=>.9;
      camp(1,"saltflats");
      state.gold=20;
      feedMember("bardo",ingredient("salt_scallop"));feedMember("bardo",ingredient("salt_scallop"));
      camp(2,"saltflats");feedMember("bardo",ingredient("salt_scallop"));
      state.shopCandidates=["arin"];switchTab("shop");
      el.shopCards.children[0].querySelector(".shop-inherit-btn").click();el.inheritList.children[0].click();
      if(state.party[0].id!=="arin"||state.gold!==0)throw Error("actual 20G inheritance failed");
      const route=[
        "saltflats","magmariver","ambercanyon","bamboogale","sandsea","redwoodcanopy","biolagoon",
        "caldera","abyssreef","geysermarsh","monsoonarch","crimsonfalls","aurorasea","sapforest",
        "sporemire","obsidianpeak","prismcavern","sulfurbadlands","meteorcrater","saltflats"
      ];
      const cold=new Set([4,5,6,7]);
      if(plan==="late") [191,192,193,194].forEach(x=>cold.add(x));
      if(plan==="split") [112,113,114,115].forEach(x=>cold.add(x));
      for(let f=3;f<=stop;f++){
        const zone=route[Math.floor((f-1)/10)%19];
        camp(f,zone);
        if(form==="team"&&f===11){
          state.gold=70;
          state.shopCandidates=["kain","serin"];
          switchTab("shop");
          el.shopCards.children[0].querySelector(".shop-buy-btn").click();
          el.shopCards.children[0].querySelector(".shop-buy-btn").click();
          if(state.party.length!==3||state.gold!==0)throw Error("expected normal paid hires");
        }
        if(form==="team"&&f>=11){
          const parts=BIOMES[zone].monsters.map(m=>INGREDIENTS[m.dropTable.common]);
          const high=parts.slice().sort((a,b)=>b.atk-a.atk)[0];
          const fast=parts.slice().sort((a,b)=>b.spdDelta-a.spdDelta)[0];
          feedMember("kain",ingredient(f%3===0?fast.id:high.id));
          feedMember("serin",ingredient(high.id));
        }
        if(cold.has(f)){
          feedMember("arin",cookCold());
          continue;
        }
        const parts=BIOMES[zone].monsters.map(m=> INGREDIENTS[m.dropTable.common]);
        const p=parts.sort((a,b)=>(b.def+(b.cat==="rich"?4:0))-(a.def+(a.cat==="rich"?4:0)))[0];
        if(p.def>0)feedMember("arin",ingredient(p.id));
      }
      return {team:state.party,zone:state.biomeId,inheritanceSpent:20,hireSpent:form==="team"?70:0};
    }
    function testArena(){
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("non-finite combat geometry");
    }
    function pack(floor,mode="endless",wave=1,zone="saltflats",seed=2654435761) {
      setSeed(seed);state.mode=mode;state.biomeId=zone;
      return spawnEnemiesForSubWave(floor,wave,wave>1).map(e=>[e.id,e.name,e.hp,e.atk,e.def,e.spd,e.x,e.y,e.dropTable]);
    }
    function mountTeam(json,floor,zone,mode="endless",life=1) {
      Math.random=()=>.9;
      state.mode=mode;state.party=JSON.parse(json);state.gold=60;
      state.groundDrops=[];
      for(const p of state.party)p.hp=Math.max(1,Math.round(p.maxHp*life));
      camp(floor,zone);
    }
    function playFloor(seed) {
      setSeed(seed^0x987abbcc);
      state.enemies=spawnEnemiesForSubWave(state.stage,1,false);
      const startPack=state.enemies.map(e=>[e.id,e.hp,e.atk]);
      setSeed(seed);beginBattle();
      let frames=0, wave2Hp=null, firstround=false;
      while(state.phase==="battle"&&frames<4800){
        if(state.subWave===2&&!firstround){firstround=true;wave2Hp=state.party.map(p=>p.hp);}
        stepCombat(1/30);testArena();frames++;
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,wave:state.subWave,wave2Hp,startPack,
        party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,getPassiveStacks(p,"aug_frostguard")]),
        foeHp:state.enemies.filter(e=>e.hp>0).map(e=>e.hp),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function oneBattle(json,floor,zone,seed,mode="endless",life=1) {
      mountTeam(json,floor,zone,mode,life);
      return playFloor(seed);
    }
    function consecutive(json,start,zone,seed,life=1) {
      mountTeam(json,start,zone,"endless",life);
      const stop=Math.ceil(start/10)*10,report=[];
      for(let f=start;f<=stop;f++){
        if(state.stage!==f||state.phase!=="prep")throw Error("expected actual next camp");
        const round=playFloor((seed+Math.imul(f,1664525))>>>0);
        report.push({...round,floor:f});
        if(round.phase!=="transition"||f===stop)break;
        Math.random=()=>.9;
        testSettle();
      }
      return report;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module) {
  const prepare=(f,form)=>JSON.stringify(JSON.stringify(boot().read(`build(${f-1},"late","${form}")`).team));
  test("F199 never changes, and Classic remains on the original curve even in an unreachable above-200 fixture",()=>{
    const g=boot();
    const r=g.read(`[pack(199,"classic"),pack(199,"endless"),pack(259,"classic",1,"biolagoon")]`);
    assert.deepEqual(r[0],r[1]);
    assert.deepEqual(r[0][0].slice(2,4),[16990,2832]);
    assert.deepEqual(r[2][0].slice(2,4),[51094,12462]);
  });

  test("Endless ordinary packs keep exponential growth and only HP and ATK arrays soften",()=>{
    const g=boot();
    const [a,b,c]=g.read(`[pack(258,"endless",1,"biolagoon"),pack(259,"endless",1,"biolagoon"),pack(259,"classic",1,"biolagoon")]`);
    assert.equal(a.length,6);
    assert.equal(b.length,6);
    assert.deepEqual(b[0].slice(2,4),[39775,9701]);
    assert.ok(Math.abs(b[0][2]/a[0][2]-1.012)<.00005);
    assert.deepEqual(b.map(x=>[...x.slice(0,2),...x.slice(4)]),c.map(x=>[...x.slice(0,2),...x.slice(4)]));
  });

  test("200F and later boss floors keep both opening packs and reinforced guards untouched",()=>{
    const g=boot();
    for(const f of [200,210,250,300]) for(const w of [1,2]){
      const r=g.read(`[pack(${f},"endless",${w},"redwoodcanopy"),pack(${f},"classic",${w},"redwoodcanopy")]`);
      assert.deepEqual(r[0],r[1]);
    }
  });

  test("the real first pack and second wave of the 250F boss sustain the same staged clear",()=>{
    const r=boot().read(`oneBattle(${prepare(250,"team")},250,"redwoodcanopy",2654435761)`);
    assert.deepEqual([r.phase,r.frames,r.wave],["transition",271,2]);
    assert.deepEqual(r.startPack[0],["e-250-1-0",57320,7571]);
    assert.deepEqual(r.party.map(p=>p[1]),[19556,16174,21525]);
  });

  test("staged solo Arin can clear the 229F pack that was lethal under stock attack growth",()=>{
    const r=boot().read(`oneBattle(${prepare(229,"solo")},229,"bamboogale",2654435761)`);
    assert.deepEqual(r.startPack[0],["e-229-1-0",25775,5765]);
    assert.deepEqual([r.phase,r.frames,r.party[0][1],r.party[0][2]],["transition",102,1484,22173]);
  });

  test("a staged three-hunter party clears a regular 259F pack with ordinary loot and no extra wave",()=>{
    const r=boot().read(`oneBattle(${prepare(259,"team")},259,"biolagoon",2654435761)`);
    assert.deepEqual(r.startPack[0],["e-259-1-0",39775,9701]);
    assert.deepEqual([r.phase,r.wave,r.foeHp.length,r.drops.length],["transition",1,0,4]);
    assert.deepEqual(r.party.map(p=>p[1]),[5832,16410,21995]);
  });
}
