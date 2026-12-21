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
const alt=path.resolve(__dirname,"..");
const base=process.env.MISIC_FORECAST_STOCK?path.resolve(process.env.MISIC_FORECAST_STOCK):alt;
function fixture(root=alt,zone="saltflats",stage=7,fresh=2){
 const b=boot(root);
 b.run(`startZone(${JSON.stringify(zone)},613);prepare(${stage},${JSON.stringify(zone)});
  addIngredientToBag("chitin_marrow");addIngredientToBag("ferment_tongue");
  addToPot(state.bag[0].uid);addToPot(state.bag[1].uid);el.btnCookNow.click();
  const dish=state.bag.find(x=>x.isDish);
  if(dish.baseDishName!=="삭힌 발효 찜")throw Error("no real aged dish");
  dish.freshness=${fresh};state.selectedBagUid=dish.uid;switchTab("bag");`);
 return b;
}
test("normal age: a real two-freshness aged meal at 7F is gone by 10F; at 9F it reaches peak",()=>{
 const a=fixture();
 assert.match(a.result("el.bagDetailPanel.innerHTML"),/10F 보스 도달 시 이미 부패/);
 assert.deepEqual(a.result("getBossDishWindow(dish)"),{floor:10,wins:3,freeze:0,usable:0,peak:0,normalFreshness:0});
 const b=fixture(alt,"saltflats",9,2);
 assert.match(b.result("el.bagDetailPanel.innerHTML"),/10F 보스 도달 시 ⏳1 · 숙성 절정/);
 assert.deepEqual(b.result("getBossDishWindow(dish)"),{floor:10,wins:1,freeze:0,usable:1,peak:1,normalFreshness:1});
});
test("both cold regions agree with every true 3-cleared-floor aging path; forecasts match bag render",()=>{
 for(const zone of ["aurorasea","crevasse"]){
  const live=fixture(alt,zone,7,2);
  const q=live.result("getBossDishWindow(dish)");
  assert.equal(q.usable,.5);assert.equal(q.peak,.375);
  assert.match(live.result("el.bagDetailPanel.innerHTML"),/섭취 가능 50% · 숙성 절정 38%.*폭염 등 이벤트 제외/);
  let usable=0,peak=0;
  for(let mask=0;mask<8;mask++){
   const b=fixture(alt,zone,7,2);
   for(let i=0;i<3;i++){
    b.run(`Math.random=()=>${mask&(1<<i)?.3:.9};decayIngredientFreshness()`);
   }
   usable+=b.result("!dish.isSpoiled")?1:0;
   peak+=b.result("isFermentPeak(dish)")?1:0;
  }
  assert.equal(q.usable,usable/8);
  assert.equal(q.peak,peak/8);
 }
});
test("cold fractions under 1% are not shown as impossible",()=>{
 const b=fixture(alt,"aurorasea",1,1);
 assert.equal(b.result("getBossDishWindow(dish).usable"),1/512);
 assert.match(b.result("el.bagDetailPanel.innerHTML"),/섭취 가능 1% 미만 · 숙성 절정 1% 미만/);
 let rounds=0;
 for(const from of [2,5,8,9]){
  const q=fixture(alt,"crevasse",from,6);
  const o=q.result("getBossDishWindow(dish)"); assert.ok(o.usable<=1&&o.usable>=0);rounds+=o.wins;
 }
 assert.equal(rounds,16);
});
test("hide forecast for unprepared, boss same-floor, raw, permanent, non-heal and spoiled food",()=>{
 for(const phase of ["battle","transition","event","biomeChoice","ended"]){
  const b=fixture();b.run(`state.phase=${JSON.stringify(phase)};renderBagTab();`);
  assert.equal(b.result("getBossDishWindow(dish)"),null);
  assert.doesNotMatch(b.result("el.bagDetailPanel.innerHTML"),/보스 도달 시/);
 }
 for(const mutate of ["state.stage=10","dish.isDish=false","dish.isPermanent=true","dish.healPct=0;dish.partyHealPct=0","convertToSpoiled(dish)"]){
  const b=fixture();b.run(mutate);
  assert.equal(b.result("getBossDishWindow(dish)"),null,mutate);
 }
});
test("boss W1 to W2 uses no ingredient aging; Endless next target beyond 200 remains valid",()=>{
 const b=fixture(alt,"crevasse",10,1);
 b.run("beginBattle();state.enemies.forEach(e=>e.hp=0);stepCombat(1/30)");
 assert.equal(b.result("state.subWave"),2);
 assert.equal(b.result("dish.freshness"),1);
 assert.equal(b.result("getBossDishWindow(dish)"),null);
 const end=fixture(alt,"saltflats",9,2);
 end.run("state.mode='endless';prepare(209,'saltflats');switchTab('bag')");
 assert.equal(end.result("getBossDishWindow(dish).floor"),210);
});
test("event disclaimer is real: base heatwave can spoil a meal otherwise shown reaching boss",()=>{
 const b=fixture(alt,"caldera",9,2);
 assert.equal(b.result("getBossDishWindow(dish).usable"),1);
 assert.match(b.result("el.bagDetailPanel.innerHTML"),/폭염 등 이벤트 제외/);
 b.run('SURVIVAL_EVENTS.find(x=>x.id==="heatwave").choices[0].run()');
 assert.equal(b.result("dish.isSpoiled"),true);
 assert.equal(b.result("getBossDishWindow(dish)"),null);
});
test("reporting changes no RNG draw, storage snapshot, sale price or true recovery",()=>{
 const a=fixture(base,"sapforest",8,3),b=fixture(alt,"sapforest",8,3);
 const x="(()=>{let draws=0;Math.random=()=>{draws++;return .5};state.party[0].hp=41;const price=getSellPrice(dish);renderBagTab();feedMember('bardo',dish.uid);return [draws,price,sampleParty(),state.bag.length,JSON.parse(localStorage.getItem(STORAGE_RUN_KEY))];})()";
 assert.deepEqual(a.result(x),b.result(x));
});
test("start button clears the selected dish forecast even with the bag left open",()=>{
 const b=fixture(alt,"crevasse",7,2);
 assert.equal(b.result("state.activeTab"),"bag");
 assert.match(b.result("el.bagDetailPanel.innerHTML"),/10F 보스 도달 시/);
 b.run("el.btnStartBattle.click()");
 assert.equal(b.result("state.phase"),"battle");
 assert.doesNotMatch(b.result("el.bagDetailPanel.innerHTML"),/10F 보스 도달 시/);
 assert.match(b.result("el.bagDetailPanel.innerHTML"),/삭힌 발효 찜/);
});
