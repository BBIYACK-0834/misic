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
    function choose(id,donor=null) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0)throw Error("market didn't offer "+id);
      const card=el.shopCards.children[i];
      if(donor===null)card.querySelector(".shop-buy-btn").click();
      else {
        card.querySelector(".shop-inherit-btn").click();
        const j=state.party.findIndex(x=>x.id===donor);
        if(j<0)throw Error("donor missing");
        el.inheritList.children[j].click();
      }
      return state.party.find(p=>p.id===id) || null;
    }
    function meal(id,ingredient) {
      addIngredientToBag(ingredient);
      feedMember(id,state.bag.find(i=>i.baseId===ingredient).uid);
    }
    function brief() {return state.party.map(p=>[p.id,p.hp,p.maxHp,p.eaten,p.foodAtk,p.foodDef]);}
    function stepBattleOne() {
      if(state.phase!=="battle")return;
      stepCombat(1/30);
      if(canvas.width!==1060||canvas.height!==340||![...state.enemies,...state.party].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("non-finite arena");
      state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
    }
    function measure(entrant,seed,before,mode="inherit",region="saltflats") {
      Math.random=()=>.9;
      const donor="bardo";
      camp(4,region);
      state.gold=100;
      state.shopCandidates=["bram","arin"];
      choose("bram");
      if (mode==="inherit") choose("arin");
      meal(donor,"aged_loin");meal(donor,"salt_scallop");
      meal("bram","obsidian_rib");meal("bram","smoked_eel");
      camp(5,region);
      meal(donor,"ember_husk");
      meal("bram","onsen_yolk");
      // Keep the three actual eaten portions; position the donor in a rear slot for either ranged heir.
      Object.assign(state.party[0],{gridCol:0,gridRow:1});
      camp(6,region);
      const initial=brief();
      state.shopCandidates=[entrant, "mina"];
      setSeed(seed);
      beginBattle();
      for(let j=0;j<before;j++)stepBattleOne();
      if(state.phase!=="battle"||state.party[0].hp<=0)return {skip:true};
      const checkpoint=brief(), beforeGold=state.gold;
      const p=choose(entrant,mode==="inherit"?donor:null);
      if(!p)return {skip:true};
      const entrySlot=state.battleStats[entrant] ? {...state.battleStats[entrant]} : null;
      const entryUI=el.dpsRows.innerHTML.includes(p.name.split(" ").pop());
      const cost=beforeGold-state.gold;
      let damage=0,healing=0,actions=0;
      const actualPartyAct=partyAct;
      partyAct=(u)=>{
        const beforeTarget=state.enemies.reduce((n,e)=>n+e.hp,0),beforeParty=state.party.reduce((n,h)=>n+h.hp,0);
        actualPartyAct(u);
        if(u.id===entrant) {
          actions++;
          damage+=beforeTarget-state.enemies.reduce((n,e)=>n+e.hp,0);
          healing+=state.party.reduce((n,h)=>n+h.hp,0)-beforeParty;
        }
      };
      let steps=0;
      while(state.phase==="battle"&&steps++<5400) stepBattleOne();
      partyAct=actualPartyAct;
      const row=el.dpsRows.innerHTML.split('<div class="dps-row">').find(row=>row.includes(p.name.split(" ").pop())) || "";
      return {initial,checkpoint,enter:entrySlot,entryUI,cost,damage,healing,actions,steps,stats:state.battleStats[p.id]||null,row,
        phase:state.phase,party:brief(),drops:state.groundDrops.map(d=>[d.ingId,d.isPrime]),gold:state.gold};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if (require.main===module) {
  test("actual living donor pays 20G midbattle and Serin's 132 HP no longer disappears from the meter",()=>{
    const g=boot();
    const r=g.read('measure("serin",2654435761,90,"inherit","saltflats")');
    assert.equal(r.initial[0][3],3);
    assert.equal(r.cost,20);
    assert.deepEqual(r.enter,{dmg:0,heal:0});
    assert.ok(r.entryUI);
    assert.equal(r.healing,132);
    assert.deepEqual(r.stats,{dmg:0,heal:132});
    assert.match(r.row,/💚132/);
    assert.deepEqual(r.party.map(p=>p.slice(0,2)),[["serin",135],["bram",163],["arin",156]]);
    assert.equal(r.phase,"transition");
  });

  test("midbattle inherited Kain logs his existing damage basis, without modifying it into effective HP",()=>{
    const g=boot();
    const r=g.read('measure("kain",2654435761,90,"inherit","saltflats")');
    assert.equal(r.damage,60);
    assert.match(r.row,/⚔️77/);
    assert.deepEqual(r.stats,{dmg:77,heal:0});
    assert.equal(r.phase,"transition");
  });

  test("a third hunter recruited during the fight starts tracking immediately under the stock rule",()=>{
    const g=boot();
    const r=g.read('measure("serin",2654435761,90,"buy","saltflats")');
    assert.equal(r.cost,45);
    assert.ok(r.entryUI);
    assert.ok(r.actions>0);
    assert.ok(r.stats.dmg>0 || r.stats.heal>0);
    assert.equal(r.party.at(-1)[0],"serin");
  });

  test("legal double inheritance retains the returning identity's same-battle stats",()=>{
    const g=boot();
    g.run(`
      Math.random=()=>.9;camp(4,"saltflats");state.gold=100;state.shopCandidates=["bram"];choose("bram");
      meal("bardo","aged_loin");meal("bardo","salt_scallop");
      meal("bram","ember_husk");meal("bram","smoked_eel");
      camp(5,"saltflats");meal("bardo","aged_loin");meal("bram","onsen_yolk");
      camp(6,"saltflats");state.shopCandidates=["serin"];beginBattle();
      Object.assign(state.enemies[0],{x:state.party[0].x+35,y:state.party[0].y});
      state.party[0].atb=100;stepBattleOne();
      const prior=state.battleStats.bardo.dmg;
      choose("serin","bardo");
      Math.random=()=>.9;rerollShop();choose("bardo","bram");
    `);
    assert.equal(g.run("state.phase"),"battle");
    assert.ok(g.run("prior")>0);
    assert.equal(g.run("state.battleStats.bardo.dmg"),g.run("prior"));
    assert.equal(g.run("state.party.some(p=>p.id==='bram')"),false);
    assert.match(g.run("el.dpsRows.innerHTML"),/바르도/);
    g.run('camp(7,"saltflats");beginBattle();');
    assert.deepEqual(g.read("state.battleStats.bardo"),{dmg:0,heal:0});
  });

  test("preparation, insufficient gold and an ineligible donor do not create a battle row",()=>{
    const g=boot();
    g.run(`camp(3,"saltflats");state.gold=25;state.shopCandidates=["mina"];choose("mina");`);
    assert.deepEqual(g.read("Object.keys(state.battleStats)"),[]);
    g.run(`beginBattle();state.gold=21;state.shopCandidates=["serin","kain"];choose("serin","bardo");choose("kain");`);
    assert.deepEqual(g.read("Object.keys(state.battleStats)"),["bardo","mina"]);
    assert.equal(g.run("state.gold"),21);
  });
}
