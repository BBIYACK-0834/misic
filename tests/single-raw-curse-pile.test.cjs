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
  run(`
    function camp(floor,biome) {
      state.biomeId=biome;state.biomeTransitionDone.add(floor);state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function pickupLocal(id,prime=false) {
      const monster=BIOMES[state.biomeId].monsters.find(m=>(prime?m.dropTable.rare:m.dropTable.common)===id);
      if(!monster)throw Error("not an authored local part: "+id);
      spawnGroundDrop(id,810,240,prime);collectDrop(state.groundDrops.at(-1));
      return state.bag.find(x=>x.baseId===id && !!x.isPrime===prime && !x.isSpoiled);
    }
    function feed(id,food,prime=false) {
      feedMember(id,pickupLocal(food,prime).uid);
    }
    function buy(id) {
      state.shopCandidates=[id];renderShopTab();
      el.shopCards.children[0].querySelector(".shop-buy-btn").click();
      if(!state.party.some(p=>p.id===id))throw Error("failed paid hire "+id);
    }
    function cookInputs(a,b) {
      addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
      const result=state.bag.find(i=>i.uid===state.selectedBagUid);
      if(!result?.isDish)throw Error("cooking failed");
      return result;
    }
    function prepareHeatwaveBag(includeMeals=true) {
      Math.random=()=>0.9;
      startNewRun();state.gold=70;
      camp(5,"thundersteppe");buy("kain");buy("serin");
      const agedTendon=pickupLocal("static_tendon");
      decayIngredientFreshness();camp(6,"thundersteppe");
      cookInputs(agedTendon,pickupLocal("volt_gizzard"));
      camp(7,"thundersteppe");
      cookInputs(pickupLocal("static_tendon"),pickupLocal("volt_gizzard"));
      if(includeMeals){
        for(const f of [8,9,10]){
          camp(f,"thundersteppe");feed("kain","volt_gizzard");feed("kain","volt_gizzard");
        }
      }
      camp(12,"abyssreef");cookInputs(pickupLocal("pearl_claw"),pickupLocal("glow_liver"));
      camp(13,"abyssreef");cookInputs(pickupLocal("pearl_claw"),pickupLocal("glow_liver",true));
      if(includeMeals){
        for(const f of [14,15,16]){
          camp(f,"abyssreef");
          feed("bardo","pearl_claw");feed("bardo","pearl_claw");
          feed("serin","glow_liver");
        }
        for(const f of [22,23,24]){
          camp(f,"saltflats");feed("bardo","salt_scallop");feed("bardo","salt_scallop");
          feed("kain","smoked_eel");
        }
      }
      camp(30,"saltflats");pickupLocal("salt_scallop");pickupLocal("smoked_eel");
      decayIngredientFreshness();camp(31,"sporemire");pickupLocal("chitin_marrow");pickupLocal("ferment_tongue");
      decayIngredientFreshness();camp(32,"sporemire");
      const [b,k,s]=state.party;
      Object.assign(b,{gridCol:1,gridRow:1,hp:b.maxHp});
      Object.assign(k,{gridCol:0,gridRow:0,hp:k.maxHp});
      Object.assign(s,{gridCol:0,gridRow:2,hp:s.maxHp});
      state.groundDrops=[];
      if(state.bag.length!==8)throw Error("requires four valid stable recipes and four raw sources");
    }
    function applyHeatwave() {
      Math.random=()=>0.3;openSurvivalEvent(state.stage);
      if(!el.eventTitle.textContent.includes("폭염"))throw Error("wrong event");
      el.eventChoices.children[0].click();
      const msg=el.eventOutcomeText.textContent;
      el.btnEventContinue.click();
      return msg;
    }
    function actualFight(seed) {
      setSeed(seed);beginBattle();let frames=0;
      while(state.phase==="battle"&&frames<2400){
        frames++;
        stepCombat(1/30);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid arena geometry");
      }
      return {phase:state.phase,frames,party:state.party.map(p=>[p.id,p.hp]),loot:state.groundDrops.map(d=>[d.ingId,d.isPrime,d.collected])};
    }
    function settlement() {
      Math.random=()=>0.9;settle();
      return {
        stage:state.stage,gold:state.gold,slots:state.bag.length,
        curses:state.bag.filter(i=>i.isSpoiled).map(i=>[i.name,i.qty,!!i.isDish]),
        permanent:state.bag.filter(i=>i.isPermanent).map(i=>i.name),
        kept:state.bag.filter(i=>!i.isSpoiled&&!i.isDish).map(i=>[i.baseId,!!i.isPrime,i.qty,i.freshness,getSellPrice(i)]),
        unclaimed:state.groundDrops.filter(d=>!d.collected).length
      };
    }
  `);
  ctx.settle=()=>{
    const entry=[...timers].reverse().find(([,t])=>t.delay===750);
    if(!entry) throw Error("No victory settlement.");
    timers.delete(entry[0]);entry[1].fn();
  };
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

