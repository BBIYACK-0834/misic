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
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function choose(id) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      if(!state.party.some(p=>p.id===id))throw Error("Failed real hire "+id);
    }
    function makeFor(id,ingredients) {
      for(const ingredient of ingredients) {
        addIngredientToBag(ingredient);
        const accepted=state.bag.find(x=>x.baseId===ingredient&&!x.isSpoiled);
        addToPot(accepted.uid);
      }
      el.btnCookNow.click();
      const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(!dish?.isDish)throw Error("Failed recipe");
      const name=dish.baseDishName;
      feedMember(id,dish.uid);
      return name;
    }
    function feedRaw(id,ingredient) {
      addIngredientToBag(ingredient);
      feedMember(id,state.bag.find(x=>x.baseId===ingredient&&!x.isSpoiled).uid);
    }
    function prepare(floor,biome,steaks,team=["bram"],shock=false) {
      const start=floor-Math.max(3,steaks+(+shock));
      Math.random=()=>.9;camp(start,biome);
      state.gold=100;state.shopCandidates=team.slice();team.forEach(choose);
      for(let i=0;i<steaks;i++){
        camp(start+i,biome);
        const cooked=makeFor("bram",["ember_husk","salt_scallop"]);
        if(cooked!=="흑철 향신 스테이크")throw Error("wrong recipe");
        if(i<3)feedRaw("bardo",i%2?"chitin_marrow":"salt_scallop");
      }
      if(shock) {
        camp(start+steaks,biome);
        if(makeFor("bram",["frost_nerve","aged_loin"])!=="빙결 신경 육회")throw Error("wrong shock recipe");
      }
      camp(floor,biome);
      return state.party.find(p=>p.id==="bram");
    }
    function ratioShot(firstHp,secondHp,steaks=3,crit=false,shock=false,biome="saltflats",flags=[]) {
      const unit=prepare(shock?8:6,biome,steaks,["bram"],shock);
      flags.forEach(id=>addOrStackPassive(unit,{id}));
      beginBattle();
      const [first,second,...unused]=state.enemies;
      Object.assign(unit,{x:335,y:240,atb:100,hitCount:shock?3:0});
      Object.assign(state.party[0],{x:100,y:190,atb:0});
      Object.assign(first,{x:375,y:240,atb:0});
      Object.assign(second,{x:420,y:240,atb:0});
      if(firstHp!==null)first.hp=firstHp;
      if(secondHp!==null)second.hp=secondHp;
      state.enemies=state.enemies.slice(0,2);
      const start=state.enemies.map(e=>[e.hp,e.maxHp,e.def]);
      let rng=0;const sequence=[.5,crit?.005:.99];
      Math.random=()=>{rng++;return sequence.shift()??.5;};
      stepCombat(1/30);
      if(canvas.width!==1060||canvas.height!==340||![...state.enemies,...state.party].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
      return {start,hp:state.enemies.map(e=>e.hp),amount:state.floatTexts.filter(f=>f.text.includes("-")).map(f=>f.text),rng,meter:state.battleStats.bram.dmg,loot:state.groundDrops.map(d=>d.ingId),steaks:getPassiveStacks(unit,"aug_execute")};
    }
    function battle(floor,biome,steaks,team,shock,seed) {
      prepare(floor,biome,steaks,team,shock);
      setSeed(seed); beginBattle();
      let frames=0, hitPairs=[];
      const perform=partyAct;
      partyAct=(unit)=>{
        const alive=state.enemies.filter(e=>e.hp>0);
        if(unit.id!=="bram"||alive.length<2)return perform(unit);
        const primary=findClosestTarget(unit,alive),secondary=findClosestTarget(unit,alive.filter(e=>e!==primary));
        const hm=[primary.hp,secondary.hp],limits=[primary.maxHp,secondary.maxHp];
        const shockStacks=getPassiveStacks(unit,"aug_shock");
        const nextShock=shockStacks>0 && ((unit.hitCount||0)+1)%4===0
          ? Math.max(6,Math.round(unit.maxHp*.04*shockStacks)) : 0;
        const msgStart=state.floatTexts.length;
        perform(unit);
        const strike=state.floatTexts.slice(msgStart).filter(x=>x.text.startsWith("💥-")).at(-1);
        const cleaveDamage=Number(strike?.text.split("-").at(-1)||0);
        const beforeCleave=Math.max(0,hm[1]-nextShock);
        hitPairs.push({first:hm[0]/limits[0],second:beforeCleave/limits[1],
          loss:hm[1]-secondary.hp,killed:beforeCleave>0&&cleaveDamage>=beforeCleave,nominal:cleaveDamage});
      };
      while(state.phase==="battle"&&frames<5400){
        frames++;stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.enemies,...state.party].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      partyAct=perform;
      return {frames,hitPairs,phase:state.phase,team:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def]),drops:state.groundDrops.map(d=>[d.ingId,d.isPrime])};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module) {
  test("real 6F steak build executes a wounded second target, not a healthy primary",()=>{
    const game=boot();
    const r=game.read("ratioShot(null,35)");
    assert.deepEqual(r.start,[[115,115,3],[35,93,1]]);
    assert.equal(r.steaks,3);
    assert.deepEqual(r.amount,["-38","💥-44"]);
    assert.deepEqual(r.hp,[77,0]);
    assert.deepEqual(r.loot,["smoked_eel"]);
  });

  test("healthy second target no longer borrows execution from a wounded primary",()=>{
    const r=boot().read("ratioShot(40,null)");
    assert.deepEqual(r.amount,["-59","💥-29"]);
    assert.deepEqual(r.hp,[0,64]);
    assert.equal(r.rng,46);
    assert.deepEqual(r.loot,["salt_scallop"]);
  });

  test("both eligible and both ineligible retain the old hit rule including the exact 40% boundary",()=>{
    const a=boot().read("ratioShot(46,37)");
    const b=boot().read("ratioShot(47,38)");
    assert.deepEqual(a.amount,["-59","💥-44"]);
    assert.deepEqual(a.hp,[0,0]);
    assert.deepEqual(b.amount,["-38","💥-29"]);
    assert.deepEqual(b.hp,[9,9]);
  });

  test("nonlethal retuning requires no extra roll, and no-steak attack is unchanged",()=>{
    const a=boot().read("ratioShot(null,35,1)");
    const b=boot().read("ratioShot(40,null,0)");
    assert.deepEqual([a.amount,a.hp,a.rng],[["-26","💥-23"],[89,12],42]);
    assert.deepEqual([b.amount,b.hp,b.rng],[["-20","💥-15"],[20,78],42]);
  });

  test("after real fourth-hit shock a living second target can newly qualify",()=>{
    const r=boot().read("ratioShot(null,48,3,false,true)");
    assert.deepEqual(r.start,[[132,132,3],[48,107,1]]);
    assert.deepEqual(r.amount,["-43","⚡-12","⚡-12","💥-50"]);
    assert.deepEqual(r.hp,[77,0]);
    assert.deepEqual(r.loot,["smoked_eel"]);
  });

  test("when the old shock path has already killed the second target, this patch does not change its behavior",()=>{
    const r=boot().read("ratioShot(null,10,3,false,true)");
    assert.deepEqual(r.amount,["-43","⚡-12","⚡-12","💥-32"]);
    assert.deepEqual(r.hp,[77,0]);
    assert.equal(r.rng,46);
  });

  test("critical, fixed bonuses, terrain and primary-based splash keep the existing order",()=>{
    const a=boot().read('ratioShot(40,null,3,true)');
    const r=boot().read('ratioShot(null,40,3,true,false,"meteorcrater",["leg_burn","aug_pierce","aug_splash"])');
    assert.deepEqual(a.amount,["💥-106","💥-51"]);
    assert.deepEqual(a.hp,[0,42]);
    assert.equal(a.rng,66);
    assert.deepEqual(r.amount,["💥-93","💥-99","✨-11"]);
    assert.deepEqual(r.hp,[73,0]);
    assert.equal(r.rng,66);
  });
}
