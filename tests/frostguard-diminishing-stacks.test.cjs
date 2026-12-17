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
      const ids=state.biomeId==="crimsonfalls"?["upstream_belly","river_roe"]:["salt_scallop","smoked_eel"];
      for(const id of ids)addToPot(ingredient(id));
      el.btnCookNow.click();
      const dish=state.bag.find(p=>p.uid===state.selectedBagUid);
      if(dish?.baseDishName!=="결정 젤리 냉채")throw Error("actual frostguard recipe failed");
      return dish.uid;
    }
    function build(stop=199,plan="late"){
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
      const cold=new Set([4,5,6,7]);
      if(plan==="late") [191,192,193,194].forEach(x=>cold.add(x));
      if(plan==="split") [112,113,114,115].forEach(x=>cold.add(x));
      for(let f=3;f<=stop;f++){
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
      return {hunter:state.party[0],zone:state.biomeId,spent:20};
    }
    function testArena(){
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("non-finite combat geometry");
    }
    function late(hunter,seed,life,mode="classic",floor=200,zone="saltflats"){
      Math.random=()=>.9;
      state.mode=mode;state.party=[JSON.parse(hunter)];state.gold=0;
      const a=state.party[0];
      if(life==="full")life=a.maxHp;
      if(!(life>0&&life<=a.maxHp))throw Error("invalid starting HP");
      a.hp=life;
      camp(floor,zone);
      setSeed(seed^0x987abbcc);state.enemies=spawnEnemiesForSubWave(floor,1,false);
      setSeed(seed);beginBattle();
      let frames=0, wave2Hp=null, lastEnemy=null, lastHunterHp=null, reflect=0, incoming=0;
      const reflectFirst={};
      const original=enemyAct;
      enemyAct=(enemy)=>{
        const hp=enemy.hp, w=state.subWave;
        incoming++;
        original(enemy);
        if(hp>enemy.hp){
          reflect++;
          if(!reflectFirst[w])reflectFirst[w]=[enemy.id,hp,hp-enemy.hp,enemy.hp,state.floatTexts.findLast(x=>x.text.startsWith("❄️-"))?.text??null];
        }
      };
      while(state.phase==="battle"&&frames<7800){
        const living=state.enemies.filter(e=>e.hp>0);
        if(state.subWave===2&&wave2Hp===null)wave2Hp=a.hp;
        if(living.length>0){lastEnemy=living.map(e=>[e.id,e.hp,e.name]);lastHunterHp=a.hp;}
        stepCombat(1/30);testArena();frames++;
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,wave:state.subWave,reflect,incoming,reflectFirst,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.def,getPassiveStacks(p,"aug_frostguard")]),
        foes:state.enemies.filter(e=>e.hp>0).map(e=>[e.id,e.hp]),title:el.endTitle.textContent??null,
        unlock:state.discoveredDishes.has("결정수 보석육"),wave2Hp,lastEnemy,lastHunterHp,drop:state.groundDrops.map(d=>d.ingId)};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};


if(require.main===module){
  const early=boot().read('build(9,"early")');
  const late=boot().read('build(199,"late")');
  const cold=boot().read('build(159,"split")');
  const portrait=(g,prep,f,hp,seed=2654435761)=>
    g.read(`late(${JSON.stringify(JSON.stringify(prep.hunter))},${seed},${JSON.stringify(hp)},"classic",${f},"${prep.zone}")`);

  test("first four legally crafted plates still do their full nominal reflection",()=>{
    const r=portrait(boot(),early,10,"full");
    const expected=Math.round(r.party[0][3] * .6 * 4);
    assert.equal(r.party[0][4],4);
    assert.match(r.reflectFirst[1][4],new RegExp(String(expected)+"$"));
  });

  test("the fifth real plate contributes half a stack rather than disappearing at a hard cap",()=>{
    const fifth=boot().read('build(191,"late")');
    const r=portrait(boot(),fifth,192,"full");
    const expected=Math.round(r.party[0][3] * .6 * 4.5);
    assert.equal(r.party[0][4],5);
    assert.match(r.reflectFirst[1][4],new RegExp(String(expected)+"$"));
  });

  test("eight authored plates count as six effective stacks in the unchanged two-wave 200F fight",()=>{
    const r=portrait(boot(),late,200,"full");
    assert.deepEqual(r.party[0].slice(2),[22035,4443,8]);
    assert.deepEqual(r.reflectFirst[2],["guard-200-1",16006,15995,11,"❄️-15995"]);
    assert.deepEqual([r.phase,r.frames,r.wave,r.incoming,r.unlock],["ended",255,2,17,true]);
  });

  test("excess stacks also matter before the finale without changing a 160F hunter's food statistics",()=>{
    const r=portrait(boot(),cold,160,"full");
    assert.deepEqual(r.party[0].slice(2),[15779,2143,8]);
    assert.deepEqual(r.reflectFirst[2],["guard-160-1",9675,7715,1960,"❄️-7715"]);
    assert.deepEqual([r.phase,r.incoming,r.party[0][1]],["transition",17,14366]);
  });

  test("cooking still grants a stack, with the new description in every old live passive card",()=>{
    const g=boot();
    const out=g.read(`(()=>{
      const b=build(9,"early");
      const f=b.hunter.passives.find(p=>p.id==="aug_frostguard");
      f.label="old saved label";
      renderPartyTab();
      return {text:el.partyGrid.children[0].innerHTML,recipe:TAG_RECIPES.find(r=>r.augment.id==="aug_frostguard").desc,stacks:f.stacks};
    })()`);
    assert.equal(out.stacks,4);
    assert.match(out.text,/4 초과 절반/);
    assert.doesNotMatch(out.text,/old saved label/);
    assert.match(out.recipe,/4중첩 초과/);
  });

  test("hunters without Frostguard deal no Frostguard reflect and keep the original incoming hit",()=>{
    const g=boot();
    const h=structuredClone(cold.hunter);
    h.passives=h.passives.filter(x=>x.id!=="aug_frostguard");
    const r=portrait(g,{...cold,hunter:h},160,100);
    assert.equal(r.reflect,0);
    assert.equal(r.party[0][1],0);
    assert.deepEqual(r.reflectFirst,{});
  });
}
