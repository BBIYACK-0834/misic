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
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
const js=(v)=>JSON.stringify(v);
function setup(g,floor,zone,id,prime,opts={}){
 const {qty=1,oldTier=false,reserved=false,empty=false,gold=10}=opts;
 return g.read(`(()=>{
   if(state.stage!==${floor})throw Error("wrong overflow test floor");
   state.bag=[];state.selectedBagUid=null; state.gold=${gold};
   const native=${js(id)}, prime=${prime};
   state.biomeId="caldera"; // Age known fixtures without the cold roll.
   const target=INGREDIENTS[native],tier=state.stage;
   if(${oldTier})state.stage=Math.max(1,tier-10);
   let uid;for(let i=0;i<${qty};i++)uid=ingredient(native,prime);
   state.stage=tier;
   for(let i=1;i<target.shelfLife+Number(prime);i++)decayIngredientFreshness();
   state.biomeId=${js(zone)};
   const part=state.bag.find(x=>x.uid===uid);
   if(part.freshness!==1||part.qty!==${qty})throw Error("expiring fixture");
   const chooseFiller=Object.keys(INGREDIENTS).filter(k=>k!==native&&!BIOMES[state.biomeId].monsters.some(e=>e.dropTable.common===k));
   chooseFiller.slice(0,${empty?6:7}).forEach(k=>ingredient(k));
   if(${reserved})addToPot(uid);
   state.selectedBagUid=uid;
   return uid;
 })()`);
}
function snap(g,old){
 return g.read(`({floor:state.stage, gold:state.gold, code:state.biomeId, phase:state.phase,
    bag:state.bag.map(i=>[i.uid,i.baseId||i.baseDishName,!!i.isPrime,i.freshness,i.qty,i.isSpoiled,i.tierLv||1]),
    old:state.bag.find(i=>i.uid===${old})?.baseId||null,selected:state.selectedBagUid, pot:[...state.potUids],
    party:state.party.map(p=>[p.id,p.hp]), roster:[...state.shopCandidates]})`);
}
function teamAt(g,floor){
 return g.read(`build(${floor}-1,"strong","team").team`);
}
function mount(g,team,floor,zone,hp=.9){
 g.run(`mountTeam(${js(js(team))},${floor},${js(zone)},"classic",${hp})`);
}
function play(g,seed){
 return g.read(`runBattle(${seed})`);
}
function settle(g){g.run("Math.random=()=>.9;testSettle()");}
function addGround(g,id,p=false){
 return g.run(`{spawnGroundDrop(${js(id)},600,235,${p}); collectDrop(state.groundDrops.at(-1));}`);
}
function cookUsing(g,id,prime){
 return g.read(`(()=>{
   const food=state.bag.find(i=>i.baseId===${js(id)}&&!!i.isPrime===${prime}&&!i.isSpoiled);
   if(!food)return null;
   const mate=state.bag.find(i=>i.uid!==food.uid&&!i.isDish&&!i.isSpoiled);
   if(!mate)return null;
   addToPot(food.uid);addToPot(mate.uid);el.btnCookNow.click();
   const meal=state.bag.find(i=>i.uid===state.selectedBagUid);
   return meal?.isDish?{name:meal.baseDishName,hp:meal.hp,price:getSellPrice(meal)}:null;
 })()`);
}
function fullRun(g,team,floor,zone,id,prime,seed,opts={}){
 mount(g,team,floor,zone);
 const old=setup(g,floor,zone,id,prime,opts);
 const before=snap(g,old);
 if(opts.seedPack)g.run(`setSeed(${seed^0x987abbcc});state.enemies=spawnEnemiesForSubWave(state.stage,1,false)`);
 const fight=play(g,seed);
 if(fight.phase==="transition")settle(g);
 return {g,old,before,fight,after:snap(g,old)};
}
function liveHire(g,id="mina"){
 return g.run(`(()=>{
  const n=state.shopCandidates.indexOf(${js(id)});
  if(n<0||state.gold<getNextRecruitCost())return false;
  switchTab("shop");el.shopCards.children[n].querySelector(".shop-buy-btn").click();
  return state.party.some(p=>p.id===${js(id)});
 })()`);
}
module.exports={boot,setup,snap,teamAt,mount,play,settle,addGround,cookUsing,fullRun,liveHire};

