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
      getContext: () => new Proxy({}, {get:(_,k)=>k==="measureText" ? ()=>({width:25}) : k==="createLinearGradient" ? ()=>({addColorStop(){}}) : ()=>{} }), querySelectorAll: () => [],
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
    function localFood(id) {
      const tpl=BIOMES[state.biomeId].monsters.find(m=>m.dropTable.common===id);
      if(!tpl)throw Error("non-local "+id);
      spawnGroundDrop(tpl.dropTable.common,817,240,false);
      collectDrop(state.groundDrops.at(-1));
      return state.bag.find(x=>x.baseId===id&&!x.isSpoiled&&x.freshness===INGREDIENTS[id].shelfLife);
    }
    function setup(floor,region,team,trained,reserve) {
      Math.random=()=>.9;
      camp(Math.max(1,floor-trained),region);
      state.gold=team===3?70:team===2?25:15;
      state.shopCandidates=["serin","kain"];
      if(team>=2&&!choose("serin"))throw Error("serin not hired");
      if(team>=3&&!choose("kain"))throw Error("kain not hired");
      const [a,b,c]=state.party;
      const [front,back]=BIOMES[region].monsters.map(x=>x.dropTable.common);
      for(let i=0;i<trained;i++){
        camp(Math.max(1,floor-trained)+i,region);
        feedMember(a.id,localFood(i%3===1?back:front).uid);
        if(b&&i%2!==1)feedMember(b.id,localFood(back).uid);
        if(c)feedMember(c.id,localFood(back).uid);
      }
      camp(floor,region);
      if(team>=2){b.gridCol=0;b.gridRow=0;}
      if(team>=3){c.gridCol=0;c.gridRow=2;}
      a.hp=Math.max(1,Math.round(a.maxHp*reserve));
      state.groundDrops=[];
    }
    function simulate(seed,floor,region,team,trained,reserve,speed,hz,mode="classic",visible=false,reference=false) {
      setup(floor,region,team,trained,reserve);
      state.mode=mode;
      setSeed(seed^0xe997017c);
      state.enemies=spawnEnemiesForSubWave(floor,1,false);
      const start=state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd]);
      state.speed=speed;
      if(!visible)drawCanvas=()=>{};
      setSeed(seed);beginBattle();
      state.lastTime=100;
      let frames=0;
      const maxFrames=Math.round(140*hz/speed);
      while(state.phase==="battle"&&frames<maxFrames){
        frames++;if(reference)stepCombat(1/60);else loop(100+1000*frames/hz);
        if(canvas.width!==1060||canvas.height!==340||![...state.enemies,...state.party].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid arena");
      }
      return {frames,stats:{phase:state.phase,floor:state.stage,wave:state.subWave,gold:state.gold,
        party:state.party.map(p=>[p.id,p.hp,p.hitCount]),
        enemies:state.enemies.map(e=>[e.id,e.hp]), stats:state.battleStats,
        drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])},start};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module){
  const runCase=(seed,floor,zone,team,train,reserve,speed,hz,ref=false)=>
    boot().read(`simulate(${seed},${floor},"${zone}",${team},${train},${reserve},${speed},${hz},"classic",false,${ref})`);

  test("one battle at ≥30 Hz has the same HP, damage, and loot at each speed",()=>{
    const modes=[[1,60],[2,60],[3,60],[1,30],[3,30],[1,120]];
    const results=modes.map(([speed,hz])=>runCase(2654435761,6,"saltflats",2,3,.8,speed,hz));
    const ref=runCase(2654435761,6,"saltflats",2,3,.8,1,60,true);
    for(const r of results) assert.deepEqual(r.stats,ref.stats);
    assert.equal(ref.stats.phase,"transition");
    assert.ok(results[2].frames<results[0].frames);
  });

  test("both boss waves complete on the same rules over different rendering intervals",()=>{
    const a=runCase(2654435761,10,"saltflats",2,3,1,1,60);
    const b=runCase(2654435761,10,"saltflats",2,3,1,3,30);
    assert.deepEqual([a.stats.phase,a.stats.wave],["transition",2]);
    assert.deepEqual(b.stats,a.stats);
  });

  test("a marginal 21F three-hunter group keeps its reference win at 3× too",()=>{
    const a=runCase(3337565728,21,"redwoodcanopy",3,7,1,1,60);
    const b=runCase(3337565728,21,"redwoodcanopy",3,7,1,3,30);
    assert.equal(a.stats.phase,"transition");
    assert.deepEqual(a.stats.party,[["bardo",74,10],["serin",63,1],["kain",40,16]]);
    assert.deepEqual(b.stats,a.stats);
  });

  test("the real magma damage and depleted party snapshot are stable across two frame speeds",()=>{
    const a=runCase(1013904226,11,"magmariver",3,5,1,1,60);
    const b=runCase(1013904226,11,"magmariver",3,5,1,3,30);
    assert.deepEqual(b.stats,a.stats);
    assert.ok(a.stats.party.some(p=>p[1]<a.start.find(x=>x[0]===p[0])[1]));
  });

  test("substeps stop at a completed phase and do not debit the next fight",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      beginBattle();state.speed=3;
      let steps=0;const real=stepCombat;
      stepCombat=(dt,s)=>{steps++;state.phase="transition";};
      advanceCombatFrame(.05);
      const after=[steps,state.combatStepCarry,state.phase];
      stepCombat=real;
      state.phase="prep";
      state.combatStepCarry=.014;
      beginBattle();
      return [after,state.combatStepCarry,state.phase];
    })()`);
    assert.deepEqual(r,[[1,0,"transition"],0,"battle"]);
  });

  test("frame backlog is capped and a sub-tick interval carries to the next frame",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      beginBattle();state.speed=3;drawCanvas=()=>{};
      const steps=[];stepCombat=(dt,s)=>steps.push([dt,s]);
      state.lastTime=100; loop(1100);
      const first=steps.splice(0);
      state.speed=1; loop(1100+1000/120); const short=steps.length;
      loop(1100+2000/120);
      return [first,short,steps,state.combatStepCarry];
    })()`);
    assert.deepEqual(r[0],Array.from({length:9},()=>[1/60,1]));
    assert.equal(r[1],0);
    assert.deepEqual(r[2],[[1/60,1]]);
    assert.ok(r[3]<1e-9);
  });

  test("idle render frames do not bank a combat backlog",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      drawCanvas=()=>{};state.lastTime=100; state.speed=3;
      let steps=0;stepCombat=()=>{steps++;};
      loop(900);beginBattle();loop(900+1000/60);return [steps,state.phase];
    })()`);
    assert.deepEqual(r,[3,"battle"]);
  });
}
