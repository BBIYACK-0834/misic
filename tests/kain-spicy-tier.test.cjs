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
      emit: (name, event) => events.get(name)?.(event),
      getBoundingClientRect: () => ({left:0,top:0,width:1060,height:340}), getContext: () => ({}), querySelectorAll: () => [],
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
        if(form==="team"&&f>=11&&(plan==="balanced"?f%2===0:(plan!=="moderate"||f%3!==1))){
          const parts=BIOMES[zone].monsters.map(m=>INGREDIENTS[m.dropTable.common]);
          const high=parts.slice().sort((a,b)=>b.atk-a.atk)[0];
          const fast=parts.slice().sort((a,b)=>b.spdDelta-a.spdDelta)[0];
          feedMember("kain",ingredient(f%3===0?fast.id:high.id));
          feedMember("serin",ingredient(high.id));
        }
        if((plan==="moderate" && f%2===0)||(plan==="balanced"&&f%5===0)) continue;
        const parts=BIOMES[zone].monsters.map(m=> INGREDIENTS[m.dropTable.common]);
        const p=parts.sort((a,b)=>(b.def+(b.cat==="rich"?4:0))-(a.def+(a.cat==="rich"?4:0)))[0];
        if(p.def>0)feedMember("arin",ingredient(p.id));
      }
      return {team:state.party,zone:state.biomeId,inheritanceSpent:20,hireSpent:form==="team"?70:0};
    }
    function mountTeam(json,floor,zone,mode="endless",life=1) {
      Math.random=()=>.9;
      state.mode=mode;state.party=JSON.parse(json);state.gold=60;
      state.groundDrops=[];
      for(const p of state.party)p.hp=Math.max(1,Math.round(p.maxHp*life));
      camp(floor,zone);
    }
    function runBattle(seed) {
      setSeed(seed); beginBattle();
      let steps=0;
      while(state.phase==="battle"&&steps++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("non-finite geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,steps,frameWave:state.subWave,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.crit]),
        enemy:state.enemies.map(e=>[e.id,e.hp]),drops:state.groundDrops.map(d=>[d.ingId,d.isPrime]),gold:state.gold};
    }
    function bagStats() {
      return {floor:state.stage,biome:state.biomeId,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.crit]),
        bag:state.bag.map(i=>[i.uid,i.baseId,i.qty,i.freshness,i.isPrime]),gold:state.gold};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
