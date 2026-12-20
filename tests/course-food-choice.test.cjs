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
      width: 1060, height: 340, children: [], dataset: {}, setAttribute() {},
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
  Object.assign(ctx,{ testSettle:()=>fire(750) });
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
    function fights(seed,settle=true) {
      setSeed(seed);el.btnStartBattle.click();
      let ticks=0;
      let bonus=null;
      const old=onBattleVictory;
      onBattleVictory=()=>{
        const count=state.groundDrops.length;
        old();
        if(state.groundDrops.length>count){
          const d=state.groundDrops[count];
          bonus=[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY];
        }
      };
      while(state.phase==="battle"&&ticks++<8000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid native arena");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      onBattleVictory=old;
      const enemyDrops=state.groundDrops.slice(0,state.groundDrops.length-(bonus?1:0)).map(d=>[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY]);
      const phase=state.phase, party=state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.hitCount]), lootCount=state.dropsThisStage;
      const g=state.gold,step=state.subWave;
      if(phase==="transition"&&settle){
        testSettle();
        state.groundDrops=state.groundDrops.filter(p=>!p.collected);
      }
      return {phase,ticks,step,party,enemyDrops,bonus,lootCount,goldBeforeSettle:g,after:settle?snapshot():null,rng:Math.random()};
    }

    function rankOffer(policy) {
      const picks={
        offer: [],
        serin: ["serin","mina","bram","arin","kain","luna","marco","bardo"],
        ranged: ["kain","marco","serin","bram","arin","luna","mina","bardo"],
        melee: ["bram","arin","mina","luna","kain","marco","serin","bardo"]
      }[policy];
      if (!picks.length) return state.shopCandidates[0];
      return picks.find(id=>state.shopCandidates.includes(id));
    }

  `);
  run(String.raw`
function courseCard(slot){
  switchTab("course");
  return el.courseGrid.children[FULL_COURSE_SLOTS.findIndex(s=>s.id===slot)];
}
function clickCourse(slot,key){
  const card=courseCard(slot);
  const buttons=card.children.filter(x=>x.className==="course-food-choice");
  if(buttons.length){
    (key?buttons.find(x=>x.dataset.food===key):buttons[0])?.click();
  }else{card.click();}
  return {buttons:buttons.map(x=>[x.dataset.food,x.textContent]),value:state.fullCourse[slot]||null};
}
function cookInputs(aa,bb){
  const a=state.bag.find(x=>x.baseId===aa&&!x.isSpoiled&&x.qty>0);
  const b=state.bag.find(x=>x.baseId===bb&&!x.isSpoiled&&(x!==a||x.qty>1));
  if(!a||!b||state.phase!=="prep"||state.cooksLeftThisStage<1)return false;
  switchTab("cook");addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
  return true;
}
function routeToCarpaccio(seed){
  initialize("caldera",seed);const trace=[];
  for(let k=1;k<=5;k++){
    const a=state.bag.find(x=>x.baseId==="onsen_yolk"&&!x.isSpoiled), b=state.bag.find(x=>x.baseId==="ember_husk"&&!x.isSpoiled);
    if(a)clickCourse("dessert");
    if(b)clickCourse("salad");
    if(cookInputs("onsen_yolk","ember_husk")){
      const dish=state.bag.find(x=>x.baseDishName==="고압 혈류 카르파초");
      if(!dish)throw Error("expected real recipe");
      feedMember("bardo",dish.uid);
      return {trace,floor:state.stage,atk:state.party[0].atk,saved:localStorage.getItem(STORAGE_COURSE_KEY)};
    }
    const won=fights((seed+k*0xc01d29)>>>0);
    trace.push([k,won.phase,won.enemyDrops.map(d=>[d[0],d[1]])]);
    if(won.phase!=="transition")break;
  }
  return null;
}
function routeToPrism(seed,bias){
  initialize("prismcavern",seed);
  const trace=[];
  for(let k=1;k<=4;k++){
    if(state.bag.some(x=>x.baseId==="prism_roe"&&!x.isSpoiled)){
      const stage=state.stage,bag=state.bag.map(x=>x.baseId),get=state.bag.find(x=>x.baseId==="prism_roe");
      const meatFirst=bias==="meat-first"?clickCourse("meat"):null;
      const main=clickCourse("main",bias==="reserve"?"prism_roe":undefined);
      const meat=meatFirst||clickCourse("meat");
      const filled=getCourseFilledCount();
      initialize("prismcavern",seed+0x198121);
      const ready={atk:state.party[0].atk,free:state.freeRerollAvailable};
      const pre=state.gold;
      el.btnShopReroll.click();
      const price=pre-state.gold;
      const run=fights((seed+k*0xbb471d)>>>0);
      return {trace,stage,bag,roeLife:get.freshness,main,meat,filled,ready,price,after:run};
    }
    const won=fights((seed+k*0x100109)>>>0);
    trace.push([k,won.phase,won.enemyDrops.map(d=>[d[0],d[1]])]);
    if(won.phase!=="transition")break;
  }
  return null;
}
  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

