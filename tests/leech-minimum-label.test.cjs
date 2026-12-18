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
  Object.assign(ctx,{testSettle() {
    const item=[...timers].find(([,t])=>t.delay===750);
    if(!item) throw Error("No victory timer");
    timers.delete(item[0]);item[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="caldera") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      Math.random=()=>.9; enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed); beginBattle();
      let steps=0;
      while(state.phase==="battle"&&steps++<5400) {
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,steps,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function choose(id) {
      switchTab("shop");
      const j=state.shopCandidates.indexOf(id);
      if(j<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[j].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function startInBiome(id) {
      const i=Object.keys(BIOMES).indexOf(id);
      if(i<0)throw Error("unknown biome "+id);
      const candidates=Object.keys(BIOMES).length;
      let n=0;
      Math.random=()=>n++===0?(i+.25)/candidates:.9;
      startNewRun();
      if(state.phase==="biomeChoice")el.biomeChoiceCards.children[0].click();
      if(state.biomeId!==id||state.phase!=="prep")throw Error("wrong biome");
    }
  `);
  return { run };
}


const json=(g,x)=>JSON.parse(g.run("JSON.stringify("+x+")"));
function install(g) {
  g.run(`
    const expectedFoods={
      sporemire:["chitin_marrow","ferment_tongue"],
      sapforest:["amber_sap","nectar_fig"],
      aurorasea:["aurora_blubber","starlight_gel"],
      abyssreef:["chitin_marrow","glow_liver"]
    };
    const observed=[];
    const actualPartyAct=partyAct;
    partyAct=function(p){
      const b=state.battleStats[p.id], hp=p.hp, damage=b?.dmg??0, max=p.maxHp;
      const stacks=getPassiveStacks(p,"aug_ferment");
      actualPartyAct(p);
      const dealt=(b?.dmg??0)-damage;
      if(dealt>0 && stacks)observed.push({id:p.id,hp,max,damage:dealt,heal:p.hp-hp,stacks});
    };
    function feedRaw(p,id,level,prime=false) {
      const restore=state.stage;
      state.stage=level;addIngredientToBag(id,prime);state.stage=restore;
      const x=state.bag.find(i=>i.baseId===id&&!i.isSpoiled&&!!i.isPrime===prime);
      if(!x)throw Error("Missing real raw item: "+id);
      feedMember(p.id,x.uid);
    }
    function cookNative(p,biome,sourceFloor,mode="stocked"){
      const pair=expectedFoods[biome]||expectedFoods.sporemire;
      if(mode==="stocked"){
        const stage=state.stage, cooks=state.cooksLeftThisStage;
        state.stage=sourceFloor;state.cooksLeftThisStage=1;
        for(const id of pair)addIngredientToBag(id);
        state.stage=stage;
      }
      if(state.cooksLeftThisStage<1||p.fullness>0)return false;
      const x=state.bag.find(x=>x.baseId===pair[0]&&!x.isSpoiled);
      const y=state.bag.find(x=>x.baseId===pair[1]&&!x.isSpoiled);
      if(!(x&&y))return false;
      addToPot(x.uid);addToPot(y.uid);el.btnCookNow.click();
      const dish=state.bag.find(i=>i.uid===state.selectedBagUid&&i.augment?.id==="aug_ferment");
      if(!dish)throw Error("Poached meal missing");
      feedMember(p.id,dish.uid);
      return true;
    }
    function partySnap(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,getPassiveStacks(p,"aug_ferment")]);
    }
    function clearWithLoot(seed) {
      observed.length=0;
      const b=fight(seed);
      b.hits=[...observed];
      if(b.phase==="transition"){
        state.visitedEvents.add(state.stage+1);state.biomeTransitionDone.add(state.stage+1);
        setSeed((seed ^ 0xce99c913)>>>0);testSettle();
      }
      b.after=partySnap();
      return b;
    }
    function stageHire(profile,floor,biome,foodCount,preparation,stackCount,health){
      startInBiome(biome);
      state.gold=100; // fund controlled roster with actual purchase costs
      state.shopCandidates=["arin","kain","serin"];
      if(!choose(profile.startsWith("kain")?"kain":"arin"))throw Error("Missing hunter");
      if(profile.endsWith("duo")&&!choose("serin"))throw Error("Missing support");
      if(profile.endsWith("solo")){
        // Real paid recruit, then a staged solo survivor roster (not a claim about organic progress).
        state.party=state.party.filter(u=>u.id!=="bardo");
        const p=state.party[0];p.gridCol=1;p.gridRow=1;
      }
      const p=state.party.find(x=>x.id==="arin"||x.id==="kain");
      for(let i=0;i<foodCount;i++){
        const n=floor-stackCount-Math.ceil((foodCount-i)/2);
        camp(Math.max(1,n),biome);
        feedRaw(p,preparation==="strong"?"quartz_plate":"salt_scallop",Math.max(1,n));
      }
      for(let i=0;i<stackCount;i++){
        const n=floor-stackCount+i;
        camp(Math.max(1,n),biome);
        if(!cookNative(p,biome,Math.max(1,n)))throw Error("Unable to feed actual recipe");
      }
      camp(floor,biome);
      for(const h of state.party)h.hp=Math.max(1,Math.round(h.maxHp*health));
      return partySnap();
    }
  `);return g;
}
const staged=(boot,os,seed)=>{
  const g=install(boot());
  const args=[os.profile,os.floor,os.biome,os.foodCount,os.preparation,os.stackCount,os.health];
  const before=json(g,"stageHire("+args.map(x=>JSON.stringify(x)).join(",")+")");
  const battle=json(g,"clearWithLoot("+seed+")");
  return {before,battle};
};
const nat=(boot,biome,seed,limit=8)=>{
  const g=install(boot());const out=[];
  g.run("startInBiome("+JSON.stringify(biome)+")");
  for(let floor=1;floor<=limit;floor++){
    if(g.run("state.phase")!=="prep")break;
    if(floor>1)g.run(`
      if(!state.party.some(p=>p.id==="arin")&&state.shopCandidates.includes("arin")&&state.gold>=25)choose("arin");
      var a=state.party.find(p=>p.id==="arin");
      if(a&&!cookNative(a,state.biomeId,state.stage,"earned")){
        const pair=expectedFoods[state.biomeId];
        const reserve=state.bag.find(x=>!x.isSpoiled&&x.baseId===pair?.[0]);
        if(reserve?.qty>=2)feedMember("arin",reserve.uid);
      }
    `);
    const before=json(g,"partySnap()"), battle=json(g,"clearWithLoot("+((seed+Math.imul(floor,0x1133df77))>>>0)+")");
    out.push({before,battle});
    if(battle.phase!=="transition")break;
  }
  return out;
};
if(require.main===module){
  const small={profile:"arin-solo",floor:11,biome:"prismcavern",foodCount:4,preparation:"strong",stackCount:1,health:.45};
  const high={...small,profile:"kain-solo",foodCount:2};
  test("Arin keeps the stated minimum 2 HP for a genuine low-damage hit",()=>{
    const result=staged(boot,small,12);
    const low=result.battle.hits.filter(x=>x.damage>=7&&x.damage<=18&&x.max-x.hp>=2);
    assert.ok(low.length>0);
    for(const x of low){assert.equal(x.stacks,1);assert.equal(x.heal,2);}
  });
  test("typical 19+ damage, max HP caps and no-food controls remain as authored",()=>{
    const result=staged(boot,high,2);
    const highHits=result.battle.hits.filter(x=>x.damage>=19);
    assert.ok(highHits.length>0);
    for(const x of highHits)assert.equal(x.heal,Math.min(x.max-x.hp,Math.round(.08*x.damage)));
    assert.equal(staged(boot,{...small,stackCount:0},12).battle.hits.length,0);
  });
  test("stacking remains capped at 45%; first cooked heal and stat source are unchanged",()=>{
    const result=staged(boot,{...small,floor:21,stackCount:6,health:.2},17);
    assert.equal(result.before[0].at(-1),6);
    const hits=result.battle.hits.filter(x=>x.stacks===6);
    assert.ok(hits.length>0);
    for(const x of hits)assert.equal(x.heal,Math.min(x.max-x.hp,Math.max(2,Math.round(.45*x.damage))));
  });
  test("known recipe and party chip show 8% with the floor, without revealing the blind recipe",()=>{
    const storage=new Map(),g=install(boot(storage));
    g.run("camp(3,'sporemire'); addIngredientToBag('chitin_marrow'); addIngredientToBag('ferment_tongue');");
    g.run("for(const x of state.bag)addToPot(x.uid);");
    assert.match(g.run("el.potResultBox.innerHTML"),/미지의 요리/);
    assert.doesNotMatch(g.run("el.potResultBox.innerHTML"),/최소 2 HP/);
    g.run("el.btnCookNow.click();");
    assert.match(g.run("state.bag[0].desc"),/피해의 8% 흡혈 \(중첩 · 타격당 최소 2 HP · 최대 HP 한도\)/);
    g.run("feedMember('bardo',state.bag[0].uid);");
    const passiveBefore=g.run("state.party[0].passives[0].label");
    assert.match(passiveBefore,/8%×중첩 · 기본 최소 2 HP\/타/);
    g.run("state.party[0].passives[0].label='기존 저장 라벨'; saveRunState();");
    const reloaded=boot(storage);
    assert.match(reloaded.run("el.partyGrid.children[0].innerHTML"),/8%×중첩 · 기본 최소 2 HP\/타/);
    assert.doesNotMatch(reloaded.run("el.partyGrid.children[0].innerHTML"),/기존 저장 라벨/);
    assert.equal(reloaded.run("state.party[0].passives[0].label"),"기존 저장 라벨");
    g.run("camp(4,'sporemire'); addIngredientToBag('chitin_marrow'); addIngredientToBag('ferment_tongue');");
    g.run("for(const x of state.bag)addToPot(x.uid);");
    assert.match(g.run("el.potResultBox.innerHTML"),/타격당 최소 2 HP · 최대 HP 한도/);
  });

}
module.exports={boot,install,staged,nat};
