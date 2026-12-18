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
  Object.assign(ctx,{testSettle(){
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("missing victory timer");
    timers.delete(entry[0]);entry[1].fn();
  }});
  run(`
    const bestKey="gourmet_rogue_endless_best_clear_v1";
    function setSeed(seed){
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function start(mode="endless") {
      Math.random=()=>0;
      if(mode!==state.mode)el.btnMode.click();
      else startNewRun();
      if(state.mode!==mode||state.biomeId!=="saltflats")throw Error("mode or first biome did not set");
    }
    function camp(floor,biome="saltflats") {
      Math.random=()=>.9;
      state.biomeId=biome;state.biomeTransitionDone.add(floor);state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function value(){return JSON.parse(localStorage.getItem(bestKey)||"null");}
    function battle(seed) {
      setSeed(seed);beginBattle();
      const seen=[];
      let steps=0;
      while(state.phase==="battle"&&steps<6000){
        steps++;
        const wave=state.subWave;
        stepCombat(1/30);
        if(state.subWave!==wave)seen.push([state.subWave,value()]);
        if(canvas.width!==1060||canvas.height!==340||![...state.enemies,...state.party].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      return {stage:state.stage,phase:state.phase,steps,seen,gold:state.gold,
        team:state.party.map(p=>[p.id,p.hp,p.maxHp]),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime]),record:value()};
    }
    function settle() { Math.random=()=>.9;testSettle(); }
    function classicSoloOrEndless(mode,seed,max=8) {
      start(mode);
      const results=[];
      for(let turn=0;turn<max;turn++){
        const rr=battle(seed+turn);results.push(rr);
        if(rr.phase!=="transition")break;
        settle();
      }
      return {results,best:value(),title:el.endTitle.textContent,html:el.endStats.innerHTML,run:!!localStorage.getItem(STORAGE_RUN_KEY)};
    }
    function outcome() {
      const html=el.endStats.innerHTML;
      const shown=/(?:전사 이탈): ([0-9]+)명/.exec(html);
      return {shown:shown?Number(shown[1]):null,settled:state.fallenCount,pending:state.party.filter(p=>p.hp<=0).length,
        gold:state.gold,stage:state.stage,mode:state.mode,title:el.endTitle.textContent||null,html,
        roster:state.party.map(p=>[p.id,p.hp,p.maxHp]),save:!!localStorage.getItem(STORAGE_RUN_KEY)};
    }
    function arrange(id,c,r) {
      const p=state.party.find(u=>u.id===id);
      if(p.gridCol===c&&p.gridRow===r)return;
      state.selectedHunterId=null;
      selectFormationCell(p.gridCol,p.gridRow);selectFormationCell(c,r);
    }
    function buyActual(id) {
      switchTab("shop");
      const idx=state.shopCandidates.indexOf(id);
      if(idx<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[idx].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function raw(id,food) {
      addIngredientToBag(food);
      feedMember(id,state.bag.find(i=>i.baseId===food&&!i.isSpoiled).uid);
    }
    function ordinaryRun(seed,hire=false,mode="classic") {
      start(mode);
      let previous=[];
      const rounds=[];
      for(let floor=1;floor<=9;floor++){
        if(hire&&floor===2){
          const item=state.bag[0];
          if(!item)return {skip:"no booty"};
          sellItem(item.uid);
          if(!buyActual("mina"))return {skip:"not enough gold or no Mina option"};
          arrange("bardo",0,2);arrange("mina",1,0);
        }
        const rr=battle(hire?seed+93*floor:seed+floor-1);
        const fallers=rr.team.filter(p=>p[1]<=0).map(p=>p[0]);
        rounds.push({...rr,fallers});
        if(rr.phase!=="transition")break;
        settle();
        if(fallers.length)previous.push([floor,fallers,state.fallenCount]);
      }
      return {outcome:outcome(),rounds,previous};
    }
    function bossDefeat(seed,hpRatio=.5,lineup="martial") {
      start("classic"); camp(6);
      const helper=lineup==="healer"?"serin":"mina";
      state.gold=80; state.shopCandidates=["kain",helper];
      if(!buyActual("kain")||!buyActual(helper))throw Error("expected lawful paid hires");
      for(let f=6;f<10;f++){
        camp(f);
        raw("bardo","salt_scallop");
      }
      camp(10);
      state.party.forEach(p=>p.hp=Math.max(1,Math.round(p.maxHp*hpRatio)));
      const rr=battle(seed);
      return {...rr,outcome:outcome()};
    }
    function environmentalWipe(ongoing=.99) {
      start("endless");
      camp(5,"magmariver");
      state.gold=25;state.shopCandidates=["arin"];
      if(!buyActual("arin"))throw Error("expected Arin");
      state.party.forEach(p=>p.hp=1);
      beginBattle();
      state.biomeTickClock=4-ongoing/30;
      stepCombat(1/30);
      return outcome();
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  test("ordinary natural solo defeat reports one fallen in either game mode",()=>{
    for(const mode of ["classic","endless"]){
      const r=boot().read(`ordinaryRun(2654435761,false,"${mode}")`);
      assert.deepEqual(r.rounds.map(p=>[p.stage,p.phase]),[[1,"transition"],[2,"transition"],[3,"transition"],[4,"ended"]]);
      assert.deepEqual([r.outcome.shown,r.outcome.settled,r.outcome.pending,r.outcome.gold,r.outcome.save],[1,0,1,36,false]);
      assert.deepEqual(r.outcome.roster,[["bardo",0,195]]);
    }
  });

  test("an earlier settled death and the final wipe are both shown exactly once after a real 25G hire",()=>{
    const g=boot();
    const r=g.read("ordinaryRun(1,true)");
    assert.deepEqual(r.previous,[[5,["bardo"],1]]);
    assert.deepEqual(r.rounds.at(-2).team.map(p=>p[0]),["bardo","mina"]);
    assert.deepEqual(r.rounds.at(-1).team,[["mina",0,132]]);
    assert.deepEqual([r.outcome.stage,r.outcome.shown,r.outcome.settled,r.outcome.pending,r.outcome.gold,r.outcome.save],[6,2,1,1,40,false]);
    g.run("showEndModal(false); showEndModal(false);");
    assert.deepEqual(g.read("outcome()"),r.outcome);
  });

  test("a real second-wave 10F wipe shows three final casualties, not zero",()=>{
    const r=boot().read("bossDefeat(2654435761,.25)");
    assert.deepEqual(r.seen,[[2,null]]);
    assert.equal(r.phase,"ended");
    assert.deepEqual([r.outcome.shown,r.outcome.settled,r.outcome.pending,r.outcome.gold,r.outcome.save],[3,0,3,10,false]);
  });

  test("the actual magma damage path reports its final losses without reviving anyone",()=>{
    const r=boot().read("environmentalWipe()");
    assert.deepEqual([r.stage,r.shown,r.settled,r.pending,r.gold,r.save],[5,2,0,2,0,false]);
    assert.deepEqual(r.roster.map(p=>p[1]),[0,0]);
    assert.match(r.title,/파티 전멸/);
  });

  test("prior settled losses do not get counted again when no unrecorded roster remains",()=>{
    const g=boot();
    g.run('state.party=[];state.fallenCount=4;state.phase="ended";showEndModal(false);');
    assert.deepEqual(g.read("[outcome().shown,state.fallenCount,state.party.length]"),[4,4,0]);
  });

  test("a real Classic final-wave victory still uses its existing result path and count",()=>{
    const g=boot();
    g.run(`start("classic");camp(200);
      state.party.push(instantiateHunter("mina",1,0,25));
      state.party[1].hp=0;state.fallenCount=2;
      beginBattle(); state.subWave=2;state.enemies=[];
      stepCombat(1/30);`);
    assert.deepEqual(g.read('[state.phase,outcome().shown,state.fallenCount,state.party.length,state.discoveredDishes.has("결정수 보석육")]'),
      ["ended",2,2,2,true]);
    assert.match(g.run("el.endTitle.textContent"),/200F 정복/);
  });
}
