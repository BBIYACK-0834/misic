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
    function prepareTen(mode="classic", scout=true) {
      state.mode=mode;
      startInBiome("saltflats");
      state.gold=100; // controlled, affordable roster at the late camps of this zone
      const first=scout?"marco":"kain";
      state.shopCandidates=[first,"serin","bram"];
      if(!choose(first)||!choose("serin"))throw Error("could not pay for camp roster");
      camp(9,"saltflats");
      // Two known Saltflats foods via the real feed action at a pre-boss camp.
      for(const p of state.party){
        for(const id of ["salt_scallop","smoked_eel"]){
          addIngredientToBag(id);
          feedMember(p.id,state.bag.find(x=>x.baseId===id).uid);
        }
      }
      camp(10,"saltflats");
      for(const p of state.party)p.hp=Math.round(p.maxHp*.85);
      saveRunState();
    }
    function offers() {
      return el.biomeChoiceCards.children.map(card =>
        Object.values(BIOMES).find(b=>card.innerHTML.includes(b.name)).id);
    }
    function progress() {
      return { stage:state.stage, phase:state.phase, biome:state.biomeId, gold:state.gold,
        hp:state.party.map(p=>[p.id,p.hp,p.maxHp]), bag:state.bag.map(i=>[i.baseId,i.freshness,i.qty,i.isPrime]),
        fallen:state.fallenCount, options:offers(), history:[...state.recentBiomes] };
    }
  `);
  return { run, state:()=>JSON.parse(run("JSON.stringify(progress())")), storage };
}

const json=(g,expression)=>JSON.parse(g.run("JSON.stringify("+expression+")"));
const specimen=(g)=>json(g,"state.bag.find(x=>x.uid===state.selectedBagUid) ?? null");
const status=(g)=>json(g,"({gold:state.gold,cooks:state.cooksLeftThisStage,bag:state.bag,pot:state.potUids,seen:[...state.discoveredDishes],unit:state.party.map(p=>[p.id,p.hp,p.maxHp]),phase:state.phase,stage:state.stage,uid:state.uidCounter})");
const quote=(g)=>g.run("el.potResultBox.innerHTML").match(/재료 2개 (\d+)G · 조리 후 1개 (\d+)G/)?.slice(1).map(Number);
const pick=(g,id,prime)=>g.run(`{
  switchTab("cook");
  const raw=state.bag.filter(x=>!x.isDish&&!x.isSpoiled);
  const i=raw.findIndex(x=>x.baseId===${JSON.stringify(id)}${prime===undefined?"": " && x.isPrime==="+prime});
  if(i<0)throw Error("raw missing: "+${JSON.stringify(id)});
  el.cookIngGrid.children[i].click();
}`);
const cook=(g)=>g.run('el.btnCookNow.click()');
const sell=(g,uid)=>g.run(`{
  switchTab("bag");
  const i=state.bag.findIndex(x=>x.uid===${uid});
  if(i<0)throw Error("sale missing");
  el.invGrid.children[i].click();
  document.getElementById("btn-sell-sel").click();
}`);
const inputUids=(g)=>json(g,"state.potUids");
const camp=(g,floor,biome)=>g.run(`camp(${floor},${JSON.stringify(biome)})`);
const add=(g,id,prime=false)=>g.run(`addIngredientToBag(${JSON.stringify(id)},${prime})`);
const clear=(g,seed)=>{const b=json(g,`fight(${seed})`);if(b.phase==="transition")g.run("Math.random=()=>.9; testSettle()");return b};
const choose=(g,id)=>g.run(`choose(${JSON.stringify(id)})`);
const setGold=(g,n)=>g.run(`state.gold=${n}; updateHud(); renderDeck()`);

function unlock(g,pair,biome="saltflats",keep=false,stage=1){
  camp(g,stage,biome);
  for(const id of pair)add(g,id);
  for(const id of pair)pick(g,id);
  cook(g);
  const meal=specimen(g);
  assert.ok(meal?.isDish,"discovery must be obtained by real recipe click");
  if(!keep)sell(g,meal.uid);
  return meal;
}
function prepared(g,fixture){
  const {floor,biome,pair,primes=[],age=0,priorMeal=false,oldFloor=1,gold=15}=fixture;
  const discovered=unlock(g,pair,biome,priorMeal,oldFloor);
  camp(g,floor,biome);
  for(let i=0;i<pair.length;i++)add(g,pair[i],!!primes[i]);
  if(age)g.run(`for(let i=0;i<${age};i++)decayIngredientFreshness()`);
  for(let i=0;i<pair.length;i++)pick(g,pair[i],!!primes[i]);
  setGold(g,gold);
  return { g, prior:discovered, quote:quote(g), menu:g.run("el.potResultBox.innerHTML") };
}
function complete(g,route,hire=null,seed=0){
  const before=g.run("state.gold");
  if(route==="raw"){
    for(const uid of inputUids(g))sell(g,uid);
  }else{
    cook(g);
    const meal=specimen(g);
    assert.ok(meal?.isDish,"could not cook quote");
    sell(g,meal.uid);
  }
  const cash=g.run("state.gold");
  const hired=hire?!!choose(g,hire):null;
  const battle=seed?clear(g,seed):null;
  return {proceeds:cash-before,cash,hired,battle,s:status(g)};
}

const cheap={floor:3,biome:"saltflats",pair:["salt_scallop","smoked_eel"],gold:5};
const premium={floor:31,biome:"abyssreef",pair:["glow_liver","pearl_claw"],primes:[true,false],age:2,gold:10};
const stacked={floor:31,biome:"abyssreef",pair:["smoked_eel","ember_husk"],priorMeal:true,gold:15};
const duplicate={floor:21,biome:"caldera",pair:["onsen_yolk","onsen_yolk"],gold:15};

function fifthHunter(g,floor=11) {
  const fixture=prepared(g,{...premium,floor});
  setGold(g,140); // controlled staging: buy all three offered hunters at the real 25/45/70G prices
  for(const id of ["mina","serin","kain"]) assert.ok(choose(g,id));
  g.run("rollShopCandidates()");
  assert.equal(g.run("getNextRecruitCost()"),100);
  assert.equal(g.run("state.gold"),0);
  setGold(g,10);
  return {...fixture,quote:quote(g)};
}

function fromRealDrop(g,seed) {
  unlock(g,cheap.pair,"saltflats");
  g.run('startInBiome("saltflats")'); // discovery persists but resets the prior test run's gold and bag
  const first=clear(g,seed);
  if(first.phase!=="transition")return null;
  if(!g.run('state.bag.some(x=>x.baseId==="salt_scallop") && state.bag.some(x=>x.baseId==="smoked_eel")'))return null;
  for(const id of cheap.pair)pick(g,id);
  return {g,first};
}

if(require.main===module){
 test("quote stays blind until the recipe is actually cooked and registered",()=>{
   const g=boot();
   camp(g,2,"saltflats");
   for(const id of cheap.pair){add(g,id);pick(g,id);}
   assert.match(g.run("el.potResultBox.innerHTML"), /미지의 요리/);
   assert.equal(quote(g),undefined);
   const before=status(g); g.run("renderCookTab(); renderCookTab()");
   assert.deepEqual(status(g),before);
   cook(g); const item=specimen(g); assert.ok(item?.isDish);
   camp(g,3,"saltflats");
   for(const id of cheap.pair){add(g,id);pick(g,id);}
   assert.deepEqual(quote(g),[33,56]); // Round(45 * 1.25).
 });
 test("raw and cooked quotes reconcile against actual bag sales; cooking can unlock the second hunter",()=>{
   const a=prepared(boot(),cheap), b=prepared(boot(),cheap);
   assert.deepEqual(a.quote,[33,56]);
   assert.equal(complete(a.g,"raw","serin").proceeds,33);
   assert.equal(complete(b.g,"dish","serin").proceeds,56);
   const c=prepared(boot(),{...cheap,gold:0,age:2}), d=prepared(boot(),{...cheap,gold:0,age:2});
   assert.deepEqual(c.quote,[17,36]);
   assert.equal(complete(c.g,"raw","serin").hired,false);
   assert.equal(complete(d.g,"dish","serin").hired,true);
 });
 test("actual aged prime Abyss ingredients can be worth more raw than cooked",()=>{
   const a=prepared(boot(),premium), b=prepared(boot(),premium);
   assert.deepEqual(a.quote,b.quote);
   const raw=complete(a.g,"raw"), meal=complete(b.g,"dish");
   assert.deepEqual(a.quote,[raw.proceeds,meal.proceeds]);
   assert.ok(raw.proceeds>meal.proceeds);
   assert.equal(a.g.run("state.cooksLeftThisStage"),1);
   assert.equal(b.g.run("state.cooksLeftThisStage"),0);
 });
 test("quoting the cheaper wrong route can prevent a real 100G fifth recruit",()=>{
   const raw=fifthHunter(boot()), cooked=fifthHunter(boot());
   assert.deepEqual(raw.quote,[126,76]);
   const r=complete(raw.g,"raw","arin"),c=complete(cooked.g,"dish","arin");
   assert.equal(r.cash,136);
   assert.equal(c.cash,86);
   assert.equal(r.hired,true);
   assert.equal(c.hired,false);
 });
 test("native 1F drops and a legitimately discovered prior-run recipe give the same observed 2F quotes",()=>{
   let raw,meal;
   for(let i=1;!raw&&i<12;i++){
     const seed=Math.imul(i,2654435761)>>>0;
     raw=fromRealDrop(boot(),seed);
     if(raw)meal=fromRealDrop(boot(),seed);
   }
   assert.ok(raw&&meal);
   const q=quote(raw.g);
   assert.deepEqual(q,quote(meal.g));
   assert.deepEqual(q,[complete(raw.g,"raw").proceeds,complete(meal.g,"dish").proceeds]);
 });
 test("permanent recipe merging shows the actual first serving's price, not a higher-tier hypothetical",()=>{
   const a=prepared(boot(),stacked),b=prepared(boot(),stacked);
   assert.match(a.menu,/기존 묶음에서 첫 판매/);
   const raw=complete(a.g,"raw"), meal=complete(b.g,"dish");
   assert.deepEqual(a.quote,[raw.proceeds,meal.proceeds]);
   assert.equal(meal.proceeds,Math.round(b.prior.sellPrice*1.2));
   assert.equal(b.g.run("state.bag.find(x=>x.isDish).qty"),1);
 });
 test("two servings of one pile count twice, but no quote survives a stale single-portion selection",()=>{
   const a=prepared(boot(),duplicate),b=prepared(boot(),duplicate);
   const [u,v]=inputUids(a.g);
   assert.equal(u,v);
   const raw=complete(a.g,"raw"), meal=complete(b.g,"dish");
   assert.deepEqual(a.quote,[raw.proceeds,meal.proceeds]);
   const c=prepared(boot(),duplicate); sell(c.g,inputUids(c.g)[0]);
   c.g.run("renderCookTab()");
   assert.equal(quote(c.g),undefined);
 });
 test("mixed tiers and Marco's cooked freshness use the same price as the actual new dish",()=>{
   function mixed(){
     const g=boot();
     unlock(g,["glow_liver","pearl_claw"],"abyssreef");
     camp(g,1,"abyssreef");add(g,"glow_liver",true);
     camp(g,41,"abyssreef");g.run("for(let i=1;!state.shopCandidates.includes('marco')&&i<=25;i++){setSeed(i);rollShopCandidates()}");setGold(g,31);assert.equal(choose(g,"marco"),true);
     add(g,"pearl_claw");pick(g,"glow_liver",true);pick(g,"pearl_claw",false);
     return g;
   }
   const a=mixed(), b=mixed();
   const q=quote(a);
   assert.deepEqual(json(a,"state.potUids.map(uid=>state.bag.find(x=>x.uid===uid).tierLv)"),[1,5]);
   assert.deepEqual(q,[complete(a,"raw").proceeds,complete(b,"dish").proceeds]);
 });
}
module.exports={boot,camp,add,pick,cook,sell,specimen,quote,unlock,prepared,complete,clear,status,setGold,inputUids,fifthHunter,fromRealDrop,cheap,premium,stacked,duplicate};
