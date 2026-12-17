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
      rngDraws=0; Math.random=()=>{rngDraws++; seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome;
      state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function meal(p,id,prime=false) {
      addIngredientToBag(id,prime);
      feedMember(p.id,state.bag.find(x=>x.baseId===id&&x.isPrime===prime).uid);
    }
    function roster() { return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd]); }
    function drawn(floor,biome,draws,wave = 1) {
      state.biomeId=biome;
      rngDraws=0;
      Math.random=()=>{ const i=rngDraws++; return draws[i]??.5; };
      const list=spawnEnemiesForSubWave(floor,wave,wave>1);
      return {rngDraws,pack:list.map(e=>[e.id,e.rangeType,e.x,e.y,e.hp,e.atk,e.def,e.dropTable.common,e.atb])};
    }
    function ready(floor,biome,hunters,feedRounds,depleted) {
      Math.random=()=>.9;
      const start=floor-feedRounds;
      camp(start,biome);
      state.gold=300;
      for (const id of hunters) { state.shopCandidates=[id]; buyHunter(id); }
      for (let k=0;k<feedRounds;k++) {
        camp(start+k,biome);
        const cur=BIOMES[biome].monsters;
        const b=state.party[0], others=state.party.slice(1);
        // Two real portions a floor, with a third on alternating floors where available.
        meal(b,k%2===0 ? cur[0].dropTable.common : "salt_scallop",k%4===0);
        if (others.length) {
          const a=others[k%others.length];
          meal(a,k%2===0 ? cur[1].dropTable.common : (a.id==="serin"?"ferment_tongue":"ember_husk"),k%4===2);
          if(k%2===0) {
            const c=others[(k+1)%others.length];
            meal(c,c.id==="bram"?"salt_scallop":"ember_husk");
          }
        }
      }
      for (const p of state.party) p.hp=Math.round(p.maxHp*depleted);
    }
    function runFight(floor, biome, seed, hunters, feedRounds, depleted) {
      ready(floor,biome,hunters,feedRounds,depleted);
      setSeed(seed);
      camp(floor,biome);
      const pack=state.enemies.map(e=>e.rangeType), drawn=rngDraws, initial=roster();
      const openingHits={melee:0,ranged:0}, damage={melee:0,ranged:0};
      const real=enemyAct;
      let steps=0;
      enemyAct=(e)=>{
        const before=state.party.reduce((a,p)=>a+p.hp,0);
        real(e);
        const delta=before-state.party.reduce((a,p)=>a+p.hp,0);
        damage[e.rangeType]+=delta;
        if (steps<=180&&delta>0) openingHits[e.rangeType]++;
      };
      setSeed(seed+0x8f03);
      beginBattle();
      while (state.phase==="battle" && steps<5400) {
        steps++;stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("bad geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      enemyAct=real;
      return {pack,drawn,initial,party:roster(),steps,phase:state.phase,openingHits,damage};
    }
  `);
  return { run, read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")")) };
}
module.exports={boot};

function drawPack(game, floor, biome, bits, wave=1) {
  const rolls = Array(20).fill(.5);
  bits.forEach((bit, i) => { rolls[4+3*i]=bit ? .9 : .1; });
  return game.read("drawn("+[floor,JSON.stringify(biome),JSON.stringify(rolls),wave].join(",")+")");
}
const roles = (wave) => wave.pack.map(e=>e[1]);
const meleeCount = (wave) => roles(wave).filter(c=>c==="melee").length;

if (require.main === module) {
  test("both extremes in an ordinary five-foe wave change only the last role", () => {
    const game=boot();
    const a=drawPack(game,18,"saltflats",[0,0,0]);
    const b=drawPack(game,18,"saltflats",[1,1,1]);
    assert.deepEqual(roles(a),["melee","ranged","melee","melee","ranged"]);
    assert.deepEqual(roles(b),["melee","ranged","ranged","ranged","melee"]);
    assert.deepEqual([a.rngDraws,b.rngDraws],[13,13]);
    assert.deepEqual(a.pack[4],[ "e-18-1-4","ranged",900,236,194,47,1,"smoked_eel",57.5]);
    assert.deepEqual(b.pack[4],[ "e-18-1-4","melee",817,236,241,40,3,"salt_scallop",57.5]);
  });

  test("enumerating equally likely role draws yields the designed symmetrical mix", () => {
    const game=boot();
    for (const count of [5,6]) {
      const tally=Array(7).fill(0);
      for (let seed=0;seed<(1<<(count-2));seed++) {
        const bits=Array.from({length:count-2},(_,i)=>(seed>>i)&1);
        const first=drawPack(game,count===5?18:24,"geysermarsh",bits);
        assert.deepEqual(roles(first).slice(0,2),["melee","ranged"]);
        assert.equal(first.rngDraws,count*3-2);
        tally[meleeCount(first)]++;
        const natural=["melee","ranged",...bits.map(b=>b ? "ranged" : "melee")];
        if (bits.some((b)=>b!==bits[0])) assert.deepEqual(roles(first),natural);
        else assert.deepEqual(roles(first).slice(0,-1),natural.slice(0,-1));
      }
      assert.deepEqual(tally,count===5?[0,0,4,4,0,0,0]:[0,0,5,6,5,0,0]);
    }
  });

  test("all 22 authored biomes preserve both roles in all extremes at 18F and 24F", () => {
    const game=boot();
    const biomes=game.read("Object.keys(BIOMES)");
    assert.equal(biomes.length,22);
    for (const biome of biomes) {
      for (const [floor,count] of [[18,5],[24,6]]) {
        for (const bit of [0,1]) {
          const spawned=drawPack(game,floor,biome,Array(count-2).fill(bit));
          assert.equal(spawned.pack.length,count);
          const duplicateRoleCount=roles(spawned).filter(r=>r===(bit?"ranged":"melee")).length;
          assert.equal(duplicateRoleCount,count-2);
          assert.equal(spawned.rngDraws,count*3-2);
        }
      }
    }
  });

  test("small packs and both boss-floor waves retain original composition", () => {
    const game=boot();
    assert.deepEqual(roles(drawPack(game,17,"saltflats",[0,0])),["melee","ranged","melee","melee"]);
    assert.deepEqual(roles(drawPack(game,20,"saltflats",[0,0,0])),["melee","ranged","melee","melee","melee"]);
    assert.deepEqual(roles(drawPack(game,50,"saltflats",[1,1,1,1])),["melee","ranged","ranged","ranged","ranged","ranged"]);
    const boss=drawPack(game,50,"saltflats",[1,1,1,1],2);
    assert.equal(boss.pack.length,5);
    assert.match(boss.pack[0][0],/^boss-/);
    assert.deepEqual(roles(boss),["melee","melee","ranged","melee","ranged"]);
    assert.equal(boss.rngDraws,4);
  });

  test("small-pool guard falls back unchanged for a biome with only one role", () => {
    const game=boot();
    game.run("BIOMES.probe={...BIOMES.saltflats,monsters:[BIOMES.saltflats.monsters[0]]}");
    assert.equal(meleeCount(drawPack(game,24,"probe",[1,1,1,1])),6);
    game.run("BIOMES.probe={...BIOMES.saltflats,monsters:[...BIOMES.saltflats.monsters,BIOMES.saltflats.monsters[0]]}");
    assert.equal(meleeCount(drawPack(game,24,"probe",[0,0,0,0])),5);
  });

  test("actual 18F role shift can improve or worsen a geared party's survival", () => {
    const a=boot().read('runFight(18,"saltflats",3576916120,["bram","kain"],6,1)');
    const b=boot().read('runFight(18,"geysermarsh",1549107668,["bram","kain"],6,.75)');
    assert.equal(a.phase,"transition");
    assert.equal(b.phase,"transition");
    assert.deepEqual(a.party.map(u=>u[1]),[312,96,110]);
    assert.deepEqual(b.party.map(u=>u[1]),[254,0,83]);
  });
}
