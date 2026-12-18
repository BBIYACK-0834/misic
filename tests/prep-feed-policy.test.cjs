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
  Object.assign(ctx,{testSettle() {
    const item=[...timers].find(([,t])=>t.delay===750);
    if(!item) throw Error("No victory timer");
    timers.delete(item[0]);item[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="caldera") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      Math.random=()=>.9; enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed); beginBattle();
      let steps=0;
      while(state.phase==="battle"&&steps++<5400) {
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,steps,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function choose(id) {
      switchTab("shop");
      const j=state.shopCandidates.indexOf(id);
      if(j<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[j].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function startInBiome(id) {
      const i=Object.keys(BIOMES).indexOf(id);
      if(i<0)throw Error("unknown biome "+id);
      const candidates=Object.keys(BIOMES).length;
      let n=0;
      Math.random=()=>n++===0?(i+.25)/candidates:.9;
      startNewRun();
      if(state.phase==="biomeChoice")el.biomeChoiceCards.children[0].click();
      if(state.biomeId!==id||state.phase!=="prep")throw Error("wrong biome");
    }
    function team() {
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.fullness,p.eaten,p.passives.map(v=>[v.id,v.stacks])]);
    }
    function cook(ingredients) {
      switchTab("cook");
      const raws=()=>state.bag.filter(x=>!x.isDish&&!x.isSpoiled);
      const used=new Set();
      for (const id of ingredients) {
        let i=raws().findIndex(x=>x.baseId===id&&!used.has(x.uid));
        if(i<0)i=raws().findIndex(x=>x.baseId===id&&x.qty>=2);
        if(i<0)throw Error("recipe fixture missing actual raw");
        used.add(raws()[i].uid);
        el.cookIngGrid.children[i].click();
      }
      el.btnCookNow.click();
      const d=state.bag.find(x=>x.uid===state.selectedBagUid&&x.isDish);
      if(!d) throw Error("cook entry failed");
      return d;
    }
    function feedViaParty(d,id="bardo") {
      state.selectedBagUid=d.uid;
      switchTab("party");
      const i=state.party.findIndex(p=>p.id===id);
      el.partyGrid.children[i].click();
      return !state.bag.some(x=>x.uid===d.uid);
    }
    function fightPolicy(seed,kind,d=null,level=.52) {
      setSeed(seed);beginBattle();
      const openingHp=state.party[0].hp;
      let hitAttempt=null,steps=0;
      while(state.phase==="battle"&&steps++<5400){
        const h=state.party[0];
        if(kind==="live"&&d&&!hitAttempt&&h.hp>0&&h.hp<openingHp&&h.hp/h.maxHp<=level) {
          const before=team(),foes=state.enemies.filter(e=>e.hp>0).map(e=>[e.sprite,e.hp]);
          const did=feedViaParty(d);
          hitAttempt={before,foes,step:steps,after:team(),did};
        }
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid arena geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,steps,team:team(),hitAttempt,drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function natural(seed,biome="sporemire",kind="live",floor=5,level=.52,last=floor){
      startInBiome(biome);
      const ids=BIOMES[biome].monsters.map(e=>e.dropTable.common);
      let dishUid=null, crafted=null, forcedPractice=null;
      const rounds=[];
      for(let f=1;f<=last;f++) {
        const seedF=(seed^Math.imul(f,1013904223))>>>0;
        let held=state.bag.find(x=>x.uid===dishUid);
        if(f===floor) {
          if(!held||held.isSpoiled)throw Error("invalid held meal at requested comparison floor");
          const before=team(),did=kind==="prep"&&feedViaParty(held);
          forcedPractice={before,after:team(),did,fresh:held.freshness};
        }
        const r=fightPolicy(seedF,f===floor?kind:"none",held,level);
        rounds.push(r);
        if(r.phase!=="transition"||f===last)break;
        Math.random=()=>.9;testSettle();
        if(f===1) {
          if(!state.bag.some(x=>x.baseId===ids[0])||!state.bag.some(x=>x.baseId===ids[1]))return {skip:"first battle did not drop both",first:r};
          const d=cook(ids);
          dishUid=d.uid;
          crafted={name:d.baseDishName,heal:d.healPct,partyHeal:d.partyHealPct,fresh:d.freshness,price:getSellPrice(d)};
          if(!(d.healPct>0||d.partyHealPct>0))throw Error("needs actual healing recipe");
        } else if(f+1!==floor) {
          const p=state.party[0];
          for(const item of [...state.bag].filter(x=>!x.isDish&&!x.isSpoiled))for(let i=item.qty;i>0&&p.fullness<2;i--)feedMember(p.id,item.uid);
        }
      }
      return {rounds,crafted,forcedPractice,stage:state.stage,phase:state.phase,stocked:state.bag.some(x=>x.uid===dishUid)};
    }
    function stagedPhase(phase,withDish=true) {
      startInBiome("sporemire");
      if(phase==="battle"){Math.random=()=>.6;beginBattle();}
      else state.phase=phase;
      for(const id of ["ferment_tongue","chitin_marrow"])addIngredientToBag(id);
      const food=withDish?cook(["ferment_tongue","chitin_marrow"]):state.bag[0];
      const p=state.party[0];
      p.hp=30;
      state.selectedBagUid=food.uid;
      renderPartyTab();renderBagTab();
      const note=el.quickFeedList.children.map(x=>x.textContent);
      const buttons=document.getElementById("detail-feed-btns").children;
      const b=buttons[buttons.length-1];
      return {p,food,b,note,card:el.partyGrid.children[0]};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  test("both real feeding surfaces are visibly unavailable during active fight, without consuming the plated food",()=>{
    const g=boot();g.run('const v=stagedPhase("battle");const old=team();');
    assert.equal(g.run("v.b.disabled"),true);
    assert.equal(g.run('v.card.className.includes("feedable")'),false);
    assert.ok(g.read("v.note").includes("전투 중 급여 불가"));
    g.run("v.card.click();v.b.click();feedMember(v.p.id,v.food.uid);");
    assert.deepEqual(g.read("team()"),g.read("old"));
    assert.equal(g.run("state.bag.some(x=>x.uid===v.food.uid)"),true);
  });
  test("old prep handlers still recheck at battle start, and result controls reopen",()=>{
    const g=boot();g.run('const v=stagedPhase("prep");const old=team();');
    assert.equal(g.run('v.card.className.includes("feedable")'),true);
    g.run("beginBattle();v.card.click();v.b.click();");
    assert.deepEqual(g.read("team()"),g.read("old"));
    assert.equal(g.run('el.quickFeedList.children.some(x=>x.textContent==="전투 중 급여 불가")'),true);
    g.run('state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);');
    assert.equal(g.run("state.phase"),"transition");
    assert.equal(g.run('el.partyGrid.children[0].className.includes("feedable")'),true);
    g.run("el.partyGrid.children[0].click();");
    assert.equal(g.run("state.bag.some(x=>x.uid===v.food.uid)"),false);
    assert.equal(g.run("v.p.fullness"),2);
    assert.ok(g.run("v.p.hp")>30);
  });
  test("ingredients and spoil remain untouched and no spoil RNG is consumed by the feed gate",()=>{
    const g=boot();g.run('const v=stagedPhase("battle",false);const old=team();');
    g.run('feedMember(v.p.id,v.food.uid);convertToSpoiled(v.food);let draws=0;Math.random=()=>{draws++;return .1;};feedMember(v.p.id,v.food.uid);');
    assert.deepEqual(g.read("team()"),g.read("old"));
    assert.equal(g.run("draws"),0);
    assert.equal(g.run("state.bag.some(x=>x.uid===v.food.uid&&x.isSpoiled)"),true);
  });
  test("cooking and selling and ground collection still work during active combat",()=>{
    const g=boot();g.run('const v=stagedPhase("battle");const before=state.gold;const value=getSellPrice(v.food);');
    assert.equal(g.run("state.cooksLeftThisStage"),0);
    g.run("sellItem(v.food.uid);spawnGroundDrop('chitin_marrow',790,230,false);collectDrop(state.groundDrops[0]);");
    assert.equal(g.run("state.gold"),g.run("before+value"));
    assert.equal(g.run('state.bag.some(x=>x.baseId==="chitin_marrow")'),true);
    assert.equal(g.run("state.groundDrops[0].collected"),true);
    assert.equal(g.run("state.phase"),"battle");
  });
  test("an actual Sporemire meal can be moved to prep without losing the following two fought clears",()=>{
    const g=boot();
    const b=g.read('natural(3041712678,"sporemire","live",4,.35,5)');
    const p=g.read('natural(3041712678,"sporemire","prep",4,.35,5)');
    assert.equal(p.crafted.name,"삭힌 발효 찜");
    assert.deepEqual(p.rounds.map(x=>x.team[0][1]),[169,125,84,136,135]);
    assert.deepEqual(p.rounds.map(x=>x.phase),Array(5).fill("transition"));
    assert.equal(b.rounds[3].hitAttempt.step,49);
    assert.equal(b.rounds[3].hitAttempt.did,false);
    assert.equal(b.rounds[3].phase,"ended");
    assert.equal(b.stocked,true);
  });
}
