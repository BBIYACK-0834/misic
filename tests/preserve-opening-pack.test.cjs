const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot(storage = new Map(), bootThird = null, bootThirdDraw = 5) {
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
  run(bootThird === null ? "Math.random = () => 0.9" :
    `{ let draw=0; Math.random=()=>draw++===${bootThirdDraw}?${bootThird}:.9; }`);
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
    function startCaldera() {
      Math.random=()=>1.1/Object.keys(BIOMES).length;
      startNewRun();
      if(state.biomeId!=="caldera") throw Error("Caldera expected");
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
    function seat(id) {
      renderFullCourseTab();
      const j=FULL_COURSE_SLOTS.findIndex(s=>s.id===id);
      el.courseGrid.children[j].click();
      return !!state.fullCourse[id];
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
    function chooseFirstRoute(draw, preference=[]) {
      let n=0;
      Math.random=()=>n++===0?draw:.9;
      startNewRun();
      const first=state.biomeId;
      if(state.phase==="biomeChoice"){
        const rank=(id)=>preference.indexOf(id)===-1?Infinity:preference.indexOf(id);
        const [one,two]=el.biomeChoiceCards.children;
        const second=Object.values(BIOMES).find(b=>b.id!==first && two.innerHTML.includes(b.name)).id;
        (rank(second)<rank(first)?two:one).click();
      }
      if(state.phase!=="prep")throw Error("route not fully selected");
      return {first,selected:state.biomeId,rngCalls:n};
    }
    function replayChoice(draw,seed,policy,preference=[],ceiling=6){
      const start=chooseFirstRoute(draw,preference);
      return {start,...playOpened(seed,policy,ceiling)};
    }
    function prepFirstRun(policy) {
      Math.random=()=>.9;
      testSettle();
      if(state.phase!=="prep")throw Error("expected scheduled prep");
      if(policy==="none")return;
      if(policy==="hire"&&state.party.length===1) {
        const items=state.bag.filter(i=>!i.isSpoiled).slice().sort((a,b)=>getSellPrice(b)-getSellPrice(a));
        for(const item of items){
          const n=item.qty;
          for(let i=0;i<n && state.gold<getNextRecruitCost();i++)sellItem(item.uid);
          if(state.gold>=getNextRecruitCost())break;
        }
        if(state.gold>=getNextRecruitCost()){
          const order=["serin","bram","kain","arin","mina","marco","luna"];
          const id=order.find(i=>state.shopCandidates.includes(i));
          if(id)choose(id);
        }
      }
      for(const item of [...state.bag]){
        if(item.isSpoiled)continue;
        for(let i=item.qty;i>0 && state.party.some(p=>p.hp>0&&p.fullness<MAX_FULLNESS);i--){
          const hero=state.party.find(p=>p.hp>0&&p.fullness<MAX_FULLNESS);
          feedMember(hero.id,item.uid);
        }
      }
    }
    function runStarter(id,seed,policy="solo",ceiling=6){
      startInBiome(id);
      return playOpened(seed,policy,ceiling);
    }
    function playOpened(seed,policy="solo",ceiling=6) {
      const rounds=[];
      for(let f=1;f<=ceiling;f++){
        const result=fight(((seed^Math.imul(f,1013904223))>>>0));
        rounds.push({...result,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd]),gold:state.gold});
        if(result.phase!=="transition"||f===ceiling)break;
        prepFirstRun(policy);
      }
      return {biome:state.biomeId,rounds,stage:state.stage,phase:state.phase};
    }
    function snapshotPack() {
      return state.enemies.map(e=>[e.id,e.sprite,e.rangeType,e.hp,e.maxHp,e.atk,e.atb,e.x,e.y]);
    }
    function stageSettleWithThird(roll) {
      let draw=0;
      Math.random=()=>draw++===5?roll:.9;
      testSettle();
      if(state.phase!=="prep")throw Error("expected real next camp after settlement");
    }
    function polishPrep() {
      for(const item of [...state.bag]){
        if(!item.isSpoiled&&state.party[0].fullness<MAX_FULLNESS)feedMember("bardo",item.uid);
      }
    }
    function honestF6(seed,third=.05,feed=true) {
      startInBiome("saltflats");
      const rounds=[];
      for(let f=1;f<=5;f++){
        const r=fight((seed^Math.imul(f,1013904223))>>>0);
        rounds.push(r);
        if(r.phase!=="transition")return {skip:"lost before F6",floor:f,rounds};
        if(f<5)prepFirstRun("solo");
      }
      stageSettleWithThird(third);
      if(state.stage!==6)throw Error("unexpected 6F route");
      if(feed)polishPrep();
      return {rounds,pack:snapshotPack(),party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd]),
        gold:state.gold,shop:[...state.shopCandidates]};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
