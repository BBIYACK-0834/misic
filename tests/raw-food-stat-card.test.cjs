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
function select(g,id,prime=false){
  return g.run(`(()=>{
    switchTab("bag");
    const index=state.bag.findIndex(i=>!i.isSpoiled&&i.baseId===${JSON.stringify(id)}&&i.isPrime===${prime});
    if(index<0)throw Error("missing ingredient "+${JSON.stringify(id)});
    el.invGrid.children[index].click();
    return el.bagDetailPanel.innerHTML;
  })()`);
}
const parseCard=(s)=>Object.fromEntries([...s.matchAll(/<span>(최대 HP|공격|방어|공속|치명) ([+-]\d+(?:\.\d+)?)(?:%p)?<\/span>/g)].map(([,k,v])=>[k,Number(v)]));
const inspect=(g)=>g.read("state.bag.find(x=>x.uid===state.selectedBagUid)");
function feed(g,recipient="bardo"){
  return g.read(`(()=>{
    const p=state.party.find(x=>x.id===${JSON.stringify(recipient)});
    const before=[p.maxHp,p.atk,p.def,p.spd,p.crit,p.hp];
    let index=state.party.indexOf(p);
    const ctrl=document.getElementById("detail-feed-btns").children.at(index-state.party.length);
    ctrl.click();
    const after=[p.maxHp,p.atk,p.def,p.spd,p.crit,p.hp];
    return {before,after,delta:after.map((v,i)=>+(v-before[i]).toFixed(4))};
  })()`);
}
function createRaw(g,{floor,zone,id,prime=false,age=0}){
  g.run(`camp(${floor},${JSON.stringify(zone)}); ingredient(${JSON.stringify(id)},${prime});`);
  if(age)g.run(`for(let i=0;i<${age};i++)decayIngredientFreshness()`);
  const html=select(g,id,prime);
  return {g,html,shown:parseCard(html),item:inspect(g)};
}
function modal(g){return g.run("el.bagDetailPanel.innerHTML");}
const state=(g)=>g.read("bagStats()");
const card=(g)=>parseCard(modal(g));
const play=(g,seed)=>g.read(`runBattle(${seed})`);
function mount(g,team,floor,zone,life=1){g.run(`mountTeam(${JSON.stringify(JSON.stringify(team))},${floor},${JSON.stringify(zone)},"classic",${life})`);}
function settle(g){g.run("Math.random=()=>.9;testSettle()");}
function stagedTeam(g,f){return g.read(`build(${f}-2,"strong","team").team`);}
function scenario(g,team,floor,zone,seed,life=.88){
  mount(g,team,floor,zone,life);
  const battle=play(g,seed);
  if(battle.phase==="transition") settle(g);
  return battle;
}
function losePolicy(g){let html=modal(g),matches=html.match(/HP\s*(-\d+)/);return matches?Number(matches[1]):0;}
const itemPreset={floor:61,zone:"saltflats",id:"smoked_eel",prime:true};
module.exports={boot,select,parseCard,feed,createRaw,state,card,play,settle,stagedTeam,scenario,losePolicy,itemPreset,inspect,mount};
if(require.main===module){
 test("61F prime eel card reports actual snapshot, not penned base stats",()=>{
   const {g,shown,html}=createRaw(boot(),itemPreset);
   assert.deepEqual(shown,{"최대 HP":-19,"공격":17,"공속":.09});
   assert.doesNotMatch(html,/HP -6\b/);
   assert.match(html,/헌터 시너지와 상한·하한 적용 전/);
   assert.deepEqual(feed(g).delta,[-19,17,0,.09,0,-19]);
 });
 test("local fermentation combines existing aging, tier and region exactly once",()=>{
   const {g,shown}=createRaw(boot(),{floor:81,zone:"sporemire",id:"ferment_tongue",age:2});
   assert.deepEqual(shown,{"최대 HP":171,"공격":43,"방어":18});
   assert.deepEqual(feed(g).delta,[171,43,18,0,0,0]);
   const carry=createRaw(boot(),{floor:81,zone:"sporemire",id:"ferment_tongue",age:2}).g;
   carry.run('state.biomeId="caldera"; renderBagTab()');
   assert.deepEqual(card(carry),{"최대 HP":137,"공격":34,"방어":14});
   assert.deepEqual(feed(carry).delta,[137,34,14,0,0,0]);
 });
 test("percentage-point crit, max-HP losses and missing zero columns display correctly",()=>{
   const {g,shown,html}=createRaw(boot(),{floor:101,zone:"obsidianpeak",id:"talon_heart",prime:true});
   assert.deepEqual(shown,{"최대 HP":-45,"공격":43,"치명":10});
   assert.match(html,/치명 \+10%p/);
   assert.ok(!Object.hasOwn(shown,"방어"));
   assert.deepEqual(feed(g).delta,[-45,43,0,0,.1,-45]);
 });
 test("card shows the meal alone, not Kain's spicy +7 or the recipient armor floor",()=>{
   const g=boot();
   g.run('camp(81,"caldera");state.gold=25;state.shopCandidates=["kain"];switchTab("shop");el.shopCards.children[0].querySelector(".shop-buy-btn").click();ingredient("ember_husk",true)');
   const shown=parseCard(select(g,"ember_husk",true));
   assert.deepEqual(shown,{"공격":41,"방어":-4,"치명":6});
   assert.deepEqual(feed(g,"kain").delta,[0,48,-2,0,.06,0]);
 });
 test("spoiled and cooked cards keep their existing instructions and no raw-vector tag",()=>{
   const g=boot();
   g.run('camp(31,"caldera");const u=ingredient("ember_husk");state.selectedBagUid=u;decayIngredientFreshness();decayIngredientFreshness();renderBagTab()');
   assert.match(modal(g),/상한 음식/);
   assert.doesNotMatch(modal(g),/raw-food-stats/);
   g.run('camp(32,"caldera");addToPot(ingredient("ember_husk"));addToPot(ingredient("onsen_yolk"));el.btnCookNow.click();renderBagTab()');
   assert.match(modal(g),/HP 80% 이상/);
   assert.doesNotMatch(modal(g),/raw-food-stats/);
 });
 test("opening the card does not consume, increase gold, feed, or change the saved run",()=>{
   const {g}=createRaw(boot(),itemPreset);
   const saved=[...g.storage.entries()];
   const before=state(g);
   select(g,itemPreset.id,true); g.run("renderBagTab()");
   assert.deepEqual(state(g),before);
   assert.deepEqual([...g.storage.entries()],saved);
 });
}