if(require.main===module){
 function make(opts={},id="salt_scallop",prime=false,zone="saltflats"){
   const g=boot();
   g.run(`camp(35,${js(zone)})`);
   const uid=setup(g,35,zone,id,prime,opts);
   return {g,uid,before:snap(g,uid)};
 }
 test("one matching 35F raw loot keeps the fresh part, pays the existing amount, and keeps selection on the same slot",()=>{
  const x=make();
  addGround(x.g,"salt_scallop");
  const s=snap(x.g,x.uid), newer=s.bag.find(b=>b[1]==="salt_scallop");
  assert.equal(s.bag.length,8);assert.equal(s.old,null);
  assert.equal(s.gold-x.before.gold,16);
  assert.equal(s.selected,newer[0]);
  assert.deepEqual(newer.slice(1),["salt_scallop",false,3,1,false,4]);
 });
 test("a second identical arrival can now stack without more cash; unrelated incoming still sells",()=>{
  const x=make();
  addGround(x.g,"salt_scallop");addGround(x.g,"salt_scallop");
  const mid=snap(x.g,x.uid);
  assert.equal(mid.gold-x.before.gold,16);
  assert.equal(mid.bag.find(b=>b[1]==="salt_scallop")[4],2);
  addGround(x.g,"smoked_eel",true);
  assert.equal(snap(x.g,x.uid).gold-mid.gold,24);
 });
 test("different grade, old level, multiple portions, cooking reservations and legacy over-cap are not displaced",()=>{
  for(const tag of ["grade","tier","qty","pot","over"]){
   const x=make({oldTier:tag==="tier",qty:tag==="qty"?2:1,reserved:tag==="pot"});
   if(tag==="over")x.g.run('addDishToBag(getRecipeResult(state.bag[0],state.bag[0]),1,"★★",1)');
   addGround(x.g,"salt_scallop",tag==="grade");
   const mid=snap(x.g,x.uid);
   assert.equal(mid.old,"salt_scallop");
   assert.equal(mid.pot.includes(x.uid),tag==="pot");
   assert.equal(mid.gold,x.before.gold+(tag==="grade"?22:16));
  }
 });
 test("a fermenting peak, an already spoiled slot and a non-ground grant keep stock overflow behavior",()=>{
  const ferment=make({},"glow_liver",false,"abyssreef");
  addGround(ferment.g,"glow_liver");
  assert.equal(snap(ferment.g,ferment.uid).old,"glow_liver");
  const curse=make();curse.g.run("convertToSpoiled(state.bag[0])");
  addGround(curse.g,"salt_scallop");
  assert.equal(snap(curse.g,curse.uid).old,"salt_scallop");
  const event=make();event.g.run('addIngredientToBag("salt_scallop",false)');
  assert.equal(snap(event.g,event.uid).old,"salt_scallop");
  assert.equal(snap(event.g,event.uid).gold-event.before.gold,16);
 });
 test("regular fresh-stacking priority remains ahead of swap-out",()=>{
  const x=make({empty:true});
  x.g.run('addIngredientToBag("salt_scallop",false)');
  const before=snap(x.g,x.uid);
  addGround(x.g,"salt_scallop",false);
  const after=snap(x.g,x.uid);
  assert.equal(after.old,"salt_scallop");
  assert.equal(after.gold,before.gold);
  assert.equal(after.bag.find(x=>x[1]==="salt_scallop"&&x[3]===3)[4],2);
 });
 test("a real 35F win can keep the normal matching drop for cooking instead of a curse",()=>{
  const team=teamAt(boot(),35);
  const x=fullRun(boot(),team,35,"saltflats","salt_scallop",false,2654435761);
  assert.equal(x.fight.phase,"transition");
  assert.ok(x.fight.drops.some(r=>r[0]==="salt_scallop"&&!r[1]));
  assert.equal(x.after.floor,36);
  const retained=x.after.bag.find(x=>x[1]==="salt_scallop"&&!x[5]);
  assert.equal(retained[3],2);
  assert.equal(cookUsing(x.g,"salt_scallop",false).name,"온천수 수란 탕");
 });
}
