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
    function setSeed(seed) {
      Math.random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
    }
    function sellDisplayed(uid) {
      switchTab("bag");
      const slot=state.bag.findIndex(i=>i.uid===uid);
      if(slot<0)throw Error("Not in bag");
      el.invGrid.children[slot].click();
      document.getElementById("btn-sell-sel").click();
    }
    function buyDisplayed(id) {
      switchTab("shop");
      const slot=state.shopCandidates.indexOf(id);
      if(slot===-1) return false;
      el.shopCards.children[slot].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function arrange(id,c,r) {
      const p=state.party.find(u=>u.id===id);
      if(p.gridCol===c&&p.gridRow===r)return;
      state.selectedHunterId=null;
      selectFormationCell(p.gridCol,p.gridRow);
      selectFormationCell(c,r);
    }
    function stepUntil(stop,limit=4500) {
      let n=0;
      if(canvas.width!==1060||canvas.height!==340)throw Error("invalid arena");
      while(n<limit&&state.phase==="battle"&&!stop()){
        n++;
        stepCombat(1/30);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid unit geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return n;
    }
    function snapshot() {
      return [state.stage,state.phase,state.gold,getNextRecruitCost(),state.fallenCount,
        state.party.map(p=>[p.id,p.hp,p.maxHp,p.eaten]),state.bag.map(i=>[i.baseId,i.qty,getSellPrice(i)]),
        state.enemies.map(e=>[e.id,e.hp]),[...state.shopCandidates]];
    }
    function initialCamp() {
      Math.random=()=>0;
      startNewRun();
      if(state.biomeId!=="saltflats")throw Error("Incorrect initial biome");
    }
    function battleAtCamp(seed,stop=()=>false) {
      setSeed(seed);el.btnStartBattle.click();
      return stepUntil(stop);
    }
    function camp(floor,biome) {
      state.biomeId=biome;state.biomeTransitionDone.add(floor);state.visitedEvents.add(floor);enterPrepStage(floor);
    }
    function chosenKills(floor,biome,rolls) {
      camp(floor,biome);
      beginBattle();
      let consumed=0;
      for(const [i,enemy] of state.enemies.entries()){
        let first=true;
        Math.random=()=>{consumed++;if(first){first=false;return rolls[i]??.99;}return .5;};
        enemy.hp=0;checkMonsterDeath(enemy);
      }
      return [state.dropsThisStage,consumed,state.groundDrops.map(d=>[d.ingId,d.isPrime,d.x,d.y]),
        state.enemies.map(e=>[e.x,e.y])];
    }
    function forceEarlyMisses(seed,conditionalRoll) {
      const check=checkMonsterDeath;
      checkMonsterDeath=(e)=>{
        if(e.hp>0||e.dropped)return check(e);
        const outer=Math.random; let once=true;
        Math.random=()=>{
          const original=outer();
          if(!once)return original;
          once=false;
          return state.enemies.some(e=>e.hp>0) ? .99 : conditionalRoll;
        };
        try{return check(e);}finally{Math.random=outer;}
      };
      initialCamp();
      const frames=battleAtCamp(seed);
      checkMonsterDeath=check;
      return frames;
    }
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")")),
    settle() {
      const settlement = [...timers].reverse().find(([, item]) => item.delay === 750);
      if (!settlement) throw new Error("No real victory settlement to execute");
      timers.delete(settlement[0]);
      settlement[1].fn();
    },
  };
}
module.exports={boot};


function earlyFallback(seed, roll) {
  const g=boot();
  const frames=g.run(`forceEarlyMisses(${seed},${roll})`);
  if(g.run("state.phase")!=="transition")throw Error("expected real 1F clear");
  const result=g.read("[state.party[0].hp,state.groundDrops.map(({ingId,isPrime,x,y})=>[ingId,isPrime,x,y])]");
  g.run("Math.random=()=>.99;");g.settle();
  g.run('feedMember("bardo",state.bag[0].uid);');
  return {g,frames,result,trained:g.read("state.party.map(p=>[p.hp,p.maxHp,p.atk,p.def,p.spd])")};
}
module.exports.earlyFallback=earlyFallback;