test("native Caldera → Prism keeps the shared carpaccio free for the other course",()=>{
  const h=boot();
  const value=h.result(`(() => {const caldera=routeToCarpaccio(1);const prism=routeToPrism(1,"reserve");return {caldera,prism}})()`);
  assert.equal(value.caldera.floor,2);
  assert.deepEqual(value.caldera.trace[0][2],[["onsen_yolk",true],["ember_husk",false]]);
  assert.deepEqual(value.prism.trace[0][2],[["quartz_plate",false],["prism_roe",false]]);
  assert.equal(value.prism.stage,2);
  assert.equal(value.prism.roeLife,1);
  assert.deepEqual(value.prism.main.buttons.map(([id])=>id),["고압 혈류 카르파초","prism_roe"]);
  assert.match(value.prism.main.buttons[0][1],/육류 가능/);
  assert.doesNotMatch(value.prism.main.buttons[1][1],/가능/);
  assert.equal(value.prism.main.value,"🔮 광채 알주머니");
  assert.equal(value.prism.meat.value,"🍳 고압 혈류 카르파초");
  assert.equal(value.prism.filled,4);
  assert.deepEqual(value.prism.ready,{atk:28,free:true});
  assert.equal(value.prism.price,0);
});

test("single-match card and recipe registration do not spend food or gold",()=>{
  const h=boot();
  h.run('initialize("prismcavern",1);fights(1+0x100109);');
  const before=h.result('snapshot()');
  assert.deepEqual(h.result('clickCourse("main")'),{buttons:[],value:"🔮 광채 알주머니"});
  assert.deepEqual(h.result('snapshot()'),before);
  assert.equal(h.result('getCourseFilledCount()'),1);
  assert.equal(JSON.parse(h.storage.get(h.run('STORAGE_COURSE_KEY'))).main,"🔮 광채 알주머니");
  assert.equal(boot(h.storage).result('getCourseFilledCount()'),1);
});

test("render only eligible keys, not a spoiled matching ingredient or irrelevant food",()=>{
  const h=boot();
  h.run('routeToCarpaccio(1);initialize("prismcavern",1);fights(1+0x100109);');
  const saved=h.result('snapshot()');
  assert.match(h.run('courseCard("main").innerHTML'),/영구 등록할 음식 선택/);
  assert.equal(h.result('state.fullCourse.main || null'),null);
  assert.deepEqual(h.result('snapshot()'),saved);
  h.run('convertToSpoiled(state.bag.find(x=>x.baseId==="prism_roe"));');
  assert.equal(h.result('courseCard("main").children.length'),0);
  assert.match(h.run('courseCard("main").innerHTML'),/고압 혈류 카르파초/);
  assert.doesNotMatch(h.run('courseCard("main").innerHTML'),/광채 알주머니|결정화 등딱지/);
});

test("stale whole-card and explicit-button handlers cannot register absent food or overwrite a saved choice",()=>{
  const h=boot();
  h.run('routeToCarpaccio(1);initialize("prismcavern",1);fights(1+0x100109);');
  const before=h.result('getCourseFilledCount()');
  h.run(`const card=courseCard("main");
    const roe=card.children.find(b=>b.dataset.food==="prism_roe");
    const carpaccio=card.children.find(b=>b.dataset.food==="고압 혈류 카르파초");
    sellItem(state.bag.find(b=>b.baseId==="prism_roe").uid);
    roe.click();
    if(state.fullCourse.main)throw Error("sold food registered from a stale button");
    carpaccio.click();
    roe.click();
  `);
  assert.equal(h.result("getCourseFilledCount()"),before+1);
  assert.equal(h.result("state.fullCourse.main"),"🍳 고압 혈류 카르파초");
  assert.equal(h.result("state.fullCourse.meat || null"),null);
  const past=boot();
  past.run(`initialize("prismcavern",1);fights(1+0x100109);
    const old=courseCard("main");
    feedMember("bardo",state.bag.find(x=>x.baseId==="prism_roe").uid);
    old.click();
  `);
  assert.equal(past.result("state.fullCourse.main || null"),null);
});

test("previously registered labels remain visible and never imply a filled slot can be moved",()=>{
  const h=boot();
  h.run('routeToCarpaccio(1);initialize("prismcavern",1);fights(1+0x100109);clickCourse("main","prism_roe");');
  const before=h.result('state.fullCourse');
  assert.equal(h.result('courseCard("main").children.length'),0);
  assert.match(h.run('courseCard("main").innerHTML'),/광채 알주머니.*영구 등록/);
  assert.doesNotMatch(h.result('courseCard("main").innerHTML'),/고압 혈류 카르파초/);
  h.run('courseCard("main").click()');
  assert.deepEqual(h.result('state.fullCourse'),before);
});
