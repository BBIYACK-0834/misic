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
function victory(seed=12345, mode="classic", scout=true, spent=false){
  const g=boot();
  g.run("prepareTen("+JSON.stringify(mode)+","+scout+")");
  if(spent)g.run(`addIngredientToBag("salt_scallop"); addIngredientToBag("smoked_eel");
    state.bag.forEach(i=>addToPot(i.uid)); cookNow(); feedMember("bardo");
    if(state.cooksLeftThisStage!==0||state.party[0].fullness!==2)throw Error("camp not spent");`);
  const before=g.state();
  const battle=JSON.parse(g.run("JSON.stringify(fight("+seed+"))"));
  assert.equal(battle.phase,"transition");
  assert.equal(g.run("state.subWave"),2);
  g.run("setSeed(56789); testSettle()");
  return { g,before,battle,settled:g.state() };
}
function reload(g) { return boot(new Map(g.storage)); }

if(require.main===module){
  test("both-wave boss settlement, gold, survivors, inventories and two ordered offers survive reload",()=>{
    for(const mode of ["classic","endless"]){
      const {g,before,settled}=victory(12345,mode);
      assert.equal(before.stage,10);
      assert.equal(settled.stage,11);
      assert.equal(settled.phase,"biomeChoice");
      assert.equal(settled.options.length,2);
      assert.equal(new Set(settled.options).size,2);
      assert.ok(settled.gold>before.gold);
      assert.ok(settled.bag.length>0);
      assert.ok(settled.hp.every(([,hp,max])=>hp===max));
      assert.deepEqual(settled.history,["saltflats"]);
      assert.deepEqual(reload(g).state(),settled);
      assert.deepEqual(reload(reload(g)).state(),settled);
    }
  });
  test("select once in the restored modal, then arrive with fresh camp limits and no double payout",()=>{
    const {g,settled}=victory();
    const h=reload(g);
    const chosen=settled.options[1];
    h.run("Math.random=()=>.9; const staleOther=el.biomeChoiceCards.children[0]; el.biomeChoiceCards.children[1].click(); staleOther.click()");
    const arrived=h.state();
    assert.equal(arrived.phase,"prep");
    assert.equal(arrived.biome,chosen);
    assert.equal(arrived.gold,settled.gold);
    assert.deepEqual(arrived.hp,settled.hp);
    assert.deepEqual(arrived.bag,settled.bag);
    assert.deepEqual(arrived.history,settled.history);
    assert.equal(h.run("state.cooksLeftThisStage"),1);
    assert.equal(h.run("state.party.every(p=>p.fullness===0)"),true);
    assert.equal(JSON.parse(h.storage.get(KEY)).biomeArrival,null);
    assert.equal(reload(h).state().biome,chosen);
  });
  test("choosing a region saves it even if the following survival event opens before camp save",()=>{
    const {g,settled}=victory(12345,"classic",true,true);
    const h=reload(g);
    h.run("Math.random=()=>0.1; el.biomeChoiceCards.children[0].click()");
    assert.equal(h.state().phase,"event");
    assert.equal(h.state().biome,settled.options[0]);
    const resumed=reload(h);
    assert.equal(resumed.state().phase,"prep");
    assert.equal(resumed.state().biome,settled.options[0]);
    assert.equal(resumed.state().gold,settled.gold);
    assert.deepEqual(resumed.state().history,settled.history);
    assert.equal(resumed.run("state.cooksLeftThisStage"),1);
    assert.equal(resumed.run("state.party.every(p=>p.fullness===0)"),true);
  });
  test("normal uninterrupted choice and automatic route do not add or change rewards",()=>{
    const scouted=victory();
    const g=scouted.g;
    g.run("Math.random=()=>.9; el.biomeChoiceCards.children[0].click()");
    assert.equal(g.state().biome,scouted.settled.options[0]);
    assert.equal(g.state().phase,"prep");
    assert.equal(g.state().gold,scouted.settled.gold);
    assert.deepEqual(g.state().bag,scouted.settled.bag);
    const automatic=victory(12345,"classic",false);
    assert.notEqual(automatic.settled.phase,"biomeChoice");
    assert.notEqual(automatic.settled.biome,"saltflats");
    assert.equal(JSON.parse(automatic.g.storage.get(KEY)).biomeArrival,null);
    assert.equal(reload(automatic.g).state().biome,automatic.settled.biome);
  });
  test("older normal saves and malformed chooser records do not reopen or choose an invalid route",()=>{
    const {g}=victory();
    const base=JSON.parse(g.storage.get(KEY));
    for(const marker of [undefined,{...base.biomeArrival,stage:21},
        {...base.biomeArrival,optionIds:["toString","saltflats"]},
        {...base.biomeArrival,optionIds:["skysea","skysea"]},
        {...base.biomeArrival,selectedId:"saltflats"}]){
      const h=boot(new Map([[KEY,JSON.stringify({...base,biomeArrival:marker})]]));
      assert.equal(h.state().stage,11);
      assert.equal(h.state().phase,"prep");
      assert.equal(h.state().options.length,0);
    }
  });
  test("reset while choosing discards this run checkpoint and old buttons",()=>{
    const {g}=victory();
    g.run("const stale=el.biomeChoiceCards.children[0]; el.btnReset.click(); stale.click()");
    assert.equal(g.state().stage,1);
    assert.equal(g.state().phase,"prep");
    assert.equal(JSON.parse(g.storage.get(KEY)).biomeArrival,null);
    assert.equal(reload(g).state().stage,1);
  });
}

module.exports={boot,victory,reload};