if(require.main===module){
  test("the same last-miss interval selects each of the two authored ingredients with no new RNG draw",()=>{
    const low=boot(),high=boot();
    const a=low.read('chosenKills(1,"saltflats",[.99,.700])');
    const b=high.read('chosenKills(1,"saltflats",[.99,.960])');
    assert.deepEqual(a.slice(0,2),[1,5]);
    assert.deepEqual(b.slice(0,2),[1,5]);
    assert.deepEqual([a[2][0][0],b[2][0][0]],["salt_scallop","smoked_eel"]);
    for(const row of [a,b]){
      const [_,grade,x,y]=row[2][0];
      assert.equal(grade,false);
      assert.deepEqual([x,y],[row[3][1][0],row[3][1][1]-20]);
    }
  });

  test("exact evenly spaced last-miss points divide a regional prime-adjusted interval 50/50",()=>{
    const game=boot();
    const counts=game.read(`(()=>{
      const c={};
      for(let j=0;j<200;j++){
        const r=.75+(.25*(j+.5)/200);
        const [quantity,draws,drops]=chosenKills(1,"abyssreef",[.99,r]);
        if(quantity!==1||draws!==5||drops[0][1])throw Error("changed abundance, grade or draws");
        const k=drops[0][0];c[k]=(c[k]||0)+1;
        state.groundDrops=[];
      }
      return c;
    })()`);
    assert.deepEqual(counts,{pearl_claw:100,glow_liver:100});
  });

  test("a three-foe floor gives the same chance per defeated foe, not per catalog identity",()=>{
    const game=boot();
    const counts=game.read(`(()=>{
      const c={};
      for(let j=0;j<300;j++){
        Math.random=()=>.99; // Actual 7F roster: scorpion, eel, eel.
        const r=.65+(.35*(j+.5)/300);
        const [quantity,draws,drops]=chosenKills(7,"saltflats",[.99,.99,r]);
        if(quantity!==1||draws!==6||drops[0][1])throw Error("changed abundance, grade or draws");
        const k=drops[0][0];c[k]=(c[k]||0)+1;
        state.groundDrops=[];
      }
      return c;
    })()`);
    assert.deepEqual(counts,{salt_scallop:100,smoked_eel:200});
  });

  test("always keep actual normal-drop origin/normal roll totals and regional special grades",()=>{
    const low=boot(),high=boot();
    assert.deepEqual(low.read('chosenKills(1,"saltflats",[.50,.99]).slice(0,3)').map((x,i)=>i===2?x.map(r=>r.slice(0,2)):x),
      [1,5,[["salt_scallop",false]]]);
    assert.deepEqual(high.read('chosenKills(1,"abyssreef",[.23,.01]).slice(0,3)').map((x,i)=>i===2?x.map(r=>r.slice(0,2)):x),
      [2,8,[["pearl_claw",true],["glow_liver",true]]]);
  });

  test("manual pickup of real earlier loot never adds a second guaranteed item",()=>{
    const g=boot();
    g.run(`camp(1,"saltflats");beginBattle();Math.random=()=>.50;
      state.enemies[0].hp=0;checkMonsterDeath(state.enemies[0]);
      const drop = state.groundDrops[0];
      canvas.getBoundingClientRect=()=>({left:0,top:0,width:1060,height:340});
      checkCanvasPickup({clientX:drop.x,clientY:drop.y});
      Math.random=()=>.99;
      state.enemies[1].hp=0;checkMonsterDeath(state.enemies[1]);`);
    assert.deepEqual(g.read("[state.dropsThisStage,state.bag.map(i=>[i.baseId,i.qty]),state.groundDrops.filter(d=>!d.collected).length]"),
      [1,[["salt_scallop",1]],0]);
  });

  test("the two-wave boss does not gain a wave-one guarantee or change its normal reward",()=>{
    const g=boot();
    assert.deepEqual(g.read('chosenKills(10,"saltflats",[.99,.99,.99]).slice(0,3)'),[0,3,[]]);
    g.run(`state.subWave=2;state.enemies=spawnEnemiesForSubWave(10,2,true);
      for(const enemy of state.enemies){
        Math.random=()=>enemy.isBoss?.55:.99;
        enemy.hp=0;checkMonsterDeath(enemy);
      }`);
    assert.deepEqual(g.read("state.groundDrops.map(d=>[d.ingId,d.isPrime])"),[["aged_loin",false]]);
  });

  test("real finite 1F miss keeps the fight and visual timing but adds the defensive meal before 2F",()=>{
    const {trained,result}=earlyFallback(94,.700);
    assert.equal(result[1][0][0],"salt_scallop");
    assert.deepEqual(trained,[[174,213,24,12,1.01]]);
  });
}
