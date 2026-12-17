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
    function startSeeded(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      beginBattle();
    }
    function runFrames(limit, dt=1/30) {
      if(canvas.width!==1060||canvas.height!==340)throw Error("invalid arena dimensions");
      let frames=0;
      while(state.phase==="battle"&&frames<limit){
        frames++;stepCombat(dt);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,party:state.party.map(p=>[p.id,p.hp,p.atk,p.hitCount]),
        enemies:state.enemies.filter(e=>e.hp>0).map(e=>[e.id,e.hp,e.atk,e.def,e.spd,Math.round(Math.hypot(e.x-state.party[1].x,e.y-state.party[1].y))]),
        stats:state.battleStats,loot:state.groundDrops.map(d=>[d.ingId,d.isPrime,d.collected])};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

module.exports={boot};

if(require.main === module){
  test("post-Tomb 11F 156-HP mantis stall resolves through real legal Serin attacks",()=>{
    const g=boot();
    assert.deepEqual(g.read('(prepareWave(11,"bamboogale",null,3),triggerTombFailure())'),
      [["bardo",239,319],["serin",86,115]]);
    g.run("startSeeded(1)");
    const out=g.read("runFrames(9000)");
    assert.deepEqual([out.phase,out.frames,out.party,out.enemies],[
      "transition",1272,[["bardo",0,40,7],["serin",61,41,5]],[],
    ]);
  });

  test("a weaker two-feed Serin can end the real one-enemy stall without adding a healing buff",()=>{
    const g=boot();
    g.run('prepareWave(11,"bamboogale",null,2); triggerTombFailure(); startSeeded(13);');
    const out=g.read("runFrames(9000)");
    assert.deepEqual([out.phase,out.frames,out.party,out.enemies],
      ["transition",1123,[["bardo",0,40,8],["serin",53,33,3]],[]]);
  });

  test("team-mode Serin still heals the lowest-percentage hunter, even far from enemy",()=>{
    const g=boot();
    g.run('safeRoom(7,"saltflats",2);');
    assert.deepEqual(g.read("actualSerinAction()"),[33,56,56,0,"+56"]);
  });

  test("held forecast protects the two-turn counterexample when the next action alone would be safe",()=>{
    const g=boot();
    g.run('safeRoom(11,"bamboogale",2); startSeeded(1);');
    const sample=g.read(`(() => {
      const [b,s]=state.party; const e=state.enemies[1];
      b.hp=0; s.hp=48; s.x=125;s.y=240;s.atb=99;
      Object.assign(e,{x:448,y:240,atb:70,atk:42});
      state.enemies = [e];
      state.serinSoloHealStreak=2;state.serinSoloHealLastHp=e.hp;
      const bound = canTradeSoloHealForAttack(s,e,getBiomeTrait(),56/30,56);
      stepCombat(1/30);
      return [bound,s.hp,s.hitCount,state.battleStats.serin.heal];
    })()`);
    assert.deepEqual(sample,[false,104,0,56]);
  });

  test("zero or one earlier solo heal is not enough to trade healing for offense",()=>{
    for(const streak of [0,1]){
      const g=boot();
      g.run('safeRoom(11,"bamboogale",2); startSeeded(1);');
      const sample=g.read(`(() => {
        const [b,s]=state.party;const e=state.enemies[1];b.hp=0;s.hp=73;s.x=125;s.y=240;s.atb=99;
        state.enemies=[Object.assign(e,{x:448,y:240,atb:10,atk:28})];
        state.serinSoloHealStreak=${streak};state.serinSoloHealLastHp=e.hp;
        stepCombat(1/30);
        return [s.hp,s.hitCount,state.serinSoloHealStreak];
      })()`);
      assert.deepEqual(sample,[115,0,streak+1]);
    }
  });

  test("environmental ticks, multiple foes, unfinished wave and range retain ordinary self-heal",()=>{
    for(const mode of ["hazard","extra-foe","wave-one","out-of-range", "unsafe"]){
      const g=boot();
      g.run(`safeRoom(${mode==="wave-one"?10:11},${JSON.stringify(mode==="hazard"?"sulfurbadlands":"bamboogale")},2);startSeeded(1);`);
      const sample=g.read(`(()=> {
        const [b,s]=state.party; const e=state.enemies[1];
        const condition = ${JSON.stringify(mode)};
        b.hp=0; s.hp=condition==="unsafe"?3:73; s.x=125;s.y=240;s.atb=99;
        Object.assign(e,{x:condition==="out-of-range"?800:448,y:240,atb:10,atk:28});
        state.enemies=condition==="extra-foe"?[e,state.enemies[0]]:[e];
        state.serinSoloHealStreak=2;state.serinSoloHealLastHp=e.hp;
        stepCombat(1/30);
        return [s.hitCount,state.battleStats.serin.dmg,state.battleStats.serin.heal];
      })()`);
      assert.deepEqual(sample,[0,0,56],mode);
    }
  });

  test("real Frostguard chip damage keeps solo Serin healing instead of forcing an attack",()=>{
    const g=boot();
    const sample=g.read(`(()=>{
      safeRoom(11,"saltflats");
      addToPot(pickupLocal("salt_scallop").uid);
      addToPot(pickupLocal("smoked_eel").uid);
      el.btnCookNow.click();
      feedMember("serin",state.selectedBagUid);
      startSeeded(1);
      const [b,s]=state.party;const e=state.enemies[0];b.hp=0;s.hp=79;s.x=125;s.y=240;s.atb=99;
      Object.assign(e,{x:145,y:240,atb:20});
      state.enemies=[e];state.serinSoloHealStreak=2;state.serinSoloHealLastHp=e.hp;
      enemyAct(e);
      const chipped = state.serinSoloHealLastHp-e.hp, before = s.hp;
      stepCombat(1/30);
      return [chipped,s.hitCount,s.hp-before,state.serinSoloHealStreak];
    })()`);
    assert.ok(sample[0]>0);
    assert.deepEqual(sample.slice(1),[0,29,1]);
  });

  test("starting a battle resets the streak, without any randomized decision probe",()=>{
    const g=boot();
    assert.deepEqual(g.read(`(()=>{
      safeRoom(11,"saltflats");state.serinSoloHealStreak=2; startSeeded(11);
      const [b,s]=state.party;const e=state.enemies[0];b.hp=0;s.hp=40;s.x=125;s.y=240;
      Object.assign(e,{x:440,y:240,atb:32});
      Math.random=()=>{throw Error("Heuristic cannot draw random");};
      const a=canTradeSoloHealForAttack(s,e,getBiomeTrait(),56/30,29);
      return [state.serinSoloHealStreak,a];
    })()`),[0,true]);
  });
}