module.exports={boot};

if(require.main===module) {
  test("actual heatwave keeps all four spoiled raw portions, opens three slots, and preserves permanent recipes and HP",(t)=>{
    const game=boot();
    game.run("prepareHeatwaveBag(); const before=state.party.map(p=>p.hp);const message=applyHeatwave();");
    const observed=game.read("[state.bag.length,state.bag.filter(i=>i.isSpoiled).map(i=>[i.name,i.qty,!!i.isDish]),state.bag.filter(i=>i.isPermanent).map(i=>i.name),state.party.map(p=>p.hp),before]");
    t.diagnostic("after real event: "+JSON.stringify(observed));
    assert.deepEqual(observed,[5,[["상한 생재료",4,false]],
      ["★★ 탄화 향신 꼬치","★★★ 탄화 향신 꼬치","★★ 백년 숙성 사골곰탕","★★★ 백년 숙성 사골곰탕"],
      [729,40,115],[729,40,115]]);
    assert.match(game.run("message"),/꼬리 관자.*등살.*골수.*혀살/);
  });

  test("natural aging merges only after spoilage, preserving all normal and premium freshness separation before then",()=>{
    const game=boot();
    game.run(`
      camp(5,"saltflats");
      pickupLocal("salt_scallop");pickupLocal("smoked_eel");pickupLocal("salt_scallop",true);
      const live=state.bag.map(i=>[i.baseId,!!i.isPrime,i.freshness]);
      decayIngredientFreshness();decayIngredientFreshness();decayIngredientFreshness();
      const afterThree=state.bag.map(i=>[!!i.isSpoiled,i.freshness,i.qty]);
      decayIngredientFreshness();
    `);
    assert.deepEqual(game.read("live"),[["salt_scallop",false,3],["smoked_eel",false,3],["salt_scallop",true,4]]);
    assert.deepEqual(game.read("afterThree"),[[true,0,2],[false,1,1]]);
    assert.deepEqual(game.read("state.bag.map(i=>[i.name,!!i.isSpoiled,i.freshness,i.qty])"),[["상한 생재료",true,0,3]]);
  });

  test("feeding consumes only one portion at a time with unchanged immunity, stomach risk and fullness",()=>{
    const game=boot();
    game.run(`
      prepareHeatwaveBag(false);applyHeatwave();
      const curse=state.bag.find(i=>i.isSpoiled);
      Math.random=()=>0.1;feedMember("bardo",curse.uid);
      Math.random=()=>0.9;feedMember("kain",curse.uid);
    `);
    assert.deepEqual(game.read("[state.party.slice(0,2).map(p=>[p.id,p.hp,p.maxHp,p.def,p.fullness,hasPassive(p,'antibody'),p.upsetStomach]),curse.qty]"),
      [[["bardo",195,223,10,1,true,false],["kain",88,110,2,1,false,true]],2]);
  });

  test("the safe Raider handoff still disposes of one rotten portion, not the entire pile",()=>{
    const game=boot();
    game.run(`
      prepareHeatwaveBag(false);applyHeatwave();
      Math.random=()=>0.1;openSurvivalEvent(state.stage);el.eventChoices.children[0].click();
    `);
    assert.match(game.run("el.eventOutcomeText.textContent"),/상한 생재료/);
    assert.deepEqual(game.read("[state.party.map(p=>p.hp),state.gold,state.bag.find(i=>i.isSpoiled).qty]"),[[195,110,115],0,3]);
  });

  test("spoiled dishes keep individually named groups separate from the new raw pile",()=>{
    const game=boot();
    game.run(`
      camp(8,"saltflats");
      const cold=cookInputs(pickupLocal("salt_scallop"),pickupLocal("smoked_eel"));
      pickupLocal("salt_scallop");pickupLocal("smoked_eel");
      camp(9,"caldera");
      const carp=cookInputs(pickupLocal("onsen_yolk"),pickupLocal("ember_husk"));
      decayIngredientFreshness();decayIngredientFreshness();decayIngredientFreshness();
    `);
    const groups=game.read("state.bag.map(i=>[i.name,i.qty,!!i.isDish,!!i.isSpoiled])");
    assert.equal(groups.length,3);
    assert.ok(groups.some(g=>JSON.stringify(g)===JSON.stringify(["상한 생재료",2,false,true])));
    assert.ok(groups.some(g=>g[0].includes("결정 젤리 냉채")&&g[1]===1&&g[2]&&g[3]));
    assert.ok(groups.some(g=>g[0].includes("고압 혈류 카르파초")&&g[1]===1&&g[2]&&g[3]));
  });

  test("the common curse group is still worthless and cannot be sold or put in the pot",()=>{
    const game=boot();
    game.run(`
      prepareHeatwaveBag(false);applyHeatwave();
      const c=state.bag.find(i=>i.isSpoiled);sellItem(c.uid);addToPot(c.uid);
    `);
    assert.deepEqual(game.read("[getSellPrice(c),state.gold,c.qty,state.potUids]"),[0,0,4,[null,null]]);
  });

  test("older saves with raw curses normalize at the next real decay, not by modifying the loaded checkpoint",()=>{
    const game=boot();
    game.run("prepareHeatwaveBag(false);state.bag.filter(i=>!i.isDish).forEach(convertToSpoiled);saveRunState();");
    const restored=boot(game.storage);
    assert.deepEqual(restored.read("state.bag.filter(i=>i.isSpoiled).map(i=>i.qty)"),[1,1,1,1]);
    restored.run("decayIngredientFreshness()");
    assert.deepEqual(restored.read("state.bag.filter(i=>i.isSpoiled).map(i=>[i.name,i.qty])"),[["상한 생재료",4]]);
  });

  test("actual moving 32F seeded fight keeps five loot portions that otherwise overflow",(t)=>{
    const game=boot();
    const fight=game.read("(prepareHeatwaveBag(),applyHeatwave(),actualFight(2))");
    assert.deepEqual([fight.phase,fight.frames,fight.party,fight.loot.length],["transition",631,[["bardo",545],["kain",40],["serin",115]],5]);
    const r=game.read("settlement()");
    t.diagnostic("actual 33F settled resources: "+JSON.stringify(r));
    assert.deepEqual([r.stage,r.gold,r.slots,r.unclaimed,r.curses],
      [33,29,8,0,[["상한 생재료",4,false]]]);
    const byKindAndGrade=(a,b)=>a[0].localeCompare(b[0])||Number(a[1])-Number(b[1]);
    assert.deepEqual(r.kept.sort(byKindAndGrade),[["chitin_marrow",false,2,3,35],["chitin_marrow",true,2,4,47],["ferment_tongue",false,1,2,26]]);
    game.run("for(const lot of [...state.bag].filter(i=>!i.isDish&&!i.isSpoiled)){ const n=lot.qty;for(let j=0;j<n;j++)sellItem(lot.uid);}");
    assert.equal(game.run("state.gold"),219);
  });
}
