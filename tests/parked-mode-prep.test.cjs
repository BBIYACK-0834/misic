"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
function boot(root,storage=new Map()){
 const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
 const scripts=Array.from(html.matchAll(/<script src="([^"]+)">/g),a=>a[1]);
 const nodes=new Map(), timers=new Map();let nextID=0;
 function node(){
  let html="";const classes=new Set(["hidden"]),listeners=new Map(),children=new Map();
  return {width:1060,height:340,style:{},children:[],textContent:"",className:"",
   get innerHTML(){return html},set innerHTML(value){html=value;this.children=[];children.clear();},
   addEventListener(k,f){listeners.set(k,f)},click(){if(!this.disabled)listeners.get("click")?.()},
   classList:{add(k){classes.add(k)},remove(k){classes.delete(k)},contains(k){return classes.has(k)},toggle(k,s){s?classes.add(k):classes.delete(k)}},
   setAttribute(){},getContext(){return {}},querySelectorAll(){return []},
   querySelector(k){if(!children.has(k))children.set(k,node());return children.get(k)},
   appendChild(n){this.children.push(n)}
  };
 }
 const ctx=vm.createContext({document:{querySelectorAll(){return []},createElement:node,getElementById(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)}},
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  window:{confirm:()=>true},requestAnimationFrame(){},setTimeout(fn,d){timers.set(++nextID,[fn,d]);return nextID},clearTimeout(id){timers.delete(id)}});
 const run=(s,file)=>vm.runInContext(s,ctx,{filename:file});
 run("Math.random=()=>.9");
 for(const f of scripts)run(fs.readFileSync(path.join(root,f),"utf8"),f);
 ctx.fireAutoTimer=()=>{const item=[...timers].find(([,a])=>a[1]===350);
 if(!item)throw Error("missing native 350ms auto launch timer");
 timers.delete(item[0]);item[1][0]();};
 ctx.settle=()=>{const item=[...timers].find(([,a])=>a[1]===750);
 if(!item)throw Error("missing settle timer");
 timers.delete(item[0]);item[1][0]();};
 run(String.raw`
  function setSeed(seed) {
   Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  }
  function startZone(zone,seed) {
   setSeed(seed);
   const rng=Math.random,keys=Object.keys(BIOMES),idx=keys.indexOf(zone);let start=true;
   if(idx<0)throw Error("bad zone "+zone);
   Math.random=()=>start?(start=false,(idx+.2)/keys.length):rng();
   startNewRun();
   if(state.biomeId!==zone)throw Error("wrong initial zone");
  }
  function prepare(f,zone){
   state.biomeId=zone;state.visitedEvents.add(f);state.biomeTransitionDone.add(f);enterPrepStage(f);
  }
  function buy(id){
   switchTab("shop");
   const i=state.shopCandidates.indexOf(id);
   if(i<0)throw Error("Not offered: "+id);
   el.shopCards.children[i].querySelector(".shop-buy-btn").click();
   if(!state.party.some(x=>x.id===id&&x.paidCost))throw Error("Actual purchase failed for "+id);
  }
  function dismiss(){
   for(let guard=0;guard<3;guard++){
    if(state.phase==="biomeChoice")el.biomeChoiceCards.children[0].click();
    else if(state.phase==="event"){
     const id=SURVIVAL_EVENTS.find(x=>x.title===el.eventTitle.textContent).id;
     el.eventChoices.children[id==="raiders"||id==="heatwave"?0:1].click();
     el.btnEventContinue.click();
    }else return;
   }
  }
  function sampleParty(){
   return state.party.map(x=>[x.id,x.hp,x.maxHp,x.atk,x.def,x.spd,x.eaten,x.fullness,x.gridCol,x.gridRow]);
  }
  function fight(seed){
   setSeed(seed);el.btnStartBattle.click();
   const original=partyAct;const heal=[];
   partyAct=(u)=>{
    if(u.humanType!=="serin")return original(u);
    const prior=state.battleStats[u.id]?.heal||0;
    const members=state.party.map(x=>[x.id,x.hp,x.maxHp]);
    original(u);
    const delta=(state.battleStats[u.id]?.heal||0)-prior;
    if(delta>0){
     const target=state.party.find(x=>x.hp>members.find(v=>v[0]===x.id)[1]);
     heal.push([delta,target?.id||null,target?target.hp-members.find(v=>v[0]===target.id)[1]:0]);
    }
   };
   let ticks=0;
   while(state.phase==="battle"&&ticks<8000){
    ticks++;stepCombat(1/30);
    if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid native arena geometry");
    state.slashEffects.length=state.hitSparks.length=state.projectiles.length=state.floatTexts.length=0;
   }
   partyAct=original;
   const phase=state.phase, wave=state.subWave, party=sampleParty(), cash=state.gold, lost=party.filter(x=>x[1]<=0).length;
   const loot=state.groundDrops.map(x=>[x.ingId,!!x.isPrime,x.x,x.y]);
   if(phase==="transition")settle();
   const after=[state.stage,state.biomeId,state.gold,state.fallenCount,sampleParty(),state.bag.map(x=>[x.baseId||x.baseDishName,x.freshness,x.qty,!!x.isPrime,!!x.isSpoiled])];
   return {phase,wave,ticks,party,cash,lost,loot,after,heal,rng:Math.random()};
  }
 `);
 return {run,result:(code)=>JSON.parse(run("JSON.stringify(("+code+"))"))};
}

