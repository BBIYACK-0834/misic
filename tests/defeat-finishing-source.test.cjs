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
function scenario(zone="saltflats",floor=6){
 const b=boot(root);
 b.run(`
  startZone("${zone}",20429);prepare(${floor},"${zone}");
  function begin(){setSeed(3406);el.btnStartBattle.click();}
  function terminalStrike(type, wave2=false, mutual=false){
   const p=state.party[0];p.hp=3;p.atb=0;
   if(wave2){state.subWave=2;state.enemies=spawnEnemiesForSubWave(state.stage,2,true);}
   const e=state.enemies.find(x=>x.rangeType===type&&(!mutual||!x.isBoss));
   state.enemies=[e];e.x=p.x+42;e.y=p.y;e.atb=99;
   if(mutual){e.hp=1;p.passives=[{id:"aug_frostguard",stacks:1}];}
   stepCombat(1/30);stepCombat(1/30);
   return {cause:state.defeatCause,label:el.endDesc.textContent,name:e.name,hp:p.hp,enemy:e.hp,phase:state.phase};
  }
  function pulse(start=1){
   for(const p of state.party){p.hp=start;p.atb=0;}
   state.biomeTickClock=getBiomeTrait().hazardInterval-.01;
   stepCombat(1/30);
   return {cause:state.defeatCause,label:el.endDesc.textContent,phase:state.phase};
  }
 `);
 return b;
}
test("last ranged hit uses the actual attack source, damage and pre-hit HP",()=>{
 const b=scenario("aurorasea");
 const q=b.result('(begin(),terminalStrike("ranged"))');
 assert.equal(q.phase,"ended");assert.equal(q.hp,0);
 assert.equal(q.cause.kind,"enemy");assert.equal(q.cause.rangeType,"ranged");assert.equal(q.cause.name,q.name);
 assert.equal(q.cause.hpBefore,3);assert.ok(q.cause.damage>3);
 assert.ok(q.label.includes(q.name));assert.match(q.label,/원거리 공격.*피격 전 HP 3/);
 assert.doesNotMatch(q.label,/웨이브/);
});
test("losing a party member before the final defeat does not register a finishing cause",()=>{
 const b=scenario();
 const q=b.result(`(()=>{
  state.gold=25;state.shopCandidates=["arin"];buy("arin");begin();
  const p=state.party[0],a=state.party[1],e=state.enemies[0];
  p.hp=1;e.x=p.x+12;e.y=p.y;a.hp=a.maxHp;
  enemyAct(e);
  return [p.hp,a.hp,state.defeatCause,state.phase];
 })()`);
 assert.deepEqual(q,[0,180,null,"battle"]);
});
test("lava pulse labels the simultaneous loss of both final hunters, without making up a killer",()=>{
 const b=scenario("magmariver");
 const q=b.result(`(()=>{
  state.gold=25;state.shopCandidates=["luna"];buy("luna");begin();return pulse();
 })()`);
 assert.equal(q.phase,"ended");assert.deepEqual(q.cause,{kind:"burn",livingBeforePulse:2,wave:1});
 assert.match(q.label,/용암 화상으로 남은 헌터 2명/);
});
test("sulfur poison and antibody immunity remain separate outcomes",()=>{
 const a=scenario("sulfurbadlands"),b=scenario("sulfurbadlands");
 const a0=a.result("(begin(),pulse())");
 const b0=b.result(`(()=>{begin();state.party[0].passives=[{id:"antibody"}];return pulse();})()`);
 assert.equal(a0.phase,"ended");assert.equal(a0.cause.kind,"poison");assert.match(a0.label,/유황 독기/);
 assert.equal(b0.phase,"battle");assert.equal(b0.cause,null);
});
test("a boss-wave guard and simultaneous reflection death retain the actual incoming cause",()=>{
 const b=scenario("saltflats",10);
 const q=b.result('(begin(),terminalStrike("melee",true,true))');
 assert.equal(q.phase,"ended");assert.equal(q.hp,0);assert.equal(q.enemy,0);
 assert.equal(q.cause.kind,"enemy");assert.equal(q.cause.wave,2);
 assert.match(q.label,/2\/2 웨이브 · 호위.*근거리 공격/);
});
test("restart and the next battle clear any previous source; unsupported state does not get a guessed label",()=>{
 const b=scenario();
 const q=b.result(`(()=>{
  begin();const loss=terminalStrike("melee");
  el.btnModalReset.click();const reset=state.defeatCause;
  state.defeatCause={kind:"burn",livingBeforePulse:1,wave:1};begin();
  const refreshed=state.defeatCause;
  state.party[0].hp=0;stepCombat(1/30);
  return [loss.cause.kind,reset,refreshed,el.endDesc.textContent];
 })()`);
 assert.deepEqual(q.slice(0,3),["enemy",null,null]);assert.match(q[3],/^생재료/);
});
test("Classic completion never shows a previous defeat label or changes the victory text",()=>{
 const b=scenario("saltflats",200);
 const q=b.result(`(()=>{
  begin();state.defeatCause={kind:"burn",livingBeforePulse:1,wave:1};
  state.subWave=2;state.enemies.forEach(e=>{e.hp=0;});stepCombat(1/30);
  return [state.phase,el.endTitle.textContent,el.endDesc.textContent,[canvas.width,canvas.height]];
 })()`);
 assert.equal(q[0],"ended");assert.match(q[1],/200F 정복/);
 assert.doesNotMatch(q[2],/마지막 피해/);assert.deepEqual(q[3],[1060,340]);
});
