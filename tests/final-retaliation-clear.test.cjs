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
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module){
  const layout=boot().read("build()");
  const staged=JSON.stringify(JSON.stringify(layout.hunter));
  const get=(g,hp,mode="classic",floor=200)=>g.read(`late(${staged},2654435761,${hp},"${mode}",${floor})`);

  test("the late hunter is a paid inheritance built from actual recipes and authored regional raw parts",()=>{
    const t=layout.hunter;
    assert.deepEqual([layout.spent,t.id,t.maxHp,t.def,t.eaten],[20,"arin",22035,4443,137]);
    assert.deepEqual(t.passives.map(p=>[p.id,p.stacks]),[["leg_crit",undefined],["aug_frostguard",8]]);
  });

  test("an unmodified two-wave Classic finale gives the trophy when final Mammoth and hunter die together",()=>{
    const g=boot();
    const r=get(g,32);
    assert.deepEqual([r.phase,r.wave,r.party[0][1],r.foes,r.lastHunterHp,r.unlock],["ended",2,0,[],2,true]);
    assert.deepEqual(r.lastEnemy.map(x=>[x[0],x[1]]),[["boss-200-2",1450]]);
    assert.match(r.title,/200F 정복/);
    assert.equal(g.run("localStorage.getItem(STORAGE_RUN_KEY) == null"),true);
    assert.ok(g.read("JSON.parse(localStorage.getItem(STORAGE_CODEX_KEY))").includes("결정수 보석육"));
  });

  test("a first-wave simultaneous defeat is still a loss and cannot unlock the final dish",()=>{
    const r=get(boot(),17);
    assert.deepEqual([r.phase,r.wave,r.party[0][1],r.foes,r.unlock],["ended",1,0,[],false]);
    assert.match(r.title,/전멸/);
  });

  test("a living final Mammoth prevents the trophy even if its guards already fell",()=>{
    const r=get(boot(),29);
    assert.deepEqual([r.phase,r.wave,r.party[0][1],r.foes,r.unlock],["ended",2,0,[["boss-200-2",1450]],false]);
  });

  test("the actual normal survivor triumph still uses its original outcome",()=>{
    const r=get(boot(),35);
    assert.deepEqual([r.phase,r.wave,r.party[0][1],r.foes,r.unlock],["ended",2,2,[],true]);
  });

  test("Endless keeps its all-fallen defeat for the exact same two-wave replay",()=>{
    const r=get(boot(),32,"endless");
    assert.deepEqual([r.phase,r.wave,r.party[0][1],r.foes,r.unlock],["ended",2,0,[],false]);
    assert.match(r.title,/전멸/);
  });

  test("on the final Classic wave, simultaneous environmental zeroes are not credited to a hunter",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      state.party=[JSON.parse(${staged})];state.mode="classic";
      camp(200,"magmariver");beginBattle();
      state.subWave=2;state.enemies=spawnEnemiesForSubWave(200,2,true);
      state.enemies.forEach((e,i)=>{e.hp=i===0?1:0;});
      state.party[0].hp=2;state.biomeTickClock=3.999;
      stepCombat(1/30);testArena();
      return [state.phase,state.party[0].hp,state.enemies[0].hp,state.discoveredDishes.has("결정수 보석육")];
    })()`);
    assert.deepEqual(r,["ended",0,0,false]);
  });
}
