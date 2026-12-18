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
      addEventListener: (name, fn) => events.set(name, fn),
      click() { if (!this.disabled) return events.get("click")?.(); },
      getContext: () => ({}),
      querySelectorAll(selector) {
        if (selector!==".shop-buy-btn"&&selector!==".shop-inherit-btn")return [];
        return this.children.flatMap(x=>x.innerHTML.includes('class="'+selector.slice(1)+'"')?[x.querySelector(selector)]:[]);
      },
      querySelector(selector) {
        if (!queries.has(selector)) {
          const node=element();
          const tag=html.split("<button").find(t=>t.startsWith(' class="'+selector.slice(1)+'"'));
          node.disabled=Boolean(tag&&/\bdisabled\b/.test(tag.split(">")[0]));
          queries.set(selector,node);
        }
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
    const pantry=["salt_scallop","smoked_eel","frost_nerve","onsen_yolk","aged_loin","chitin_marrow","ferment_tongue","static_tendon"];
    function fill(plus=null) {
      const ids=plus?[...pantry.slice(0,-1),plus]:pantry;
      for(const id of ids)addIngredientToBag(id);
      if(state.bag.length!==8)throw Error("stock pantry not full");
    }
    function actualShop(id) {
      state.shopCandidates=[id];switchTab("shop");
      const node=el.shopCards.children[0].querySelector(".shop-buy-btn");
      node.click();
      if(!state.party.some(p=>p.id===id))throw Error("paid recruit failed");
    }
    function supplies() {
      return state.bag.map(p=>[p.baseId,p.qty,p.isPrime,p.freshness]);
    }
    function runBattle(seed) {
      setSeed(seed);beginBattle();
      let ticks=0;
      while(state.phase==="battle"&&ticks++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {ticks,phase:state.phase,team:state.party.map(p=>[p.id,p.hp,p.paidCost])};
    }
    function groundRun(seed=2654435761,full=true) {
      startInBiome("abyssreef");
      if(full)fill();
      const before=supplies();
      const combat=runBattle(seed);
      const drops=state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,x.isPrime]);
      const gold=state.gold;
      if(combat.phase!=="transition")return {combat,before,drops,gold};
      Math.random=()=>.9;testSettle();
      return {combat,before,drops,gold,after:supplies(),narration:state.floatTexts.map(p=>p.text),wallet:state.gold,stage:state.stage};
    }
    function stagedTomb(mode="mixed",recruit=false) {
      startInBiome("abyssreef");camp(11,"abyssreef");
      state.gold=95;actualShop("mina");actualShop("serin");
      const choose={mixed:"pearl_claw",full:null,room:null};
      if(mode!=="room")fill(choose[mode]);
      const before=supplies(),gold=state.gold,cost=getNextRecruitCost();
      let randoms=[.6,.25,.9,.2,(Object.keys(INGREDIENTS).indexOf("pearl_claw")+.25)/Object.keys(INGREDIENTS).length];
      Math.random=()=>randoms.shift()??.9;
      openSurvivalEvent(11);
      if(!el.eventTitle.textContent.includes("지하 식량고"))throw Error("expected actual tomb event");
      el.eventChoices.children[0].click();
      const onEvent={phase:state.phase,cost,nextGold:state.gold,after:supplies(),narration:el.eventOutcomeText.textContent};
      if(recruit){Math.random=()=>.9;el.btnEventContinue.click();actualShop("kain");}
      return {gold,before,onEvent,wallet:state.gold,team:state.party.map(p=>[p.id,p.hp,p.paidCost])};
    }
    function eventAllowance(index,choice,full=true) {
      startInBiome("abyssreef");camp(11,"abyssreef");
      if(full)fill();
      const roll=[(index+.2)/4,.12,.8,.12,.8,.12,.8,.12];
      Math.random=()=>roll.shift()??.9;
      openSurvivalEvent(11);
      const before=state.gold;el.eventChoices.children[choice].click();
      return {reward:state.gold-before,narration:el.eventOutcomeText.textContent,stocks:supplies(),health:state.party.map(p=>p.hp)};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  test("a mixed full-bag tomb result distinguishes one automatic sale and one actual stack merge",()=>{
    const m=boot().read('stagedTomb("mixed",true)');
    assert.equal(m.before.length,8);
    assert.equal(m.onEvent.after.length,8);
    assert.equal(m.onEvent.after.find(x=>x[0]==="pearl_claw")[1],2);
    assert.ok(!m.onEvent.after.some(x=>x[0]==="glow_liver"));
    assert.match(m.onEvent.narration,/\+30G · \[심해 발광 간\] 자동 처분 \+19G · \[진주 집게살\] 획득/);
    assert.deepEqual([m.gold,m.onEvent.nextGold,m.onEvent.cost,m.wallet],[25,74,70,4]);
    assert.deepEqual(m.team.at(-1),["kain",110,70]);
  });
  test("only actual cash is reported when both distinct pulls overflow and neither can stack",()=>{
    const m=boot().read('stagedTomb("full")');
    assert.equal(m.onEvent.after.length,8);
    assert.deepEqual(m.onEvent.after,m.before);
    assert.equal(m.onEvent.nextGold,88);
    assert.match(m.onEvent.narration,/\[심해 발광 간\] 자동 처분 \+19G · \[진주 집게살\] 자동 처분 \+14G/);
    assert.doesNotMatch(m.onEvent.narration,/획득/);
  });
  test("the same tomb result with room still reports two actual acquisitions, not a sale",()=>{
    const m=boot().read('stagedTomb("room")');
    assert.deepEqual(m.onEvent.after,[["glow_liver",1,false,2],["pearl_claw",1,false,3]]);
    assert.equal(m.onEvent.nextGold,55);
    assert.doesNotMatch(m.onEvent.narration,/자동 처분/);
    assert.match(m.onEvent.narration,/\[심해 발광 간\] 획득 · \[진주 집게살\] 획득/);
  });
  test("auto-collected loot from a real F1 battle truthfully switches from ingredient count to cash",()=>{
    const g=boot(),f=g.read("groundRun(2654435761,true)"),r=g.read("groundRun(2654435761,false)");
    assert.equal(f.combat.phase,"transition");
    assert.deepEqual(f.drops,[["pearl_claw",false]]);
    assert.deepEqual(f.combat,r.combat);
    assert.equal(f.after.length,8);
    assert.deepEqual(f.narration,["+10G · 🦀 자동 처분"]);
    assert.deepEqual(r.narration,["+1 🦀 진주 집게살"]);
    assert.equal(f.wallet-r.wallet,10);
  });
  test("raider success and safe and risky waterfall choices all report actual sales without changing damage or gold",()=>{
    const g=boot(),raid=g.read("eventAllowance(0,1)"),risk=g.read("eventAllowance(3,0)"),safe=g.read("eventAllowance(3,1)");
    assert.deepEqual([raid.reward,risk.reward,safe.reward],[44,43,24]);
    assert.deepEqual([raid.health[0],risk.health[0],safe.health[0]],[195,160,195]);
    for(const x of [raid,risk,safe]){
      assert.match(x.narration,/자동 처분/);
      assert.doesNotMatch(x.narration,/획득|채집했습니다|수확/);
      assert.equal(x.stocks.length,8);
    }
    assert.equal((risk.narration.match(/자동 처분/g)||[]).length,2);
  });
  test("a sold prime pickup is still collected once and its gold matches the existing half-base rounding",()=>{
    const g=boot();g.run('startInBiome("abyssreef");camp(11,"abyssreef");fill();const old=state.gold;spawnGroundDrop("glow_liver",780,232,true);const d=state.groundDrops[0];collectDrop(d);collectDrop(d);');
    assert.equal(g.run("state.gold-old"),26);
    assert.equal(g.run("d.collected"),true);
    assert.deepEqual(g.read("state.floatTexts.map(t=>t.text)"),["+26G · 🦪 자동 처분"]);
  });
}
