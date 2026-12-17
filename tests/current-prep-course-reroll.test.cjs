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
      return {phase:state.phase,steps,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.map(d=>[d.ingId,d.isPrime])};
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
    function prepare(seed) {
      startCaldera();
      const first=fight(seed);
      if(first.phase!=="transition")return {skip:"F1 not won"};
      Math.random=()=>.05; // 2F offers Marco/Luna/Arin, not the desired healer.
      testSettle();
      const loot=state.bag.find(i=>i.baseId==="onsen_yolk"&&!i.isPrime&&i.freshness===1);
      if(!loot)return {skip:"F1 no regular onsen yolk"};
      if(state.shopCandidates.includes("serin")) throw Error("fixture should not start with healer offer");
      const oldChoices=state.shopCandidates.slice();
      if(!seat("dessert"))throw Error("4th distinct course registration missing");
      const grant=state.freeRerollAvailable;
      const tooltip=el.btnShopReroll.textContent;
      sellItem(loot.uid);
      const before=state.gold;
      Math.random=()=>.9;
      el.btnShopReroll.click();
      const after=state.gold;
      const choices=state.shopCandidates.slice();
      const cost=getNextRecruitCost();
      const hired=choose("serin");
      return {first,oldChoices,choices,course:getCourseFilledCount(),grant,tooltip,before,after,cost,hired,hunters:state.party.map(p=>p.id)};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
const prior = {
  hors:"🍢 기름진 훈제 등살",
  soup:"🍳 온천수 수란 탕",
  meat:"🥩 저온숙성 적신 안심",
};
const key = "gourmet_rogue_course_v5";
const seeded = (slots=prior) => boot(new Map([[key,JSON.stringify(slots)]]));
module.exports={boot,seeded};

if(require.main===module) {
  test("real Caldera 1F combat and 2F fourth-slot unlock give a free roll and a 25G Serin hire",()=>{
    const g=seeded();
    const r=g.read("prepare(2654435761)");
    assert.deepEqual(r.first.drops,[["onsen_yolk",false]]);
    assert.deepEqual(r.oldChoices,["marco","luna","arin"]);
    assert.deepEqual(r.choices,["mina","serin","kain"]);
    assert.equal(r.course,4);
    assert.equal(r.grant,true);
    assert.match(r.tooltip,/무료 리롤/);
    assert.deepEqual([r.before,r.after,r.cost,r.hired,r.hunters],[30,30,25,true,["bardo","serin"]]);
    assert.deepEqual(g.read("[state.gold,state.freeRerollAvailable]"),[5,false]);
  });

  test("issuing and spending the new token each persist once in the active prep snapshot",()=>{
    const g=seeded();
    g.run('camp(2);state.gold=32;addIngredientToBag("onsen_yolk");seat("dessert");');
    const runKey=g.run("STORAGE_RUN_KEY");
    assert.equal(JSON.parse(g.storage.get(runKey)).freeRerollAvailable,true);
    g.run("el.btnShopReroll.click();");
    assert.equal(JSON.parse(g.storage.get(runKey)).freeRerollAvailable,false);
    assert.equal(JSON.parse(g.storage.get(runKey)).gold,32);
    g.run("el.btnShopReroll.click();");
    assert.equal(g.run("state.gold"),22);
  });

  test("fifth/sixth slot registration and stale fourth-slot button do not refresh a spent token",()=>{
    const g=seeded();
    g.run(`
      camp(2);state.gold=30;
      addIngredientToBag("onsen_yolk");addIngredientToBag("ember_husk");addIngredientToBag("salt_scallop");
      renderFullCourseTab();const fourth=el.courseGrid.children.find(x=>x.innerHTML.includes("디저트"));
      fourth.click();el.btnShopReroll.click();fourth.click();
      seat("salad");seat("fish");
    `);
    assert.deepEqual(g.read("[getCourseFilledCount(),state.freeRerollAvailable,state.gold]"),[6,false,30]);
    g.run("el.btnShopReroll.click();");
    assert.equal(g.run("state.gold"),20);
  });

  test("a fifth slot added before using an earned current-floor token neither loses nor duplicates it",()=>{
    const g=seeded();
    g.run(`camp(2);state.gold=33;addIngredientToBag("onsen_yolk");addIngredientToBag("ember_husk");seat("dessert");seat("salad");`);
    assert.deepEqual(g.read("[getCourseFilledCount(),state.freeRerollAvailable,state.gold]"),[5,true,33]);
    g.run("el.btnShopReroll.click();el.btnShopReroll.click();");
    assert.deepEqual(g.read("[state.freeRerollAvailable,state.gold]"),[false,23]);
  });

  test("registering only the third slot does not issue any free roll",()=>{
    const g=seeded({hors:prior.hors,meat:prior.meat});
    g.run('camp(2);addIngredientToBag("onsen_yolk");seat("dessert");');
    assert.deepEqual(g.read("[getCourseFilledCount(),state.freeRerollAvailable]"),[3,false]);
  });

  test("unlocking after combat starts waits for next prep, as before",()=>{
    const g=seeded();
    g.run('camp(2);addIngredientToBag("onsen_yolk");beginBattle();seat("dessert");');
    assert.deepEqual(g.read("[getCourseFilledCount(),state.freeRerollAvailable,state.phase]"),[4,false,"battle"]);
    const r=g.read("fight(2654435761)");
    assert.equal(r.phase,"transition");
    g.run("Math.random=()=>.9;testSettle();");
    assert.deepEqual(g.read("[state.stage,state.phase,state.freeRerollAvailable]"),[3,"prep",true]);
  });

  test("a later floor still receives its normal single free roll with four pieces",()=>{
    const g=seeded({...prior,dessert:"🥚 반숙 온천 진액"});
    g.run("camp(3);state.gold=33;el.btnShopReroll.click();");
    assert.deepEqual(g.read("[state.gold,state.freeRerollAvailable]"),[33,false]);
    g.run("camp(4);el.btnShopReroll.click();");
    assert.deepEqual(g.read("[state.gold,state.freeRerollAvailable]"),[33,false]);
  });
}
