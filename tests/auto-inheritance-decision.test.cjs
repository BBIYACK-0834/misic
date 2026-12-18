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
  run("Math.random=()=>.9");
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  Object.assign(ctx,{testDispatch() {
    const item=[...timers].find(([,t])=>t.delay===350);
    if(!item) return false;
    timers.delete(item[0]);item[1].fn();return true;
  }, testPending() {return [...timers].filter(([,t])=>t.delay===350).length;},
  testSettle() {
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
    function enterFifth(seed,autoplay=true) {
      startInBiome("saltflats");
      const outcomes=[];
      for(let floor=1;floor<=4;floor++){
        const r=fight((seed^Math.imul(floor,1013904223))>>>0);
        outcomes.push(r);
        if(r.phase!=="transition")return null;
        if(floor===4)state.autoAdvance=autoplay;
        Math.random=()=>.9;testSettle();
        if(floor===1){
          // Make the first paid hire using battle gold and a drop sale.
          const chooseFood=state.bag.filter(i=>!i.isSpoiled).sort((a,b)=>getSellPrice(b)-getSellPrice(a))[0];
          if(!chooseFood)return null;
          sellItem(chooseFood.uid);
          if(!choose("serin"))return null;
        }
        const serin=state.party.find(p=>p.id==="serin"&&p.hp>0);
        if(!serin)return null;
        if(floor<4)for(const item of [...state.bag].filter(i=>!i.isDish&&!i.isSpoiled)){
          for(let left=item.qty;left>0&&serin.eaten<3&&serin.fullness<2;left--)feedMember(serin.id,item.uid);
        }
      }
      if(state.stage!==5||state.phase!=="prep"||state.party[0].hp<=0||
         state.party[1].eaten<3||state.gold<20||!state.shopCandidates.includes("kain"))return null;
      return {outcomes, before:snapshot()};
    }
    function showKainOffer() {
      switchTab("shop");
      const index=state.shopCandidates.indexOf("kain");
      if(index<0)throw Error("no active Kain offer");
      el.shopCards.children[index].querySelector(".shop-inherit-btn").click();
      if(el.inheritModal.classList.contains("hidden"))throw Error("valid offer did not open");
    }
    function chooseDonor() {
      const index=state.party.findIndex(p=>p.id==="serin");
      el.inheritList.children[index].click();
    }
    function snapshot() {
      return {phase:state.phase,floor:state.stage,gold:state.gold,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.eaten]),
        bag:state.bag.map(i=>[i.baseId,i.freshness,i.qty]), elapsed:state.biomeTickClock,
        modal:!el.inheritModal.classList.contains("hidden"),newAura:state.party.some(p=>hasPassive(p,"leg_aura"))};
    }
    function finishActive(seed) {
      if(state.phase!=="battle")throw Error("expected active fight");
      setSeed(seed);
      let frames=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.projectiles.length=0;state.hitSparks.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {...snapshot(),frames};
    }
  `);
  return {run,read:(x)=>JSON.parse(run("JSON.stringify("+x+")"))};
}
module.exports={boot};

if(require.main===module){
  const test=require("node:test");
  const assert=require("node:assert/strict");
  const seed=2654435761;
  function ready(auto=true){
    const g=boot();
    const route=g.read("enterFifth("+seed+","+auto+")");
    assert.ok(route,"expected earned meals and legal paid hire");
    return g;
  }
  test("real open 5F decision waits across dispatch, then starts with the inherited +35 heal",()=>{
    const g=ready();
    assert.equal(g.run("testPending()"),1);
    g.run("showKainOffer()");
    assert.equal(g.run("testDispatch()"),true);
    assert.equal(g.run("state.phase"),"prep");
    assert.equal(g.run("state.party[0].hp"),137);
    assert.equal(g.run("el.inheritModal.classList.contains('hidden')"),false);
    assert.equal(g.run("testPending()"),0);
    g.run("chooseDonor()");
    assert.equal(g.run("state.gold"),13);
    assert.equal(g.run("state.phase"),"prep");
    assert.equal(g.run("testPending()"),1);
    assert.equal(g.run("testDispatch()"),true);
    assert.equal(g.run("state.party[0].hp"),172);
    assert.equal(g.run("state.phase"),"battle");
    assert.equal(g.run("testPending()"),0);
  });

  test("cancel after the delayed dispatch resumes once and keeps the donor and 20G",()=>{
    const g=ready();
    g.run("showKainOffer();testDispatch();el.btnCancelInherit.click();");
    assert.equal(g.run("testPending()"),1);
    g.run("testDispatch();");
    assert.deepEqual(g.read("snapshot().party"),[["bardo",137,195,0],["serin",115,121,3]]);
    assert.equal(g.run("state.gold"),33);
    assert.equal(g.run("state.phase"),"battle");
    assert.equal(g.run("testDispatch()"),false);
  });

  test("no open decision or a decision resolved before dispatch needs only the original timer",()=>{
    const no=ready();
    no.run("testDispatch()");
    assert.equal(no.run("state.phase"),"battle");
    assert.equal(no.run("state.party[0].hp"),137);
    const fast=ready();
    fast.run("showKainOffer();chooseDonor();");
    assert.equal(fast.run("testPending()"),1);
    fast.run("testDispatch()");
    assert.equal(fast.run("state.phase"),"battle");
    assert.equal(fast.run("state.party[0].hp"),172);
    assert.equal(fast.run("testPending()"),0);
  });

  test("manual departure and voluntary active-battle inheritance still work without a queued start",()=>{
    const g=ready(false);
    assert.equal(g.run("testPending()"),0);
    g.run("beginBattle();showKainOffer();chooseDonor();");
    const state=g.read("snapshot()");
    assert.equal(state.floor,5);
    assert.equal(state.phase,"battle");
    assert.ok(state.newAura);
    assert.equal(state.party[0][1],137);
    assert.equal(state.gold,13);
    assert.equal(g.run("testDispatch()"),false);
  });

  test("turning auto off or restarting during a held choice does not launch a stale fight",()=>{
    const g=ready();
    g.run("showKainOffer();testDispatch();state.autoAdvance=false;el.btnCancelInherit.click();");
    assert.equal(g.run("testPending()"),0);
    assert.equal(g.run("state.phase"),"prep");
    const h=ready();
    h.run("showKainOffer();testDispatch();state.autoAdvance=false;startNewRun();");
    assert.equal(h.run("state.stage"),1);
    assert.equal(h.run("state.phase"),"prep");
    assert.equal(h.run("el.inheritModal.classList.contains('hidden')"),true);
    assert.equal(h.run("testDispatch()"),false);
  });

  test("existing bosses and full bag never create an automatic departure on closing a dialog",()=>{
    const g=ready();
    g.run("camp(10,'saltflats');showKainOffer();el.btnCancelInherit.click()");
    assert.equal(g.run("state.stage"),10);
    assert.equal(g.run("testPending()"),0);
    const h=ready();
    h.run(`state.bag=[];Object.keys(INGREDIENTS).slice(0,8).forEach(id=>addIngredientToBag(id));
      camp(6,'saltflats');showKainOffer();el.btnCancelInherit.click()`);
    assert.equal(h.run("state.bag.length"),8);
    assert.equal(h.run("testPending()"),0);
    assert.equal(h.run("state.phase"),"prep");
  });
  test("a prior-floor modal is not mistaken for a new camp decision",()=>{
    const g=ready();
    g.run("showKainOffer();camp(6,'saltflats')");
    assert.equal(g.run("testPending()"),1);
    g.run("testDispatch()");
    assert.equal(g.run("state.phase"),"battle");
    assert.equal(g.run("state.stage"),6);
  });

}
