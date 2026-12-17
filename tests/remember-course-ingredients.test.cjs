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
    function startSaltflats() {
      Math.random=()=>0;
      startNewRun();
      if(state.biomeId!=="saltflats")throw Error("expected actual salt flats start");
    }
    function settleNoEvent() {
      Math.random=()=>.9;
      testSettle();
      if(state.phase!=="prep")throw Error("wanted next real prep");
    }
    function sellEverything() {
      for(const portion of [...state.bag]) {
        if(portion.isSpoiled)throw Error("unexpected spoiled ingredient");
        const qty=portion.qty;
        for(let i=0;i<qty;i++)sellItem(portion.uid);
      }
    }
    function gatherTwo(seed) {
      startSaltflats();
      const first=fight(seed);
      if(first.phase!=="transition")return {skip:"could not reach first clear"};
      settleNoEvent();
      const before=state.bag.map(p=>[p.baseId,p.isPrime,p.freshness]);
      if(!before.some(p=>p[0]==="smoked_eel")||!before.some(p=>p[0]==="salt_scallop"))
        return {skip:"both 1F species did not drop",first,before};
      sellEverything();
      const beforeSeats=getCourseFilledCount();
      const gold=state.gold;
      const bag=state.bag.length;
      const seats=[seat("hors"),seat("fish")];
      return {first,before,gold,bag,beforeSeats,seats,course:getCourseFilledCount(),
        currentAtk:state.party[0].atk,stillGold:state.gold,stillBag:state.bag.length};
    }
    function nextActualRun(holdings,seed,payAttention=true) {
      const initial=gatherTwo(holdings);
      if(initial.skip)return initial;
      startSaltflats();
      const openingAttack=state.party[0].atk;
      const rounds=[];
      for(let f=1;f<=4;f++){
        const result=fight((seed+Math.imul(f,1013904223))>>>0);
        rounds.push(result);
        if(result.phase!=="transition"||f===4)break;
        settleNoEvent();
        if(payAttention)for(const item of [...state.bag]){
          if(state.party[0].fullness===MAX_FULLNESS)break;
          if(!item.isSpoiled)feedMember("bardo",item.uid);
        }
      }
      return {initial,openingAttack,rounds,stage:state.stage,phase:state.phase,
        finalHP:state.party[0].hp,course:getCourseFilledCount()};
    }
    function fourthAfterSale(seed) {
      startCaldera();
      const first=fight(seed);
      if(first.phase!=="transition")return {skip:"floor 1 was lost"};
      Math.random=()=>.05;
      testSettle();
      const loot=state.bag.find(i=>i.baseId==="onsen_yolk"&&!i.isPrime&&i.freshness===1);
      if(!loot)return {skip:"F1 no regular onsen yolk"};
      sellItem(loot.uid);
      const four=seat("dessert");
      const course=getCourseFilledCount();
      const currentFree=state.freeRerollAvailable;
      const second=fight(2654435761);
      if(second.phase!=="transition")return {four,course,currentFree,skip:"F2 not won"};
      settleNoEvent();
      const before=state.gold;
      const priorFree=state.freeRerollAvailable;
      el.btnShopReroll.click();
      return {four,course,currentFree,priorFree,before,after:state.gold,second};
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

if(require.main===module){
  test("two real Saltflats drops still qualify after sale, changing only the next run's startup stat",()=>{
    const g=boot();
    const r=g.read("gatherTwo(3668339987)");
    assert.deepEqual(r.before,[["salt_scallop",false,2],["smoked_eel",false,2]]);
    assert.deepEqual([r.bag,r.stillBag,r.gold,r.stillGold],[0,0,49,49]);
    assert.deepEqual([r.beforeSeats,r.course,r.currentAtk],[0,2,24]);
    assert.deepEqual(r.seats,[true,true]);
    g.run("startSaltflats()");
    assert.deepEqual(g.read("[state.party[0].atk,state.gold,state.bag.length]"),[28,15,0]);
  });

  test("discoveries survive a reset and load even if never registered, but never award a slot on acquisition",()=>{
    const g=boot();
    g.run(`startSaltflats();if(fight(3668339987).phase!=="transition")throw Error("expected 1F clear");
      settleNoEvent();sellEverything();startSaltflats();`);
    assert.deepEqual(g.read("[getCourseFilledCount(),state.party[0].atk,state.bag.length]"),[0,24,0]);
    const resume=boot(g.storage);
    assert.equal(resume.run("state.bag.length"),0);
    assert.deepEqual(resume.read('[seat("hors"),seat("fish"),getCourseFilledCount(),state.party[0].atk]'),[true,true,2,24]);
  });

  test("genuine Caldera yolk sold before registration still gives the regular F3 free roll, not a new F2 token",()=>{
    const r=seeded().read("fourthAfterSale(2654435761)");
    assert.deepEqual([r.four,r.course,r.currentFree,r.priorFree,r.before,r.after],[true,4,false,true,36,36]);
  });

  test("overflow sold directly without entering the bag is not acquired, a later actual intake is",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      startSaltflats();
      ["smoked_eel","salt_scallop","onsen_yolk","aged_loin","prism_roe","glow_liver","cinder_nectar","pressure_jowl"].forEach(id=>addIngredientToBag(id));
      addIngredientToBag("venom_gland",true);
      const missed=[state.bag.length,state.bag.some(x=>x.baseId==="venom_gland"),seat("salad")];
      sellItem(state.bag[0].uid);
      addIngredientToBag("venom_gland",true);
      sellItem(state.bag.find(x=>x.baseId==="venom_gland").uid);
      return {missed,after:seat("salad"),bag:state.bag.length};
    })()`);
    assert.deepEqual(r,{missed:[8,false,false],after:true,bag:7});
  });

  test("a legacy saved fresh raw is remembered on resume, but an old spoiled-only item is not inferred",()=>{
    const old=boot();
    old.run(`startSaltflats();addIngredientToBag("salt_scallop");addIngredientToBag("venom_gland");
      convertToSpoiled(state.bag.find(x=>x.baseId==="venom_gland"));saveRunState();`);
    old.storage.delete("gourmet_rogue_course_ingredients_v1");
    const resume=boot(old.storage);
    resume.run('sellItem(state.bag.find(x=>x.baseId==="salt_scallop").uid)');
    assert.deepEqual(resume.read('[seat("fish"),seat("salad"),getCourseFilledCount()]'),[true,false,1]);
  });

  test("cooking both ingredients still unlocks the dish and retains the raw course discovery",()=>{
    const r=boot().read(`(()=>{
      startSaltflats();
      addIngredientToBag("smoked_eel");addIngredientToBag("onsen_yolk");
      for(const i of state.bag)addToPot(i.uid);
      cookNow();
      return {raw:state.bag.filter(i=>!i.isDish).length,dish:state.bag[0].baseDishName,
        discovered:state.discoveredDishes.has("빙결 신경 육회"),dessert:seat("dessert")};
    })()`);
    assert.deepEqual(r,{raw:0,dish:"빙결 신경 육회",discovered:true,dessert:true});
  });

  test("a currently available match retains priority over an earlier archived match",()=>{
    const r=boot().read(`(()=>{
      startSaltflats();addIngredientToBag("onsen_yolk");
      sellItem(state.bag[0].uid);
      addIngredientToBag("chitin_marrow");seat("dessert");
      return state.fullCourse.dessert;
    })()`);
    assert.match(r,/키틴질 골수/);
  });
}
