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
const testRoot=path.resolve(__dirname,"..");
function fixture(zone="saltflats",f=6){
 const b=boot(testRoot);
 b.run(`
  startZone("${zone}",81732);prepare(${f},"${zone}");
  const setCourses=(n)=>{state.fullCourse=Object.fromEntries(FULL_COURSE_SLOTS.slice(0,n).map(x=>[x.id,"registered"]));};
  function listOffers(){state.shopCandidates=["serin","kain","bram"];switchTab("shop");}
  function quoteSerin(){
   listOffers();
   const html=el.shopCards.children[0].innerHTML;
   const q=html.match(/대신 최대 (\x5cd+) HP 회복/);
   return {quote:q?+q[1]:null,html};
  }
  function direct(){
   const e=state.party.find(x=>x.id==="serin"),p=state.party[0];
   state.battleStats[e.id]={dmg:0,heal:0};
   const hp=p.hp,enemy=state.enemies[0].hp;
   partyAct(e);
   return [state.battleStats[e.id].heal,p.hp-hp,enemy-state.enemies[0].hp];
  }
  function stockWound(hp,max){
   const p=state.party[0];p.hp=hp;p.maxHp=max;
  }
 `);
 return b;
}
test("shop quote matches first purchased Serin cast in 22 terrain/4 course combinations",()=>{
 const b=fixture();
 const y=b.result(`Object.keys(BIOMES).flatMap(zone=>[0,1,2,8].map(n=>{
  startZone(zone,902);prepare(6,zone);setCourses(n);state.gold=100;
  listOffers();stockWound(47,180);
  const quote=quoteSerin().quote;
  buy("serin");
  const stat=direct();
  return {zone,quote,cast:stat[0],effective:stat[1],n,atk:state.party[1].atk,remaining:state.gold};
 }))`);
 assert.equal(y.length,88);
 for(const x of y){
  const expected=x.zone==="sapforest"?(x.n>=2?43:36):(x.n>=2?34:29);
  assert.equal(x.atk,x.n>=2?20:17);
  assert.deepEqual([x.quote,x.cast,x.effective,x.remaining],[expected,expected,expected,75]);
 }
});
test("72% is an exact cutoff; the text states recovery replaces a normal attack",()=>{
 const b=fixture();
 const y=b.result(`(()=>{
  state.gold=25;listOffers();const html=quoteSerin().html;buy("serin");
  stockWound(71,100);const below=direct();
  stockWound(72,100);const equal=direct();
  stockWound(73,100);const above=direct();
  return [html,below,equal,above];
 })()`);
 assert.match(y[0],/HP 비율이 가장 낮은 생존 아군이 72% 미만이면 공격 대신 최대 29 HP 회복/);
 assert.deepEqual(y[1],[29,29,0]);
 assert.ok(y[2][2]>0&&y[3][2]>0);
 assert.deepEqual(y[2].slice(0,2),[0,0]);assert.deepEqual(y[3].slice(0,2),[0,0]);
});
test("target is the living ally with lowest HP ratio, not lowest absolute HP",()=>{
 const b=fixture();
 const y=b.result(`(()=>{
  state.gold=25;listOffers();buy("serin");
  state.party.push(instantiateHunter("kain",0,0),instantiateHunter("bram",1,0));
  state.party[3].hp=0;
  state.party[2].hp=50;state.party[2].maxHp=80;
  stockWound(100,250);
  return [direct(),state.party.map(p=>p.hp)];
 })()`);
 assert.deepEqual(y,[[29,29,0],[129,115,50,0]]);
});
test("quote is a nominal upper bound; already hurt allies never exceed max HP",()=>{
 const b=fixture("sapforest");
 const y=b.result(`(()=>{
  state.gold=25;listOffers();
  const h=quoteSerin().quote;
  buy("serin");stockWound(27,40);return [h,direct(),state.party[0].hp];
 })()`);
 assert.deepEqual(y,[36,[36,13,0],40]);
});
test("no extra quote on other roles or when no new-hire slot is available",()=>{
 const b=fixture();
 const y=b.result(`(()=>{
  state.gold=1;listOffers();
  const first=el.shopCards.children.map(c=>c.innerHTML);
  for(const name of ["kain","bram","arin","mina"])state.party.push(instantiateHunter(name));
  state.shopCandidates=["serin","marco"];switchTab("shop");
  const full=el.shopCards.children.map(c=>c.innerHTML);
  return {first,full};
 })()`);
 assert.match(y.first[0],/신규 영입:.*최대 29 HP 회복/);
 assert.doesNotMatch(y.first[1],/serin-shop-heal/);
 assert.doesNotMatch(y.first[2],/serin-shop-heal/);
 assert.doesNotMatch(y.full[0],/serin-shop-heal/);
 assert.match(y.full[0],/연쇄 계승/);
});
test("stepCombat still permits the heal from outside hostile attack range",()=>{
 const b=fixture();
 const y=b.result(`(()=>{
  state.gold=25;listOffers();buy("serin");
  stockWound(50,195);el.btnStartBattle.click();
  const s=state.party[1],p=state.party[0];
  s.atb=99;
  const d=Math.hypot(s.x-state.enemies[0].x,s.y-state.enemies[0].y);
  stepCombat(1/30);
  return {d,p:p.hp,rate:state.battleStats.serin.heal,real:[canvas.width,canvas.height]};
 })()`);
 assert.ok(y.d>330);assert.deepEqual([y.p,y.rate,y.real],[79,29,[1060,340]]);
});
test("the shop quote is read-only: rerenders do not alter economy, RNG or persistent choices",()=>{
 const b=fixture();
 const y=b.result(`(()=>{
  state.gold=45;listOffers();stockWound(57,190);setCourses(2);
  const old=Math.random;let random=0;Math.random=()=>{random++;return old();};
  const snap=()=>JSON.stringify([state.gold,state.shopCandidates,sampleParty(),state.fullCourse,state.cooksLeftThisStage,state.bag]);
  const before=snap(), quotes=[];
  for(let i=0;i<4;i++)quotes.push(quoteSerin().quote);
  return [quotes,before===snap(),random];
 })()`);
 assert.deepEqual(y,[[34,34,34,34],true,0]);
});
