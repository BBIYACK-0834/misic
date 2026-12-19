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
    function ingredient(id,prime=false){
      addIngredientToBag(id,prime);
      const p=state.bag.find(it=>it.baseId===id&&!it.isSpoiled&&!!it.isPrime===prime);
      if(!p)throw Error("missing actual ingredient "+id);
      return p.uid;
    }
    function cookCold(){
      for(const id of ["salt_scallop","smoked_eel"])addToPot(ingredient(id));
      el.btnCookNow.click();
      const dish=state.bag.find(p=>p.uid===state.selectedBagUid);
      if(dish?.baseDishName!=="결정 젤리 냉채")throw Error("actual frostguard recipe failed");
      return dish.uid;
    }
    function build(){
      Math.random=()=>.9;
      camp(1,"saltflats");
      state.gold=20;
      feedMember("bardo",ingredient("salt_scallop"));feedMember("bardo",ingredient("salt_scallop"));
      camp(2,"saltflats");feedMember("bardo",ingredient("salt_scallop"));
      state.shopCandidates=["arin"];switchTab("shop");
      el.shopCards.children[0].querySelector(".shop-inherit-btn").click();el.inheritList.children[0].click();
      if(state.party[0].id!=="arin"||state.gold!==0)throw Error("actual 20G inheritance failed");
      const route=[
        "saltflats","magmariver","ambercanyon","bamboogale","sandsea","redwoodcanopy","biolagoon",
        "caldera","abyssreef","geysermarsh","monsoonarch","crimsonfalls","aurorasea","sapforest",
        "sporemire","obsidianpeak","prismcavern","sulfurbadlands","meteorcrater","saltflats"
      ];
      const cold=new Set([4,5,6,7,191,192,193,194]);
      for(let f=3;f<200;f++){
        const zone=route[Math.floor((f-1)/10)];
        camp(f,zone);
        if(cold.has(f)){
          feedMember("arin",cookCold());
          continue;
        }
        const parts=BIOMES[zone].monsters.map(m=> INGREDIENTS[m.dropTable.common]);
        const p=parts.sort((a,b)=>(b.def+(b.cat==="rich"?4:0))-(a.def+(a.cat==="rich"?4:0)))[0];
        if(p.def>0)feedMember("arin",ingredient(p.id));
      }
      return {hunter:state.party[0],spent:20};
    }
    function testArena(){
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("non-finite combat geometry");
    }
    function late(hunter,seed,life,mode="classic",floor=200,zone="saltflats"){
      Math.random=()=>.9;
      state.mode=mode;state.party=[JSON.parse(hunter)];state.gold=0;
      const a=state.party[0];
      if(!(life>0&&life<=a.maxHp))throw Error("invalid starting HP");
      a.hp=life;
      camp(floor,zone);
      setSeed(seed^0x987abbcc);state.enemies=spawnEnemiesForSubWave(floor,1,false);
      setSeed(seed);beginBattle();
      let frames=0, wave2Hp=null, lastEnemy=null, lastHunterHp=null;
      while(state.phase==="battle"&&frames<7800){
        const living=state.enemies.filter(e=>e.hp>0);
        if(state.subWave===2&&wave2Hp===null)wave2Hp=a.hp;
        if(living.length>0){lastEnemy=living.map(e=>[e.id,e.hp,e.name]);lastHunterHp=a.hp;}
        stepCombat(1/30);testArena();frames++;
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,wave:state.subWave,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.def,getPassiveStacks(p,"aug_frostguard")]),
        foes:state.enemies.filter(e=>e.hp>0).map(e=>[e.id,e.hp]),title:el.endTitle.textContent??null,
        unlock:state.discoveredDishes.has("결정수 보석육"),wave2Hp,lastEnemy,lastHunterHp,drop:state.groundDrops.map(d=>d.ingId)};
    }
    function catalog(){
      const cards=el.codexGrid.children;
      const medal=cards.find(c=>/클래식 200F 최종 웨이브 격파 보상|클래식 정복 보상/.test(c.innerHTML));
      return {
        badge:el.codexCountBadge.textContent??null,
        shownEnd:(el.endStats.innerHTML.match(new RegExp("도감: ([0-9]+/[0-9]+)"))||[])[1]||null,
        total:cards.length,
        opened:cards.filter(c=>c.className.split(" ").includes("unlocked")).length,
        card:medal?.innerHTML||null,
        locked:medal?.className.split(" ").includes("locked")??null,
        stored:JSON.parse(localStorage.getItem(STORAGE_CODEX_KEY)||"[]"),
        course:getCourseFilledCount(),
        knownCount:state.discoveredDishes.size+state.discoveredResonances.size,
      };
    }
    function presetBook(mode){
      state.discoveredDishes=new Set(mode==="full"?[...TAG_RECIPES.map(r=>r.name),GENERIC_STEW_NAME]:[]);
      state.discoveredResonances=new Set(mode==="full"?LEGACY_RESONANCES.map(r=>r.id):[]);
      localStorage.setItem(STORAGE_CODEX_KEY,JSON.stringify([...state.discoveredDishes]));
      localStorage.setItem(STORAGE_RESONANCE_KEY,JSON.stringify([...state.discoveredResonances]));
      renderDeck();
    }
    function attempt(hunter,seed,life,mode,floor,zone,book){
      presetBook(book);
      const before=catalog();
      const fight=late(hunter,seed,life,mode,floor,zone);
      const after=catalog();
      const wallet=state.gold, deaths=state.fallenCount, bag=state.bag.map(x=>[x.baseId,x.qty,x.freshness]);
      const runSaved=localStorage.getItem(STORAGE_RUN_KEY)!=null;
      let settled=null;
      if(state.phase==="transition"){
        state.visitedEvents.add(state.stage+1);state.biomeTransitionDone.add(state.stage+1);testSettle();
        settled={stage:state.stage,mode:state.mode,hp:state.party.map(p=>p.hp),wallet:state.gold,
          bonus:state.discoveredDishes.has("결정수 보석육"),bag:state.bag.map(x=>[x.baseId,x.qty,x.freshness])};
      }
      return {before,after,fight,wallet,deaths,bag,runSaved,settled,next:Math.random()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module){
  const staged = JSON.stringify(JSON.stringify(boot().read("build()").hunter));
  const go = (g, life, mode="classic", floor=200, book="full", zone="saltflats", seed=2654435761) =>
    g.read(`attempt(${staged},${seed},${life},"${mode}",${floor},"${zone}","${book}")`);

  test("the locked 16th entry gives a milestone hint but does not reveal the trophy or a recipe",()=>{
    const g=boot();g.run('presetBook("empty");');
    const book=g.read("catalog()");
    assert.deepEqual([book.badge,book.total,book.opened,book.locked],["0/16",16,0,true]);
    assert.match(book.card,/클래식 200F 최종 웨이브 격파 보상/);
    assert.doesNotMatch(book.card,/결정수 보석육|맛 태그/);
    assert.equal(g.run('TAG_RECIPES.some(r=>r.name==="결정수 보석육")'),false);
  });

  test("a real two-wave Classic 200F survivor triumph unlocks the card and completes both counters",()=>{
    const g=boot();
    const r=go(g,35);
    assert.deepEqual([r.fight.phase,r.fight.wave,r.fight.unlock,r.fight.party[0][1]],["ended",2,true,2]);
    assert.deepEqual([r.before.badge,r.after.badge,r.after.shownEnd,r.after.opened,r.after.total],["15/16","16/16","16/16",16,16]);
    assert.match(r.after.card,/결정수 보석육/);
    assert.equal(r.after.locked,false);
    assert.equal(r.after.stored.filter(x=>x==="결정수 보석육").length,1);
    assert.deepEqual([r.wallet,r.deaths,r.bag.length,r.after.course,r.runSaved],[0,0,0,0,false]);
  });

  test("a real 199F clear is not a trophy qualification",()=>{
    const g=boot();const r=go(g,500,"classic",199);
    assert.equal(r.fight.phase,"transition");
    assert.deepEqual([r.fight.unlock,r.after.badge,r.settled.stage,r.settled.bonus],[false,"15/16",200,false]);
    assert.equal(r.after.locked,true);
  });

  test("the same surviving 200F run in Endless settles 201F without claiming a Classic trophy",()=>{
    const g=boot();const r=go(g,35,"endless");
    assert.equal(r.fight.phase,"transition");
    assert.deepEqual([r.fight.unlock,r.after.badge,r.settled.stage,r.settled.bonus],[false,"15/16",201,false]);
    assert.equal(r.after.locked,true);
  });

  test("a final loss leaves the Classic trophy locked and the end ratio bounded",()=>{
    const g=boot();const r=go(g,29);
    assert.deepEqual([r.fight.phase,r.fight.wave,r.fight.unlock,r.fight.party[0][1]],["ended",2,false,0]);
    assert.match(r.fight.title,/전멸/);
    assert.deepEqual([r.after.badge,r.after.shownEnd,r.after.opened,r.after.total,r.after.locked],["15/16","15/16",15,16,true]);
  });

  test("existing browser trophy unlocks remain valid and can fill the existing Main course slot once",()=>{
    const saved=new Map([["gourmet_rogue_codex_v5",JSON.stringify(["결정수 보석육","결정수 보석육"])]]);
    const g=boot(saved);const before=g.read("catalog()");
    assert.deepEqual([before.badge,before.total,before.opened,before.locked],["1/16",16,1,false]);
    assert.match(before.card,/결정수 보석육/);
    const r=g.read(`(() => {
      switchTab("course");el.courseGrid.children[4].click();
      const filled=state.fullCourse.main, current=catalog();
      el.courseGrid.children[4].click();
      return {filled,current,total:getCourseFilledCount(),bag:state.bag.length};
    })()`);
    assert.match(r.filled,/결정수 보석육/);
    assert.deepEqual([r.current.badge,r.total,r.bag],["1/16",1,0]);
  });

  test("noncatalog legacy keys never inflate the count and are not removed from persistence",()=>{
    const saved=new Map([
      ["gourmet_rogue_codex_v5",JSON.stringify(["결정수 보석육","이전 시험 음식"])],
      ["gourmet_rogue_resonance_v5",JSON.stringify(["res_storm","previous_test_resonance"])],
    ]);
    const g=boot(saved), b=g.read("catalog()");
    assert.deepEqual([b.badge,b.total,b.opened,b.stored],["2/16",16,2,["결정수 보석육","이전 시험 음식"]]);
    assert.equal(g.storage.get("gourmet_rogue_resonance_v5"),'["res_storm","previous_test_resonance"]');
  });
}
