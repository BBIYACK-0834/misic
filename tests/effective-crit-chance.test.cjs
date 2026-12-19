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
    function gain(id,prime=false){
      spawnGroundDrop(id,620,235,prime);
      collectDrop(state.groundDrops.at(-1));
      const loot=state.bag.findLast(x=>x.baseId===id&&!x.isSpoiled&&!!x.isPrime===prime);
      if(!loot)throw Error("no usable loot "+id);
      return loot;
    }
    function serve(id,food,prime=false){
      const x=gain(food,prime);
      feedMember(id,x.uid);
    }
    function choose(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      if(action==="inherit"){
        const card=el.inheritList.children[0];
        if (!card) throw Error("missing donor");
        card.click();
      }
      return state.party.some(p=>p.id===id);
    }
    function stormFixture(floor=10,biome="aurorasea",gels=0){
      camp(1,"saltflats");
      serve("bardo","salt_scallop"); serve("bardo","salt_scallop");
      camp(2,"saltflats");
      serve("bardo","salt_scallop");
      sellItem(gain("smoked_eel").uid);
      state.shopCandidates=["marco"];
      if(!choose("marco","inherit"))throw Error("first inheritance did not execute");
      camp(3,"saltflats");
      serve("marco","salt_scallop"); serve("marco","salt_scallop");
      camp(4,"saltflats");
      serve("marco","salt_scallop");
      sellItem(gain("smoked_eel").uid);
      state.shopCandidates=["kain"];
      if(!choose("kain","inherit"))throw Error("second inheritance did not execute");
      for(let j=gels;j>0;){
        camp(floor-Math.ceil(j/2),biome);
        serve("kain","starlight_gel");
        if(--j>0){serve("kain","starlight_gel");j--;}
      }
      camp(floor,biome);
    }
    function critLabel(id) {
      renderPartyTab();
      const i=state.party.findIndex(p=>p.id===id);
      return el.partyGrid.children[i].innerHTML.match(/CRIT [^<]+/)[0];
    }
    function oneSwing(id,roll) {
      const p=state.party.find(x=>x.id===id);
      beginBattle();
      for(const q of state.party) q.atb=0;
      const e=state.enemies[0];
      state.enemies=[e]; p.atb=100;
      Object.assign(e,{x:p.x+50,y:p.y,maxHp:10000,hp:10000,def:0,atb:0});
      let draws=0;
      Math.random=()=>{const i=++draws;return i===1?.5:i===2?roll:.6;};
      stepCombat(1/30);
      return {damage:10000-e.hp,crit:state.floatTexts.some(t=>/^(?:⚡|💥)-/.test(t.text)),draws,hits:p.hitCount};
    }
    function battle(seed){
      setSeed(seed); beginBattle();
      let steps=0;
      const decisive=[];
      const crits={};
      while(state.phase==="battle"&&steps++<12000){
        const before=state.party.map(p=>[p.id,p.hitCount]);
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        const actualCrits=state.floatTexts.filter(t=>/^(?:⚡|💥)-/.test(t.text)).map(t=>t.text);
        if (actualCrits.length){
          decisive.push([steps,state.subWave,actualCrits]);
          if (actualCrits.length===1) {
            const active=state.party.filter(p=>p.hitCount>(before.find(q=>q[0]===p.id)?.[1]||0));
            if(active.length===1)crits[active[0].id]=(crits[active[0].id]||0)+1;
          }
        }
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      if(state.phase==="battle")throw Error("controlled battle timed out");
      const phase=state.phase;
      const win=phase==="transition" || (phase==="ended" && state.enemies.every(e=>e.hp<=0) && state.party.some(p=>p.hp>0));
      const party=state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.crit,p.hitCount]);
      const enemies=state.enemies.map(e=>[e.id,e.hp,e.atk]);
      const stats=state.battleStats;
      const gold=state.gold;
      const drops=state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,x.isPrime]);
      if(phase==="transition"){
        state.visitedEvents.add(state.stage+1); state.biomeTransitionDone.add(state.stage+1); testSettle();
      }
      return {phase,win,steps,party,enemies,stats,crits,decisive,gold,drops,after:state.party.map(p=>[p.id,p.hp]),settlementGold:state.gold,next:Math.random()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if (require.main === module) {
  test("the party sheet applies the Saltflats ranged bonus only to ranged attackers", () => {
    const g=boot();
    g.run('camp(10,"saltflats"); state.shopCandidates=["kain"]; state.gold=25; choose("kain");');
    assert.equal(g.read('critLabel("bardo")'),"CRIT 5%");
    assert.equal(g.read('critLabel("kain")'),"CRIT 15% (기본 5%)");
    assert.deepEqual(g.read('oneSwing("kain",.12)').crit,true);
    const stockLike=boot();
    stockLike.run('camp(10,"crevasse"); state.shopCandidates=["kain"]; state.gold=25; choose("kain");');
    assert.equal(stockLike.read('critLabel("kain")'),"CRIT 5%");
    assert.equal(stockLike.read('oneSwing("kain",.12)').crit,false);
  });

  test("a payable two-step inheritance and Aurora show active resonance without rewriting base", () => {
    const g=boot();
    g.run('stormFixture(31,"aurorasea");');
    assert.equal(g.read("state.party[0].id"),"kain");
    assert.equal(g.read("state.gold"),9);
    assert.deepEqual(g.read("state.party[0].passives.map(p=>p.id)"),["leg_crit","leg_swift","res_storm"]);
    assert.equal(g.read('critLabel("kain")'),"CRIT 60% (기본 5%)");
    assert.equal(g.read('oneSwing("kain",.59)').crit,true);
    g.run('camp(32,"prismcavern");');
    assert.equal(g.read('critLabel("kain")'),"CRIT 48% (기본 5%)");
  });

  test("the visible 90 percent cap identifies a zero-crit-value fifth native gel", () => {
    const g=boot();
    g.run('stormFixture(31,"aurorasea",3);');
    assert.equal(g.read('critLabel("kain")'),"CRIT 87% (기본 32%)");
    g.run('serve("kain","starlight_gel");');
    assert.equal(g.read('critLabel("kain")'),"CRIT 90% (기본 41% · 상한)");
    g.run('serve("kain","starlight_gel");');
    assert.equal(g.read('critLabel("kain")'),"CRIT 90% (기본 50% · 상한)");
    assert.equal(g.read('oneSwing("kain",.9)').crit,false);
    g.run('camp(32,"aurorasea");');
    assert.equal(g.read('oneSwing("kain",.899999)').crit,true);
  });

  test("unmodified fractional base chance and save/reload remain readable", () => {
    const storage=new Map();
    const g=boot(storage); g.run('stormFixture(31,"aurorasea",2);');
    g.run('const capSample=gain("starlight_gel",true); decayIngredientFreshness(); decayIngredientFreshness(); feedMember("kain",capSample.uid);');
    const label=g.read('critLabel("kain")');
    assert.equal(label,"CRIT 90% (기본 39.2% · 상한)");
    assert.equal(boot(storage).read('critLabel("kain")'),label);
  });

  test("the same fifth gel trades max HP and attack, not bonus crit, against a real recruit", () => {
    const feed=boot(), sell=boot();
    for(const g of [feed,sell])g.run('stormFixture(31,"aurorasea",4);');
    const before=feed.read("state.party[0]");
    feed.run('serve("kain","starlight_gel");');
    assert.equal(feed.read('critLabel("kain")'),"CRIT 90% (기본 50% · 상한)");
    const after=feed.read("state.party[0]");
    assert.deepEqual([after.hp-before.hp,after.maxHp-before.maxHp,after.atk-before.atk,feed.read("state.gold")],[0,37,6,9]);
    sell.run('sellItem(gain("starlight_gel").uid);');
    assert.equal(sell.read("state.gold"),53);
    assert.equal(sell.read('choose("serin")'),true);
    assert.equal(sell.read("state.gold"),28);
    assert.equal(sell.read('critLabel("kain")'),"CRIT 90% (기본 41% · 상한)");
  });

  test("Serin's heal cannot crit, even with terrain and base chances at cap", () => {
    const g=boot();
    g.run('camp(10,"aurorasea"); state.gold=25; state.shopCandidates=["serin"]; choose("serin"); state.party[0].hp=25; state.party[1].crit=.85;');
    assert.equal(g.read('critLabel("serin")'),"CRIT 90% (기본 85% · 상한)");
    assert.equal(g.read('oneSwing("serin",0)').crit,false);
    assert.deepEqual(g.read("state.battleStats.serin"),{dmg:0,heal:29});
  });
}