function checkpointComparison(seed, first=.05, second=.95, feed=true) {
  const original=boot();
  const entry=original.read(`honestF6(${seed},${first},${feed})`);
  if(entry.skip)return entry;
  const newest=new Map(original.storage);
  const same=boot(new Map(newest),first), altered=boot(new Map(newest),second);
  const fn=`fight(${(seed^0x9b825a16)>>>0})`;
  const resting=g=>g.read("[state.stage,state.phase,state.bag.length,state.gold,state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd]),[...state.shopCandidates]]");
  return {entry,samePack:same.read("snapshotPack()"),newPack:altered.read("snapshotPack()"),
    baseRest:resting(same),newRest:resting(altered),
    originalFight:original.read(fn),sameFight:same.read(fn),newFight:altered.read(fn)};
}
module.exports={boot,checkpointComparison};


if(require.main===module) {
  const seed=3041712678;
  const real=()=>{const g=boot(); g.run(`honestF6(${seed},.05,true)`);return g;};

  test("natural first five floors, identical later fight: a loaded 6F scorpion never becomes an eel",()=>{
    const r=checkpointComparison(seed);
    assert.deepEqual(r.entry.rounds.map(x=>x.phase),Array(5).fill("transition"));
    assert.deepEqual(r.entry.pack.map(x=>x[1]),["scorpion","eel","scorpion"]);
    assert.deepEqual(r.entry.pack,r.newPack);
    assert.deepEqual(r.baseRest,r.newRest);
    assert.deepEqual(r.originalFight,r.sameFight);
    assert.deepEqual(r.originalFight,r.newFight);
    assert.deepEqual([r.newFight.phase,r.newFight.hp[0][1]],["transition",7]);
  });

  test("an originally drawn third eel is also preserved, rather than converting it to a default safe melee",()=>{
    const r=checkpointComparison(seed,.95,.05);
    assert.deepEqual(r.entry.pack.map(x=>x[1]),["scorpion","eel","eel"]);
    assert.deepEqual(r.newPack,r.entry.pack);
    assert.deepEqual(r.newFight,r.originalFight);
    assert.equal(r.newFight.phase,"ended");
  });

  test("same-floor reload still reconstructs HP, actions and wave 1, not a saved mid-battle roster",()=>{
    const g=real();
    const old=g.read("snapshotPack()");
    g.run(`beginBattle();state.enemies[2].hp=1;state.enemies[2].atb=0;
      saveRunState();`);
    const re=boot(g.storage,.95);
    assert.deepEqual(re.read("snapshotPack()"),old);
    assert.deepEqual(re.read("[state.phase,state.subWave]"),["prep",1]);
  });

  test("legacy checkpoint and wrong tier/emblem fields redraw once instead of inventing a historical pack",()=>{
    const base=real(),key=base.run("STORAGE_RUN_KEY");
    const snap=JSON.parse(base.storage.get(key));
    for(const corrupt of [
      undefined,
      {stage:7,biomeId:"saltflats",sprites:["scorpion","eel","scorpion"]},
      {stage:6,biomeId:"caldera",sprites:["scorpion","eel","scorpion"]},
      {stage:6,biomeId:"saltflats",sprites:["scorpion","eel","unknown"]},
      {stage:6,biomeId:"saltflats",sprites:["eel","eel","scorpion"]},
    ]){
      const storage=new Map(base.storage);
      storage.set(key,JSON.stringify({...snap,openingPack:corrupt}));
      const fallback=boot(storage,.95);
      assert.deepEqual(fallback.read("snapshotPack().map(p=>p[1])"),["scorpion","eel","eel"]);
      assert.deepEqual(JSON.parse(storage.get(key)).openingPack,
        {stage:6,biomeId:"saltflats",sprites:["scorpion","eel","eel"]});
    }
  });

  test("advancing through real victory settlement draws the next floor instead of reusing the old list",()=>{
    const g=real();
    const r=g.read(`fight(${(seed^0x9b825a16)>>>0})`);
    assert.equal(r.phase,"transition");
    g.run("stageSettleWithThird(.95)");
    assert.deepEqual(g.read("[state.stage,state.openingPack]"),
      [7,{stage:7,biomeId:"saltflats",sprites:["scorpion","eel","eel"]}]);
  });

  test("a real 10F first-wave pack persists but separate boss reinforcements and both waves are unchanged",()=>{
    const g=real();
    g.run(`{ let draw=0; Math.random=()=>draw++===4?.05:.9;enterPrepStage(10); }`);
    assert.deepEqual(g.read("snapshotPack().map(p=>p[1])"),["scorpion","eel","scorpion"]);
    const h=boot(g.storage,.95,4);
    assert.deepEqual(h.read("snapshotPack()"),g.read("snapshotPack()"));
    h.run("beginBattle(); state.enemies.forEach(e=>{e.hp=0;}); stepCombat(1/30);");
    assert.deepEqual(h.read("[state.subWave,state.maxSubWaves,state.enemies.map(e=>e.id),state.openingPack.sprites]"),
      [2,2,["boss-10-2","guard-10-0","guard-10-1"],["scorpion","eel","scorpion"]]);
  });

  test("new-run start forgets the saved opening pack and constructs fresh first floor",()=>{
    const g=real();
    g.run('startInBiome("caldera");');
    assert.deepEqual(g.read("[state.stage,state.openingPack.stage,state.openingPack.biomeId,state.openingPack.sprites.length]"),
      [1,1,"caldera",2]);
  });
}
