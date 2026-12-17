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
      Math.random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
    }
    function camp(floor,biome="saltflats") {
      state.biomeId=biome;
      state.biomeTransitionDone.add(floor); state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function buyDisplayed(id) {
      switchTab("shop");
      const slot=state.shopCandidates.indexOf(id);
      if(slot===-1) return false;
      el.shopCards.children[slot].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function pickupLocal(id) {
      const monster=BIOMES[state.biomeId].monsters.find(m=>m.dropTable.common===id);
      if(!monster) throw Error("not a local ingredient: "+id);
      spawnGroundDrop(monster.dropTable.common,810,240,false);
      collectDrop(state.groundDrops.at(-1));
      return state.bag.find(i=>i.baseId===id);
    }
    function partyBeforeCasualty() {
      Math.random=()=>0;
      startNewRun();
      Math.random=()=>0.9;
      state.gold=50;
      camp(3);
      state.shopCandidates=["mina","serin","kain"];
      if (!buyDisplayed("mina")) throw Error("Mina was not hired");
      const [b,m]=state.party;
      feedMember(b.id,pickupLocal("salt_scallop").uid);
      feedMember(b.id,pickupLocal("smoked_eel").uid);
      camp(4);
      Object.assign(b,{gridCol:0,gridRow:2});
      Object.assign(m,{gridCol:1,gridRow:0,hp:8});
    }
    function doBattle(seed) {
      setSeed(seed);
      beginBattle();
      let steps=0;
      while(steps<2400 && state.phase==="battle"){
        steps++;
        stepCombat(1/30);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y))) throw Error("geometry not finite");
      }
      return [state.phase,steps,state.party.map(p=>[p.id,p.hp])];
    }
    function finishCasualtyExample(seed) {
      partyBeforeCasualty();
      const result=doBattle(seed);
      if(state.phase!=="transition") return result;
      Math.random=()=>0.9;
      settle();
      return result;
    }
    function cookAndEatSuitableDish(id) {
      if(!state.bag.some(i=>i.baseId==="salt_scallop")) pickupLocal("salt_scallop");
      if(!state.bag.some(i=>i.baseId==="smoked_eel")) pickupLocal("smoked_eel");
      addToPot(state.bag.find(i=>i.baseId==="salt_scallop").uid);
      addToPot(state.bag.find(i=>i.baseId==="smoked_eel").uid);
      el.btnCookNow.click();
      const dish=state.bag.find(i=>i.isDish);
      feedMember(id,dish.uid);
      return dish.baseDishName;
    }
  `);
  ctx.settle=()=>{
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry) throw Error("No victory settlement.");
    timers.delete(entry[0]); entry[1].fn();
  };
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

module.exports={boot};

if(require.main===module) {
  test("natural 4F loss does not return Mina to the next three offers", (t)=>{
    const game=boot();
    const wave=game.read("finishCasualtyExample(1)");
    assert.deepEqual(wave,["transition",397,[["bardo",138],["mina",0]]]);
    const result=game.read("[state.stage,state.gold,state.party.map(p=>p.id),state.fallenCount,[...(state.fallenHunterIds||[])],state.shopCandidates]");
    t.diagnostic("natural 4F loss, Gold and actual 5F offers: "+JSON.stringify(result));
    assert.deepEqual(result.slice(0,5),[5,33,["bardo"],1,["mina"]]);
    assert.equal(result[5].length,3);
    assert.ok(!result[5].includes("mina"));
  });

  test("next-camp valid Serin still costs 25G and can eat the same recipe", (t)=>{
    const game=boot();
    game.run("finishCasualtyExample(1);");
    assert.equal(game.run("buyDisplayed('mina')"),false);
    game.run("state.shopCandidates=['serin'];");
    assert.equal(game.run("buyDisplayed('serin')"),true);
    assert.equal(game.run("cookAndEatSuitableDish('serin')"),"결정 젤리 냉채");
    const result=game.read("[state.gold,state.party.map(p=>[p.id,p.hp,p.eaten])]");
    t.diagnostic("legal after-loss replacement and meal: "+JSON.stringify(result));
    assert.deepEqual(result,[8,[["bardo",138,2],["serin",115,1]]]);
  });

  test("ordinary settled save persists retired IDs and new expedition clears the list", ()=>{
    const game=boot();
    game.run("finishCasualtyExample(1);");
    const restored=boot(game.storage);
    assert.deepEqual(restored.read("[state.stage,state.fallenCount,[...(state.fallenHunterIds||[])],state.shopCandidates.includes('mina')]"),
      [5,1,["mina"],false]);
    restored.run("el.btnReset.click();");
    assert.deepEqual(restored.read("[state.stage,state.fallenCount,[...(state.fallenHunterIds||[])],typeof canRecruitHunter==='function'?canRecruitHunter('mina'):state.shopCandidates.includes('mina')]"),
      [1,0,[],true]);
  });

  test("an older save preserves the casualty count without guessing which heroes previously fell", ()=>{
    const game=boot();
    game.run("finishCasualtyExample(1);");
    const key="gourmet_rogue_run_v6";
    const older=JSON.parse(game.storage.get(key));
    delete older.fallenHunterIds; game.storage.set(key,JSON.stringify(older));
    const restored=boot(game.storage);
    assert.deepEqual(restored.read("[state.stage,state.fallenCount,[...(state.fallenHunterIds||[])],typeof canRecruitHunter==='function'?canRecruitHunter('mina'):state.shopCandidates.includes('mina')]"),
      [5,1,[],true]);
  });

  test("stale hire or inheritance recipient calls cannot return a fallen identity or charge gold", ()=>{
    const game=boot();
    game.run(`
      finishCasualtyExample(1);
      feedMember("bardo",pickupLocal("salt_scallop").uid);
      const ready=state.party[0].eaten;
      state.shopCandidates.unshift("mina");
      switchTab("shop");
      const rendered=el.shopCards.children.length;
      buyHunter("mina"); openInheritModal("mina"); executeInheritance("bardo","mina",20);
    `);
    assert.deepEqual(game.read("[ready,rendered,state.gold,state.party.map(p=>p.id),el.inheritModal.classList.contains('hidden')]"),
      [3,3,33,["bardo"],true]);
  });

  test("a living hunter who willingly hands off inheritance was not lost and may be recruited again", ()=>{
    const game=boot();
    game.run(`
      partyBeforeCasualty(); feedMember("bardo",pickupLocal("salt_scallop").uid);
      openInheritModal("serin"); el.inheritList.children[0].click();
      rollShopCandidates();
    `);
    assert.deepEqual(game.read("[state.gold,state.party.map(p=>p.id),state.party[0].passives.map(p=>p.id),[...(state.fallenHunterIds||[])],typeof canRecruitHunter==='function'?canRecruitHunter('bardo'):state.shopCandidates.includes('bardo')]"),
      [5,["serin","mina"],["leg_crit"],[],true]);
  });

  test("if all identities are active or fallen, no paid or free reroll can squander the balance", ()=>{
    const game=boot();
    game.run(`
      state.party=["bardo","serin","kain","luna","bram"].map(id=>instantiateHunter(id));
      state.fallenHunterIds=new Set(["mina","arin","marco"]);
      state.gold=80; state.freeRerollAvailable=false;
      rollShopCandidates(); rerollShop(); const paid=state.gold;
      state.freeRerollAvailable=true; renderShopTab(); rerollShop();
    `);
    assert.deepEqual(game.read("[state.shopCandidates,paid,state.gold,state.freeRerollAvailable,el.btnShopReroll.disabled]"),
      [[],80,80,true,true]);
    assert.match(game.run("el.shopCards.innerHTML"),/이번 원정에서 새로 영입할 수 있는 헌터가 없습니다/);
  });

  test("record simultaneous settled casualties once without penalizing the survivor or ending the run", ()=>{
    const game=boot();
    game.run(`
      partyBeforeCasualty();
      state.gold=50; state.shopCandidates=["luna"]; buyDisplayed("luna");
      state.party.find(p=>p.id==="mina").hp=0; state.party.find(p=>p.id==="luna").hp=0;
      beginBattle(); state.enemies.forEach(e=>e.hp=0); stepCombat(1/30);
      const beforeSettlement=[state.fallenCount,[...(state.fallenHunterIds||[])]];
      Math.random=()=>0.9; settle();
    `);
    assert.deepEqual(game.read("[beforeSettlement,state.phase,state.stage,state.fallenCount,[...(state.fallenHunterIds||[])],state.party.map(p=>p.id)]"),
      [[0,[]],"prep",5,2,["mina","luna"],["bardo"]]);
  });
  test("an old settlement timer cannot assign retirements to the restarted expedition", ()=>{
    const game=boot();
    game.run(`
      partyBeforeCasualty(); doBattle(1); const previousRun=state.fallenHunterIds;
      startNewRun();
      state.party.push(instantiateHunter("mina"));
      state.party.at(-1).hp=0;
      Math.random=()=>0.9; settle();
    `);
    assert.equal(game.run("state.fallenHunterIds!==previousRun"),true);
    assert.deepEqual(game.read("[...state.fallenHunterIds]"),[]);
  });

}
