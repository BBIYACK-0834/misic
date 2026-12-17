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
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750) });
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome; state.visitedEvents.add(floor); state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function feed(id,r,prime=false) {
      addIngredientToBag(r,prime);
      feedMember(id,state.bag.find(x=>x.baseId===r&&!x.isSpoiled&&x.isPrime===prime).uid);
    }
    function dish(id,ids) {
      for(const r of ids){
        addIngredientToBag(r);
        addToPot(state.bag.find(x=>x.baseId===r && !x.isSpoiled).uid);
      }
      cookNow();
      const meal=state.bag.find(x=>x.uid===state.selectedBagUid);
      const name=meal.baseDishName;
      feedMember(id,meal.uid);
      return name;
    }
    function threat(floor,biome,ids=["bardo","kain","bram","serin","arin"],rounds=22,gear="tank",reserve=1) {
      Math.random=()=>.9;
      camp(floor-rounds,biome);
      state.gold=300; state.shopCandidates=ids.slice(1);
      ids.slice(1).forEach(id=>buyHunter(id));
      const d=gear==="frontKain"?"kain":"bardo";
      if(d==="kain"){
        const p=state.party.find(x=>x.id==="kain"),b=state.party.find(x=>x.id==="bardo");
        [p.gridCol,b.gridCol]=[b.gridCol,p.gridCol];
        [p.gridRow,b.gridRow]=[b.gridRow,p.gridRow];
      }
      for(let k=0;k<rounds;k++) {
        const at=floor-rounds+k;
        const zone = k<rounds/2 ? "caldera" : biome;
        camp(at,zone);
        if(gear==="cook" && k%3===0) dish(d,["frost_nerve","salt_scallop"]);
        else {
          feed(d,gear==="tempo" ? "pearl_claw" : (at%2===0?"chitin_marrow":"meteor_cartilage"),k%3===0);
          if(gear!=="tempo" && k%3!==1) feed(d,"salt_scallop");
        }
        const mates=ids.filter(i=>i!==d);
        if(mates.length) {
          const a = mates[k%mates.length];
          feed(a,a==="arin"?"salt_scallop":a==="serin"?"glow_liver":"ember_husk",k%4===1);
          if(k%3===0&&mates.length>2) feed(mates[1],"pearl_claw");
        }
      }
      camp(floor,biome);
      for(const p of state.party) p.hp=Math.max(1,Math.round(p.maxHp*reserve));
    }
    function projected(floor,biome="saltflats",wave=2) {
      state.biomeId=biome;
      Math.random=()=>.4;
      return spawnEnemiesForSubWave(floor,wave,wave>1).map(e=>[e.id,e.name,e.hp,e.atk,e.def,e.x,e.y,e.atb,e.rangeType,e.dropTable.common]);
    }
    function focus(floor,biome,def,id="arin",whole=true) {
      camp(floor,biome);
      state.party=[instantiateHunter(id,1,1)];
      beginBattle();
      const guard=state.enemies;
      state.subWave=2;
      state.enemies=spawnEnemiesForSubWave(floor,2,true);
      const boss=state.enemies[0];
      Object.assign(state.party[0],{x:450,y:240,atb:0,def,hp:100,maxHp:180});
      Object.assign(boss,{x:500,y:240,atb:100});
      const others=state.enemies.slice(1);
      others.forEach((g)=> {g.atb=0; if(!whole)g.hp=0;});
      Math.random=()=>.5;
      stepCombat(1/30);
      return { damage:100-state.party[0].hp,bossAtk:boss.atk,maxHp:boss.maxHp,guards:others.length };
    }
    function bout(floor,biome,ids,rounds,gear,reserve,seed) {
      threat(floor,biome,ids,rounds,gear,reserve);
      const brief=()=>state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.gridCol,p.gridRow]);
      const initial=brief(),source={boss:[0,0],guard:[0,0],prior:[0,0]},deaths=[];
      let steps=0, previousWave=null;
      const original=enemyAct;
      enemyAct=(e)=>{
        const before=state.party.map(p=>p.hp);
        original(e);
        const entry=source[e.isBoss?"boss":state.subWave===2?"guard":"prior"];
        const after=state.party.map(p=>p.hp);
        entry[0]++;entry[1]+=before.reduce((z,hp,i)=>z+hp-after[i],0);
        after.forEach((hp,i)=>{if(before[i]>0&&hp===0)deaths.push([state.subWave,steps,state.party[i].id,e.id]);});
      };
      setSeed(seed); beginBattle();
      while (state.phase==="battle"&&steps<10000) {
        steps++;
        if(state.subWave===1) previousWave=brief();
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(x=>Number.isFinite(x.x)&&Number.isFinite(x.y))) throw Error("bad geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      enemyAct=original;
      return {initial,previousWave,steps,phase:state.phase,source,deaths,party:brief(),enemies:state.enemies.map(e=>[e.id,e.hp,e.atk])};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if (require.main===module) {
  test("only 50F moves to the same-floor chief attack while preserving the authored boss",()=>{
    const game=boot();
    for(const mode of ["classic","endless"]) {
      game.run("state.mode="+JSON.stringify(mode));
      for (const [f,hp,atk,def,range,drop] of [
        [50,780,52,8,"melee","aged_loin"],
        [100,960,32,9,"ranged","onsen_yolk"],
        [150,1180,36,10,"ranged","glow_liver"],
        [200,1450,40,12,"melee","pearl_claw"]
      ]) {
        const result=game.read("projected("+f+")");
        const [boss]=result;
        assert.deepEqual([boss[0],...boss.slice(2)],[`boss-${f}-2`,hp,atk,def,1040,240,55,range,drop]);
        assert.equal(result.length,5);
      }
    }
  });

  test("40F, 60F and endless 250F ordinary chief attack still use their original curve",()=>{
    const game=boot();
    game.run('state.mode="endless"');
    assert.deepEqual(game.read("[40,60,250].map(f=>projected(f)[0][3])"),[45,59,197]);
  });

  test("the first wave and four second-wave guards do not receive the attack bonus", ()=>{
    const g=boot();
    const first=g.read('projected(50,"saltflats",1)');
    const second=g.read('projected(50,"saltflats",2)');
    assert.equal(first.length,6);
    assert.equal(first.every(e=>e[0].startsWith("e-50-1-")),true);
    assert.deepEqual(first.map(e=>e[3]),[133,155,133,133,133,133]);
    assert.deepEqual(second.slice(1).map(e=>e[3]),[133,155,133,155]);
  });

  test("an authored 50F attack already above the local continuity threshold is not lowered",()=>{
    const g=boot();
    g.run("MILESTONE_BOSSES[50].atk=100;");
    assert.equal(g.run("projected(50)[0][3]"),100);
  });

  test("actual first chief hit rises for a vulnerable hunter but still does minimum damage to high defense",()=>{
    assert.deepEqual(boot().read('focus(50,"saltflats",0)'),{damage:52,bossAtk:52,maxHp:780,guards:4});
    assert.deepEqual(boot().read('focus(50,"saltflats",60)'),{damage:3,bossAtk:52,maxHp:780,guards:4});
    assert.deepEqual(boot().read('focus(100,"saltflats",50)'),{damage:3,bossAtk:32,maxHp:960,guards:4});
  });

  test("50F finite-geometry battle clears but can suffer an extra casualty before normal boss healing",()=>{
    const g=boot();
    const b=g.read('bout(50,"saltflats",["bardo","kain","bram","serin","arin"],22,"tank",1,4055616904)');
    assert.equal(b.phase,"transition");
    assert.deepEqual(b.source.boss,[6,79]);
    assert.deepEqual(b.deaths.map(d=>[d[0],d[2]]),[[2,"arin"],[2,"bram"]]);
    g.run("Math.random=()=>.9;testSettle();");
    assert.deepEqual(g.read("[state.stage,state.fallenCount,state.party.map(p=>[p.id,p.hp===p.maxHp])]"),
      [51,2,[["bardo",true],["kain",true],["serin",true]]]);
  });
}
