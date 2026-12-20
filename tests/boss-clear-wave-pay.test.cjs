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
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750), testAuto:()=>[...timers].some(([,t])=>t.delay===350) && (fire(350),true) });
  run(String.raw`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome; state.visitedEvents.add(floor); state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function shopAction(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      return true;
    }
    function initialize(zone,seed){
      setSeed(seed);
      const rng=Math.random,index=Object.keys(BIOMES).indexOf(zone);
      let first=true;
      Math.random=()=>first?(first=false,(index+.2)/Object.keys(BIOMES).length):rng();
      startNewRun();
      if(state.biomeId!==zone)throw Error("unexpected region");
      for(let f=2;f<=12;f++)state.visitedEvents.add(f);
      state.biomeTransitionDone.add(11);
    }
  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}
function fixture({zone="saltflats",floor=10,mode="classic",fails=false,transition=true}={}){
 return boot().result(`(()=>{
  initialize("${zone}",0x23456617);
  state.mode="${mode}";state.gold=100;state.shopCandidates=["serin","mina","luna"];shopAction("serin");
  state.gold=33;camp(${floor},"${zone}");state.visitedEvents.add(${floor+1});state.biomeTransitionDone.add(${floor+1});
  el.btnStartBattle.click();
  const stamp=()=>({gold:state.gold,w:state.subWave,phase:state.phase,floor:state.stage,party:state.party.map(x=>x.id)});
  const start=stamp(),oldR=Math.random;
  Math.random=()=>.9;
  let first=null,last=null,after=null,price=null,canHire=null,afterHire=null;
  if(${floor}%10===0){
   state.enemies.forEach(x=>x.hp=0);stepCombat(1/30);first=stamp();
  }
  if(${fails})state.party.forEach(x=>x.hp=0);
  else state.enemies.forEach(x=>x.hp=0);
  stepCombat(1/30);
  last=stamp();
  if(last.phase==="transition"&&${transition}){
   testSettle();after=stamp();price=getNextRecruitCost();
   if(state.phase==="prep"){
    const id=state.shopCandidates[0];
    shopAction(id,"buy");
    canHire=state.party.some(p=>p.id===id);
    afterHire=stamp();
   }
  }
  Math.random=oldR;
  return {start,first,last,after,price,canHire,afterHire,book:[...state.discoveredDishes],title:el.endTitle.textContent};
 })()`);
}

test("W1 has no payment; the selected final W2 in Saltflats pays the base and zoned premium",()=>{
 const x=fixture();
 assert.equal(x.start.gold,33);assert.equal(x.first.gold,33);
 assert.equal(x.first.w,2);assert.equal(x.first.phase,"battle");
 assert.equal(x.last.gold-x.first.gold,16);
});
test("fresh 11F camp can actually hire for 45G with remaining 4G",()=>{
 const x=fixture();assert.equal(x.price,45);assert.equal(x.after.floor,11);
 assert.equal(x.after.gold,49);assert.equal(x.canHire,true);assert.equal(x.afterHire.gold,4);
});
test("ordinary 9F Saltflats still pays its original 9G",()=>{
 const x=fixture({floor:9});
 assert.equal(x.first,null);assert.equal(x.last.gold-x.start.gold,9);
 assert.equal(x.after.floor,10);
});
test("losing final wave does not pay",()=>{
 const x=fixture({fails:true});assert.equal(x.last.gold,33);assert.equal(x.last.phase,"ended");
});
test("Stormeye start stipend is separate from the one successful W2 payment",()=>{
 const x=fixture({zone:"monsoonarch"});
 assert.equal(x.start.gold,38);assert.equal(x.first.gold,38);
 assert.equal(x.last.gold-x.first.gold,18);
});
test("higher floors honor the selected scope and preserve existing tier/region rounding",()=>{
 const x=fixture({zone:"meteorcrater",floor:50});
 assert.equal(x.last.gold-x.first.gold,56);
 assert.equal(x.after.gold,x.last.gold);
});
test("Classic 200F ends and keeps the trophy; spendable Endless award in scope",()=>{
 const x=fixture({zone:"crevasse",floor:200}),y=fixture({zone:"crevasse",floor:200,mode:"endless"});
 assert.equal(x.last.phase,"ended");assert.equal(x.last.gold,33);assert(x.book.includes("결정수 보석육"));
 assert.equal(y.last.gold-y.first.gold,428);
 assert.equal(y.after.floor,201);
});

function persistedPayout(kind) {
 return boot().result(`(()=>{
  initialize("saltflats",0x54b2c);camp(10,"saltflats");state.gold=33;
  state.firstBossPremiumPaid=true;saveRunState();
  const saved=JSON.parse(localStorage.getItem(STORAGE_RUN_KEY));
  if ("${kind}"==="legacy") {
   delete saved.firstBossPremiumPaid;
   localStorage.setItem(STORAGE_RUN_KEY,JSON.stringify(saved));
  }
  if ("${kind}"==="new") {
   startNewRun();camp(10,"saltflats");state.gold=33;
  } else loadRunState();
  const restored=state.firstBossPremiumPaid;
  el.btnStartBattle.click();state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
  state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
  return [restored,state.firstBossPremiumPaid,state.gold];
 })()`);
}
test("an already-paid 10F snapshot never repeats just the premium",()=>{
 assert.deepEqual(persistedPayout("paid"),[true,true,42]);
});
test("new runs or older saves missing the marker can earn their first premium",()=>{
 assert.deepEqual(persistedPayout("new"),[false,true,49]);
 assert.deepEqual(persistedPayout("legacy"),[false,true,49]);
});
