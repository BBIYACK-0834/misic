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
      getContext: () => ({}), querySelectorAll: () => [],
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
  Object.assign(ctx,{testSettle() {
    const item=[...timers].find(([,t])=>t.delay===750);
    if(!item) throw Error("No victory timer");
    timers.delete(item[0]);item[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="caldera") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      Math.random=()=>.9; enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed); beginBattle();
      let steps=0;
      while(state.phase==="battle"&&steps++<5400) {
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,steps,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function choose(id) {
      switchTab("shop");
      const j=state.shopCandidates.indexOf(id);
      if(j<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[j].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function startInBiome(id) {
      const i=Object.keys(BIOMES).indexOf(id);
      if(i<0)throw Error("unknown biome "+id);
      const candidates=Object.keys(BIOMES).length;
      let n=0;
      Math.random=()=>n++===0?(i+.25)/candidates:.9;
      startNewRun();
      if(state.phase==="biomeChoice")el.biomeChoiceCards.children[0].click();
      if(state.biomeId!==id||state.phase!=="prep")throw Error("wrong biome");
    }
  `);
  return { run };
}


const json=(g,x)=>JSON.parse(g.run("JSON.stringify("+x+")"));
function install(g){
  g.run(`
    function forceHeatwave(stage) {
      const original=Math.random;
      Math.random=()=>.3;
      try { openSurvivalEvent(stage); } finally { Math.random=original; }
    }
    function heatwaveAt(stage) {
      const original=openSurvivalEvent;
      openSurvivalEvent=function(next){
        if(next!==stage)return original(next);
        const rng=Math.random;
        Math.random=()=>.3;
        try { original(next); } finally { Math.random=rng; }
      };
    }
    function forecastAt(i){
      const choice=el.eventChoices.children[i];
      const preview=choice?.children.find(x=>x.textContent?.includes("가방 예상"));
      return preview?{text:preview.textContent,title:preview.title}:null;
    }
    function reportPlan(){
      return {phase:state.phase,stage:state.stage,gold:state.gold,choices:state.shopCandidates.slice(),
        party:state.party.map(p=>[p.id,p.hp,p.maxHp]),bag:state.bag.map(i=>[i.uid,i.name,i.qty,i.freshness,!!i.isSpoiled,!!i.isPermanent,isFermentPeak(i),i.cat,!!i.isAgingDish])};
    }
    function inventoryResult(){
      return {spoiled:state.bag.filter(i=>i.isSpoiled).reduce((a,i)=>a+i.qty,0),
          ripe:state.bag.filter(i=>isFermentPeak(i)).reduce((a,i)=>a+i.qty,0),
          potent:state.bag.filter(i=>!i.isSpoiled).reduce((a,i)=>a+getSellPrice(i)*i.qty,0)};
    }
    function protectBardo(){
      const p=state.party.find(p=>p.id==="bardo");
      if(!p)return;
      const a=state.bag.filter(x=>!x.isDish&&!x.isSpoiled&&!isFermentPeak(x)).sort((a,b)=>(b.atk*2+b.def*2+b.hp*.1)-(a.atk*2+a.def*2+a.hp*.1))[0];
      if(a)feedMember(p.id,a.uid);
    }
    function earlySupport(){
      if(state.party.length>1||!state.shopCandidates.includes("serin"))return;
      if(state.gold<25){
        const sell=state.bag.filter(i=>!i.isSpoiled&&state.gold+getSellPrice(i)>=25).sort((a,b)=>getSellPrice(a)-getSellPrice(b))[0];
        if(sell)sellItem(sell.uid);
      }
      choose("serin");
    }
    function liquidateAndHire(){
      const before=state.gold;
      for(const x of [...state.bag])if(!x.isSpoiled){
        const qty=x.qty;
        for(let q=0;q<qty;q++)sellItem(x.uid);
      }
      const sale=state.gold-before, cash=state.gold, cost=getNextRecruitCost();
      const pick=["serin","arin","bram","mina","kain","marco","luna"].find(i=>state.shopCandidates.includes(i));
      const hire=pick&&choose(pick)?pick:null;
      return {sale,cash,cost,hire,after:state.gold};
    }
  `);return g;
}
const eventTitle=(g)=>g.run("el.eventTitle.textContent");
const snapshot=(g)=>json(g,"reportPlan()");
const observe=(g)=>json(g,"inventoryResult()");
const quote=(g,k)=>json(g,"forecastAt("+k+")");
const click=(g,k)=>g.run("el.eventChoices.children["+k+"].click()");
const counts=(before,days)=>({
  spoil:before.bag.filter(x=>!x[4]&&!x[5]&&x[3]<=days).reduce((n,x)=>n+x[2],0),
  ripe:before.bag.filter(x=>!x[4]&&!x[5]&&x[3]===days+1&&(x[7]==="ferment"||x[8])).reduce((n,x)=>n+x[2],0),
});
function tryEvent(boot,biome,seed,{at=3,choice=0,support=true,withNext=true}={}){
  const g=install(boot());
  g.run("startInBiome("+JSON.stringify(biome)+");heatwaveAt("+at+");");
  const previous=[];
  for(let floor=1;floor<at;floor++){
    if(floor>1&&support)g.run("earlySupport()");
    if(floor>1)g.run("protectBardo()");
    const step=(seed+Math.imul(floor,0x9e3779b1))>>>0, result=json(g,"fight("+step+")");
    previous.push(result);
    if(result.phase!=="transition")return {previous};
    if(floor+1===at){
      g.run("setSeed("+((step^0xb0fdcdd7)>>>0)+");const runDraw=Math.random;let freezeDraw=getBiomeTrait().freezeChance>0;Math.random=()=>{if(freezeDraw){freezeDraw=false;return runDraw()}return .05;};testSettle();");
    }else{
      g.run("state.visitedEvents.add(state.stage+1);setSeed("+((step^0xb0fdcdd7)>>>0)+");testSettle();");
    }
  }
  assert.equal(eventTitle(g),"이상 폭염 경보! (3일치 부패 위기)");
  const before=snapshot(g), prior=observe(g), forecasts=[quote(g,0),quote(g,1)];
  const predicted=[counts(before,3),counts(before,1)];
  const oldRipe=before.bag.filter(x=>x[6]).reduce((n,x)=>n+x[2],0);
  click(g,choice);
  const after=snapshot(g), verified=observe(g);
  // All previously peak, finite portions spoil under either actual heatwave choice.
  assert.equal(verified.spoiled-prior.spoiled,predicted[choice].spoil);
  assert.equal(verified.ripe,predicted[choice].ripe);
  assert.equal(oldRipe,prior.ripe);
  assert.equal(after.phase,"event");
  g.run("Math.random=()=>.9;el.btnEventContinue.click();");
  const hire=withNext?json(g,"liquidateAndHire()"):null;
  const subsequent=withNext?json(g,"fight("+((seed^0x7a2f5fa)>>>0)+")"):null;
  return {previous,before,prior,forecasts,predicted,after,verified,hire,subsequent};
}
function fixture(g,day){
  g.run("camp(4,'sporemire');");
  g.run("addIngredientToBag('ferment_tongue');addIngredientToBag('chitin_marrow');for(const x of state.bag)addToPot(x.uid);el.btnCookNow.click();");
  g.run("addIngredientToBag('ferment_tongue');addIngredientToBag('ferment_tongue');addIngredientToBag('smoked_eel');state.bag.find(x=>x.baseId==='smoked_eel').freshness=1;");
  g.run("addDishToBag(TAG_RECIPES.find(x=>x.preserveType==='permanent'),1,'★★');state.party[0].hp=100;");
  g.run("forceHeatwave("+day+");");
}
if(require.main===module){
 test("heatwave promises match actual left/right effects, serving counts and fermentation",()=>{
   for(const [k,days] of [[0,3],[1,1]]){
    const g=install(boot());fixture(g,4);
    const before=snapshot(g), expected=counts(before,days), p=quote(g,k);
    assert.match(p.text,new RegExp("새로 상함 "+expected.spoil+"인분"));
    assert.match(p.text,new RegExp("새로 숙성 절정 "+expected.ripe+"인분"));
    assert.equal(g.run("el.eventChoices.children.length"),2);
    const prior=observe(g);click(g,k);
    const after=snapshot(g), actual=observe(g);
    assert.equal(actual.spoiled-prior.spoiled,expected.spoil);
    assert.equal(actual.ripe,expected.ripe);
    assert.match(p.text,new RegExp("직후 가방 판매 합계 "+actual.potent+"G"));
    assert.equal(json(g,"liquidateAndHire()").sale,actual.potent);
    assert.equal(after.party[0][1], k===0?100:65);
    assert.equal(after.bag.find(x=>x[5])[3],99);
   }
 });
 test("permanent and already spoiled foods aren't counted; a mixed raw/aging dish shelf 4 can ripen under -3",()=>{
   const g=install(boot());fixture(g,4);
   g.run("state.bag.find(x=>x.baseId==='smoked_eel').freshness=0;convertToSpoiled(state.bag.find(x=>x.baseId==='smoked_eel')); forceHeatwave(4);");
   const p=quote(g,0);
   assert.match(p.title,/삭힌 발효 찜/);
   assert.doesNotMatch(p.title,/훈제 등살|탄화 향신 꼬치/);
   assert.match(p.text,/새로 상함 2인분.*새로 숙성 절정 1인분/);
 });
 test("preview reads neither randomness nor mutates bag or injury; other event choices show no forecast",()=>{
   const g=install(boot());fixture(g,4);
   const before=snapshot(g);
   g.run("Math.random=()=>{throw Error('unexpected RNG');};describeHeatwaveFoodEffects(3);describeHeatwaveFoodEffects(1);");
   assert.deepEqual(snapshot(g),before);
   g.run("Math.random=()=>.51;openSurvivalEvent(6);");
   assert.equal(quote(g,0),null);assert.equal(quote(g,1),null);
 });
 test("real native pickups can be evaluated before a forced 3F heatwave and the actual event advances",()=>{
   const r=tryEvent(boot,"caldera",2654435761,{choice:0,at:3,support:false});
   assert.equal(r.before.phase,"event");
   assert.match(r.forecasts[0].text,/가방 예상/);
   assert.equal(r.after.stage,3);
   assert.equal(r.subsequent.hp.length>0,true);
 });
 test("equal spoil counts can hide a different actual current-region sale total",()=>{
   const options={at:3,support:true};
   const wait=tryEvent(boot,"aurorasea",2654435761,{...options,choice:0});
   const march=tryEvent(boot,"aurorasea",2654435761,{...options,choice:1});
   assert.deepEqual(wait.predicted,[{spoil:1,ripe:0},{spoil:1,ripe:0}]);
   assert.match(wait.forecasts[0].text,/직후 가방 판매 합계 14G/);
   assert.match(wait.forecasts[1].text,/직후 가방 판매 합계 28G/);
   assert.equal(wait.hire.sale,14);
   assert.equal(march.hire.sale,28);
   assert.deepEqual(wait.after.party.map((p,i)=>p[1]-march.after.party[i][1]),[35,21]);
 });

 test("projected shop payment uses the first price when the actual event normalizes restored equal stacks",()=>{
   const g=install(boot());
   g.run("camp(4,'abyssreef'); addIngredientToBag('pearl_claw'); state.bag[0].freshness=4;");
   g.run("const clone={...state.bag[0],uid:state.uidCounter++,qty:2,sellPriceBase:999};state.bag.push(clone);forceHeatwave(4);");
   const first=g.run("getSellPrice({...state.bag[0],freshness:3})");
   assert.match(quote(g,1).text,new RegExp("직후 가방 판매 합계 "+first*3+"G"));
   click(g,1);
   assert.equal(g.run("state.bag.length"),1);
   assert.equal(g.run("state.bag[0].qty"),3);
   assert.equal(json(g,"liquidateAndHire()").sale,first*3);
 });

}
module.exports={boot,install,tryEvent};
