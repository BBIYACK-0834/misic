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
      getBoundingClientRect: () => ({left:0,top:0,width:1060,height:340}),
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
      if(!monster)throw Error("not a local resource: "+id);
      spawnGroundDrop(id,810,240,prime);collectDrop(state.groundDrops.at(-1));
      return state.bag.find(x=>x.baseId===id && !!x.isPrime===prime);
    }
    function buy(id) {
      state.shopCandidates=[id];renderShopTab();
      el.shopCards.children[0].querySelector(".shop-buy-btn").click();
      if(!state.party.some(p=>p.id===id))throw Error("failed paid hire "+id);
    }
    function prepareCarriedBag() {
      Math.random=()=>0.9;
      startNewRun();
      state.gold=70;camp(6,"saltflats");buy("kain");buy("serin");
      for(const floor of [6,7,8]){
        camp(floor,"saltflats");
        for(let i=0;i<2;i++){
          feedMember("bardo",pickupLocal("salt_scallop").uid);
          feedMember("kain",pickupLocal("smoked_eel").uid);
        }
      }
      camp(9,"saltflats");pickupLocal("salt_scallop");pickupLocal("salt_scallop",true);pickupLocal("smoked_eel",true);
      decayIngredientFreshness();camp(10,"saltflats");
      pickupLocal("salt_scallop");pickupLocal("smoked_eel");pickupLocal("salt_scallop",true);pickupLocal("smoked_eel",true);
      decayIngredientFreshness();camp(11,"abyssreef");
      const [b,k,s]=state.party;
      Object.assign(b,{gridCol:1,gridRow:1,hp:b.maxHp});
      Object.assign(k,{gridCol:0,gridRow:0,hp:k.maxHp});
      Object.assign(s,{gridCol:0,gridRow:2,hp:s.maxHp});
      state.groundDrops=[];
      if(state.bag.length!==7)throw Error("carry fixture needs seven distinct occupied slots");
    }
    function naturalFight(seed) {
      setSeed(seed);beginBattle();let frames=0;
      while(state.phase==="battle"&&frames<2400){
        frames++;
        stepCombat(1/30);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid arena geometry");
      }
      return {phase:state.phase,frames,party:state.party.map(p=>[p.id,p.hp]),loot:state.groundDrops.map(d=>[d.ingId,d.isPrime,d.collected])};
    }
    function fixtureDrops(drops) {
      beginBattle();
      for(const [id,prime] of drops) spawnGroundDrop(id,790,240,prime);
      state.enemies.forEach(e=>e.hp=0);
      stepCombat(1/30);
    }
    function settleControlled() {
      Math.random=()=>0.9;settle();
      return {floor:state.stage,wallet:state.gold,slots:state.bag.length,
        bag:state.bag.filter(i=>i.baseId==="pearl_claw"||i.baseId==="glow_liver").map(i=>[i.baseId,!!i.isPrime,i.qty,i.freshness,getSellPrice(i)]),
        remaining:state.groundDrops.filter(d=>!d.collected).length};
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
  test("the real two-drop 11F clear fills its last free slot with premium liver rather than first ordinary claw",(t)=>{
    const game=boot();
    const fight=game.read("(prepareCarriedBag(),naturalFight(2))");
    assert.deepEqual(fight,{phase:"transition",frames:335,party:[["bardo",267],["kain",74],["serin",115]],
      loot:[["pearl_claw",false,false],["glow_liver",true,false]]});
    const x=game.read("settleControlled()");
    t.diagnostic("actual next camp, settled wallet and retained lot: "+JSON.stringify(x));
    assert.deepEqual(x,{floor:12,wallet:25,slots:8,bag:[["glow_liver",true,1,2,49]],remaining:0});
    game.run("sellItem(state.bag.find(x=>x.baseId==='glow_liver').uid)");
    assert.equal(game.run("state.gold"),74);
  });

  test("manual first-pick before settlement still reserves the ordinary lot",()=>{
    const game=boot();
    game.run(`
      prepareCarriedBag(); naturalFight(2);
      const {x,y}=state.groundDrops[0];
      checkCanvasPickup({clientX:x,clientY:y});
    `);
    assert.deepEqual(game.read("settleControlled()"),{floor:12,wallet:37,slots:8,bag:[["pearl_claw",false,1,2,26]],remaining:0});
  });

  test("if all pending drops fit, stock chronological order is unchanged",()=>{
    const game=boot();
    game.run("prepareCarriedBag(); sellItem(state.bag[0].uid); naturalFight(2);");
    const result=game.read("settleControlled()");
    assert.equal(result.slots,8);
    assert.deepEqual(result.bag,[["pearl_claw",false,1,2,26],["glow_liver",true,1,2,49]]);
    assert.equal(result.remaining,0);
  });

  test("a genuinely full bag retains the preexisting ordinary liver and auto-sells both nonmatching drops",()=>{
    const game=boot();
    game.run("prepareCarriedBag(); pickupLocal('glow_liver'); state.groundDrops=[]; naturalFight(2);");
    assert.deepEqual(game.read("settleControlled()"),{floor:12,wallet:51,slots:8,bag:[["glow_liver",false,1,1,82]],remaining:0});
  });

  test("a same-grade same-freshness premium merge does not spend the free slot needed by ordinary loot",()=>{
    const game=boot();
    game.run("prepareCarriedBag(); sellItem(state.bag[0].uid); pickupLocal('glow_liver',true); state.groundDrops=[]; naturalFight(2);");
    const result=game.read("settleControlled()");
    assert.equal(result.slots,8);
    assert.deepEqual(result.bag,[["glow_liver",true,2,2,49],["pearl_claw",false,1,2,26]]);
    assert.equal(result.remaining,0);
  });

  test("premium drops keep their own arrival order without reordering ground objects",()=>{
    const game=boot();
    game.run(`prepareCarriedBag(); sellItem(state.bag[0].uid);
      fixtureDrops([["pearl_claw",false],["glow_liver",true],["pearl_claw",true]]);`);
    const result=game.read("settleControlled()");
    assert.deepEqual(result.bag.map(i=>i.slice(0,2)),[["glow_liver",true],["pearl_claw",true]]);
    assert.deepEqual(game.read("state.groundDrops.map(d=>[d.ingId,d.isPrime,d.collected])"),
      [["pearl_claw",false,true],["glow_liver",true,true],["pearl_claw",true,true]]);
  });

  test("retaining a premium lot can defer a 70G purchase until the player sells it",()=>{
    const game=boot();
    game.run("prepareCarriedBag();state.gold=35;naturalFight(2);settleControlled();");
    assert.deepEqual(game.read("[state.gold,getNextRecruitCost()]"),[60,70]);
    game.run("sellItem(state.bag.find(x=>x.baseId==='glow_liver').uid)");
    assert.deepEqual(game.read("[state.gold,getNextRecruitCost()]"),[109,70]);
  });

  test("a current-maturity normal liver can be worth more than the retained premium item next camp",(t)=>{
    const game=boot();
    game.run("prepareCarriedBag();naturalFight(7);");
    assert.deepEqual(game.read("state.groundDrops.map(d=>[d.ingId,d.isPrime])"),[["glow_liver",false],["glow_liver",true]]);
    const r=game.read("settleControlled()");
    t.diagnostic("priority not a price maximizer: "+JSON.stringify(r));
    assert.deepEqual(r.bag,[["glow_liver",true,1,2,49]]);
    assert.equal(r.wallet+r.bag[0][4],79);
  });
}
