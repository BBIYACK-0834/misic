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


function prep(zone = "saltflats", f = 1) {
  const b = boot();
  b.run("initialize(" + JSON.stringify(zone) + ", 701857); camp(" + f + "," + JSON.stringify(zone) + ")");
  return b;
}
const expected = (label, min, max) => ({label,min,max});

test("opening Saltflats card shows actual terrain-adjusted range per enemy type and consumes no rolls", () => {
  const b = prep();
  const prior = b.result("snapshot()");
  b.run(`Math.random = () => { throw new Error("preview consumed a draw"); }; renderPartyTab();`);
  assert.deepEqual(b.result("snapshot()"),prior);
  assert.deepEqual(b.result("getCampPrimaryHitRanges(state.party[0])"),
    [expected("근",19,23),expected("원",21,25)]);
  assert.match(b.run("el.partyGrid.children[0].innerHTML"), /첫 웨이브 일반타 근 19–23 \/ 원 21–25/);
});

test("actual raw feeding updates the quote and defense-only food does not fake attack", () => {
  const b = prep();
  b.run(`serve("bardo","salt_scallop");`);
  assert.deepEqual(b.result("getCampPrimaryHitRanges(state.party[0])"),
    [expected("근",19,23),expected("원",21,25)]);
  b.run(`serve("bardo","aged_loin");`);
  assert.equal(b.run("state.party[0].atk"), 33);
  assert.deepEqual(b.result("getCampPrimaryHitRanges(state.party[0])"),
    [expected("근",28,32),expected("원",30,34)]);
  assert.match(b.run("el.partyGrid.children[0].innerHTML"), /근 28–32/);
});

test("actual stationary first Geyser shot matches interval endpoints and rounding", () => {
  for (const [roll,amount] of [[.01,19],[.99,23]]) {
    const b = prep("geysermarsh",6);
    b.run(`
      state.gold=25; state.shopCandidates=["kain"]; shopAction("kain");
      const q=state.party.find(p=>p.id==="kain");
      const ranges=getCampPrimaryHitRanges(q);
      beginBattle();
      const e=state.enemies[0]; q.x=e.x-300; q.y=e.y; q.atb=99;
      let i=0; Math.random = () => i++===0 ? ${roll} : .99;
      stepCombat(1/30);
    `);
    assert.deepEqual(b.result("ranges"), [expected("근",19,23),expected("원",23,27)]);
    assert.equal(b.run("state.floatTexts[0].text"), "-" + amount);
    assert.equal(b.run("state.enemies[0].maxHp-state.enemies[0].hp"), amount);
  }
});

test("pressure buff applies at the exact current HP gate, not guaranteed after combat changes", () => {
  const b = prep("caldera",6);
  b.run(`
    const p=state.party[0];
    const x=gain("ember_husk"),y=gain("onsen_yolk");
    addToPot(x.uid);addToPot(y.uid);el.btnCookNow.click();feedMember(p.id);
    p.hp=Math.ceil(p.maxHp*.8);const passing=getCampPrimaryHitRanges(p);
    p.hp--; const below=getCampPrimaryHitRanges(p);
  `);
  assert.equal(b.run("getPassiveStacks(p,'aug_pressure')"), 1);
  const [passing,below]=b.result("[passing,below]");
  assert.ok(passing[0].min>below[0].min);
  assert.ok(passing[1].max>below[1].max);
});

test("true fixed primary damage remains in ordinary quote; Nova crit and secondary effects remain distinct", () => {
  const b = prep();
  b.run(`
    const p=state.party[0]; p.atk=6;
    p.passives=[{id:"res_nova",isPrismatic:true}];
    state.enemies.forEach(e=>{e.def=900;e.hp=e.maxHp=320;});
    const ranges=getCampPrimaryHitRanges(p);
    beginBattle();
    const e=state.enemies[0]; p.x=e.x-50;p.y=e.y;p.atb=99;
    let d=0;Math.random=()=> d++===0?.01:.02;
    stepCombat(1/30);
  `);
  assert.deepEqual(b.result("ranges"),[expected("근",28,28),expected("원",28,28)]);
  // 4 min primary, crit round(4 × 1.8) = 7, fixed +24; Nova splash = 75% of 31.
  assert.equal(b.run("state.enemies[0].hp"), 289);
  assert.equal(b.run("state.enemies[1].hp"), 297);
  assert.equal(b.run("state.floatTexts[0].text"), "💥-31");
});

test("missing types, fallen hunters, and non-prep phases do not invent quotes", () => {
  const b = prep();
  b.run(`const p=state.party[0];state.enemies[1].hp=0;`);
  assert.deepEqual(b.result("getCampPrimaryHitRanges(p)"),[expected("근",19,23)]);
  b.run(`p.hp=0;`);
  assert.equal(b.run("formatCampPrimaryHit(p)"),"");
  b.run(`p.hp=90;beginBattle();`);
  assert.equal(b.run("formatCampPrimaryHit(p)"),"");
});
