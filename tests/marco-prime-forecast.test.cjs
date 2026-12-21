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
function fixture(){
 const x=boot(root);
 x.run(String.raw`
  startZone("saltflats",9137);
  function realDeath(zone,roll,boss=false){
   prepare(boss?50:11,zone);
   state.groundDrops=[];state.floatTexts=[];
   state.subWave=boss?2:1;state.maxSubWaves=boss?2:1;
   state.dropsThisStage=1;
   state.enemies=spawnEnemiesForSubWave(state.stage,state.subWave);
   const e=state.enemies[0],old=Math.random;
   Math.random=()=>roll;
   e.hp=0;checkMonsterDeath(e);
   Math.random=old;
   const d=state.groundDrops[0];
   return d?[d.ingId,!!d.isPrime]:null;
  }
 `);
 return x;
}
test("absolute odds and the conditional full-clear quote use the upcoming ordinary enemy count",()=>{
 const b=fixture();
 const q=b.result(`["saltflats","abyssreef","crimsonfalls"].map(z=>[11,21,31].map(f=>getBiomePrimeForecast(BIOMES[z],f)))`);
 for(const [i,p] of [15,25,27].entries())
  for(const [j,n] of [3,5,6].entries()){
   assert.match(q[i][j],new RegExp("1마리 "+p+"%"));
   assert.match(q[i][j],new RegExp(n+"마리 모두 처치 시 1개 이상 드랍 약 "+Math.round((1-(1-p/100)**n)*100)+"%"));
  }
});
test("actual prime cutoffs, ordinary ranges and forced minimum remain unchanged",()=>{
 const b=fixture();
 const q=b.result(`["saltflats","abyssreef","crimsonfalls"].map((z,i)=>{
  const p=[.15,.25,.27][i];
  return [realDeath(z,p-.0001),realDeath(z,p+.0001),realDeath(z,p+.5001)];
 })`);
 for(const v of q){assert.equal(v[0][1],true);assert.equal(v[1][1],false);assert.equal(v[2],null);}
 const fallback=b.result(`(()=>{
  prepare(11,"saltflats");state.subWave=state.maxSubWaves=1;state.dropsThisStage=0;
  Math.random=()=>.999;
  for(const e of state.enemies){e.hp=0;checkMonsterDeath(e);}
  const expected=state.enemies.at(-1).dropTable.common;
  return {expected,drops:state.groundDrops.map(v=>[v.ingId,v.isPrime])};
 })()`);
 assert.deepEqual(fallback.drops,[[fallback.expected,false]]);
});
test("boss rare reward is not prime; the Marco cue is absent for boss packs",()=>{
 const b=fixture();
 const q=b.result(`[realDeath("crimsonfalls",.01,true),getBiomePrimeForecast(BIOMES.crimsonfalls,50)]`);
 assert.ok(q[0]);assert.equal(q[0][1],false);assert.equal(q[1],"");
});
test("preview math handles two fixed entrants and uniformly sampled extra types without RNG",()=>{
 const b=fixture();
 const q=b.result(`(()=>{
  let rolls=0;Math.random=()=>{rolls++;return .7;};
  const obj={trait:{primeBonus:.1},monsters:[{dropTable:{rareP:.2,rarePrime:true}},{dropTable:{rareP:.1,rarePrime:true}},{dropTable:{rareP:.4,rarePrime:false}}]};
  return [getBiomePrimeForecast(obj,11),rolls];
 })()`);
 assert.match(q[0],/1마리 0~30%.*3마리 모두 처치 시 1개 이상 드랍 약 53%/);
 assert.equal(q[1],0);
});
test("an actual Marco map card shows prime odds before the same click enters prep and the 1060×340 fight",()=>{
 const b=fixture();
 const q=b.result(`(()=>{
  state.gold=25;state.shopCandidates=["marco"];buy("marco");
  const normalSelect=pickCandidateBiomes;
  pickCandidateBiomes=()=>[BIOMES.abyssreef,BIOMES.crimsonfalls];
  state.visitedEvents.add(11);enterPrepStage(11);
  pickCandidateBiomes=normalSelect;
  const cards=el.biomeChoiceCards.children.map(x=>x.innerHTML);
  const before=state.phase;
  el.biomeChoiceCards.children[1].click();
  const next=state.phase,units=state.enemies.length;
  const result=fight(517008);
  return [cards,before,next,units,result.ticks,result.loot,[canvas.width,canvas.height]];
 })()`);
 assert.match(q[0][0],/1마리 25%.*드랍 약 58%/);
 assert.match(q[0][1],/1마리 27%.*드랍 약 61%/);
 assert.deepEqual(q.slice(1,4),["biomeChoice","prep",3]);
 assert.ok(q[4]>0);assert.deepEqual(q[6],[1060,340]);
});
test("opening and rendering the cards adds no RNG calls or resource mutations",()=>{
 const b=fixture();
 const q=b.result(`(()=>{
  state.stage=21;state.gold=71;state.bag=[];state.recentBiomes=["thundersteppe"];
  const before=JSON.stringify([state.bag,state.gold,state.recentBiomes,state.shopCandidates,sampleParty()]);
  let calls=0;Math.random=()=>{calls++;return .42;};
  openBiomeChoiceModal([BIOMES.abyssreef,BIOMES.crimsonfalls]);
  const after=JSON.stringify([state.bag,state.gold,state.recentBiomes,state.shopCandidates,sampleParty()]);
  return [calls,before===after,el.biomeChoiceCards.children.length];
 })()`);
 assert.deepEqual(q,[0,true,2]);
});
