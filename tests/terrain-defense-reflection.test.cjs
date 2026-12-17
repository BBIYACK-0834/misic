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
    function camp(floor,biome="saltflats") {
      state.biomeId=biome;state.biomeTransitionDone.add(floor);state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function pickupLocal(id) {
      const monster=BIOMES[state.biomeId].monsters.find(m=>m.dropTable.common===id);
      if(!monster) throw Error("not a local resource: "+id);
      spawnGroundDrop(monster.dropTable.common,810,240,false);
      collectDrop(state.groundDrops.at(-1));
      return state.bag.find(i=>i.baseId===id);
    }
    function eat(id,food) {
      feedMember(id,pickupLocal(food).uid);
    }
    function buy(id) {
      state.shopCandidates=[id];renderShopTab();
      el.shopCards.children[0].querySelector(".shop-buy-btn").click();
      if(!state.party.some(p=>p.id===id))throw Error("failed paid hire "+id);
    }
    function handoff(id) {
      state.shopCandidates=[id];renderShopTab();
      el.shopCards.children[0].querySelector(".shop-inherit-btn").click();
      el.inheritList.children[0].click();
      if(state.party[0].id!==id)throw Error("failed paid inheritance "+id);
    }
    function makeJelly() {
      for(const id of ["salt_scallop","smoked_eel"]) addToPot(pickupLocal(id).uid);
      el.btnCookNow.click();
      const dish=state.bag.find(i=>i.baseDishName==="결정 젤리 냉채");
      if(!dish)throw Error("jelly cooking failed");
      return dish;
    }
    function feedJelly(id) {
      const dish=state.bag.find(i=>i.baseDishName==="결정 젤리 냉채");
      feedMember(id,dish.uid);
    }
    function prepareFrostguard(terrain="geysermarsh",kind="arin") {
      state.gold=25;camp(9);buy(kind);
      camp(10);makeJelly();decayIngredientFreshness();
      camp(11,terrain);feedJelly(kind);
      return state.party.find(p=>p.id===kind);
    }
    function prepareFortress(terrain="geysermarsh",jelly=false,funds=60) {
      state.gold=funds;
      camp(6);eat("bardo","smoked_eel");eat("bardo","smoked_eel");
      camp(7);eat("bardo","smoked_eel");handoff("arin");
      camp(8);eat("arin","smoked_eel");eat("arin","smoked_eel");
      camp(9);eat("arin","smoked_eel");handoff("mina");
      camp(10);eat("mina","smoked_eel");eat("mina","smoked_eel");
      if(jelly)makeJelly();
      decayIngredientFreshness();
      camp(11,terrain);eat("mina",BIOMES[terrain].monsters[0].dropTable.common);handoff("bram");
      if(jelly)feedJelly("bram");
      return state.party[0];
    }
    function measureStrike(target,woundedEnemy=null,index=0) {
      beginBattle();
      state.party.forEach(p=>Object.assign(p,{x:125,y:195,atb:0}));
      state.enemies.forEach(e=>Object.assign(e,{x:940,y:270,atb:0}));
      Object.assign(target,{x:550,y:240});
      const e=state.enemies[index];
      Object.assign(e,{x:600,y:240,atb:99});
      if(woundedEnemy!==null)e.hp=woundedEnemy;
      const oldEnemy=e.hp, oldHp=target.hp;
      Math.random=()=>0.5;
      stepCombat(1/30);
      if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid geometry");
      return {id:target.id,def:target.def,healthLoss:oldHp-target.hp,enemyHealthLoss:oldEnemy-e.hp,
        after:e.hp,meter:state.battleStats[target.id].dmg,logs:state.floatTexts.filter(t=>t.text.startsWith("❄️-")||t.text.startsWith("🛡️-")).map(t=>t.text),
        drops:state.groundDrops.filter(d=>!d.collected).map(d=>d.ingId)};
    }
    function prepareMovingWave(hp) {
      const b=prepareFortress("geysermarsh",true,85);
      buy("kain");
      const k=state.party[1];
      eat("kain","pressure_jowl");eat("kain","pressure_jowl");
      Object.assign(b,{gridCol:1,gridRow:1,hp});
      Object.assign(k,{gridCol:0,gridRow:1});
    }
    function playMovingWave(seed) {
      Math.random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296; };
      beginBattle();
      let steps=0;
      while(state.phase==="battle"&&steps<2400) {
        steps++;
        stepCombat(1/30);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid geometry");
      }
      return [state.phase,steps,state.party.map(p=>[p.id,p.hp,p.hitCount])];
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

module.exports={boot};

if(require.main===module) {
  test("at 11F Geyser, cooked Frostguard reflects 10 from DEF13 plus terrain and finishes the actual wounded croc",(t)=>{
    const game=boot();
    game.run("const arin=prepareFrostguard();");
    const result=game.read("measureStrike(arin,10)");
    t.diagnostic("actual near-lethal counter and ground drop: "+JSON.stringify(result));
    assert.deepEqual(result,{
      id:"arin",def:13,healthLoss:20,enemyHealthLoss:10,after:0,
      meter:10,logs:["❄️-10"],drops:["pressure_jowl"]
    });
  });

  test("Prism increases reflection for both hunter range types using its general +2 DEF",()=>{
    const melee=boot(), ranged=boot();
    melee.run("const arin=prepareFrostguard('prismcavern','arin');");
    ranged.run("const kain=prepareFrostguard('prismcavern','kain');");
    assert.deepEqual(melee.read("(()=>{const r=measureStrike(arin);return [r.def,r.healthLoss,r.meter]})()"),[13,12,9]);
    assert.deepEqual(ranged.read("(()=>{const r=measureStrike(kain);return [r.def,r.healthLoss,r.meter]})()"),[7,18,5]);
  });

  test("Geyser does not grant a ranged defender the melee defense bonus",()=>{
    const game=boot();
    game.run("const kain=prepareFrostguard('geysermarsh','kain');");
    assert.deepEqual(game.read("(()=>{const r=measureStrike(kain);return [r.def,r.healthLoss,r.meter]})()"),[7,29,4]);
  });

  test("Salt and Sporemire enemy-only defense modifiers do not enhance the hunter's reflect",()=>{
    for(const [region,damage] of [["saltflats",14],["sporemire",20]]){
      const game=boot();
      game.run(`const arin=prepareFrostguard("${region}","arin");`);
      assert.deepEqual(game.read("(()=>{const r=measureStrike(arin);return [r.def,r.healthLoss,r.meter,r.logs]})()"),[13,damage,8,["❄️-8"]]);
    }
  });

  test("the legal Bardo→Arin→Mina→Bram line keeps cost and mitigation while Fortress reflects effective DEF",(t)=>{
    const game=boot();
    game.run("const bram=prepareFortress();");
    assert.deepEqual(game.read("[state.gold,bram.def,bram.passives.map(p=>p.id)]"),[0,5,["leg_crit","leg_armor","leg_regen","res_fortress"]]);
    const hit=game.read("measureStrike(bram)");
    t.diagnostic("paid Fortress reaction: "+JSON.stringify(hit));
    assert.deepEqual([hit.healthLoss,hit.enemyHealthLoss,hit.meter,hit.logs],[18,22,22,["🛡️-22"]]);
  });

  test("both defense-based counters can use the bonus, but Fortress still prevents a redundant second hit if it kills",()=>{
    const together=boot(), lone=boot();
    together.run("const bram=prepareFortress('geysermarsh',true);");
    lone.run("const bram=prepareFortress('geysermarsh',true);");
    assert.deepEqual(together.read("(()=>{const r=measureStrike(bram);return [r.def,r.healthLoss,r.meter,r.logs]})()"),[10,15,44,["🛡️-36","❄️-8"]]);
    assert.deepEqual(lone.read("(()=>{const r=measureStrike(bram,35);return [r.after,r.healthLoss,r.meter,r.logs,r.drops]})()"),[0,15,36,["🛡️-36"],["pressure_jowl"]]);
  });

  test("a hero without the two effects still gets the base terrain mitigation and no reflected damage",()=>{
    const game=boot();
    game.run("state.gold=25;camp(11,'geysermarsh');buy('arin');const arin=state.party[1];");
    assert.deepEqual(game.read("(()=>{const r=measureStrike(arin);return [r.healthLoss,r.enemyHealthLoss,r.meter]})()"),[25,0,0]);
  });

  test("finite 11F combat seed 2 with wounded actual Fortress Bram and Kain ends with both alive",(t)=>{
    const game=boot();
    game.run("prepareMovingWave(100);");
    const result=game.read("playMovingWave(2)");
    t.diagnostic("actual 11F three-monster movement, full cleared outcome: "+JSON.stringify(result));
    assert.deepEqual(result,["transition",165,[["bram",9,2],["kain",110,3]]]);
  });
}
