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
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module) {
  test("each of the 22×21 ordered opening pairs is reachable; first option matches the old one-draw random start",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      const ids=Object.keys(BIOMES), n=ids.length, pairs=new Set();
      let calls=0;
      for(let i=0;i<n;i++)for(let j=0;j<n-1;j++){
        const roll=(i+(j+.5)/(n-1))/n;
        Math.random=()=>{calls++;return roll;};
        const options=drawOpeningBiomes();
        if(options[0].id!==ids[Math.floor(roll*n)]||options[0].id===options[1].id)
          throw Error("invalid first option or duplicate");
        pairs.add(options.map(x=>x.id).join("|"));
      }
      return [n,pairs.size,calls];
    })()`);
    assert.deepEqual(r,[22,462,462]);
  });

  test("first-run choice must be made before combat, and a current card starts exactly one real prep",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      Math.random=()=>.22;startNewRun();
      const options=[...el.biomeChoiceCards.children];
      beginBattle();
      const pending=[state.stage,state.phase,state.party.length,state.gold,state.enemies.length,
        options.length,!!localStorage.getItem(STORAGE_RUN_KEY),el.btnStartBattle.disabled];
      options[1].click();
      const ready=[state.stage,state.phase,state.party.length,state.gold,state.enemies.length,
        !!localStorage.getItem(STORAGE_RUN_KEY),el.btnStartBattle.disabled,state.biomeId];
      options[0].click();
      return {pending,ready,after:state.biomeId,badge:el.biomeChoiceBadge.textContent};
    })()`);
    assert.deepEqual(r.pending,[1,"biomeChoice",1,15,0,2,false,true]);
    assert.deepEqual(r.ready.slice(0,7),[1,"prep",1,15,2,true,false]);
    assert.equal(r.after,r.ready[7]);
    assert.match(r.badge,/첫 원정/);
  });

  test("selecting the original first route reproduces its real F1 outcome and RNG count",()=>{
    const g=boot();
    const r=g.read(`replayChoice(0.25/22,3668339987,"solo",[],1)`);
    assert.deepEqual(r.start,{first:"saltflats",selected:"saltflats",rngCalls:18});
    assert.equal(r.rounds[0].phase,"transition");
    assert.ok(r.rounds[0].drops.every(([id])=>["smoked_eel","salt_scallop"].includes(id)));
  });

  test("the second option is real: Caldera's original draw can spawn Saltflats species only after choosing it",()=>{
    const r=boot().read(`(()=>{
      const start=chooseFirstRoute((1+.5/21)/22,["saltflats"]);
      const foes=state.enemies.map(e=>e.dropTable.common);
      return {start,foes,health:state.party[0].hp};
    })()`);
    assert.equal(r.start.first,"caldera");
    assert.equal(r.start.selected,"saltflats");
    assert.deepEqual(r.foes,["salt_scallop","smoked_eel"]);
    assert.equal(r.health,195);
  });

  test("stale cards from a prior pending opening cannot commit a later reset's choice",()=>{
    const r=boot().read(`(()=>{
      Math.random=()=>.04;startNewRun();
      const old=el.biomeChoiceCards.children[1];
      Math.random=()=>.73;startNewRun();
      const initial=state.biomeId;
      old.click();
      const blocked=[state.phase,state.biomeId,state.enemies.length];
      el.biomeChoiceCards.children[0].click();
      return {initial,blocked,ready:state.phase,b:state.biomeId};
    })()`);
    assert.deepEqual(r.blocked,["biomeChoice",r.initial,0]);
    assert.equal(r.ready,"prep");
    assert.equal(r.b,r.initial);
  });

  test("reloading a valid and already selected first-floor run does not reroll the choice",()=>{
    const initial=boot();
    initial.run('chooseFirstRoute((1+.5/21)/22,["saltflats"])');
    const next=boot(initial.storage);
    assert.deepEqual(next.read("[state.stage,state.phase,state.biomeId,state.enemies.length]"),[1,"prep","saltflats",2]);
  });

  test("11F without a navigator still enters prep directly, never using the opening choice",()=>{
    const r=boot().read(`(()=>{
      chooseFirstRoute(.25/22);
      state.visitedEvents.add(11);
      Math.random=()=>.9;
      enterPrepStage(11);
      return {biome:state.biomeId,stage:state.stage,phase:state.phase,recent:[...state.recentBiomes]};
    })()`);
    assert.equal(r.stage,11);
    assert.equal(r.phase,"prep");
    assert.notEqual(r.biome,"saltflats");
    assert.deepEqual(r.recent,["saltflats"]);
  });

  test("11F navigator still chooses two new regions without reopening the first expedition heading",()=>{
    const r=boot().read(`(()=>{
      chooseFirstRoute(.25/22);
      state.party.push(instantiateHunter("marco",0,0,25));
      state.visitedEvents.add(11);
      Math.random=()=>.9;
      enterPrepStage(11);
      const heading=el.biomeChoiceBadge.textContent;
      const options=[...el.biomeChoiceCards.children];
      if(options.length!==2||state.phase!=="biomeChoice")throw Error("expected known navigator route choice");
      options[0].click();
      return {heading,biome:state.biomeId,stage:state.stage,phase:state.phase,recent:[...state.recentBiomes]};
    })()`);
    assert.match(r.heading,/마르코/);
    assert.equal(r.stage,11);
    assert.equal(r.phase,"prep");
    assert.notEqual(r.biome,"saltflats");
    assert.deepEqual(r.recent,["saltflats"]);
  });
}
