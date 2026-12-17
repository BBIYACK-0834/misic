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
  Object.assign(ctx,{ testSettle() {
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("Missing victory timer");
    timers.delete(entry[0]);entry[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="saltflats") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed);beginBattle();
      let frames=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,x.isPrime])};
    }
    function settle(event=null) {
      const rolls=event===null?[]:[.1,event];
      Math.random=()=>rolls.shift()??.9;
      testSettle();
    }
    function dismiss() {
      Math.random=()=>.9;
      el.btnEventContinue.click();
    }
    function choose(id) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function feedAll(id) {
      for(const item of [...state.bag]) for(let i=item.qty;i>0;i--)feedMember(id,item.uid);
      if(state.bag.length)throw Error("expected actual F1/F2 food to fit the stomach budget");
    }
    function openOffer(id) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0)throw Error("offer must be in the actual shop");
      el.shopCards.children[i].querySelector(".shop-inherit-btn").click();
      if(el.inheritModal.classList.contains("hidden"))throw Error("expected modal");
      return el.inheritList.children[0];
    }
    function snapshot() {
      return {stage:state.stage,phase:state.phase,gold:state.gold, offers:[...state.shopCandidates],
        roster:state.party.map(p=>[p.id,p.hp,p.maxHp,p.eaten]), visible:!el.inheritModal.classList.contains("hidden"),
        log:el.logTicker?.textContent||null};
    }
    function naturalRoute(seed1,seed2,seed3,seed4,targetPick=0,settleFloor4=true,queueEvent=false) {
      Math.random=()=>0;startNewRun();
      const first=fight(seed1);if(first.phase!=="transition")return {skip:"F1 lost"};
      settle();feedAll("bardo");
      const second=fight(seed2);if(second.phase!=="transition")return {skip:"F2 lost"};
      settle(.05);
      if(!el.eventTitle.textContent.includes("도굴단 습격"))throw Error("F3 Raider needed");
      const oldFood=state.bag[0]?.uid;
      if(oldFood==null)return {skip:"no F2 meal"};
      const oldFood2=state.bag[1]?.uid ?? oldFood;
      const eventDraws=[.1,.9,.9];
      Math.random=()=>eventDraws.shift()??.9;
      el.eventChoices.children[1].click();
      dismiss();
      if(!choose("serin"))return {skip:"not enough gold to hire Serin"};
      feedMember("bardo",oldFood);feedMember("bardo",oldFood2);
      if(state.party[0].eaten<3)return {skip:"donor needs 3 real meals"};
      if(state.gold<20)return {skip:"need 20G"};
      setSeed(seed3); beginBattle();
      const picked=state.shopCandidates[targetPick];
      const card=openOffer(picked), opened=snapshot();
      if(!settleFloor4){
        card.click();const after=snapshot();card.click();
        return {opened,picked,after,repeated:snapshot()};
      }
      let frames=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
      }
      if(state.phase!=="transition"||state.party[0].hp<=0)return {skip:"donor did not survive F3"};
      setSeed(seed4);
      const roll=Math.random;
      let rngDrawn=0;
      Math.random=()=>rngDrawn++===0 ? (queueEvent ? .1 : .9) : queueEvent ? .95 : roll();
      testSettle();
      if(state.stage!==4||state.phase!==(queueEvent ? "event" : "prep"))throw Error("expected next floor");
      const eventVisible=!el.eventModal.classList.contains("hidden");
      const before=snapshot();
      card.click();
      return {first,second,frames,opened,picked,before,eventVisible,after:snapshot()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  const route = "naturalRoute(2654435761,197155665,1013904223,";

  test("a genuine F4 camp does not sell a F3 inheritance offer missing from the new shop",()=>{
    const g=boot();
    const r=g.read(route+"1)");
    assert.deepEqual([r.opened.stage,r.opened.phase,r.opened.gold,r.picked],[3,"battle",29,"mina"]);
    assert.deepEqual(r.opened.roster[0],["bardo",146,225,3]);
    assert.deepEqual([r.before.stage,r.before.gold,r.before.offers],[4,36,["bram","kain","marco"]]);
    assert.equal(r.before.visible,false);
    assert.deepEqual(r.after,r.before);
    assert.deepEqual(r.after.roster[0],["bardo",183,225,3]);
  });

  test("the same hunter in the next shop can be requested again and charged the unchanged 20G",()=>{
    const g=boot();
    const r=g.read(route+"2)");
    assert.ok(r.before.offers.includes("mina"));
    assert.deepEqual(r.after,r.before);
    g.run('openOffer("mina").click()');
    const after=g.read("snapshot()");
    assert.deepEqual([after.gold,after.roster[0],after.offers],[16,["mina",147,147,0],["bram","kain"]]);
  });

  test("the original live F3 offer works immediately and its donor card cannot apply twice",()=>{
    const r=boot().read(route+"1,0,false)");
    assert.deepEqual([r.after.stage,r.after.phase,r.after.gold,r.after.roster[0]],[3,"battle",9,["mina",147,147,0]]);
    assert.deepEqual(r.repeated,r.after);
  });

  test("the next floor event takes focus before rolling a new shop, even while old candidates still match",()=>{
    const g=boot();
    const r=g.read(route+"1,0,true,true)");
    assert.deepEqual([r.before.phase,r.eventVisible,r.before.visible],["event",true,false]);
    assert.ok(r.before.offers.includes(r.picked));
    assert.deepEqual(r.after,r.before);
    g.run("el.eventChoices.children[1].click(); dismiss()");
    assert.equal(g.run("state.phase"),"prep");
  });

  test("cancelled and replaced dialogs do not leave an actionable old donor card",()=>{
    const g=boot();
    g.run(route+"2)");
    const result=g.read(`(()=>{
      const a=openOffer("mina");
      el.btnCancelInherit.click();
      a.click();
      const cancelled=snapshot();
      const b=openOffer("mina");
      openOffer("bram");
      b.click();
      const replaced=snapshot();
      el.inheritList.children[0].click();
      return [cancelled,replaced,snapshot()];
    })()`);
    assert.deepEqual(result.map(s=>[s.gold,s.roster[0][0],s.visible]),
      [[36,"bardo",false],[36,"bardo",true],[16,"bram",false]]);
  });

  test("defeat and new run close the local offer without making it a saved reservation",()=>{
    const g=boot();
    g.run(route+"2)");
    const result=g.read(`(()=>{
      const card=openOffer("mina");
      state.phase="ended"; showEndModal(false); card.click();
      const ended=snapshot();
      Math.random=()=>.9;el.btnModalReset.click();
      card.click();
      return [ended,snapshot()];
    })()`);
    assert.deepEqual(result.map(s=>[s.stage,s.gold,s.roster[0][0],s.visible]),
      [[4,36,"bardo",false],[1,15,"bardo",false]]);
  });

  test("a same-floor quote removed before payment is closed without a charge",()=>{
    const g=boot();
    g.run(route+"2)");
    const result=g.read(`(()=>{
      const card=openOffer("mina");
      state.shopCandidates=state.shopCandidates.filter(id=>id!=="mina");
      card.click();
      return snapshot();
    })()`);
    assert.deepEqual([result.stage,result.gold,result.roster[0][0],result.visible],[4,36,"bardo",false]);
    assert.match(result.log,/영입 후보가 바뀌었습니다/);
  });
}