const js=(x)=>JSON.stringify(x);
function stageKain(g,floor=1,zone="caldera",id="kain"){
 g.run(`camp(${floor},${js(zone)});state.gold=25;state.shopCandidates=[${js(id)}];switchTab("shop");
 el.shopCards.children[0].querySelector(".shop-buy-btn").click();
 if(state.party[1]?.id!==${js(id)}||state.gold!==0)throw Error("could not pay 25G for recruit");`);
}
function raw(g,item,prime=false){g.run(`ingredient(${js(item)},${prime})`);}
function feedPart(g,item,member="kain",prime=false){
 return g.read(`(()=>{
  const p=state.party.find(x=>x.id===${js(member)});
  const food=state.bag.find(x=>x.baseId===${js(item)}&&!!x.isPrime===${prime}&&!x.isSpoiled);
  if(!food)throw Error("missing ingredient");
  const before=p.atk;
  const baseRaw=food.atk;
  feedMember(p.id,food.uid);
  return {atk:p.atk,before,baseRaw,bonus:p.atk-before-baseRaw,foodDelta:p.foodAtk,cost:p.fullness,
    hp:p.hp,max:p.maxHp,def:p.def,spd:p.spd,crit:p.crit};
 })()`);
}
function buildTeam(g,floor,profile){
 return g.read(`build(${floor}-1,${js(profile)},"team").team`);
}
function mount(g,team,floor,zone,life=1){
 g.run(`mountTeam(${js(js(team))},${floor},${js(zone)},"classic",${life})`);
}
function fight(g,seed){
 const battle=g.read(`runBattle(${seed})`);
 if(battle.phase==="transition")g.run('Math.random=()=>.9;testSettle()');
 return battle;
}
function campaign(g,team,floor,zone,item,seed,rounds=6,life=.92){
 mount(g,team,floor,zone,life);
 const trail=[];
 for(let j=0;j<rounds;j++){
  const exactFloor=floor+j;
  if(g.run("state.stage")!==exactFloor)throw Error("unexpected floor");
  if(j===0)raw(g,item); // Staged last-route serving only; all later servings must drop in-game.
  const eligible=!!g.run(`state.bag.find(i=>i.baseId===${js(item)}&&!i.isSpoiled)`);
  const feed=g.run('state.party.some(x=>x.id==="kain")')&&eligible?feedPart(g,item,"kain",g.run(`!!state.bag.find(i=>i.baseId===${js(item)}&&!i.isSpoiled).isPrime`)):null;
  const next=fight(g,seed^Math.imul(j+1,1664525));
  trail.push({floor:exactFloor,feed,next});
  if(next.phase!=="transition")break;
 }
 return trail;
}
module.exports={boot,stageKain,feedPart,raw,buildTeam,mount,fight,campaign};
if(require.main===module){
 test("both grades keep the authored +7 at 1F and 10F",()=>{
  for(const floor of [1,10])for(const prime of [false,true]){
   const g=boot();stageKain(g,floor);raw(g,"ember_husk",prime);
   const x=feedPart(g,"ember_husk","kain",prime);
   assert.equal(x.bonus,7);
   assert.equal(x.cost,1);
  }
 });
 test("61F spice gives +22 at both grades, existing raw grade and downside stay distinct",()=>{
  const pair=[false,true].map(p=>{
   const g=boot();stageKain(g,61);raw(g,"ember_husk",p);return feedPart(g,"ember_husk","kain",p);
  });
  assert.deepEqual(pair.map(x=>x.baseRaw),[25,33]);
  assert.deepEqual(pair.map(x=>x.bonus),[22,22]);
  assert.deepEqual(pair.map(x=>x.atk),[77,85]);
  assert.ok(pair.every(x=>x.hp===110&&x.max===110&&x.def===0&&x.spd===1.18&&x.crit===0.11&&x.cost===1));
 });
 test("a carried Lv.1 part at 101F keeps +7 while a newly acquired part gives +32",()=>{
  const g=boot();stageKain(g,1);raw(g,"ember_husk");
  g.run('camp(101,"caldera")');raw(g,"ember_husk");
  assert.deepEqual([feedPart(g,"ember_husk"),feedPart(g,"ember_husk")].map(x=>x.bonus),[7,32]);
 });
 test("other hunters and cooked spice-containing recipes get no extra Kain bonus",()=>{
  const g=boot();stageKain(g,61);raw(g,"ember_husk"); const a=feedPart(g,"ember_husk","bardo");
  assert.equal(a.bonus,0);
  g.run('addToPot(ingredient("ember_husk"));addToPot(ingredient("onsen_yolk"));el.btnCookNow.click()');
  const cooked=g.read(`(()=>{
   const h=state.party.find(x=>x.id==="kain"),d=state.bag.find(i=>i.uid===state.selectedBagUid);
   const before=h.atk;feedMember(h.id,d.uid);return {id:d.baseDishName,actual:h.atk-before,expected:d.atk,full:h.fullness};
  })()`);
  assert.equal(cooked.id,"고압 혈류 카르파초");
  assert.equal(cooked.actual,cooked.expected);
  assert.equal(cooked.full,2);
 });
 test("legacy snapshot without an ingredient level uses +7 without changing its stored raw stats",()=>{
  const g=boot();stageKain(g,61);raw(g,"ember_husk");
  g.run('delete state.bag[0].tierLv;saveRunState()');
  const after=boot(new Map(g.storage));
  const s=feedPart(after,"ember_husk");
  assert.equal(s.baseRaw,25);
  assert.equal(s.bonus,7);
 });
 test("future inheritance keeps the existing half-food-ledger rule and does not change payments",()=>{
  const g=boot();stageKain(g,61);
  for(let f=61;f<=63;f++){
   if(f>61)g.run(`camp(${f},"caldera")`);
   raw(g,"ember_husk"); assert.equal(feedPart(g,"ember_husk").bonus,22);
  }
  g.run('state.gold=20;state.shopCandidates=["serin"];switchTab("shop");el.shopCards.children[0].querySelector(".shop-inherit-btn").click();el.inheritList.children[1].click()');
  assert.deepEqual(g.read('[state.gold,state.party[1].id,state.party[1].foodAtk,state.party[1].atk]'),[0,"serin",71,88]);
 });
}
