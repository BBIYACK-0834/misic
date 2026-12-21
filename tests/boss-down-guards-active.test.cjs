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

function atReinforcement(floor=10,biome="saltflats") {
  const b=boot();
  b.run(`initialize(${JSON.stringify(biome)},6170431);camp(${floor},${JSON.stringify(biome)});
    el.btnStartBattle.click();
    state.enemies.forEach(e=>e.hp=0);
    stepCombat(1/30);`);
  return b;
}

function strike(b,target=0) {
  return b.result(`(() => {
    const p=state.party[0], enemy=state.enemies[${target}];
    for(const e of state.enemies){e.x=966;e.y=201;e.atb=0;}
    const before=p.hp;
    p.x=560;p.y=240;p.atb=100;enemy.x=610;enemy.y=240;enemy.hp=1;
    Math.random=()=>.5;
    stepCombat(1/30);
    return [state.phase,el.hudStatus.textContent,p.hp,before,enemy.hp,state.enemies.filter(e=>e.hp>0).length];
  })()`);
}

test("first wave and initial native reinforcements retain the ordinary wave status", () => {
  const b=boot();
  b.run('camp(10,"saltflats");el.btnStartBattle.click();');
  assert.match(b.result("el.hudStatus.textContent"),/AI 전투 \(W1\/2\)$/);
  const after=atReinforcement();
  assert.match(after.result("el.hudStatus.textContent"),/AI 전투 \(W2\/2\)$/);
  assert.equal(after.result("state.enemies.filter(e=>e.isBoss).length"),1);
});

test("named boss dies by a native action, guards remain, hunter stays wounded, status and pickup re-render agree", () => {
  const b=atReinforcement();
  b.run("state.party[0].hp=42;");
  const [phase,hud,hp,before,dead,n]=strike(b);
  assert.equal(phase,"battle");assert.equal(before,42);assert.equal(hp,42);
  assert.equal(dead,0);assert.equal(n,2);assert.match(hud,/보스 쓰러짐, 호위 2마리 남음/);
  b.run("state.groundDrops.forEach(d=>collectDrop(d));");
  assert.match(b.result("el.hudStatus.textContent"),/보스 쓰러짐, 호위 2마리 남음/);
});

test("guard deaths decrement via hits; no actual boss-clear healing until final reinforcement is defeated and settled", () => {
  const b=atReinforcement();
  b.run("state.party[0].hp=42;");
  strike(b);const [phase,hud,hp]=strike(b,1);
  assert.equal(phase,"battle");assert.equal(hp,42);assert.match(hud,/호위 1마리 남음/);
  b.run("checkMonsterDeath(state.enemies[1]);");
  assert.match(b.result("el.hudStatus.textContent"),/호위 1마리 남음/);
  assert.doesNotMatch(strike(b,2)[1],/보스 쓰러짐/);
  b.run("stepCombat(1/30);");
  assert.equal(b.result("state.phase"),"transition");
  assert.equal(b.result("state.party[0].hp"),42);
  b.run("testSettle();");
  assert.deepEqual(b.result("[state.phase,state.stage,state.party[0].hp===state.party[0].maxHp]"),["prep",11,true]);
  assert.doesNotMatch(b.result("el.hudStatus.textContent"),/호위/);
});

test("when guards go down first, a still-living boss does not display the note", () => {
  const b=atReinforcement(50);
  assert.doesNotMatch(strike(b,1)[1],/보스 쓰러짐/);
  assert.equal(b.result("state.enemies[0].hp"),780);
  const result=strike(b);
  assert.equal(result[5],3);assert.match(result[1],/호위 3마리 남음/);
});

test("the reminder does not outlive a defeat or a fresh run after the boss", () => {
  const b=atReinforcement();
  assert.match(strike(b)[1],/호위 2마리 남음/);
  b.run("state.party[0].hp=0;stepCombat(1/30);");
  assert.equal(b.result("state.phase"),"ended");assert.doesNotMatch(b.result("el.hudStatus.textContent"),/호위/);
  b.run("startNewRun();");
  assert.equal(b.result("state.phase"),"prep");assert.doesNotMatch(b.result("el.hudStatus.textContent"),/호위/);
});
