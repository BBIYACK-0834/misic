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
    function fights(seed,settle=true,alreadyStarted=false) {
      if(!alreadyStarted){setSeed(seed);el.btnStartBattle.click();}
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
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}


function encounter(stage=6,size=3) {
  const a=boot();
  a.run(`
    initialize("saltflats",49369); camp(${stage},"saltflats");
    state.shopCandidates=["kain","arin","bram","mina","serin","luna","marco"];state.gold=390;
    if (${size} >= 2) shopAction("kain");
    if (${size} >= 3) shopAction("arin");
    if (${size} >= 4) shopAction("bram");
    if (${size} >= 5) shopAction("mina");
    beginBattle();
    const target=state.party[0], e=state.enemies[0];
    function lose(unit) {
      unit.hp=1;e.x=unit.x+20;e.y=unit.y;Math.random=()=>.5;
      enemyAct(e);
    }
    lose(target);
  `);
  return a;
}

test("real knockout permits one paid replacement at the surviving-roster threshold",()=>{
  const a=encounter();
  a.run("state.gold=44; shopAction('serin','replace')");
  assert.deepEqual(a.result("[state.gold,state.fallenCount,state.party[0].id,state.party[0].hp]"),[44,0,"bardo",0]);
  a.run("state.gold=45;shopAction('serin','replace')");
  assert.deepEqual(a.result("[state.gold,state.fallenCount,state.party[0].id,state.party[0].hp,state.party[0].atb,state.battleReplacementFloor]"),
    [0,1,"serin",115,60,6]);
  assert.deepEqual(a.result("[state.party[0].gridCol,state.party[0].gridRow]"),[1,1]);
});

test("already full roster can replace a dead slot without ever adding a sixth entry",()=>{
  const a=encounter(6,5);
  a.run("state.gold=100;shopAction('serin','replace')");
  assert.equal(a.run("state.party.length"),5);
  assert.deepEqual(a.result("[state.gold,state.fallenCount,state.party[0].id]"),[0,1,"serin"]);
});

test("paid casualty retains permadeath and later casualties are accounted exactly once on settlement",()=>{
  const a=encounter(10);
  a.run(`
    state.gold=45;shopAction("serin","replace");
    state.enemies.forEach(t=>t.hp=0);stepCombat(1/30);
    state.party[1].hp=0;
    state.enemies.forEach(t=>t.hp=0);stepCombat(1/30);testSettle();
  `);
  assert.deepEqual(a.result("[state.stage,state.fallenCount,state.party.map(p=>p.id)]"),[11,2,["serin","arin"]]);
});

test("the saved floor marker blocks another discount on same-floor reload and across first/second wave",()=>{
  const a=encounter(10);
  a.run(`
    state.gold=45;shopAction("serin","replace");
    state.enemies.forEach(t=>t.hp=0);stepCombat(1/30);
    state.party[1].hp=0;state.gold=45;
  `);
  assert.equal(a.run("state.subWave"),2);
  assert.equal(a.run("getBattleReplacementOffer()"),null);
  a.run("saveRunState()");
  const again=boot(new Map(a.storage));
  again.run("beginBattle()");
  assert.deepEqual(again.result("[state.stage,state.battleReplacementFloor,getNextRecruitCost(),state.fallenCount]"),[10,10,70,1]);
});

test("after first replacement the old identity does not appear in that floor's shop reroll",()=>{
  const a=encounter(6);
  a.run("state.gold=70;shopAction('serin','replace');rollShopCandidates()");
  assert.equal(a.run("state.shopCandidates.includes('bardo')"),false);
  a.run("camp(7,'saltflats');Math.random=()=>.5;rollShopCandidates()");
  assert.equal(a.run("state.shopCandidates.includes('bardo')"),true);
});

test("ordinary hiring retains the old price; replacement stays a separate explicit action",()=>{
  const a=encounter();
  assert.deepEqual(a.result("[getNextRecruitCost(),getBattleReplacementOffer().cost]"),[70,45]);
  a.run("state.gold=45; shopAction('serin'); switchTab('shop')");
  assert.deepEqual(a.result("[state.gold,state.fallenCount]"),[45,0]);
  assert.match(a.run("el.shopCards.children.find(c=>c.innerHTML.includes('세린')).innerHTML"),/45G 전사 슬롯 보충/);
});

test("already open shop refreshes after a knockout and a changed cash threshold",()=>{
  const a=encounter();
  a.run(`
    state.party[0].hp=12; state.gold=44; switchTab("shop");
    const beforeShop = el.shopCards.children[0].innerHTML;
    lose(state.party[0]);
    const beforeCash = el.shopCards.children[0].innerHTML;
    state.gold=45; updateHud();
    const afterCash = el.shopCards.children[0].innerHTML;
  `);
  assert.doesNotMatch(a.run("beforeShop"),/전사 슬롯 보충/);
  assert.match(a.run("beforeCash"),/shop-replace-btn[^>]*disabled[^>]*>/);
  assert.doesNotMatch(a.run("afterCash"),/shop-replace-btn[^>]*disabled[^>]*>/);
});

test("stale replacement is not paid during a resolved wave gap, settlement or defeat",()=>{
  const a=encounter();
  a.run(`
    state.gold=99; switchTab("shop");
    const stale = el.shopCards.children.find(c=>c.innerHTML.includes('세린')).querySelector('.shop-replace-btn');
    state.enemies.forEach(e=>e.hp=0);
    stale.click();
  `);
  assert.deepEqual(a.result("[state.gold,state.fallenCount,getBattleReplacementOffer()]"),[99,0,null]);
  a.run('state.enemies[0].hp=1;state.phase="transition"; stale.click()');
  assert.deepEqual(a.result("[state.gold,state.fallenCount,getBattleReplacementOffer()]"),[99,0,null]);
  a.run('state.phase="battle";state.party.forEach(p=>p.hp=0); stale.click()');
  assert.deepEqual(a.result("[state.gold,state.fallenCount,getBattleReplacementOffer()]"),[99,0,null]);
});
