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
    let rngDraws=0;
    function setSeed(seed) {
      rngDraws=0;
      Math.random=()=>{ rngDraws++;seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296; };
    }
    function camp(floor,biome) {
      state.biomeId=biome;state.biomeTransitionDone.add(floor);state.visitedEvents.add(floor);enterPrepStage(floor);
    }
    function meal(id,ingredient) {
      addIngredientToBag(ingredient);
      feedMember(id,state.bag.find(i=>i.baseId===ingredient).uid);
    }
    function controlled(floor,biome,primaryIndex,secondaryIndex,crit=false,wave=1,passives=[],hp=null) {
      camp(floor,biome);state.gold=25;state.shopCandidates=["bram"];buyHunter("bram");
      const b=state.party.find(p=>p.id==="bram");
      passives.forEach(id=>addOrStackPassive(b,{id}));
      beginBattle();
      if(wave===2){state.subWave=2;state.enemies=spawnEnemiesForSubWave(floor,2,true);}
      const first=state.enemies[primaryIndex],second=state.enemies[secondaryIndex];
      state.enemies=[first,second];
      if(hp){if(hp[0]!==null) first.hp=hp[0];if(hp[1]!==null)second.hp=hp[1];}
      Object.assign(b,{x:355,y:240,atb:99});
      Object.assign(state.party[0],{x:125,y:218,atb:0});
      Object.assign(first,{x:400,y:240,atb:0});
      Object.assign(second,{x:430,y:240,atb:0});
      const before=state.enemies.map(e=>e.hp);
      const armored = state.enemies.map(e=>[e.rangeType,e.name,e.def,e.hp]);
      let count=0;
      const rolls=[.5,crit?.01:.99];
      Math.random=()=>{count++;return rolls.shift()??.5;};
      stepCombat(1/30);
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("bad geometry");
      return {damage:before.map((hp,i)=>hp-state.enemies[i].hp),draws:count, armored,
        totals:state.battleStats.bram,loot:state.groundDrops.map(d=>[d.ingId,d.isPrime]),remaining:state.enemies.map(e=>e.hp)};
    }
    function battle(floor,biome,seed,team,food=0,forcedHp=null,subWave=1) {
      camp(Math.max(1,floor-2),biome);
      state.gold=180;
      for(const id of team) {state.shopCandidates=[id];buyHunter(id);}
      if(food>=1){
        for(const p of state.party){
          for(const foe of BIOMES[biome].monsters) meal(p.id,foe.dropTable.common);
        }
      }
      if(food>=2){
        camp(Math.max(1,floor-1),biome);
        for(const p of state.party) meal(p.id,BIOMES[biome].monsters[0].dropTable.common);
      }
      camp(floor,biome);
      if(forcedHp) for(const [i,hp] of forcedHp.entries()) state.party[i].hp=Math.min(hp,state.party[i].maxHp);
      const orig=partyAct;
      const hits={};
      let f=0;
      partyAct=(p,...rest)=>{
        const alive=state.enemies.filter(e=>e.hp>0);
        const first=findClosestTarget(p,alive), second=alive.length>1?findClosestTarget(p,alive.filter(e=>e!==first)):null;
        if(p.id!=="bram"||!second) return orig(p,...rest);
        const before=second.hp;
        orig(p,...rest);
        const key=state.subWave+":"+first.rangeType+">"+second.rangeType;
        const row=hits[key]??={events:0,hpLoss:0,kills:0};
        row.events++;row.hpLoss+=before-second.hp;row.kills+=+(second.hp<=0);
      };
      setSeed(seed);
      beginBattle();
      if(subWave===2){state.subWave=2;state.enemies=spawnEnemiesForSubWave(floor,2,true);}
      while(state.phase==="battle"&&f<4500){
        f++;stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("bad geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      partyAct=orig;
      return {phase:state.phase,frames:f,rngDraws,hits,
        party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def]),
        enemies:state.enemies.map(e=>[e.name,e.hp,e.def,e.rangeType]),loot:state.groundDrops.map(d=>[d.ingId,d.isPrime])};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module){
  test("the actual 6F Geyser melee/ranged pair defends the second hit in either direction",()=>{
    const a=boot().read('controlled(6,"geysermarsh",0,1)');
    const b=boot().read('controlled(6,"geysermarsh",1,0)');
    assert.deepEqual(a.armored.map(row=>[row[0],row[2]]),[["melee",4],["ranged",2]]);
    assert.deepEqual(b.armored.map(row=>[row[0],row[2]]),[["ranged",2],["melee",4]]);
    assert.deepEqual(a.damage,[16,16]);
    assert.deepEqual(b.damage,[21,12]);
    assert.equal(a.draws,b.draws);
  });

  test("10F ranged guard first does not lend the guard's weaker defense to the boss",()=>{
    const x=boot().read('controlled(10,"geysermarsh",2,0,false,2,[ ],[null,15])');
    assert.deepEqual(x.armored.map(row=>[row[0],row[2]]),[["ranged",2],["melee",8]]);
    assert.deepEqual(x.damage,[21,9]);
    assert.deepEqual(x.remaining.slice(1),[6]);
    assert.deepEqual(x.loot,[]);
  });

  test("when the boss is primary, the lighter secondary guard takes its own damage",()=>{
    const x=boot().read('controlled(10,"geysermarsh",0,2,false,2)');
    assert.deepEqual(x.damage,[12,16]);
    assert.deepEqual(x.loot,[]);
  });

  test("the same damage-roll and crit decision are shared across the swing without rerolling",()=>{
    const x=boot().read('controlled(10,"geysermarsh",2,0,true,2)');
    assert.deepEqual(x.damage,[38,17]);
    assert.equal(x.totals.dmg,55);
    const ordinary=boot().read('controlled(10,"geysermarsh",2,0,false,2)');
    // 2 gameplay draws and only the existing visual spark draws (40 ordinary, 60 critical).
    assert.deepEqual([ordinary.draws,x.draws],[42,62]);
  });

  test("the original primary execution and splash are independent of the second target's armor",()=>{
    const e=boot().read('controlled(6,"geysermarsh",1,0,false,1,["aug_execute"],[25,null])');
    assert.deepEqual(e.damage,[25,14]);
    const s=boot().read('controlled(6,"geysermarsh",1,0,false,1,["aug_splash"])');
    assert.deepEqual(s.damage,[21,15]); // Secondary 12 + existing primary-derived splash 3.
    assert.equal(s.totals.dmg,36);
  });

  test("equal armor retains the existing ratio, and terrain still scales the second strike once",()=>{
    const meteor=boot().read('controlled(6,"meteorcrater",1,0)');
    assert.deepEqual(meteor.damage,[24,15]);
    const sameType=boot().read('controlled(50,"geysermarsh",2,4,false,2)');
    assert.deepEqual(sameType.damage,[21,16]);
  });
}
