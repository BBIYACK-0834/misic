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
  Object.assign(ctx,{testSettle() {
    const item=[...timers].find(([,t])=>t.delay===750);
    if(!item) throw Error("No victory timer");
    timers.delete(item[0]);item[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="caldera") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      Math.random=()=>.9; enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed); beginBattle();
      let steps=0;
      while(state.phase==="battle"&&steps++<5400) {
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,steps,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function choose(id) {
      switchTab("shop");
      const j=state.shopCandidates.indexOf(id);
      if(j<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[j].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function startInBiome(id) {
      const i=Object.keys(BIOMES).indexOf(id);
      if(i<0)throw Error("unknown biome "+id);
      const candidates=Object.keys(BIOMES).length;
      let n=0;
      Math.random=()=>n++===0?(i+.25)/candidates:.9;
      startNewRun();
      if(state.phase==="biomeChoice")el.biomeChoiceCards.children[0].click();
      if(state.biomeId!==id||state.phase!=="prep")throw Error("wrong biome");
    }
    let initiativeActions=[];
    const stockPartyAct=partyAct, stockEnemyAct=enemyAct;
    partyAct=function(p){initiativeActions.push(["hunter",p.id]);return stockPartyAct(p);};
    enemyAct=function(e){initiativeActions.push(["foe",e.id]);return stockEnemyAct(e);};
    function scripted(pAtb,eAtb,opts={}) {
      startInBiome("caldera");
      if(opts.serin) {state.party=[instantiateHunter("serin",1,1)];state.party[0].hp=3;}
      const p=state.party[0];
      beginBattle();
      if(!opts.group)state.enemies=state.enemies.slice(0,1);
      const e=state.enemies[0];
      p.x=500;p.y=240;e.x=opts.out?590:550;e.y=240;
      if(opts.group){state.enemies[1].x=850;state.enemies[1].y=260;}
      p.spd=e.spd=1;
      p.atb=pAtb;e.atb=eAtb;p.hp=opts.survive?p.maxHp:3;e.hp=opts.survive?e.maxHp:3;
      if(opts.reflect)p.passives=[{id:"aug_frostguard",stacks:1}];
      initiativeActions=[];
      Math.random=()=>.5;
      stepCombat(1/30);
      const after={actions:initiativeActions.slice(),hp:[p.hp,e.hp],atb:[p.atb,e.atb],phase:state.phase};
      stepCombat(1/30);
      return {after,outcome:state.phase};
    }
    function natural(seed,biome="saltflats",policy="solo",ceiling=6) {
      startInBiome(biome);
      const rounds=[];
      for(let f=1;f<=ceiling;f++){
        initiativeActions=[];
        const result=fight((seed^Math.imul(f,1013904223))>>>0);
        rounds.push({...result,team:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd]),gold:state.gold,actions:initiativeActions.slice(-4)});
        if(result.phase!=="transition"||f===ceiling)break;
        Math.random=()=>.9;testSettle();
        if(policy==="hire"&&state.party.length===1){
          const offer=["serin","bram","kain","arin","mina"].find(x=>state.shopCandidates.includes(x));
          if(offer){
            const budget=getNextRecruitCost();
            for(const i of [...state.bag].filter(i=>!i.isSpoiled).sort((a,b)=>getSellPrice(b)-getSellPrice(a))){
              for(let q=i.qty;q>0&&state.gold<budget;q--)sellItem(i.uid);
            }
            if(state.gold>=budget)choose(offer);
          }
        }
        for(const i of [...state.bag].filter(i=>!i.isSpoiled)){
          const p=state.party[0];
          for(let q=i.qty;q>0&&p.fullness<2;q--)feedMember(p.id,i.uid);
        }
      }
      return {rounds,stage:state.stage};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};
if(require.main===module){
  test("earlier charge crossing wins a finishing duel even though hunters normally execute first",()=>{
    const r=boot().read("scripted(98.2,99.9)");
    assert.deepEqual(r.after.actions,[["foe","e-1-1-0"]]);
    assert.deepEqual(r.after.hp,[0,3]);
    assert.deepEqual(r.after.atb,[98.2,0]);
    assert.equal(r.outcome,"ended");
  });
  test("the second in-range survivor acts once normally and earlier foe does not get a second charge",()=>{
    const r=boot().read("scripted(98.2,99.9,{survive:true})");
    assert.deepEqual(r.after.actions,[["foe","e-1-1-0"],["hunter","bardo"]]);
    assert.deepEqual(r.after.atb,[0,0]);
    assert.equal(r.outcome,"battle");
  });
  test("stock hunter priority remains for exact ties and an actual earlier hunter crossing",()=>{
    const g=boot();
    for(const x of ["scripted(99.5,99.5)","scripted(99.9,98.2)"]){
      const r=g.read(x);
      assert.deepEqual(r.after.actions,[["hunter","bardo"]]);
      assert.deepEqual(r.after.hp,[3,0]);
      assert.equal(r.outcome,"transition");
    }
  });
  test("moving, two living foes, and Serin's already-scheduled self-heal keep stock order",()=>{
    const g=boot();
    const moving=g.read("scripted(98.2,99.9,{out:true})");
    assert.deepEqual(moving.after.actions,[]);
    assert.deepEqual(moving.after.atb,[92,92]);
    const group=g.read("scripted(98.2,99.9,{group:true})");
    assert.deepEqual(group.after.actions,[["hunter","bardo"]]);
    const heal=g.read("scripted(98.2,99.9,{serin:true})");
    assert.deepEqual(heal.after.actions,[["hunter","serin"],["foe","e-1-1-0"]]);
    assert.deepEqual(heal.after.hp,[26,3]);
  });
  test("a reactive mutual defeat still follows the stock loss settlement after the actual earlier hit",()=>{
    const r=boot().read("scripted(98.2,99.9,{reflect:true})");
    assert.deepEqual(r.after.actions,[["foe","e-1-1-0"]]);
    assert.deepEqual(r.after.hp,[0,0]);
    assert.equal(r.outcome,"ended");
  });
  test("a natural Sporemire path using only caught loot fails later from the changed duel order",()=>{
    const r=boot().read('natural(591706100,"sporemire","solo",6)');
    assert.deepEqual(r.rounds.map(x=>x.phase),["transition","transition","transition","transition","transition","ended"]);
    assert.deepEqual(r.rounds.map(x=>x.hp[0][1]),[170,146,122,86,56,0]);
  });
}
