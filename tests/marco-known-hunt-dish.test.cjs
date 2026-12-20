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

test("Marco scouting never reveals an undiscovered dish nor draws extra random numbers", () => {
  const b=boot();
  const [a,c,d]=b.result(`(() => {
    let calls=0;
    Math.random=()=>{calls++;return .5;};
    const before=state.discoveredDishes.size;
    openBiomeChoiceModal([BIOMES.prismcavern,BIOMES.cloudsea]);
    return [el.biomeChoiceCards.children.map(x=>x.innerHTML), calls, state.discoveredDishes.size-before];
  })()`);
  assert.equal(a.length,2);
  assert.ok(a.every(x=>!x.includes("발견한 현지 조합")&&!x.includes("온천수 수란 탕")&&!x.includes("빙결 신경 육회")));
  assert.equal(c,0);assert.equal(d,0);
});

function learn(a,b) {
  return `(() => {
    const x=gain(${JSON.stringify(a)}), y=gain(${JSON.stringify(b)});
    addToPot(x.uid);addToPot(y.uid);el.btnCookNow.click();
    return state.bag.findLast(x=>x.isDish)?.baseDishName;
  })()`;
}

test("cooking the known dish unlocks the assigned destination line, with single/party heal distinguished", () => {
  const b=boot();
  assert.equal(b.result(learn("quartz_plate","prism_roe")),"온천수 수란 탕");
  b.run('camp(2,"saltflats");');
  assert.equal(b.result(learn("pearl_claw","glow_liver")),"백년 숙성 사골곰탕");
  const [a,c,d]=b.result(`(() => {
    openBiomeChoiceModal([BIOMES.prismcavern,BIOMES.abyssreef,BIOMES.cloudsea]);
    return el.biomeChoiceCards.children.map(x=>x.innerHTML);
  })()`);
  assert.match(a,/발견한 현지 조합: 온천수 수란 탕 · 개인 회복/);
  assert.match(c,/발견한 현지 조합: 백년 숙성 사골곰탕 · 파티 회복/);
  assert.match(c,/두 종류의 전리품을 하나씩 모아 조리/);
  assert.doesNotMatch(d,/빙결 신경 육회|발견한 현지 조합/);
});

test("a learned offensive recipe is shown without incorrectly calling it a heal", () => {
  const b=boot();
  assert.equal(b.result(learn("zephyr_fin","cloud_breast")),"빙결 신경 육회");
  const html=b.result(`(() => {openBiomeChoiceModal([BIOMES.cloudsea]);return el.biomeChoiceCards.children[0].innerHTML;})()`);
  assert.match(html,/발견한 현지 조합: 빙결 신경 육회/);
  assert.doesNotMatch(html,/개인 회복|파티 회복/);
});

test("listed material pair resolves through actual cooking across all authored biomes", () => {
  const b=boot();
  const result=b.result(`Object.values(BIOMES).map(biome=>{
    state.bag=[];state.potUids=[null,null];camp(11,biome.id);
    const id=biome.monsters.map(m=>m.dropTable.common);
    const a=gain(id[0]), b=gain(id[1]);
    addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
    const stored=state.bag.find(x=>x.isDish);
    return [biome.id,stored?.baseDishName,getKnownLocalHuntDish(biome)?.name,
      !!(stored?.healPct||stored?.partyHealPct),state.bag.length];
  })`);
  assert.equal(result.length,22);
  assert.equal(result.filter(([, , ,heal])=>heal).length,7);
  for(const [zone,stored,shown,,left] of result){
    assert.ok(shown,zone);assert.equal(shown,stored,zone);assert.equal(left,1,zone);
  }
});

test("clicking the real destination still begins its camp, doesn't change inventory or invent a recipe", () => {
  const b=boot();
  b.run('camp(11,"saltflats");gain("salt_scallop");openBiomeChoiceModal([BIOMES.prismcavern,BIOMES.cloudsea]);');
  const before=b.result("snapshot()");
  b.run('el.biomeChoiceCards.children[1].click();');
  const after=b.result("snapshot()");
  assert.equal(after.phase,"prep"); assert.equal(after.biome,"cloudsea");assert.equal(after.floor,11);
  assert.equal(after.gold,before.gold);assert.deepEqual(after.currentBag,before.currentBag);
  assert.equal(b.result("state.discoveredDishes.size"),0);
});

test("the recipe uses the two representative ordinary enemies even if a third is defined", () => {
  const b=boot();
  b.result(learn("quartz_plate","prism_roe"));
  const r=b.result(`(() => {
    const [a,c] = BIOMES.prismcavern.monsters;
    const third = BIOMES.caldera.monsters[1];
    return [
      getKnownLocalHuntDish({monsters:[a,c,third]})?.name,
      getKnownLocalHuntDish({monsters:[a]})?.name ?? null,
    ];
  })()`);
  assert.deepEqual(r,["온천수 수란 탕",null]);
});
