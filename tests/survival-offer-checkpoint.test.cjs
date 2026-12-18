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
    function prepareTen(mode="classic", scout=true) {
      state.mode=mode;
      startInBiome("saltflats");
      state.gold=100; // controlled, affordable roster at the late camps of this zone
      const first=scout?"marco":"kain";
      state.shopCandidates=[first,"serin","bram"];
      if(!choose(first)||!choose("serin"))throw Error("could not pay for camp roster");
      camp(9,"saltflats");
      // Two known Saltflats foods via the real feed action at a pre-boss camp.
      for(const p of state.party){
        for(const id of ["salt_scallop","smoked_eel"]){
          addIngredientToBag(id);
          feedMember(p.id,state.bag.find(x=>x.baseId===id).uid);
        }
      }
      camp(10,"saltflats");
      for(const p of state.party)p.hp=Math.round(p.maxHp*.85);
      saveRunState();
    }
    function offers() {
      return el.biomeChoiceCards.children.map(card =>
        Object.values(BIOMES).find(b=>card.innerHTML.includes(b.name)).id);
    }
    function progress() {
      return { stage:state.stage, phase:state.phase, biome:state.biomeId, gold:state.gold,
        hp:state.party.map(p=>[p.id,p.hp,p.maxHp]), bag:state.bag.map(i=>[i.baseId,i.freshness,i.qty,i.isPrime]),
        fallen:state.fallenCount, options:offers(), history:[...state.recentBiomes] };
    }
  `);
  return { run, state:()=>JSON.parse(run("JSON.stringify(progress())")), storage };
}

const KEY="gourmet_rogue_run_v6";
const json=(g,expression)=>JSON.parse(g.run("JSON.stringify("+expression+")"));
const pick=(g,id)=>g.run("el.eventChoices.children["+id+"].click()");
const reload=(g)=>boot(new Map(g.storage));
const settle=(g,id)=>g.run(`let queuedRandoms = [...(getBiomeTrait().freezeChance?[.9]:[]),.1,${(id+.25)/4}]; Math.random=()=>queuedRandoms.shift() ?? .9; testSettle();`);
const visible=(g)=>g.run('state.phase === "event" && !el.eventChoices.classList.contains("hidden")');
const eventName=(g)=>g.run("el.eventTitle.textContent");
const start=(g,seed)=>json(g,"fight("+seed+")");
const sampleSeed=(i)=>Math.imul(i+1,2654435761)>>>0;

function arrive(seed, eventIndex, mode="classic", biome="caldera"){
  const g=boot();
  g.run(`state.mode=${JSON.stringify(mode)}; startInBiome(${JSON.stringify(biome)});`);
  const first=start(g,seed^0xa5a5a5a5);
  if(first.phase!=="transition")return;
  g.run("Math.random=()=>.9; testSettle()");
  const prior=g.state();
  const second=start(g,seed);
  if(second.phase!=="transition")return;
  settle(g,eventIndex);
  assert.ok(visible(g));
  return { g, prior, first, second, arrival:g.state(), event:eventName(g) };
}

function laterFlow(g,choice,seed=.9){
  g.run(`Math.random=()=>${seed}`);
  pick(g,choice);
  return g.state();
}

function naturalResult(g, fightSeed){
  g.run('Math.random=()=>.9; el.btnEventContinue.click()');
  const next=g.state();
  start(g,fightSeed);
  if(g.run("state.phase")==="transition")g.run("Math.random=()=>.9; testSettle()");
  return {next, final:g.state()};
}

if(require.main===module){
  test("real 1F and 2F fights: opening all four choices saves exactly the 3F loot, gold, and remaining health",()=>{
    for(const mode of ["classic","endless"]){
      for(const idx of [0,1,2,3]){
        const t=arrive(12345,idx,mode);
        assert.ok(t, "baseline fights clear");
        assert.equal(t.prior.stage,2);
        assert.equal(t.arrival.stage,3);
        assert.ok(t.arrival.gold>t.prior.gold);
        assert.ok(t.second.drops.length>0);
        assert.ok(t.arrival.bag.length>0);
        assert.deepEqual(t.arrival.hp.map(([,hp])=>hp),t.second.hp.map(([,hp])=>hp));
        let restored=reload(t.g);
        assert.equal(eventName(restored),t.event);
        assert.equal(restored.run("el.eventChoices.children.length"),2);
        assert.ok(visible(restored));
        assert.deepEqual(restored.state(),t.arrival);
        restored.run("el.btnEventContinue.click(); beginBattle()");
        assert.deepEqual(restored.state(),t.arrival);
        restored=reload(restored);
        assert.deepEqual(restored.state(),t.arrival);
        assert.equal(eventName(restored),t.event);
      }
    }
  });
  test("event choice is not pre-rolled, success/failure results cannot be taken twice or retried by reloading",()=>{
    const {g,arrival}=arrive(12345,0);
    const before=new Map(g.storage);
    for(const roll of [0.1,0.9]){
      const resumed=boot(new Map(before));
      assert.deepEqual(resumed.state(),arrival);
      const prize=laterFlow(resumed,1,roll);
      if(roll<.5){
        assert.ok(prize.gold>=arrival.gold+25);
        assert.deepEqual(prize.hp,arrival.hp);
      } else {
        assert.equal(prize.gold,arrival.gold);
        assert.ok(prize.hp[0][1]<arrival.hp[0][1]);
      }
      pick(resumed,1);
      assert.deepEqual(resumed.state(),prize);
      const next=reload(resumed), nextState=next.state();
      assert.equal(nextState.phase,"prep");
      for(const k of ["stage","gold","bag","hp","biome"])assert.deepEqual(nextState[k],prize[k]);
      assert.equal(next.run("state.cooksLeftThisStage"),1);
      assert.equal(next.run("state.party[0].fullness"),0);
    }
  });
  test("actual play without reload stays identical to play after restoring the offer",()=>{
    const {g}=arrive(12345,3);
    const recovered=reload(g);
    laterFlow(g,1);
    laterFlow(recovered,1);
    assert.deepEqual(naturalResult(recovered,1234),naturalResult(g,1234));
  });
  test("a settled offer starts the new camp without carrying the prior floor's spent budget",()=>{
    const g=boot();
    g.run('startInBiome("caldera")');
    assert.equal(start(g,1013904226^0xa5a5a5a5).phase,"transition");
    g.run("Math.random=()=>.9; testSettle()");
    g.run("let raws=state.bag.filter(x=>!x.isDish&&!x.isSpoiled); if(raws.length!==2)throw Error('two earned portions required'); raws.forEach(x=>addToPot(x.uid)); cookNow(); feedMember('bardo');");
    assert.equal(g.run("state.cooksLeftThisStage"),0);
    assert.equal(g.run("state.party[0].fullness"),2);
    assert.equal(start(g,1013904226).phase,"transition");
    settle(g,2);
    assert.ok(visible(g));
    const restored=reload(g);
    laterFlow(restored,1);
    const after=reload(restored);
    assert.equal(after.run("state.stage"),3);
    assert.equal(after.run("state.cooksLeftThisStage"),1);
    assert.equal(after.run("state.party[0].fullness"),0);
    assert.equal(after.run("state.phase"),"prep");
  });
  test("exiting an unresolved event cannot start battle behind it, and stale buttons cannot reuse an old offer",()=>{
    const {g}=arrive(12345,2);
    const before=g.state();
    g.run("let stale=el.eventChoices.children[1]; el.btnEventContinue.click(); beginBattle();");
    assert.deepEqual(g.state(),before);
    g.run("startNewRun(); stale.click()");
    assert.equal(g.run("state.stage"),1);
    assert.equal(g.run("state.gold"),15);
    assert.equal(JSON.parse(g.storage.get(KEY)).survivalOffer,null);
  });
  test("old, malformed or inconsistent local saves still enter preparation without phantom rewards",()=>{
    const {g}=arrive(12345,1);
    const original=JSON.parse(g.storage.get(KEY));
    for(const override of [undefined,{stage:4,id:"heatwave",settled:false},{stage:3,id:"other",settled:false},{stage:3,id:"heatwave",settled:"false"},{stage:2,id:"heatwave",settled:false}]){
      const saved=new Map(g.storage);
      saved.set(KEY,JSON.stringify({...original,survivalOffer:override}));
      const recovered=boot(saved);
      assert.equal(recovered.run("state.phase"),"prep");
      assert.equal(recovered.run("state.gold"),original.gold);
      assert.deepEqual(recovered.state().bag,g.state().bag);
    }
    const miss=new Map(g.storage);
    miss.set(KEY,JSON.stringify({...original,visitedEvents:[]}));
    assert.equal(boot(miss).run("state.phase"),"prep");
  });
  test("after the 10F two waves, a Marco destination followed by an unresolved event survives",()=>{
    const g=boot();
    g.run('prepareTen("classic",true)');
    assert.equal(start(g,12345).phase,"transition");
    assert.equal(g.run("state.subWave"),2);
    g.run("Math.random=()=>.9; testSettle()");
    assert.equal(g.run('state.phase'),"biomeChoice");
    const choice=g.state().options[0];
    g.run("let values=[.1,.56]; Math.random=()=>values.shift()??.9; el.biomeChoiceCards.children[0].click()");
    assert.equal(g.run('state.phase'),"event");
    assert.equal(g.run('state.biomeId'),choice);
    const after=g.state();
    assert.ok(after.hp.every(([,hp,max])=>hp===max));
    assert.ok(after.bag.length>0);
    const again=reload(g);
    for(const k of ["stage","phase","biome","hp","bag","gold","history"])assert.deepEqual(again.state()[k],after[k]);
    assert.equal(eventName(again),eventName(g));
  });
}

module.exports={boot,arrive,naturalResult,start,reload,eventName,laterFlow,sampleSeed};