const {test}=require("node:test"),assert=require("node:assert/strict");
const alt=path.resolve(__dirname,".."),base=process.env.MISIC_MODE_STOCK?path.resolve(process.env.MISIC_MODE_STOCK):alt;
const src=String.raw`
function capture(){
 return {
  mode:state.mode, f:state.stage, area:state.biomeId, gold:state.gold,
  lives:sampleParty(), phase:state.phase, cooks:state.cooksLeftThisStage,
  reroll:state.freeRerollAvailable, offers:[...state.shopCandidates],
  party:state.party.map(p=>[p.id,p.eaten,p.foodHp,p.foodAtk,p.foodDef,p.foodSpd,p.foodCrit,p.passives]),
  pack:state.enemies.map(e=>[e.id,e.name,e.hp,e.maxHp,e.atk,e.def,e.rangeType,e.x,e.y,e.atb]),
  bag:state.bag.map(x=>[x.uid,x.qty,x.baseId||x.baseDishName,x.freshness,x.hp,x.atk,x.def,!!x.isPrime,!!x.isSpoiled]),
  pot:[...state.potUids],pick:state.selectedBagUid,selectHunter:state.selectedHunterId,
  fallen:state.fallenCount,visited:[...state.visitedEvents],biomes:[...state.biomeTransitionDone],recent:[...state.recentBiomes],
 };
}
function prepActions(policy){
 const preferred=policy==="tank"?["arin","bram","serin","marco","mina","kain","luna"]:["serin","kain","marco","arin","luna","mina","bram"];
 let pick=preferred.find(id=>state.shopCandidates.includes(id)),cost=getNextRecruitCost();
 if(pick&&cost!==null&&state.gold<cost){
  const food=state.bag.filter(x=>!x.isSpoiled&&getSellPrice(x)+state.gold>=cost).sort((a,b)=>getSellPrice(a)-getSellPrice(b)||a.uid-b.uid)[0];
  if(food)sellItem(food.uid);
 }
 if(pick&&cost!==null&&state.gold>=cost)buy(pick);
 const target=state.party.find(x=>x.gridCol===1&&x.gridRow===1)||state.party[0];
 const raw=state.bag.filter(x=>!x.isDish&&!x.isSpoiled);
 const a=[...raw].sort((a,b)=>(b.atk+b.def*2)-(a.atk+a.def*2)||a.uid-b.uid)[0];
 if(a)feedMember(target.id,a.uid);
}
function advance(z,seed,policy,goal){
 startZone(z,seed);state.autoAdvance=false;
 let attempted=0;
 for(let i=1;i<goal;i++){
  dismiss();
  if(state.phase!=="prep"||state.stage!==i)throw Error("invalid prep");
  prepActions(policy);attempted++;
  const r=fight((seed^Math.imul(i,0x4b1d81))>>>0);
  if(r.phase!=="transition")return {attempted,reached:false,score:capture()};
 }
 dismiss();prepActions(policy);
 // Preserve a real partial cooking selection where something is still available.
 const a=state.bag.find(x=>!x.isDish&&!x.isSpoiled&&x.qty>0);
 if(a&&state.cooksLeftThisStage>0)addToPot(a.uid);
 return {attempted,reached:true,score:capture()};
}
function depart(seed,rounds){
 // Leave the old mode via the real button. This consumes actual RNG from playing its alternate mode.
 setSeed(seed);
 el.btnMode.click();
 const first=capture();
 for(let i=0;i<rounds;i++){
  dismiss();
  if(state.phase!=="prep")break;
  prepActions("healer");const r=fight((seed^Math.imul(i+5,0x9a4ac9))>>>0);
  if(r.phase!=="transition")break;
 }
 dismiss();
 const other=capture();
 if(state.phase==="ended"&&el.btnMode.disabled)throw Error("can't use available after-ended mode button");
 el.btnMode.click();
 return {first,other,restored:capture()};
}
function continuation(seed){
 const priorDrops=state.groundDrops.length;
 const r=fight(seed);
 return {phase:r.phase,wave:r.wave,ticks:r.ticks,party:r.party,cash:r.cash,lost:r.lost,loot:r.loot.slice(priorDrops),after:r.after,heal:r.heal,rng:r.rng};
}
`;
function game(root=alt,store=new Map()){
 const b=boot(root,store);b.run(src);
 return {b,store};
}
function openPrep(b,f,area,seed){
 b.run(`setSeed(${seed});prepare(${f},${JSON.stringify(area)});`);
}
const reflect=b=>b.result("capture()");
const key="gourmet_rogue_mode_prep_v7";
function spend(b){
 b.run(`state.gold=100;state.shopCandidates=["arin","serin","marco"];buy("arin");rerollShop();
 addIngredientToBag("quartz_plate");addIngredientToBag("quartz_plate");
 const food=state.bag.find(x=>x.baseId==="quartz_plate");
 addToPot(food.uid);addToPot(food.uid);el.btnCookNow.click();feedMember("bardo");
 addIngredientToBag("prism_roe");addIngredientToBag("salt_scallop",true);
 state.fallenCount=2;selectFormationCell(1,1);selectFormationCell(0,0);saveRunState();`);
}
test("paid hire, reroll, spent cook, full stomach, food stock, pack, formation and casualties all round-trip without refresh",()=>{
 const {b,store}=game();openPrep(b,8,"prismcavern",142);spend(b);
 const old=reflect(b);assert.equal(old.cooks,0);assert.equal(old.lives[0][7],2);assert.equal(old.gold,65);
 b.run("el.btnMode.click()");
 assert.equal(reflect(b).mode,"endless");assert.equal(reflect(b).f,1);
 assert.equal(JSON.parse(store.get(key)).parkedModePreps.classic.stage,8);
 b.run("el.btnMode.click()");
 assert.deepEqual(reflect(b),old);
 assert.equal(JSON.parse(store.get(key)).parkedModePreps.classic,undefined);
 assert.equal(JSON.parse(store.get(key)).parkedModePreps.endless.stage,1);
});
test("two live modes remain independent across actual browser-runtime recreation; pot IDs and exact enemies restore",()=>{
 const {b,store}=game();openPrep(b,6,"abyssreef",774);
 b.run('addIngredientToBag("pearl_claw");addToPot(state.bag[0].uid);');
 const x=reflect(b);assert.notEqual(x.pot[0],null);
 b.run("el.btnMode.click()");openPrep(b,9,"caldera",112);
 b.run("state.gold=42;saveRunState();");
 const endless=reflect(b);
 let reload=game(alt,store).b;
 assert.deepEqual(reflect(reload),endless);
 reload.run("el.btnMode.click()");
 assert.deepEqual(reflect(reload),x);
 reload=game(alt,store).b;assert.deepEqual(reflect(reload),x);
 reload.run("el.btnMode.click()");assert.deepEqual(reflect(reload),endless);
});
test("legacy single-run snapshot is still interpreted by the same stock loader before any mode switching",()=>{
 const {b,store}=game(base);openPrep(b,6,"cloudsea",903);spend(b);
 const copy=new Map(store),x=game(base,copy).b,y=game(alt,new Map(store)).b;
 assert.deepEqual(reflect(x),reflect(y));
 assert.equal(y.result("state.modeParkingEnabled"),false);
});
test("armed 350ms auto-start cannot launch the other mode; restored camp waits for explicit start",()=>{
 const {b}=game();
 b.run('state.autoAdvance=true;prepare(7,"saltflats")');
 b.run("el.btnMode.click()");
 assert.throws(()=>b.run("fireAutoTimer()"),/missing native 350ms/);
 assert.equal(b.result("state.phase"),"prep");
 b.run("el.btnMode.click()");
 assert.equal(b.result("state.autoAdvance"),true);
 assert.throws(()=>b.run("fireAutoTimer()"),/missing native 350ms/);
 b.run("el.btnStartBattle.click()");
 assert.equal(b.result("state.phase"),"battle");
});
test("switch blocked in battle, event, transition and destination choice; decline is no-op",()=>{
 for(const phase of ["battle","event","transition","biomeChoice"]){
  const {b,store}=game();
  const previous=store.get(key);
  b.run(`state.phase=${JSON.stringify(phase)};el.btnMode.click();`);
  assert.equal(b.result("state.mode"),"classic");
  assert.equal(store.get(key),previous);
 }
 const {b}=game();openPrep(b,6,"cloudsea",903);
 const prior=reflect(b);b.run("window.confirm=()=>false;el.btnMode.click()");
 assert.deepEqual(reflect(b),prior);
});
test("active reset and true defeat keep the independent parked mode but never resurrect a lost active run",()=>{
 const {b,store}=game();openPrep(b,6,"magmariver",903);const old=reflect(b);
 b.run("el.btnMode.click()");
 openPrep(b,9,"caldera",701);
 b.run("el.btnReset.click()");
 assert.deepEqual(b.result("[state.mode,state.stage]"),["endless",1]);
 assert.equal(JSON.parse(store.get(key)).parkedModePreps.classic.stage,6);
 b.run("state.party[0].hp=0;beginBattle();stepCombat(1/30)");
 assert.equal(b.result("state.phase"),"ended");
 assert.equal(JSON.parse(store.get(key)).party,undefined);
 const reload=game(alt,store).b;
 assert.deepEqual(reload.result("[state.mode,state.stage]"),["endless",1]);
 assert.ok(reload.result("state.party[0].hp>0"));
 reload.run("el.btnMode.click()");assert.deepEqual(reflect(reload),old);
});
test("native Classic 200F final victory preserves parked Endless state and still unlocks trophy",()=>{
 const {b,store}=game();b.run("state.mode='endless';startZone('saltflats',159)");
 openPrep(b,11,"prismcavern",117);const endless=reflect(b);
 b.run("el.btnMode.click()");openPrep(b,200,"saltflats",297);
 b.run("state.party[0].atk=1e6;state.party[0].hp=state.party[0].maxHp=1e6;fight(52728)");
 assert.equal(b.result("state.phase"),"ended");
 assert.equal(b.result("state.subWave"),2);
 assert.equal(b.result("state.discoveredDishes.has('결정수 보석육')"),true);
 assert.equal(JSON.parse(store.get(key)).parkedModePreps.endless.stage,11);
 assert.equal(JSON.parse(store.get(key)).party,undefined);
 b.run("el.btnMode.click()");assert.deepEqual(reflect(b),endless);
 assert.equal(b.result("state.discoveredDishes.has('결정수 보석육')"),true);
});
test("invalid foreign parked data does not become an active run",()=>{
 const {b,store}=game();openPrep(b,5,"caldera",931);
 b.run("el.btnMode.click()");
 const v=JSON.parse(store.get(key));
 v.parkedModePreps.classic.modePrep.enemies=[];
 store.set(key,JSON.stringify(v));
 const reload=game(alt,store).b;
 assert.deepEqual(reload.result("[state.mode,state.stage,state.parkedModePreps]"),["endless",1,{}]);
 reload.run("el.btnMode.click()");assert.deepEqual(reload.result("[state.mode,state.stage]"),["classic",1]);
});
test("opt-in save survives old build writes; terminal v7 marker prevents a stale v6 resurrection",()=>{
 const {b,store}=game();openPrep(b,7,"prismcavern",986);
 b.run("state.gold=47;saveRunState()");
 const old=reflect(b);
 b.run("el.btnMode.click()");openPrep(b,5,"geysermarsh",119);
 // This throwaway old-version runtime must not rewrite the v7 envelope.
 const parked=store.get(key);
 if(process.env.MISIC_MODE_STOCK){
  const legacy=game(base,store).b;
  legacy.run("startNewRun()");
 }else{
  store.set("gourmet_rogue_run_v6",JSON.stringify({mode:"classic",stage:1}));
 }
 assert.equal(store.get(key),parked);
 const altAgain=game(alt,store).b;
 altAgain.run("el.btnMode.click()");
 assert.deepEqual(reflect(altAgain),old);
 altAgain.run("state.parkedModePreps={};state.party[0].hp=0;beginBattle();stepCombat(1/30)");
 assert.equal(JSON.parse(store.get(key)).party,undefined);
 assert.deepEqual(game(alt,store).b.result("[state.mode,state.stage]"),["classic",1]);
});
test("storage write failure at preflight leaves the current prep and durable save unchanged",()=>{
 const {b,store}=game();openPrep(b,7,"sapforest",714);
 const old=reflect(b),previous=store.get("gourmet_rogue_run_v6");
 b.run('localStorage.setItem=(key,value)=>{if(key===STORAGE_MODE_RUN_KEY)throw new Error("quota");};el.btnMode.click()');
 assert.deepEqual(reflect(b),old);
 assert.equal(store.get("gourmet_rogue_run_v6"),previous);assert.equal(store.get(key),undefined);
 assert.match(b.result("el.logTicker.textContent"),/저장할 수 없어/);
});
test("late quota failure rolls back live state and preserves both durable checkpoints from the verified preflight",()=>{
 for (const hadParked of [false,true]) {
  const {b,store}=game();
  openPrep(b,8,"abyssreef",914);
  if(hadParked){
   b.run("el.btnMode.click()");
   openPrep(b,6,"caldera",310);
  }
  spend(b);
  const before=reflect(b),parked=b.result("JSON.parse(JSON.stringify(state.parkedModePreps))");
  b.run(`const realSave=localStorage.setItem;let modeWrites=0;
    localStorage.setItem=(k,v)=>{if(k===STORAGE_MODE_RUN_KEY&&++modeWrites===2)throw new Error("quota on final write");realSave(k,v);};
    el.btnMode.click();`);
  assert.equal(b.result("modeWrites"),2);
  assert.deepEqual(reflect(b),before);
  assert.deepEqual(b.result("state.parkedModePreps"),parked);
  assert.deepEqual(reflect(game(alt,store).b),before);
  assert.deepEqual(JSON.parse(store.get(key)).parkedModePreps,parked);
  assert.match(b.result("el.logTicker.textContent"),/원래 모드/);
  b.run("localStorage.setItem=realSave;el.btnMode.click()");
  assert.notEqual(reflect(b).mode,before.mode);
  b.run("el.btnMode.click()");
  assert.deepEqual(reflect(b),before);
 }
});
test("malformed v7 envelope falls back to v6; malformed v7 active data cannot erase valid parked peer",()=>{
 const {b,store}=game();
 openPrep(b,6,"aurorasea",818);
 const fixed=reflect(b);
 for(const invalid of ["{bad JSON",JSON.stringify({whatever:true}),JSON.stringify({modeParkingEnabled:true,mode:"unknown"})]){
  store.set(key,invalid);
  const fromV6=game(alt,new Map(store)).b;
  assert.equal(reflect(fromV6).mode,"classic");
  assert.equal(reflect(fromV6).f,6);
  assert.equal(fromV6.result("state.modeParkingEnabled"),false);
 }
 store.delete(key);
 b.run("el.btnMode.click()");
 const save=JSON.parse(store.get(key));save.party={invalid:true};
 store.set(key,JSON.stringify(save));
 const again=game(alt,store).b;
 assert.deepEqual(again.result("[state.mode,state.stage]"),["endless",1]);
 assert.equal(JSON.parse(store.get(key)).parkedModePreps.classic.stage,6);
 again.run("el.btnMode.click()");
 assert.deepEqual(reflect(again),fixed);
});
test("parked object stays detached from active live party and enemy mutations",()=>{
 const {b,store}=game();openPrep(b,6,"abyssreef",712);
 b.run(`el.btnMode.click();const previous=state.parkedModePreps.classic;
   const prevJSON=JSON.stringify(previous);el.btnMode.click();
   state.party[0].hp-=7;state.enemies[0].atb+=3;`);
 assert.equal(b.result("JSON.stringify(previous)===prevJSON"),true);
 const adjusted=reflect(b);
 b.run("el.btnMode.click();el.btnMode.click();");
 assert.deepEqual(reflect(b),adjusted);
 assert.equal(b.result("JSON.stringify(previous)===prevJSON"),true);
 assert.equal(JSON.parse(store.get(key)).parkedModePreps.classic,undefined);
});
