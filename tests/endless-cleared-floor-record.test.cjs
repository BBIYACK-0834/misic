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
    function raw(id,food) {
      addIngredientToBag(food);
      feedMember(id,state.bag.find(i=>i.baseId===food&&!i.isSpoiled).uid);
    }
    function steak(id) {
      for(const food of ["ember_husk","salt_scallop"]){
        addIngredientToBag(food);
        addToPot(state.bag.find(i=>i.baseId===food&&!i.isSpoiled).uid);
      }
      cookNow();
      const d=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(d.baseDishName!=="흑철 향신 스테이크")throw Error("missing real recipe");
      feedMember(id,d.uid);
    }
    function prepareBoss() {
      start("endless");camp(6);
      state.gold=100;state.shopCandidates=["bram","serin"];
      buyHunter("bram");buyHunter("serin");
      for(let f=6;f<10;f++){
        camp(f);
        raw("bardo","salt_scallop");raw("bardo","chitin_marrow");
        steak("bram");
        raw("serin","ember_husk");
      }
      camp(10);
      // Same controlled healthy, legitimately trained pre-boss party on both versions.
      state.party.forEach(p=>p.hp=p.maxHp);
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module) {
  const key="gourmet_rogue_endless_best_clear_v1";

  test("natural Endless run retains last completed floor after real 4F defeat deletes the run",()=>{
    const game=boot();
    const r=game.read('classicSoloOrEndless("endless",2654435761)');
    assert.deepEqual(r.results.map(x=>[x.stage,x.phase,x.record]),[[1,"transition",1],[2,"transition",2],[3,"transition",3],[4,"ended",3]]);
    assert.equal(r.results.at(-1).gold,36);
    assert.equal(r.run,false);
    assert.match(r.title,/4F에서 파티 전멸/);
    assert.match(r.html,/무한 최고 클리어: 3F/);
    const reload=boot(game.storage);
    assert.deepEqual(reload.read("[state.stage,state.endlessBestClear,!!localStorage.getItem(STORAGE_RUN_KEY)]"),[1,3,true]);
    assert.equal(JSON.parse(game.storage.get(key)),3);
  });

  test("the record is durable immediately at an actual win without waiting for the run to advance",()=>{
    const game=boot();
    game.run('start("endless");battle(2654435761);');
    assert.deepEqual(game.read("[state.stage,state.phase,value()]"),[1,"transition",1]);
    const reload=boot(game.storage);
    assert.deepEqual(reload.read("[state.stage,state.phase,state.endlessBestClear]"),[1,"prep",1]);
    reload.run("battle(2654435761)");
    assert.equal(reload.run("value()"),1);
  });

  test("entering the actual final wave earns nothing until the two-wave boss fight is complete",()=>{
    const game=boot(new Map([[key,"3"]]));
    game.run("prepareBoss()");
    assert.deepEqual(game.read("[state.stage,state.subWave,value()]"),[10,1,3]);
    const result=game.read("battle(2654435761)");
    assert.deepEqual(result.seen,[[2,3]]);
    assert.deepEqual([result.phase,result.steps,result.gold,result.record],["transition",607,39,10]);
    assert.deepEqual(result.team,[["bardo",315,363],["bram",264,314],["serin",115,115]]);
  });

  test("starting over, switching modes and an actual shorter run cannot overwrite a higher record",()=>{
    const game=boot(new Map([[key,"10"]]));
    game.run('start("endless");battle(2654435761);settle();');
    assert.equal(game.run("value()"),10);
    game.run('el.btnReset.click();el.btnMode.click();el.btnMode.click();');
    assert.deepEqual(game.read("[state.mode,state.stage,state.endlessBestClear,value()]"),["endless",1,10,10]);
    assert.match(game.read('classicSoloOrEndless("endless",2654435761).html'),/무한 최고 클리어: 10F/);
  });

  test("a Classic win and natural defeat neither update nor render an Endless record",()=>{
    const game=boot(new Map([[key,"2"]]));
    const r=game.read('classicSoloOrEndless("classic",2654435761)');
    assert.equal(r.results[2].stage,3);
    assert.equal(r.results[2].phase,"transition");
    assert.equal(r.best,2);
    assert.doesNotMatch(r.html,/무한 최고 클리어/);
    assert.equal(game.run("value()"),2);
  });

  test("legacy in-progress floor is not counted as a completed run, and malformed best values are ignored",()=>{
    const a=boot();
    a.run('start("endless");camp(21);saveRunState();');
    const reload=boot(a.storage);
    assert.deepEqual(reload.read("[state.mode,state.stage,state.endlessBestClear,value()]"),["endless",21,0,null]);
    for(const raw of ['"77"','-5',"1.4","1e400","{"]) {
      const g=boot(new Map([[key,raw]]));
      assert.equal(g.run("state.endlessBestClear"),0);
      g.run('start("endless");battle(2654435761);');
      assert.equal(g.run("value()"),1);
    }
  });

  test("an older open run checks existing storage before writing, so it cannot lower another run's score",()=>{
    const storage=new Map([[key,"2"]]);
    const older=boot(storage);
    older.run('start("endless");');
    const best=boot(storage);
    best.run('prepareBoss();battle(2654435761);');
    assert.equal(best.run("value()"),10);
    older.run("battle(2654435761);");
    assert.deepEqual(older.read("[state.endlessBestClear,value()]"),[10,10]);
  });
}
