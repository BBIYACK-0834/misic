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
    function build(stop,plan="moderate",form="team"){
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
        if(form==="team"&&f>=11&&(plan!=="moderate"||f%3!==1)){
          const parts=BIOMES[zone].monsters.map(m=>INGREDIENTS[m.dropTable.common]);
          const high=parts.slice().sort((a,b)=>b.atk-a.atk)[0];
          const fast=parts.slice().sort((a,b)=>b.spdDelta-a.spdDelta)[0];
          feedMember("kain",ingredient(f%3===0?fast.id:high.id));
          feedMember("serin",ingredient(high.id));
        }
        if(plan==="moderate" && f%2===0) continue;
        const parts=BIOMES[zone].monsters.map(m=> INGREDIENTS[m.dropTable.common]);
        const p=parts.sort((a,b)=>(b.def+(b.cat==="rich"?4:0))-(a.def+(a.cat==="rich"?4:0)))[0];
        if(p.def>0)feedMember("arin",ingredient(p.id));
      }
      return {team:state.party,zone:state.biomeId,inheritanceSpent:20,hireSpent:form==="team"?70:0};
    }
    function testArena(){
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("non-finite combat geometry");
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
    function cookIfPossible() {
      const p=state.party.find(p=>p.id==="arin"&&p.hp>0);
      if(!p||p.fullness>0) return null;
      const ns=state.bag.filter(i=>!i.isDish&&!i.isSpoiled&&i.def<=0);
      let best=null;
      for(const a of ns)for(const b of ns){
        if(a.cat!==b.cat||(a.uid===b.uid&&a.qty<2))continue;
        const price=getSellPrice(a)+getSellPrice(b);
        if(!best||price<best.price)best={a,b,price};
      }
      if(!best)return null;
      const d0=p.def, hp0=p.hp;
      addToPot(best.a.uid); addToPot(best.b.uid);
      el.btnCookNow.click();
      const dish=state.bag.find(i=>i.uid===state.selectedBagUid);
      if(dish?.baseDishName!=="야전 미식 전골")throw Error("expected actual same-tag stew");
      feedMember("arin",dish.uid);
      return {ids:[best.a.baseId,best.b.baseId],baseSale:best.price,price:getSellPrice(dish),def:p.def-d0,hp:p.hp-hp0};
    }
    function siege(json,start,zone,seed,policy="cook") {
      mountTeam(json,start,zone,"classic",1);
      state.bag=[];state.gold=0;state.selectedBagUid=null;
      const rounds=[];
      for(let f=start;f<start+10;f++){
        const a=state.party.find(p=>p.id==="arin"&&p.hp>0);
        const prep=a?[a.hp,a.maxHp,a.def]:null;
        const plate=policy==="cook"?cookIfPossible():null;
        const r=playFloor((seed+Math.imul(f,1664525))>>>0);
        rounds.push({f,prep,plate, ...r});
        if(r.phase!=="transition"||f===start+9)break;
        Math.random=()=>.9;testSettle();
        if(state.phase!=="prep")throw Error("unexpected phase at same-reference prep");
        const stale=state.bag.filter(i=>!i.isDish&&!i.isSpoiled&&!isFermentPeak(i)&&i.freshness===1);
        for(const it of stale)for(let n=it.qty;n>0;n--)sellItem(it.uid);
      }
      return {stage:state.stage,phase:state.phase,rounds};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if (require.main === module) {
  const test=require("node:test");
  const assert=require("node:assert/strict");

  function cook(zone, inputs) {
    const g=boot();
    return g.read(`(()=>{
      camp(1,${JSON.stringify(zone)});
      for(const id of ${JSON.stringify(inputs)})addToPot(ingredient(id));
      const raw=state.potUids.map(uid=>state.bag.find(i=>i.uid===uid));
      const base=getRecipeResult(...raw);
      const priced=raw.map(getSellPrice);
      el.btnCookNow.click();
      const item=state.bag.find(i=>i.uid===state.selectedBagUid);
      const before=state.party[0].def;
      feedMember("bardo",item.uid);
      return {name:item.baseDishName, def:item.def, baseDef:base.def, heal:item.healPct,
        hp:item.hp, price:getSellPrice(item), fullness:state.party[0].fullness, gain:state.party[0].def-before,
        remaining:state.cooksLeftThisStage, rawRemaining:state.bag.some(i=>!i.isDish), priced};
    })()`);
  }

  test("two negative-DEF local foods use the new floor in a dry native biome",()=>{
    const plate=cook("sandsea",["dune_fin","dune_fin"]);
    assert.equal(plate.name,"야전 미식 전골");
    assert.deepEqual([plate.baseDef,plate.def,plate.gain],[3,4,4]);
    assert.deepEqual([plate.heal,plate.hp,plate.price],[.31,15,43]);
    assert.deepEqual([plate.fullness,plate.remaining,plate.rawRemaining],[2,0,false]);
  });

  test("two nonpositive inputs do not get bonus armor in a region with an authored DEF drop",()=>{
    const plate=cook("saltflats",["smoked_eel","smoked_eel"]);
    assert.equal(plate.name,"야전 미식 전골");
    assert.equal(plate.baseDef,1);
    assert.equal(plate.gain,1);
  });

  test("a carried-in positive DEF ingredient pair and a named recipe still use their normal values",()=>{
    const rich=cook("sandsea",["chitin_marrow","chitin_marrow"]);
    const named=cook("sandsea",["dune_fin","oasis_nectar"]);
    assert.deepEqual([rich.baseDef,rich.def],[14,18]);
    assert.equal(named.def,0);
    assert.equal(named.name,"발광 심해 스튜");
  });

  test("actual harvested lagoon drops can sustain the ten-floor paired replay build",()=>{
    const team=boot().read('build(30,"moderate","team")').team;
    const g=boot();
    const r=g.read(`siege(${JSON.stringify(JSON.stringify(team))},31,"biolagoon",1013904226)`);
    assert.deepEqual([r.stage,r.phase,r.rounds.length],[40,"transition",10]);
    assert.equal(r.rounds[0].plate,null);
    const first=r.rounds.find(f=>f.plate).plate;
    assert.deepEqual(first.ids,["ink_sac","ink_sac"]);
    assert.equal(first.def,6);
    assert.equal(first.price,71);
  });
}
