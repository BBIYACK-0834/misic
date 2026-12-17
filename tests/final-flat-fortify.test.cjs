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
  ctx.settle=()=> {
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("Missing victory timer");
    timers.delete(entry[0]); entry[1].fn();
  };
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
    function makeSoup() {
      for(const id of ["quartz_plate","prism_roe"]) addToPot(pickupLocal(id).uid);
      el.btnCookNow.click();
      const dish=state.bag.find(i=>i.baseDishName==="온천수 수란 탕");
      if(!dish||dish.qualityLabel!=="★★★")throw Error("authored soup cooking failed");
      return dish;
    }
    function makeLineage(armored,wide=false) {
      state.gold=wide ? 130 : 85;
      camp(6);
      if(armored){
        eat("bardo","smoked_eel");eat("bardo","smoked_eel");
        camp(7);eat("bardo","smoked_eel");handoff("arin");
        camp(8);eat("arin","smoked_eel");eat("arin","smoked_eel");
        camp(9);eat("arin","smoked_eel");handoff("mina");
        camp(10);eat("mina","smoked_eel");eat("mina","smoked_eel");
        camp(11,"prismcavern");eat("mina","prism_roe");handoff("bram");
      }else{
        eat("bardo","smoked_eel");eat("bardo","smoked_eel");
        camp(7);eat("bardo","smoked_eel");handoff("bram");
      }
      buy("kain");
      if(wide)buy("serin");
      const tank=state.party.find(p=>p.id==="bram"), back=state.party.find(p=>p.id==="kain");
      Object.assign(tank,{gridCol:1,gridRow:1});
      Object.assign(back,{gridCol:0,gridRow:0});
      if(wide)Object.assign(state.party.find(p=>p.id==="serin"),{gridCol:0,gridRow:2});
      return tank;
    }
    function prepare(terrain,stacks=3,armored=true,hp=90,col=1,wide=false) {
      const tank=makeLineage(armored,wide);
      if(wide){
        for(let floor=11;floor<=16;floor++){
          camp(floor,"prismcavern");
          eat("kain","prism_roe");
          eat("serin","quartz_plate");
        }
      }
      for(let i=0;i<stacks;i++){
        camp(17+i,"prismcavern");
        feedMember("bram",makeSoup().uid);
      }
      camp(21,terrain);
      Object.assign(tank,{hp:Math.min(hp,tank.maxHp),gridCol:col,gridRow:1});
      return tank;
    }
    function attacks(terrain,stacks=3,armored=true,targetIndex=0,roll=.5,col=1,options={}) {
      const tank=prepare(terrain,stacks,armored,240,col);
      if(options.removeAugment) tank.passives=tank.passives.filter(p=>p.id!=="aug_fortify");
      beginBattle();
      state.party.forEach(p=>Object.assign(p,{x:125,y:195,atb:0}));
      state.enemies.forEach(e=>Object.assign(e,{x:940,y:270,atb:0}));
      Object.assign(tank,{x:550,y:240});
      const enemy=state.enemies[targetIndex];
      Object.assign(enemy,{x:600,y:240,atb:99});
      if(options.forceMinimum)enemy.atk=1;
      if(options.hazard){
        state.biomeTickClock=getBiomeTrait().hazardInterval-.01;
        enemy.atb=0;
      }
      const oldHp=tank.hp, enemyHp=enemy.hp;
      Math.random=()=>roll;
      stepCombat(1/30);
      checkArena();
      return {taken:oldHp-tank.hp,reflect:options.hazard ? null : enemyHp-enemy.hp,atk:enemy.atk,def:tank.def,stack:getPassiveStacks(tank,"aug_fortify"),hp:tank.maxHp,party:state.party.map(p=>p.id),
        lineage:tank.passives.map(p=>p.id)};
    }
    function checkArena() {
      if(canvas.width!==1060||canvas.height!==340||![...state.enemies,...state.party].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid 1060x340 arena");
    }
    function setSeed(seed){Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
    function fight(terrain,stacks,armored,hp,seed,col=1,wide=true) {
      setSeed(seed ^ 0x3cacff01);
      const tank=prepare(terrain,stacks,armored,hp,col,wide);
      const start = {hp:tank.hp,maxHp:tank.maxHp,atk:tank.atk,def:tank.def,spd:tank.spd,stacks:getPassiveStacks(tank,"aug_fortify"),gold:state.gold};
      setSeed(seed);
      return {...currentFight(),start};
    }
    function currentFight() {
      beginBattle();
      let frames=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);checkArena();
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,party:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function expedition(terrain,stacks,armored,seed) {
      setSeed(seed ^ 0x3cacff01);
      const tank=prepare(terrain,stacks,armored,9999,1,true);
      const result=[];
      for(let floor=21;floor<=27;floor++)state.visitedEvents.add(floor);
      for(let i=0;i<7;i++){
        setSeed((seed+Math.imul(i,0x35531aff))>>>0);
        const info={floor:state.stage,before:state.party.map(p=>[p.id,p.hp]),...currentFight()};
        result.push(info);
        if(info.phase!=="transition")break;
        settle();
      }
      return result;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if (require.main===module) {
  test("three actual F21 soups subtract six after Fortress and the Redwood front-row trait",()=>{
    const normal=boot().read('attacks("redwoodcanopy",3,true,0,.5,1,{removeAugment:true})');
    const armored=boot().read('attacks("redwoodcanopy")');
    assert.deepEqual([normal.taken,armored.taken,armored.reflect,armored.def,armored.hp,armored.stack],[22,16,39,14,410,3]);
    assert.ok(armored.lineage.includes("res_fortress"));
  });

  test("a single cooked stack has −2 and a no-stack setup does not change",()=>{
    const no=boot().read('attacks("redwoodcanopy",0,true)');
    const one=boot().read('attacks("redwoodcanopy",1,true)');
    const otherwiseSame=boot().read('attacks("redwoodcanopy",1,true,0,.5,1,{removeAugment:true})');
    assert.deepEqual([no.taken,no.reflect,otherwiseSame.taken,one.taken,one.reflect],[27,14,26,24,22]);
  });

  test("a plain tank keeps the neutral Salt reduction at six, but Meteor no longer scales it above six",()=>{
    for(const [terrain,taken,without] of [["saltflats",27,33],["meteorcrater",40,46]]){
      const a=boot().read(`attacks("${terrain}",3,false)`);
      const b=boot().read(`attacks("${terrain}",3,false,0,.5,1,{removeAugment:true})`);
      assert.deepEqual([a.taken,b.taken,a.reflect],[taken,without,0]);
    }
  });

  test("ranged Geyser damage and Redwood front-row mitigation still apply before the flat amount",()=>{
    const ranged=boot().read('attacks("geysermarsh",3,true,1)');
    const back=boot().read('attacks("redwoodcanopy",3,true,0,.5,0)');
    assert.deepEqual([ranged.taken,back.taken],[18,20]);
  });

  test("normal attacks cannot drop below two damage and reflection is not rescaled",()=>{
    const a=boot().read('attacks("redwoodcanopy",3,true,0,.5,1,{forceMinimum:true})');
    assert.deepEqual([a.taken,a.reflect],[2,39]);
  });

  test("the actual Sulfur hazard is unchanged regardless of cooking augment",()=>{
    const a=boot().read('attacks("sulfurbadlands",3,true,0,.5,1,{hazard:true})');
    const b=boot().read('attacks("sulfurbadlands",3,true,0,.5,1,{hazard:true,removeAugment:true})');
    assert.deepEqual([a.taken,b.taken],[8,8]);
  });

  test("prepared full-health Redwood 21F replay keeps all three hunters alive on seed 387276917",()=>{
    const a=boot().read('fight("redwoodcanopy",3,true,410,387276917)');
    assert.deepEqual([a.phase,a.start,a.party],["transition",{hp:410,maxHp:410,atk:33,def:14,spd:1.15,stacks:3,gold:0},[["bram",75],["kain",197],["serin",115]]]);
  });
}
