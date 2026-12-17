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
    function food(id,recipient) {
      addIngredientToBag(id);
      const item=state.bag.find(i=>i.baseId===id && !i.isSpoiled&&!i.isDish);
      if(!item)throw Error("actual food missing");
      feedMember(recipient,item.uid);
    }
    function buyOffered(id) {
      state.shopCandidates=[id];
      if(!choose(id))throw Error("expected paid "+id+" hire");
    }
    function inheritOffered(from,to) {
      state.shopCandidates=[to];
      switchTab("shop");
      const i=state.party.findIndex(p=>p.id===from);
      if(i<0 || state.party[i].eaten<3)throw Error("donor needs 3 actual meals");
      el.shopCards.children[0].querySelector(".shop-inherit-btn").click();
      el.inheritList.children[i].click();
      if(state.party[i].id!==to)throw Error("expected paid inheritance from "+from+" to "+to);
    }
    function makeCarriers() {
      // Staged lawful meal and purse budgets; no assumed organically observed incidence.
      for(let f=1;f<=5;f++){camp(f,"sporemire");food("chitin_marrow","bardo");}
      camp(6,"sporemire");state.gold=110;buyOffered("serin");
      food("ferment_tongue","serin");food("ferment_tongue","serin");
      camp(7,"sporemire");food("ferment_tongue","serin");
      inheritOffered("serin","kain");
      buyOffered("serin");
      food("ferment_tongue","serin");food("ferment_tongue","serin");
      camp(8,"sporemire");food("ferment_tongue","serin");
      inheritOffered("serin","arin");
      food("chitin_marrow","arin");food("chitin_marrow","arin");
      if(state.gold!==0)throw Error("expected 25G + 20G + 45G + 20G");
      if(state.party.filter(p=>hasPassive(p,"leg_aura")).length!==2)throw Error("expected two real Serin heirs");
      const arin=state.party[2];
      state.selectedHunterId=null;
      selectFormationCell(arin.gridCol,arin.gridRow);
      selectFormationCell(1,1);
    }
    function makeTycoon() {
      camp(5,"sporemire");state.gold=65;buyOffered("luna");
      food("chitin_marrow","luna");food("chitin_marrow","luna");
      camp(6,"sporemire");food("chitin_marrow","luna");inheritOffered("luna","serin");
      food("ferment_tongue","serin");food("ferment_tongue","serin");
      camp(7,"sporemire");food("ferment_tongue","serin");inheritOffered("serin","kain");
      if(state.gold!==0||!hasPassive(state.party[1],"leg_aura")||!hasPassive(state.party[1],"res_tycoon"))
        throw Error("expected real Luna–Serin–Kain Tycoon");
    }
    function chars() {
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.gridCol,p.gridRow,p.passives.map(a=>a.id)]);
    }
    function awake(floor,biome,life,seed,style="duo-aura") {
      if(style==="tycoon")makeTycoon();else makeCarriers();
      camp(floor,biome);
      setSeed(seed^0xa19382f3);state.enemies=spawnEnemiesForSubWave(floor,1,false);
      if(style==="one")state.party[2].passives=state.party[2].passives.filter(p=>p.id!=="leg_aura");
      if(style==="none")state.party.forEach(p=>{p.passives=p.passives.filter(a=>a.id!=="leg_aura");});
      for(let i=0;i<state.party.length;i++){
        const p=state.party[i],ratio=Array.isArray(life)?life[i]:life;
        p.hp=ratio===0?0:Math.max(1,Math.round(p.maxHp*ratio));
      }
      setSeed(seed);
      const before=chars();
      beginBattle();
      const after=chars();
      const healed=after.map((p,i)=>p[1]-before[i][1]);
      return {before,after,healed,gold:state.gold};
    }
    function playAura(floor,biome,life,seed,style="duo-aura") {
      return finishAura(awake(floor,biome,life,seed,style));
    }
    function finishAura(awakeInfo) {
      let ticks=0,wave2=null;
      while(state.phase==="battle"&&ticks<3600){
        const oldWave=state.subWave,oldHP=state.party.map(p=>p.hp);
        stepCombat(1/30);ticks++;
        if(oldWave===1&&state.subWave===2)wave2={before:oldHP,after:state.party.map(p=>p.hp)};
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {...awakeInfo,ticks,wave2,phase:state.phase,roster:chars(),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime]),lastGold:state.gold};
    }
    function sequence(start,last,biome,life,seed,style="duo-aura") {
      let r=playAura(start,biome,life,seed,style);
      const report=[{floor:start,...r}];
      for(let f=start+1;f<=last && r.phase==="transition";f++){
        Math.random=()=>.9;
        testSettle();
        if(state.stage!==f||state.phase!=="prep")throw Error("unexpected genuine next floor");
        setSeed((seed+Math.imul(f,1664525))>>>0);
        state.enemies=spawnEnemiesForSubWave(f,1,false);
        const before=chars();
        beginBattle();
        const after=chars();
        r=finishAura({before,after,healed:after.map((p,i)=>p[1]-before[i][1]),gold:state.gold});
        report.push({floor:f,...r});
      }
      return report;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  const seed=2654435761;
  test("two paid Serin inheritances leave two carriers and restore 70 HP to each living hunter",()=>{
    const r=boot().read(`awake(9,"saltflats",.2,${seed})`);
    assert.deepEqual(r.before.map(p=>[p[0],p[7]]),[["bardo",[]],["kain",["leg_aura"]],["arin",["leg_aura"]]]);
    assert.deepEqual(r.healed,[70,70,70]);
    assert.equal(r.gold,0);
  });

  test("each aura gets Sapforest's authored 25% multiplier while actual HP is capped",()=>{
    const g=boot();
    assert.deepEqual(g.read(`awake(9,"sapforest",.2,${seed}).healed`),[88,88,88]);
    const r=boot().read(`awake(9,"sapforest",.95,${seed})`);
    assert.deepEqual(r.after.map(p=>p[1]),r.after.map(p=>p[2]));
    assert.deepEqual(r.healed,[16,8,14]);
  });

  test("a dead aura bearer does not contribute and never gets revived",()=>{
    const g=boot();
    const r=g.read(`awake(9,"saltflats",[.2,.2,0],${seed})`);
    assert.deepEqual(r.healed,[35,35,0]);
    assert.equal(r.after[2][1],0);
    const allDead=boot().read(`awake(9,"saltflats",[.2,0,0],${seed})`);
    assert.deepEqual(allDead.healed,[0,0,0]);
  });

  test("a genuine Tycoon and Aura on the same heir remain one source",()=>{
    const r=boot().read(`awake(9,"sapforest",.2,${seed},"tycoon")`);
    assert.deepEqual(r.before[1][7],["leg_gold","leg_aura","res_tycoon"]);
    assert.deepEqual(r.healed,[44,44]);
  });

  test("lost aura source or no equipped aura still do the old one-source or zero-source amount",()=>{
    assert.deepEqual(boot().read(`awake(9,"saltflats",.2,${seed},"one").healed`),[35,35,35]);
    assert.deepEqual(boot().read(`awake(9,"saltflats",.2,${seed},"none").healed`),[0,0,0]);
  });

  test("two auras can save a 3%-HP staged F10 boss run without firing again for reinforcement",()=>{
    const r=boot().read(`playAura(10,"saltflats",.03,${seed})`);
    assert.deepEqual(r.healed,[70,70,70]);
    assert.ok(r.wave2);
    assert.deepEqual(r.wave2.before,r.wave2.after);
    assert.equal(r.phase,"transition");
    assert.equal(r.roster.filter(p=>p[1]>0).length,3);
  });

  test("a cooked feast stays an independent 6% start bonus and a second start call during battle gives nothing",()=>{
    const r=boot().read(`(()=>{
      makeCarriers();camp(9,"saltflats");
      addIngredientToBag("ferment_tongue");addIngredientToBag("onsen_yolk");
      for(const i of state.bag)addToPot(i.uid);
      cookNow();
      const dish=state.bag.find(p=>p.uid===state.selectedBagUid);
      if(dish.baseDishName!=="백년 숙성 사골곰탕")throw Error("expected actual feast");
      feedMember("bardo",dish.uid);
      state.party.forEach(p=>p.hp=20);
      const maxHp=state.party[0].maxHp;
      beginBattle(); const heal=state.party.map(p=>p.hp-20);
      beginBattle();return {heal,again:state.party.map(p=>p.hp-20),maxHp};
    })()`);
    assert.deepEqual(r.heal,[70+Math.round(r.maxHp*.06),70,70]);
    assert.deepEqual(r.again,r.heal);
  });
}
