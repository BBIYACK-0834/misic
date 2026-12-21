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
const assert=require("node:assert/strict"),{test}=require("node:test");
const root=path.resolve(__dirname,"..");
function fixture(){
 const b=boot(root);
 b.run(`startZone("saltflats",7); state.discoveredDishes.add(GENERIC_STEW_NAME); prepare(5,"saltflats");
 const tank=state.party[0];tank.maxHp=200;tank.hp=50;
 addIngredientToBag("salt_scallop");addIngredientToBag("salt_scallop");const raw=state.bag[0];`);
 return b;
}
test("actual scheduled 350ms auto waits at exactly 25% with real two-copy stew ingredients",()=>{
 const b=fixture();
 b.run(`state.autoAdvance=true;enterPrepStage(5); const before=JSON.stringify({bag:state.bag,g:state.gold,c:state.cooksLeftThisStage,h:tank.hp});
 fireAutoTimer();`);
 assert.deepEqual(b.result(`[state.phase,el.prepMsg.textContent.includes("야전 미식 전골"),
  before===JSON.stringify({bag:state.bag,g:state.gold,c:state.cooksLeftThisStage,h:tank.hp})]`),["prep",true,true]);
});
test("auto toggle waits but manual start still bypasses the advisory",()=>{
 const b=fixture();
 b.run('el.btnAuto.click();const held=state.phase;el.btnStartBattle.click();');
 assert.deepEqual(b.result("[held,state.phase,state.cooksLeftThisStage,state.bag[0].qty,tank.hp]"),["prep","battle",1,2,50]);
});
test("a known valid alternative is available; never pauses for unopened recipe, a full stomach, or >25%",()=>{
 for(const setup of [
  'state.discoveredDishes.delete(GENERIC_STEW_NAME);','tank.fullness=1;','tank.hp=51;',
  'tank.hp=0;','state.cooksLeftThisStage=0;','state.stage=10;',
 ]){
  const b=fixture();b.run(setup+'el.btnAuto.click();');
  assert.equal(b.result('state.phase'),"battle",setup);
 }
});
test("once a recovery dish already exists or the bag is full, no new pause is applied",()=>{
 const a=fixture();a.run('addDishToBag(TAG_RECIPES.find(r=>r.healPct),1,"★★");el.btnAuto.click();');
 assert.deepEqual(a.result('[getCookableStewHold()==null,!el.prepMsg.textContent.includes("끓일 수 있어요")]'),[true,true]);
 const b=fixture();b.run('for(const id of ["aged_loin","smoked_eel","starlight_gel","prism_roe","cinder_nectar","dune_fin","amber_sap"]) addIngredientToBag(id); el.btnAuto.click();');
 assert.deepEqual(b.result("[state.bag.length,state.phase]"),[8,"battle"]);
});
test("one copy and spoiled raw do not count; a different recipe already in the pot is preserved",()=>{
 const a=fixture();a.run('consumeOneFromStack(raw.uid);el.btnAuto.click();');
 assert.equal(a.result("state.phase"),"battle");
 const b=fixture();b.run('convertToSpoiled(raw);el.btnAuto.click();');
 assert.equal(b.result("state.phase"),"battle");
 const c=fixture();c.run('addIngredientToBag("smoked_eel");addToPot(state.bag[1].uid);el.btnAuto.click();');
 assert.deepEqual(c.result("[state.phase,state.potUids[0]===state.bag[1].uid]"),["battle",true]);
});
test("compatible pot reservation remains unchanged and permits completing the same dish",()=>{
 const b=fixture();b.run('addToPot(raw.uid);el.btnAuto.click();');
 assert.deepEqual(b.result("[state.phase,state.potUids[0],state.potUids[1],raw.uid]"),["prep",b.result("raw.uid"),null,b.result("raw.uid")]);
 b.run('addToPot(raw.uid);el.btnCookNow.click();const d=state.bag[0];feedMember(tank.id,d.uid);el.btnStartBattle.click();');
 assert.deepEqual(b.result("[d.baseDishName,tank.eaten,state.cooksLeftThisStage,state.phase,tank.hp>50]"),["야전 미식 전골",1,0,"battle",true]);
});
test("released pending timer rechecks latest fullness and doesn't restore consumed cooking budget",()=>{
 const b=fixture();b.run('state.autoAdvance=true;enterPrepStage(5);tank.fullness=1;fireAutoTimer();');
 assert.deepEqual(b.result("[state.phase,tank.fullness,state.cooksLeftThisStage,state.bag[0].qty]"),["battle",1,1,2]);
});
