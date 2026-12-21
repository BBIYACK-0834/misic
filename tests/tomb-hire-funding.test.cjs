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

const assert = require("node:assert/strict");
const test = require("node:test");
const alt = path.resolve(__dirname, "..");
const base = process.env.MISIC_BASE || alt;
const src = String.raw`const hasQuote=typeof getTombHireFundingQuote==="function";
function estimateFromNative(){
 const cost=getNextRecruitCost();
 if(cost===null||state.gold+30>=cost||state.bag.length<7)return null;
 const keys=Object.keys(INGREDIENTS);
 const monsters=BIOMES[state.biomeId]?.monsters;
 const local=monsters?.length?monsters.flatMap(m=>[[m.dropTable.common,.65/monsters.length],[m.dropTable.rare,.35/monsters.length]]):keys.map(id=>[id,1/keys.length]);
 const live={bag:state.bag,gold:state.gold,uid:state.uidCounter,select:state.selectedBagUid};
 const render=renderDeck,hud=updateHud,pulse=pulseBagTab,log=setLog;
 let chance=0,min=Infinity,max=0;
 try{
  renderDeck=updateHud=pulseBagTab=setLog=()=>{};
  for(const [first,p] of local)for(const second of keys){
   state.bag=live.bag.map(x=>({...x}));state.gold=live.gold+30;state.uidCounter=live.uid;
   addIngredientToBag(first);addIngredientToBag(second);
   if(state.gold>=cost)chance+=(.6*p)/keys.length;
   min=Math.min(min,state.gold-live.gold);max=Math.max(max,state.gold-live.gold);
  }
 }finally{
  Object.assign(state,{bag:live.bag,gold:live.gold,uidCounter:live.uid,selectedBagUid:live.select});
  renderDeck=render;updateHud=hud;pulseBagTab=pulse;setLog=log;
 }
 return {cost,chance:Math.min(chance,.6),safeMissing:cost-state.gold-15,min,max};
}
function inspectTomb(){
 const count=state.bag.length,type=state.biomeId,estimate=estimateFromNative();
 if(hasQuote){
  const app=getTombHireFundingQuote();
  if(estimate?.chance>0){
   if(!app||app.cost!==estimate.cost||app.safeMissing!==estimate.safeMissing||Math.abs(app.chance-estimate.chance)>1e-11)throw Error("native odds mismatch");
   const pct=Math.round(app.chance*1000)/10;
   if(!el.eventChoices.children[0].innerHTML.includes(pct+"%로 "+app.cost+"G"))throw Error("missing modal quote");
   if(el.eventChoices.children[1].innerHTML.includes("자동 처분"))throw Error("wrong choice quoted");
  }else if(app!==null||el.eventChoices.children[0].innerHTML.includes("자동 처분"))throw Error("misleading unnecessary quote");
 }
 return {count,type,gold:state.gold,next:getNextRecruitCost(),estimate,party:sampleParty(),bag:state.bag.map(x=>[x.baseId||x.baseDishName,x.freshness,x.qty,!!x.isPrime])};
}
function forcedTomb(f){
 const i=SURVIVAL_EVENTS.findIndex(e=>e.id==="tomb");
 const save=Math.random;try{Math.random=()=>(i+.25)/SURVIVAL_EVENTS.length;openSurvivalEvent(f);}
 finally{Math.random=save;}
}
function setupBag(z,slots){
 const names=BIOMES[z].monsters.map(m=>m.dropTable.common);
 const filler=Object.keys(INGREDIENTS).filter(k=>!names.includes(k));
 for(const id of [names[0],...filler.slice(0,slots-1)])addIngredientToBag(id);
 if(state.bag.length!==slots)throw Error("bad bag");
}
function staged(z,seed,profile,choice){
 const i=profile==="early"?0:profile==="mid"?1:2,[f,count,slots,cash]=[[8,2,7,4],[14,3,8,23],[21,4,8,38]][i];
 state.mode=seed%2?"classic":"endless";startZone(z,seed);prepare(f,z);
 renderPartyTab=renderDpsMeter=()=>{};
 state.gold=170;state.shopCandidates=["arin","serin","kain"];buy("arin");if(count>=3)buy("serin");if(count>=4)buy("kain");
 state.gold=cash;setupBag(z,slots);
 state.party.forEach((p,k)=>{p.hp=Math.floor(p.maxHp*(k===0?.72:.80));});
 state.visitedEvents.add(f+1);forcedTomb(f);
 const q=inspectTomb();
 setSeed(seed^0xba442662);
 el.eventChoices.children[choice==="risk"?0:1].click();
 const equity=[state.gold,state.gold>=q.next,sampleParty(),el.eventOutcomeText.textContent];
 el.btnEventContinue.click();if(state.phase!=="prep")throw Error("no camp");
 const before=state.party.length;
 // Compare immediate cash funding only; do not sell remaining ingredients in either arm.
 const id=state.shopCandidates[0];if(id&&state.gold>=q.next)buy(id);
 const acquired=state.party.length!==before;
 const r=fight((seed^Math.imul(f,0x793d16))>>>0);delete r.loot;delete r.heal;
 return {f,q,equity,acquired,r};
}
`;
function b(dir,z="abyssreef",f=14){
 const x=boot(dir);
 x.run(src);
 x.run(`startZone(${JSON.stringify(z)},6437);prepare(${f},${JSON.stringify(z)});state.autoAdvance=false;`);
 return x;
}
function buyCount(x,n,g){x.run(`state.gold=170;state.shopCandidates=["arin","serin","kain"];for(const id of ["arin","serin","kain"].slice(0,${n}-1))buy(id);state.gold=${g};`);}
function open(x,n,g,slots,zone){
 buyCount(x,n,g);x.run(`setupBag(${JSON.stringify(zone)},${slots});forcedTomb(state.stage);`);
}
test("30G funding gap and 7-slot partial probability enumerated by actual pickup outcomes",()=>{
 const q=b(alt,"abyssreef",8);open(q,2,4,7,"abyssreef");
 const p=q.result("getTombHireFundingQuote()"),truth=q.result("estimateFromNative()");
 assert.ok(Math.abs(p.chance-0.14318181818181805)<1e-12);
 assert.ok(Math.abs(p.chance-truth.chance)<1e-12);
 assert.equal(p.cost,45);assert.equal(p.safeMissing,26);
 assert.match(q.result("el.eventChoices.children[0].innerHTML"),/14\.3%로 45G/);
 assert.equal(truth.min,30);assert.equal(truth.max,44);
});
test("actual event cash, funded purchases and identical-stock mode",()=>{
 for(const [seed,profile,choice,expectedGold,expectedAcquire] of [
  [1822422848,"early","risk",46,true],
  [1817335155,"mid","risk",64,false],
  [1831242594,"late","safe",53,false],
 ]){
  const expr=`staged("abyssreef",${seed},"${profile}","${choice}")`;
  const a=b(alt).result(expr);
  assert.equal(a.equity[0],expectedGold);
  assert.equal(a.acquired,expectedAcquire);
  if(base!==alt)assert.deepEqual(a,b(base).result(expr));
 }
});
test("the odds helper is read-only and does not sample RNG",()=>{
 const q=b(alt,"crevasse",14);open(q,3,23,8,"crevasse");
 const fields="[state.party,state.bag,state.potUids,state.uidCounter,state.selectedBagUid,state.gold]";
 const before=q.result(fields);
 q.run("Math.random=()=>{throw Error('quote used RNG');}");
 assert.ok(q.result("getTombHireFundingQuote().chance")>0);
 assert.deepEqual(q.result(fields),before);
});
test("no redundant note with 6 slots, no cash gap, or full party",()=>{
 for(const [n,cash,slots] of [[3,23,6],[3,40,8],[5,21,8]]){
  const q=b(alt);buyCount(q,Math.min(n,4),cash);
  if(n===5)q.run("state.gold=100;state.shopCandidates=['mina'];buy('mina');");
  q.run(`setupBag("abyssreef",${slots});forcedTomb(state.stage);`);
  assert.equal(q.result("getTombHireFundingQuote()"),null);
  assert.doesNotMatch(q.result("el.eventChoices.children[0].innerHTML"),/자동 처분/);
 }
});
test("no note for mathematically impossible funding, and exact upper 60% when every success covers",()=>{
 const a=b(alt,"caldera",8);open(a,3,0,7,"caldera");
 assert.equal(a.result("getTombHireFundingQuote()"),null);
 const q=b(alt,"saltflats",16);open(q,3,30,8,"saltflats");q.run("state.bag.forEach(convertToSpoiled);forcedTomb(16);");
 assert.ok(Math.abs(q.result("getTombHireFundingQuote().chance")-.6)<1e-11);
 assert.match(q.result("el.eventChoices.children[0].innerHTML"),/60%로 70G/);
});
test("other event menus do not get the Tomb funding note",()=>{
 const q=b(alt,"caldera",8);open(q,2,4,7,"caldera");
 for(const id of ["raiders","heatwave","waterfall_encounter"]){
  q.run(`Math.random=()=>(SURVIVAL_EVENTS.findIndex(e=>e.id===${JSON.stringify(id)})+.2)/SURVIVAL_EVENTS.length;openSurvivalEvent(8);`);
  assert.ok(q.result("el.eventChoices.children.every(x=>!x.innerHTML.includes('총')||!x.innerHTML.includes('영입비'))"));
 }
});
test("ordinary pickup, primes, Marco, regional flavor, tier, and fallback loot preserve payouts",()=>{
 function seq(dir,zone){
  const q=b(dir,zone,34);
  q.run(`state.gold=120;state.shopCandidates=["marco","arin","serin"];buy("marco");buy("arin");state.gold=23;
   setupBag(${JSON.stringify(zone)},7);
   addIngredientToBag(BIOMES[state.biomeId].monsters[0].dropTable.common,true);
   addIngredientToBag("pressure_jowl");addIngredientToBag("pressure_jowl",true);`);
  return q.result("[state.bag,state.gold,state.uidCounter]");
 }
 for(const z of ["ambercanyon","abyssreef","sporemire"]){assert.deepEqual(seq(base,z),seq(alt,z));}
 const q=b(alt);open(q,3,23,8,"abyssreef");q.run("state.biomeId='n_a';");
 const a=q.result("getTombHireFundingQuote()"),t=q.result("estimateFromNative()");
 assert.ok(a&&t&&Math.abs(a.chance-t.chance)<1e-10);
});
