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
    function localPickup(id) {
      const monster=BIOMES[state.biomeId].monsters.find(v=>v.dropTable.common===id);
      if(!monster) throw Error("not a local resource: "+id);
      spawnGroundDrop(monster.dropTable.common,810,240,false);
      collectDrop(state.groundDrops.at(-1));
      return state.bag.find(i=>i.baseId===id);
    }
    function eat(hunter,id) {
      feedMember(hunter,localPickup(id).uid);
    }
    function acquire(hunter) {
      state.shopCandidates=[hunter];renderShopTab();
      el.shopCards.children[0].querySelector(".shop-buy-btn").click();
      if(!state.party.some(p=>p.id===hunter))throw Error("failed paid hire "+hunter);
    }
    function recipe(a,b) {
      addToPot(localPickup(a).uid);
      addToPot(localPickup(b).uid);
      el.btnCookNow.click();
      const newMeal=state.bag.find(i=>i.uid===state.selectedBagUid);
      if(!newMeal||!newMeal.isDish)throw Error("failed cooking");
      return newMeal;
    }
    function setSeed(seed) {
      Math.random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
    }
    let observed={};
    const realPartyAct=partyAct,realEnemyAct=enemyAct;
    function sumEnemyHP() { return state.enemies.reduce((sum,e)=>sum+e.hp,0); }
    partyAct=function(u,...rest){
      const before=sumEnemyHP();
      realPartyAct(u,...rest);
      observed[u.id]=(observed[u.id]||0)+before-sumEnemyHP();
    };
    enemyAct=function(e,...rest){
      const target=findClosestTarget(e,state.party.filter(p=>p.hp>0));
      const before=sumEnemyHP();
      realEnemyAct(e,...rest);
      if(target)observed[target.id]=(observed[target.id]||0)+before-sumEnemyHP();
    };
    function prepareColdParty(wounds=null,spiceCount=4,bramSpice=0,bramFront=false) {
      Math.random=()=>0.9;
      startNewRun();
      state.gold=70;
      camp(8,"caldera");acquire("bram");acquire("kain");
      eat("bardo","onsen_yolk");
      if(spiceCount>=1)eat("kain","ember_husk");if(spiceCount>=4)eat("kain","ember_husk");
      if(bramSpice>=1)eat("bram","ember_husk");if(bramSpice>=4)eat("bram","ember_husk");
      camp(9,"caldera");eat("bardo","onsen_yolk");
      if(spiceCount>=2)eat("kain","ember_husk");if(spiceCount>=5)eat("kain","ember_husk");
      if(bramSpice>=2)eat("bram","ember_husk");if(bramSpice>=5)eat("bram","ember_husk");
      camp(10,"caldera");eat("bardo","onsen_yolk");
      if(spiceCount>=3)eat("kain","ember_husk");if(spiceCount>=6)eat("kain","ember_husk");
      if(bramSpice>=3)eat("bram","ember_husk");if(bramSpice>=6)eat("bram","ember_husk");
      camp(11,"crevasse");const shock=recipe("aged_loin","frost_nerve");
      feedMember("bram",shock.uid);
      camp(12,"crevasse");
      const [b,m,k]=state.party;
      Object.assign(b,{gridCol:1,gridRow:bramFront?0:1,hp:wounds??b.maxHp});
      Object.assign(m,{gridCol:1,gridRow:bramFront?1:0});
      Object.assign(k,{gridCol:0,gridRow:2});
    }
    function controlledHit(hunterId,hp,hitBefore=0) {
      beginBattle();
      state.party.forEach(p=>Object.assign(p,{x:125,y:194,atb:0}));
      const unit=state.party.find(p=>p.id===hunterId);
      Object.assign(unit,{x:550,y:240,atb:99,hitCount:hitBefore});
      state.enemies.forEach((e,i)=>Object.assign(e,{x:600+60*i,y:240,hp:hp[i]??0,atb:0}));
      Math.random=()=>0.5;observed={};
      stepCombat(1/30);
      return hitReport(unit);
    }
    function hitReport(unit) {
      if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid geometry");
      return { hp:state.enemies.map(e=>e.hp),dmg:state.battleStats[unit.id].dmg,heal:state.battleStats[unit.id].heal,
        actual:observed[unit.id]||0,float:state.floatTexts.map(x=>x.text),drop:state.groundDrops.filter(d=>!d.collected).map(d=>d.ingId),
        meter:el.dpsRows.innerHTML };
    }
    function prepareSplash() {
      state.gold=25;camp(10,"caldera");acquire("kain");
      const ember=localPickup("ember_husk").uid;
      decayIngredientFreshness();camp(11,"sporemire");
      addToPot(ember);addToPot(localPickup("ferment_tongue").uid);el.btnCookNow.click();
      const studio=state.bag.find(x=>x.baseDishName==="발광 심해 스튜");
      feedMember("kain",studio.uid);
    }
    function prepareFrost() {
      state.gold=25;camp(10,"saltflats");acquire("arin");
      const jelly=recipe("salt_scallop","smoked_eel");
      decayIngredientFreshness();camp(11,"saltflats");feedMember("arin",jelly.uid);
    }
    function handoff(id) {
      state.shopCandidates=[id];renderShopTab();
      el.shopCards.children[0].querySelector(".shop-inherit-btn").click();
      el.inheritList.children[0].click();
      if(state.party[0].id!==id)throw Error("failed paid inheritance "+id);
    }
    function prepareFortress() {
      state.gold=60;
      camp(6,"saltflats");eat("bardo","smoked_eel");eat("bardo","smoked_eel");
      camp(7,"saltflats");eat("bardo","smoked_eel");handoff("arin");
      camp(8,"saltflats");eat("arin","smoked_eel");eat("arin","smoked_eel");
      camp(9,"saltflats");eat("arin","smoked_eel");handoff("mina");
      camp(10,"saltflats");eat("mina","smoked_eel");eat("mina","smoked_eel");
      camp(11,"saltflats");eat("mina","salt_scallop");handoff("bram");
    }
    function controlledReflect(id,woundedHp=1) {
      beginBattle();
      state.party.forEach(p=>Object.assign(p,{x:125,y:194,atb:0}));
      const unit=state.party.find(p=>p.id===id);
      Object.assign(unit,{x:550,y:240});
      state.enemies.forEach(e=>Object.assign(e,{x:930,y:275,atb:0}));
      Object.assign(state.enemies[0],{x:600,y:240,hp:woundedHp,atb:99});
      Math.random=()=>0.5;observed={};stepCombat(1/30);
      return hitReport(unit);
    }
    function replayCold(seed) {
      setSeed(seed);
      beginBattle();
      const initialEnemyHP=sumEnemyHP();
      observed={};
      let steps=0;
      while(state.phase==="battle"&&steps<2400){
        steps++;stepCombat(1/30);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid geometry");
      }
      return {hpBudget:initialEnemyHP,phase:state.phase,frames:steps,party:state.party.map(p=>[p.id,p.hp,p.atk,p.hitCount]),
        displayed:state.party.map(p=>state.battleStats[p.id].dmg),heals:state.party.map(p=>state.battleStats[p.id].heal),
        actual:state.party.map(p=>observed[p.id]||0),loot:state.groundDrops.map(d=>[d.ingId,d.isPrime,d.collected])};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

module.exports={boot};

if(require.main===module) {
  test("a legitimate direct 72 hit onto 6 HP credits 6 while the impact and loot stay the same",(t)=>{
    const game=boot();
    const r=game.read("(prepareColdParty(null,3,3),controlledHit('kain',[6,130,130]))");
    t.diagnostic("actual direct impact, monitor and drop: "+JSON.stringify([r.float.at(-1),r.dmg,r.actual,r.drop]));
    assert.deepEqual([r.hp,r.dmg,r.actual,r.float.at(-1),r.drop],[[0,130,130,0],6,6,"-72",["aged_loin"]]);
  });

  test("Bram’s independent cleave counts the smaller second enemy’s remaining three HP",(t)=>{
    const game=boot();
    const r=game.read("(prepareColdParty(null,3,3),controlledHit('bram',[5,3,30],0))");
    assert.deepEqual([r.hp,r.dmg,r.actual,r.float.slice(-2),r.drop],
      [[0,0,30,0],8,8,["-51","💥-38"],["aged_loin","frost_nerve"]]);
  });

  test("Bram’s actual cooked aftershock cannot charge a corpse twice, and the heal and nominal visuals stay intact",(t)=>{
    const game=boot();
    const r=game.read("(prepareColdParty(null,3,3),controlledHit('bram',[5,3,30],3))");
    t.diagnostic("actual capped direct+shock+cleave credit: "+JSON.stringify([r.hp,r.dmg,r.actual,r.heal,r.float.slice(-6)]));
    assert.deepEqual([r.hp,r.dmg,r.actual,r.heal,r.float.slice(-6),r.drop],
      [[0,0,20,0],18,18,10,["-51","⚡-10","⚡-10","⚡-10","🛡️+10","💥-38"],["aged_loin","frost_nerve"]]);
  });

  test("the real deep-sea stew splash credits lost health independently for each target",()=>{
    const game=boot();
    const r=game.read("(prepareSplash(),controlledHit('kain',[5,2,130]))");
    assert.deepEqual([r.hp,r.dmg,r.actual,r.float.slice(-3),r.drop],
      [[0,0,126],11,11,["-33","✨-4","✨-4"],["chitin_marrow","ferment_tongue"]]);
  });

  test("a lethal Frostguard hit updates the visible damage row immediately with one actual HP",()=>{
    const game=boot();
    const r=game.read("(prepareFrost(),controlledReflect('arin'))");
    assert.deepEqual([r.hp[0],r.dmg,r.actual,r.float.slice(-2),r.drop],
      [0,1,1,["❄️-8","-14"],["salt_scallop"]]);
    assert.match(r.meter,/>⚔️1<\/span>/);
  });

  test("the actual three-transaction Fortress reflection has the same nominal strike and zero extra meter credit",()=>{
    const game=boot();
    const r=game.read("(prepareFortress(),controlledReflect('bram',2))");
    assert.deepEqual([r.hp[0],r.dmg,r.actual,r.float.slice(-2),r.drop],
      [0,2,2,["🛡️-25","-12"],["salt_scallop"]]);
    assert.match(r.meter,/>⚔️2<\/span>/);
  });

  test("ambient magma takes actual enemy HP without falsely attributing it to a hunter",()=>{
    const game=boot();
    game.run(`
      camp(11,"magmariver"); beginBattle(); observed={};
      state.biomeTickClock=3.99; const before=sumEnemyHP();
      state.party.forEach(p=>p.atb=0); state.enemies.forEach(e=>e.atb=0);stepCombat(1/30);
    `);
    assert.ok(game.run("before-sumEnemyHP()")>0);
    assert.deepEqual(game.read("[state.battleStats.bardo.dmg,observed.bardo||0]"),[0,0]);
  });

  test("actual moving 12F seed 10 meter respects the 675-HP pool and ranks Bram over Kain",(t)=>{
    const game=boot();
    const r=game.read("(prepareColdParty(null,3,3),replayCold(10))");
    t.diagnostic("12F fight outcome, contributions and independently measured HP: "+JSON.stringify([r.frames,r.party,r.hpBudget,r.displayed,r.actual]));
    assert.deepEqual([r.phase,r.frames,r.party,r.hpBudget],["transition",212,[["bardo",201,24,3],["bram",28,54,3],["kain",110,75,4]],675]);
    assert.deepEqual(r.displayed,[68,352,255]);
    assert.deepEqual(r.displayed,r.actual);
    assert.equal(r.displayed.reduce((a,b)=>a+b,0),r.hpBudget);
  });
}
