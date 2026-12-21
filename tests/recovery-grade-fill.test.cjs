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
const assert=require("node:assert/strict");
const {test}=require("node:test");
const root=path.resolve(__dirname,"..");
function fixture(zone="saltflats",f=5){
 const b=boot(root);
 b.run(`
  startZone("${zone}",289173);prepare(${f},"${zone}");
  const broth=TAG_RECIPES.find(r=>r.name==="온천수 수란 탕"),stew=TAG_RECIPES.find(r=>r.name==="삭힌 발효 찜"),feast=TAG_RECIPES.find(r=>r.partyHealPct);
  function item(id,turns,prime=false,qty=1){
   addIngredientToBag(id,prime);
   const x=state.bag.findLast(k=>k.baseId===id&&!!k.isPrime===prime&&!k.isSpoiled);
   x.freshness=turns;x.qty=qty;return x;
  }
  function example(qty=1){
   const low=item("salt_scallop",1),high=item("salt_scallop",4,true,qty),other=item("aged_loin",2,false,qty);
   state.discoveredDishes.add(broth.name);switchTab("cook");return {low,high,other};
  }
  function option(){return el.recipeList.children[0]?.children.find(x=>x.className.includes("recipe-recovery-grade"));}
  function receipt(){return [state.gold,state.cooksLeftThisStage,state.potUids,state.bag.map(x=>[x.uid,x.qty]),[...state.discoveredDishes]];}
 `);
 return b;
}
test("regular fill uses its original pair; opt-in better pair has a sale-cost comparison and does not cook",()=>{
 const b=fixture();
 const q=b.result(`(()=>{
  const {low,high,other}=example(),pre=receipt();
  const text=option()?.textContent;
  el.recipeList.children[0].click();const usual=[...state.potUids];option().click();
  const post=receipt();
  return {usual,pre,post,text,low:low.uid,high:high.uid,other:other.uid,
   quoted:[getSellPrice(low)+getSellPrice(other),getSellPrice(high)+getSellPrice(other)]};
 })()`);
 assert.deepEqual(q.usual,[q.low,q.other]);
 assert.deepEqual(q.post[2],[q.high,q.other]);
 assert.deepEqual(q.pre.filter((_,i)=>i!==2),q.post.filter((_,i)=>i!==2));
 assert.ok(q.quoted[1]>q.quoted[0]);
 assert.match(q.text,new RegExp("★ → ★★★.*"+q.quoted[0]+" → "+q.quoted[1]+"G"));
});
test("highest grade heals more through the same real cook and feed buttons, without free stat or gold changes",()=>{
 const run=(up)=>{
  const b=fixture();
  return b.result(`(()=>{
   example();const p=state.party[0];p.hp=40;p.maxHp=180;
   if(${up})option().click();else el.recipeList.children[0].click();
   el.btnCookNow.click();const food=state.bag.find(x=>x.uid===state.selectedBagUid);
   feedMember(p.id,food.uid);return [food.healPct,p.hp,p.maxHp,state.gold,state.cooksLeftThisStage,state.bag.length];
  })()`);
 };
 assert.deepEqual(run(false),[.36,115,207,15,0,1]);
 assert.deepEqual(run(true),[.56,165,223,15,0,1]);
});
test("no option for undiscovered, non-recovery, equal-quality or spent cook",()=>{
 const b=fixture();
 const q=b.result(`(()=>{
  const {low,high,other}=example();low.freshness=4;
  const tie=getRecoveryGradeUpgrade(broth);
  low.freshness=1;state.discoveredDishes.delete(broth.name);
  const unknown=getRecoveryGradeUpgrade(broth);const non=TAG_RECIPES.find(x=>!x.healPct&&!x.partyHealPct);state.discoveredDishes.add(non.name);
  const noRecovery=getRecoveryGradeUpgrade(non);
  state.discoveredDishes.add(broth.name);state.cooksLeftThisStage=0;
  return [tie,unknown,noRecovery,getRecoveryGradeUpgrade(broth)];
 })()`);
 assert.deepEqual(q,[null,null,null,null]);
});
test("highest-star ties retain lower current sale-value inputs and preserve ripe ferment scoring",()=>{
 const b=fixture();
 const q=b.result(`(()=>{
  item("glow_liver",3);const aged=item("glow_liver",1,true),fresh=item("glow_liver",5);
  item("salt_scallop",2);state.discoveredDishes.add(stew.name);
  const best=getRecoveryGradeUpgrade(stew);
  return {aged:aged.uid,fresh:fresh.uid,valA:getSellPrice(aged),valF:getSellPrice(fresh),uid:best.uids[0],score:best.q.label};
 })()`);
 assert.ok(q.valA>q.valF);assert.equal(q.uid,q.fresh);assert.equal(q.score,"★★★");
});
test("conservative 8-slot guard hides a higher-grade pair that cannot open a slot",()=>{
 const b=fixture();
 const q=b.result(`(()=>{
  example(2);
  for(const id of ["ember_husk","smoked_eel","glow_liver","static_tendon","volt_gizzard"])item(id,3);
  renderCookTab();const no=!!option(),qty=state.bag.length;
  const x=state.bag.find(x=>x.baseId==="ember_husk");sellItem(x.uid);
  return [qty,no,state.bag.length,!!option()];
 })()`);
 assert.deepEqual(q,[8,false,7,true]);
});
test("a stale alternative button rechecks stock and never spends food or a cook",()=>{
 const b=fixture();
 const q=b.result(`(()=>{
  const {high}=example();const alt=option();el.recipeList.children[0].click();
  consumeOneFromStack(high.uid);
  const before=receipt();alt.click();return [before,receipt()];
 })()`);
 assert.deepEqual(q[0],q[1]);
});
test("native 1060×340 battle still launches through its normal button after the optional fill",()=>{
 const b=fixture("crevasse",6);
 const q=b.result(`(()=>{
  example();option().click();el.btnCookNow.click();
  feedMember(state.party[0].id);
  const result=fight(3596139);
  return [[canvas.width,canvas.height],result.phase,result.ticks];
 })()`);
 assert.deepEqual(q[0],[1060,340]);assert.ok(q[2]>0);
});
