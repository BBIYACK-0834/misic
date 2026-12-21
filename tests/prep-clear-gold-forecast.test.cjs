"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = process.env.MISIC_GAME_ROOT || path.resolve(__dirname, "..");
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
    function gain(id,prime=false){
      spawnGroundDrop(id,620,235,prime);
      collectDrop(state.groundDrops.at(-1));
      const loot=state.bag.findLast(x=>x.baseId===id&&!x.isSpoiled&&!!x.isPrime===prime);
      if(!loot)throw Error("no usable loot "+id);
      return loot;
    }
    function serve(id,food,prime=false){
      const x=gain(food,prime);
      feedMember(id,x.uid);
    }
    function readParty(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.gridCol,p.gridRow,p.eaten,p.fullness,p.passives.map(x=>[x.id,x.stacks||1])]);
    }
    function shopAction(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      return true;
    }
    function snapshot(){
      return {floor:state.stage,biome:state.biomeId,phase:state.phase,gold:state.gold,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness]),
        currentBag:state.bag.map(p=>[p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isPrime,!!p.isSpoiled,getSellPrice(p)])};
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

function setup(zone,f,coins,mode="classic"){
 const b=boot();
 b.run(`
  initialize(${JSON.stringify(zone)},19); state.mode=${JSON.stringify(mode)};
  camp(${f},${JSON.stringify(zone)});state.gold=${coins};switchTab("shop");updateHud();
  function quote(){return [el.shopClearBudget.hidden,el.shopClearBudget.textContent];}
  function clearActual(){
    state.enemies.forEach(enemy=>enemy.hp=0);
    stepCombat(1/30);
  }
 `);
 return b;
}
test("prep quote uses ordinary exact clear gold and same-roster threshold; actual clear agrees",()=>{
 const b=setup("caldera",4,17);
 assert.deepEqual(b.result("quote()"),[false,"💰 이 층 클리어 시 기본 +7G: 17G → 24G · 다음 영입비 25G 기준 1G 부족 (인원 유지 시) · 출격·처치·전리품 골드 및 지출 제외"]);
 b.run("state.gold=18;updateHud()");
 assert.match(b.result("quote()[1]"),/\+7G: 18G → 25G.*기준 충족/);
 b.run("el.btnStartBattle.click();clearActual()");
 assert.deepEqual(b.result("[state.gold,state.phase,quote()]"),[25,"transition",[true,""]]);
});
test("2-wave boss only quotes final settlement; no payment during first wave",()=>{
 const b=setup("meteorcrater",10,20);
 assert.match(b.result("quote()[1]"),/두 웨이브 모두 격파 시 기본 \+10G: 20G → 30G/);
 b.run("el.btnStartBattle.click();clearActual()");
 assert.deepEqual(b.result("[state.gold,state.subWave,state.phase,quote()]"),[20,2,"battle",[true,""]]);
 b.run("clearActual()");
 assert.deepEqual(b.result("[state.gold,state.subWave,state.phase,quote()]"),[30,2,"transition",[true,""]]);
});
test("Start gold in Monsoonarch and clear gold have independent terms",()=>{
 const b=setup("monsoonarch",1,18);
 assert.match(b.result("quote()[1]"),/\+8G: 18G → 26G.*출격·처치·전리품 골드 및 지출 제외/);
 b.run("el.btnStartBattle.click()");
 assert.deepEqual(b.result("[state.gold,quote()]"),[23,[true,""]]);
 b.run("clearActual()");
 assert.equal(b.result("state.gold"),31);
});
test("regional, floor-tier and rounding examples at high floor pay what was displayed",()=>{
 const cases=[["saltflats",51,57],["meteorcrater",51,64],["caldera",51,50],["monsoonarch",11,14]];
 for(const [z,f,expected] of cases){
  const b=setup(z,f,40);
  const want=Math.round((6+Math.floor(f/4))*(1+Math.floor((f-1)/10)*.35)*b.result("getBiomeTrait().goldMult||1"));
  assert.equal(want,expected,z);
  assert.ok(b.result("quote()[1]").includes("기본 +"+expected+"G"),z);
  b.run("el.btnStartBattle.click();");
  const before=b.result("state.gold");
  b.run("clearActual();");
  assert.equal(b.result("state.gold")-before,want,z);
 }
});
test("sale, recruit and reroll alter current gold and price, with no fictitious following candidate",()=>{
 const b=setup("saltflats",4,20);
 b.run(`gain("salt_scallop",false); const a=state.bag.at(-1);
  const earned=getSellPrice(a);sellItem(a.uid);state.shopCandidates=["kain","marco","luna"];renderShopTab();`);
 const x=b.result("state.gold");
 assert.match(b.result("quote()[1]"),new RegExp(x+"G → "+(x+8)+"G"));
 b.run("el.btnShopReroll.click();");
 assert.equal(b.result("state.gold"),x-10);
 assert.match(b.result("quote()[1]"),new RegExp((x-10)+"G → "+(x-2)+"G"));
 b.run('state.shopCandidates=["kain"];shopAction("kain");');
 const y=b.result("state.gold");
 assert.equal(y,x-35);
 assert.match(b.result("quote()[1]"),new RegExp(y+"G → "+(y+8)+"G.*45G 기준"));
 assert.match(b.result("quote()[1]"),/인원 유지 시/);
 for(const phase of ["battle","transition","event","biomeChoice","ended"]){
  b.run("state.phase="+JSON.stringify(phase)+";updateHud();");
  assert.deepEqual(b.result("quote()"),[true,""],phase);
 }
});
test("Classic final shop has no spendable aftermath; Endless same floor retains real 493G settlement",()=>{
 const c=setup("saltflats",200,180);
 assert.match(c.result("quote()[1]"),/클리어 후 사용할 영입 자금은 없습니다/);
 c.run("el.btnStartBattle.click();clearActual();clearActual()");
 assert.deepEqual(c.result("[state.gold,state.phase,quote()]"),[180,"ended",[true,""]]);
 const e=setup("saltflats",200,180,"endless");
 assert.match(e.result("quote()[1]"),/모두 격파 시 기본 \+493G: 180G → 673G/);
 e.run("el.btnStartBattle.click();clearActual();clearActual()");
 assert.deepEqual(e.result("[state.gold,state.phase,quote()]"),[673,"transition",[true,""]]);
});
test("forecast is passive and uses no RNG, no cash mutation and no save changes",()=>{
 const b=setup("saltflats",7,24);
 assert.equal(b.result(`(()=>{
  const save=localStorage.getItem(STORAGE_RUN_KEY),snap=JSON.stringify(snapshot()),old=Math.random;
  Math.random=()=>{throw Error("unexpected RNG");};
  for(let i=0;i<9;i++)updateHud();
  Math.random=old;
  return save===localStorage.getItem(STORAGE_RUN_KEY)&&snap===JSON.stringify(snapshot());
 })()`),true);
});

test("earned kill and overflow gold do not change the ordinary clear quote or actual base",()=>{
 const b=setup("caldera",4,18);
 assert.match(b.result("quote()[1]"),/기본 \+7G: 18G → 25G/);
 b.run(`Object.keys(INGREDIENTS).filter(k=>k!=="ember_husk").slice(0,8).forEach(k=>gain(k));
  const actor=state.party[0];actor.passives=[{id:"leg_gold",label:"test"}];
  el.btnStartBattle.click();
  const target=state.enemies[0];target.x=actor.x+50;target.y=actor.y;target.hp=1;
  partyAct(actor);`);
 assert.equal(b.result("state.gold"),22);
 b.run(`spawnGroundDrop("ember_husk",810,220,false);collectDrop(state.groundDrops.at(-1));`);
 const afterOverflow=b.result("state.gold");
 assert.equal(afterOverflow,22+b.result('Math.round(INGREDIENTS.ember_husk.basePrice*.5)'));
 assert.deepEqual(b.result("quote()"),[true,""]);
 b.run("clearActual()");
 assert.equal(b.result("state.gold"),afterOverflow+7);
});
