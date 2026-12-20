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
function setDish(h,type="stew",turnsToAge=null){
 const data={
   stew:["glow_liver","chitin_marrow"],
   soda:["glow_liver","smoked_eel"],
   feast:["glow_liver","cloud_breast"],
   pot:["chitin_marrow","cloud_breast"],
 };
 const [a,b]=data[type];
 h.run(`
   initialize("sapforest",445);
   camp(2,"sapforest");
   const x=gain(${JSON.stringify(a)}), y=gain(${JSON.stringify(b)});
   addToPot(x.uid);addToPot(y.uid);el.btnCookNow.click();
   const dish=state.bag.find(p=>p.isDish);
   if(!dish)throw Error("missing native dish");
   const age=${turnsToAge==null?"dish.isPermanent?0:dish.freshness-1":turnsToAge};
   for(let i=0;i<age;i++)decayIngredientFreshness();
 `);
}
function enterAuto(h,n=3){
 h.run(`state.autoAdvance=true;camp(${n},"sapforest")`);
}
function phase(h){return h.result("state.phase");}
test("scheduled camp holds a naturally ripe healing dish and manual Start is never disabled",()=>{
 const h=boot(),storage=h.storage;
 setDish(h); enterAuto(h);
 const before=h.result("snapshot()"),checkBefore=JSON.stringify([...storage]);
 assert.equal(h.result("testAuto()"),true);
 assert.equal(phase(h),"prep");
 assert.deepEqual(h.result("snapshot()"),before);
 assert.equal(checkBefore,JSON.stringify([...storage]));
 assert.match(h.result("el.prepMsg.textContent"),/숙성 절정 \(⏳1\).*직접 출격/);
 assert.equal(h.result("el.btnStartBattle.disabled"),false);
 h.run("el.btnStartBattle.click()");
 assert.equal(phase(h),"battle");
 assert.equal(h.result("state.bag[0].freshness"),1);
});
test("turning Auto on detects ripe soda, and turning off never consumes or sells",()=>{
 const h=boot();setDish(h,"soda");
 const before=h.result("snapshot()");
 h.run("el.btnAuto.click()");
 assert.equal(h.result("state.autoAdvance"),true);
 assert.equal(phase(h),"prep");
 assert.match(h.result("el.prepMsg.textContent"),/발효 탄산 절임/);
 h.run("el.btnAuto.click()");assert.equal(h.result("state.autoAdvance"),false);
 assert.doesNotMatch(h.result("el.prepMsg.textContent"),/자동 출격 대기/);
 assert.deepEqual(h.result("snapshot()"),before);
});
test("ordinary ferment peak, unripe dish, normal last-turn soup, permanent and spoiled dishes never stop Auto",()=>{
 const setups=[
   h=>h.run('initialize("sapforest",445);camp(2,"sapforest");const x=gain("glow_liver");while(x.freshness>1)decayIngredientFreshness();'),
   h=>setDish(h,"soda",1),
   h=>setDish(h,"pot"),
   h=>setDish(h,"feast"),
   h=>setDish(h,"stew",4)
 ];
 for(const arrange of setups){
  const h=boot();arrange(h);enterAuto(h);
  assert.equal(h.result("testAuto()"),true);
  assert.equal(phase(h),"battle");
 }
});
test("re-checks live inventory, so selling at existing peak price before timer permits departure",()=>{
 const h=boot();
 setDish(h);enterAuto(h);
 const gold=h.result("state.gold"),price=h.result("getSellPrice(state.bag[0])");
 h.run("sellItem(state.bag[0].uid)");
 assert.equal(h.result("state.gold"),gold+price);
 assert.equal(h.result("testAuto()"),true);
 assert.equal(phase(h),"battle");
});
test("moored boss/biome and existing full-bag scheduling stay as they were",()=>{
 for(const n of [10,11]){
  const h=boot();setDish(h);enterAuto(h,n);
  assert.equal(h.result("testAuto()"),false);
  assert.equal(phase(h),"prep");
 }
 const h=boot();setDish(h);
 h.run('["smoked_eel","chitin_marrow","river_roe","sulfur_flank","meteor_cartilage","seafoam_roe","obsidian_rib"].forEach(x=>gain(x));');
 assert.equal(h.result("state.bag.length"),8);
 enterAuto(h);
 assert.equal(h.result("testAuto()"),false);
 assert.equal(phase(h),"prep");
});
test("after initial hold, sale and one manual click skip only that floor; next normal camp automatically starts",()=>{
 const h=boot();setDish(h);enterAuto(h);
 assert.equal(h.result("testAuto()"),true);
 assert.equal(phase(h),"prep");
 h.run('const startGold=state.gold; sellItem(state.bag[0].uid); const saleGold=state.gold-startGold;el.btnStartBattle.click();');
 assert(h.result("saleGold")>0);
 assert.equal(phase(h),"battle");
 enterAuto(h,4);
 assert.equal(h.result("testAuto()"),true);
 assert.equal(phase(h),"battle");
});
