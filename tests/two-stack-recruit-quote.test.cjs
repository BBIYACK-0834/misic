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
const assert=require("node:assert/strict"), {test}=require("node:test");
const root=path.resolve(__dirname,"..");
const scenario=String.raw`
const hasNewQuote=typeof getTwoStackRecruitQuote==="function";
function oracle(){
 const cost=getNextRecruitCost(), gap=cost-state.gold;
 if(state.phase!=="prep"||cost===null||gap<=0||!state.shopCandidates.length)return null;
 const eligible=state.bag.map((x,i)=>({uid:x.uid,name:x.name,fresh:x.freshness,i,price:getSellPrice(x),qty:x.qty-state.potUids.filter(uid=>uid===x.uid).length,allow:!x.isSpoiled&&!x.isDish&&!x.isPrime})).filter(x=>x.allow&&x.qty>0);
 if(eligible.some(x=>x.price*x.qty>=gap))return null;
 const combos=eligible.flatMap((x,i)=>eligible.slice(i+1).map(y=>({first:x,second:y,total:x.price+y.price,cost})))
  .filter(x=>x.total>=gap).sort((a,b)=>a.total-b.total||a.first.i-b.first.i||a.second.i-b.second.i);
 return combos[0]||null;
}
function validateQuote(){
 const want=oracle();
 if(!hasNewQuote)return want;
 const got=getTwoStackRecruitQuote(), box=el.shopFundingQuote;
 if(!!want!==!!got||!!got===!!box.hidden)throw Error("quote presence");
 if(got){
  if(got.first.item.uid!==want.first.uid||got.second.item.uid!==want.second.uid||got.total!==want.total||
     !box.textContent.includes("+"+want.total+"G")||!box.textContent.includes("영입 후 "+(state.gold+want.total-want.cost)+"G")||
     ![want.first,want.second].every(q=>box.textContent.includes(q.name+" (⏳"+q.fresh+", "+q.price+"G)")))throw Error("quote differs from oracle "+box.textContent);
 }
 return want;
}
function saleThroughBag(uid){
 switchTab("bag");
 const i=state.bag.findIndex(x=>x.uid===uid);
 if(i<0||i>=8)throw Error("no visible native bag tile");
 const before=state.gold, price=getSellPrice(state.bag[i]);
 el.invGrid.children[i].click();
 document.getElementById("btn-sell-sel").click();
 if(state.gold-before!==price)throw Error("sale didn't match displayed price");
 return price;
}
function staged(zone,seed,f){
 state.mode=seed%2?"classic":"endless";startZone(zone,seed);prepare(f,zone);
 renderPartyTab=renderDpsMeter=()=>{};
 const [x,y]=BIOMES[zone].monsters;
 const ids=[x.dropTable.common,y.dropTable.common];
 addIngredientToBag(ids[0]);addIngredientToBag(ids[1]);
 state.gold=1000;state.shopCandidates=["arin","kain","serin"];buy("arin");buy("kain");
 const shortfall=Math.max(...state.bag.map(getSellPrice))+1,cost=getNextRecruitCost();
 state.gold=Math.max(0,cost-shortfall);
 switchTab("shop");
 const q=validateQuote();
 if(!q)throw Error("no funded staged quote in "+zone+" "+f);
 const before=state.gold, quote=[q.first.price,q.second.price,q.total,cost], outBefore=sampleParty();
 saleThroughBag(q.first.uid);saleThroughBag(q.second.uid);
 buy("serin");
 const after=state.gold, out=fight((seed^0x4fbe44)>>>0);
 return {before,quote,after,outBefore,out};
}
`;
function live(){
 const b=boot(root);b.run(scenario);
 b.run(`startZone("abyssreef",81);prepare(5,"abyssreef");renderPartyTab=renderDpsMeter=()=>{};
 state.shopCandidates=["kain","serin","arin"];state.gold=25;buy("kain");
 const raw=(id,prime=false)=>{addIngredientToBag(id,prime);return state.bag.at(-1);};
 const first=raw("salt_scallop"),second=raw("smoked_eel");
 const enoughTwo=()=>{const cap=Math.max(getSellPrice(first),getSellPrice(second));state.gold=getNextRecruitCost()-cap-1;switchTab("shop");};
 enoughTwo();`);
 return b;
}
test("exact regional quote, no mutation and both manual sales match",()=>{
 const b=live();
 assert.equal(b.result(`(() => {
 const snap=JSON.stringify({g:state.gold,b:state.bag,p:state.party});
 const quote=validateQuote();
 if(!quote || JSON.stringify({g:state.gold,b:state.bag,p:state.party})!==snap)return false;
 const before=state.gold;
 saleThroughBag(first.uid);saleThroughBag(second.uid);
 return state.gold===before+quote.total&&el.shopFundingQuote.hidden&&state.bag.length===0;
 })()`),true);
});
test("quote retains enough of a reserved stack and rejects its last free copy",()=>{
 const b=live();
 b.run(`state.potUids=[first.uid,null];switchTab("shop"); const blocked=el.shopFundingQuote.hidden;
 addIngredientToBag(first.baseId);switchTab("shop");const has=!!validateQuote();
 state.potUids=[first.uid,first.uid];switchTab("shop");const bothBlocked=el.shopFundingQuote.hidden;`);
 assert.deepEqual(b.result("[blocked,has,bothBlocked]"),[true,true,true]);
});
test("no quote if a single ordinary raw stack can pay",()=>{
 const b=live();b.run(`addIngredientToBag(first.baseId);switchTab("shop");`);
 assert.equal(b.result("validateQuote()"),null);
});
test("no recommendation for prime, cooked or spoiled",()=>{
 const b=live();
 b.run(`consumeOneFromStack(second.uid);raw("smoked_eel",true);
 addDishToBag(TAG_RECIPES[0],1,"★★");const bad=raw("starlight_gel");convertToSpoiled(bad);switchTab("shop");`);
 assert.equal(b.result("validateQuote()"),null);
});
test("minimum quote and deterministic order at equal proceeds",()=>{
 const b=live();
 b.run(`const third=raw("aged_loin"); const fourth=raw("sulfur_flank");
 for(const x of [first,second,third,fourth])x.sellPriceBase=15;
 state.gold=20;switchTab("shop");const tie=validateQuote();
 first.sellPriceBase=19;switchTab("shop");const low=validateQuote();`);
 assert.equal(b.result("tie.first.uid===first.uid&&tie.second.uid===second.uid&&low.first.uid===second.uid&&low.second.uid===third.uid"),true);
});
test("no offers, already affordable, and real start all hide",()=>{
 const b=live();
 b.run(`const old=state.shopCandidates;
 state.shopCandidates=[];switchTab("shop");const noOffer=el.shopFundingQuote.hidden;
 state.shopCandidates=old;state.gold=45;switchTab("shop");const already=el.shopFundingQuote.hidden;
 enoughTwo();el.btnStartBattle.click();`);
 assert.deepEqual(b.result("[noOffer,already,state.phase,el.shopFundingQuote.hidden,el.shopFundingQuote.textContent]"),[true,true,"battle",true,""]);
});
test("an actual regional pair quote funds recruitment and native combat",()=>{
 const b=boot(root);b.run(scenario);
 const q=b.result(`staged("abyssreef",94612,12)`);
 assert.equal(q.before+q.quote[2]-q.quote[3],q.after);
 assert.equal(q.out.party.some(x=>x[0]==="serin"),true);
 assert.equal(q.out.ticks>0,true);
});
