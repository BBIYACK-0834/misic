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
    function buy(id) {
      state.shopCandidates=[id];renderShopTab();
      el.shopCards.children[0].querySelector(".shop-buy-btn").click();
      if(!state.party.some(p=>p.id===id))throw Error("failed paid hire "+id);
    }
    function pickupLocal(food) {
      const monster=BIOMES[state.biomeId].monsters.find(m=>m.dropTable.common===food);
      if(!monster)throw Error("not an authored part: "+food);
      spawnGroundDrop(food,800,240);
      collectDrop(state.groundDrops.at(-1));
      return state.bag.find(i=>i.baseId===food);
    }
    function feedLocal(id,food) {
      feedMember(id,pickupLocal(food).uid);
    }
    function prepareLagoonPressure() {
      state.gold=25;camp(10,"caldera");buy("serin");
      addToPot(pickupLocal("onsen_yolk").uid);addToPot(pickupLocal("ember_husk").uid);el.btnCookNow.click();
      feedMember("serin",state.selectedBagUid);camp(11,"biolagoon");
    }
    function safeRoom(floor,biome,foodCount=0) {
      state.gold=25;camp(Math.max(1,floor-2),"caldera");buy("serin");
      for(let n=0;n<foodCount;n++)feedLocal("serin","ember_husk");
      camp(floor,biome);
    }
    function actualSerinAction(bardoHp=30,enemyClose=false) {
      beginBattle();
      const [b,s]=state.party;
      state.party.forEach(p=>p.atb=0);
      b.hp=bardoHp;
      b.x=440;b.y=240;s.x=125;s.y=240;s.atb=99;
      state.enemies.forEach((e,i)=>Object.assign(e,{x:enemyClose?400+i*80:820+i*40,y:240,atb:0}));
      const before=b.hp;
      Math.random=()=>0.5;stepCombat(1/30);
      if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid geometry");
      return [s.atk,b.hp-before,state.battleStats.serin.heal,state.battleStats.serin.dmg,
        state.floatTexts.filter(f=>f.text.startsWith("+")||f.text.startsWith("-")).at(-1)?.text];
    }
    function prepareWave(floor,region,hp,training=2) {
      Math.random=()=>0.9;startNewRun();state.gold=25;
      const trainingBase=region==="bamboogale" ? 8 : floor-3;
      camp(trainingBase,"caldera");buy("serin");
      feedLocal("bardo","onsen_yolk");
      if(training>=1)feedLocal("serin","ember_husk");if(training>=4)feedLocal("serin","ember_husk");
      camp(trainingBase+1,"caldera");feedLocal("bardo","ember_husk");feedLocal("bardo","ember_husk");
      if(training>=2)feedLocal("serin","ember_husk");if(training>=5)feedLocal("serin","ember_husk");
      camp(trainingBase+2,"caldera");feedLocal("bardo","onsen_yolk");
      if(training>=3)feedLocal("serin","ember_husk");if(training>=6)feedLocal("serin","ember_husk");
      camp(floor,region);
      const [b,s]=state.party;
      Object.assign(b,{hp:hp??b.maxHp,gridCol:1,gridRow:1});
      Object.assign(s,{gridCol:0,gridRow:1});
      state.groundDrops=[];
    }
    function triggerTombFailure() {
      Math.random=()=>0.51;openSurvivalEvent(state.stage);
      if(!el.eventTitle.textContent.includes("도굴"))throw Error("wrong event");
      Math.random=()=>0.9;el.eventChoices.children[0].click();el.btnEventContinue.click();
      return state.party.map(p=>[p.id,p.hp,p.maxHp]);
    }
    function playWave(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      beginBattle();let frames=0;
      while(state.phase==="battle"&&frames<2400){
        frames++;stepCombat(1/30);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid geometry");
      }
      return {phase:state.phase,frames,party:state.party.map(p=>[p.id,p.hp,p.atk,p.hitCount]),stats:state.battleStats,
        loot:state.groundDrops.map(d=>[d.ingId,d.isPrime,d.collected])};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

module.exports={boot};

if(require.main===module) {
  test("Caldera and Bamboo supply their unconditional field ATK only once to a trained Serin’s distant heal",(t)=>{
    for(const region of ["caldera","bamboogale"]){
      const game=boot();
      const observed=game.read(`(safeRoom(11,"${region}",2),actualSerinAction())`);
      t.diagnostic(region+" trained heal: "+JSON.stringify(observed));
      assert.deepEqual(observed,[33,61,61,0,"+61"]);
    }
  });

  test("an unfed Serin also gets the existing field-ATK rounding",()=>{
    const game=boot();
    assert.deepEqual(game.read("(safeRoom(7,'caldera'),actualSerinAction())"),[17,32,32,0,"+32"]);
  });

  test("neutral regions preserve the baseline cast and Sapforest's explicit recovery multiplier stays separate",()=>{
    for(const [region,h] of [["saltflats",56],["sapforest",70],["biolagoon",56]]){
      const game=boot();
      assert.deepEqual(game.read(`(safeRoom(11,"${region}",2),actualSerinAction())`),[33,h,h,0,"+"+h]);
    }
  });

  test("Lagoon's learned-power attack multiplier and a real pressure recipe do not boost a heal",()=>{
    const game=boot();
    game.run("prepareLagoonPressure();");
    assert.deepEqual(game.read("[state.party[1].atk,state.party[1].passives.map(p=>p.id)]"),[22,["aug_pressure"]]);
    assert.deepEqual(game.read("actualSerinAction()"),[22,37,37,0,"+37"]);
  });

  test("the original wounded threshold, healing cap and ordinary attack remain unchanged",()=>{
    const over=boot(),cap=boot();
    assert.deepEqual(over.read("(safeRoom(7,'caldera',2),actualSerinAction(195,true))"),[33,0,0,32,"-32"]);
    const r=cap.read("(safeRoom(7,'caldera',2),actualSerinAction(140))");
    assert.equal(r[1],55);
    assert.equal(cap.run("state.party[0].hp"),195);
    // As on main, the instruction/float still describes the nominal cast, not excess HP.
    assert.equal(r[4],"+61");
  });

  test("actual full-health 11F Bamboo seed 1 preserves the fight and more HP for the next camp",(t)=>{
    const game=boot();
    game.run("prepareWave(11,'bamboogale',null,3);");
    assert.deepEqual(game.read("state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk])"),[["bardo",319,319,40],["serin",115,115,41]]);
    const result=game.read("playWave(1)");
    t.diagnostic("actual full-health 11F seed1: "+JSON.stringify(result));
    assert.deepEqual([result.phase,result.frames,result.party,result.stats.serin.heal],
      ["transition",535,[["bardo",258,40,10],["serin",115,41,1]],693]);
  });

  test("a real 11F failed tomb gamble gives the same wounds, then seed 1 clears in the optional stronger-heal run",(t)=>{
    const game=boot();
    assert.deepEqual(game.read("(prepareWave(11,'bamboogale',null,3),triggerTombFailure())"),
      [["bardo",239,319],["serin",86,115]]);
    const result=game.read("playWave(1)");
    t.diagnostic("actual 11F tomb failure followed by finite encounter: "+JSON.stringify(result));
    assert.deepEqual([result.phase,result.frames,result.party],["transition",639,[["bardo",164,40,12],["serin",86,41,0]]]);
  });
}
