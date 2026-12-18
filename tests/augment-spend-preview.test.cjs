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
  Object.assign(ctx,{ testSettle() {
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("Missing victory timer");
    timers.delete(entry[0]);entry[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="saltflats") {
      if(!BIOMES[biome])throw Error("unknown actual biome "+biome);
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function offer(id) {
      state.shopCandidates=[id];
      switchTab("shop");
      return el.shopCards.children[0];
    }
    function buy(id) {
      offer(id).querySelector(".shop-buy-btn").click();
      if (!state.party.some(p=>p.id===id)) throw Error("real paid hire failed for " + id);
    }
    function handover(from,to) {
      const idx=state.party.findIndex(p=>p.id===from);
      if(idx<0||state.party[idx].eaten<3||state.party[idx].hp<=0)throw Error("invalid satisfied-donor fixture");
      offer(to).querySelector(".shop-inherit-btn").click();
      el.inheritList.children[idx].click();
      if(state.party[idx].id!==to)throw Error("real paid inheritance failed for " + to);
    }
    function feedRaw(id,ingredient,prime=false) {
      addIngredientToBag(ingredient,prime);
      const item=state.bag.find(x=>x.baseId===ingredient&&!x.isSpoiled&&!x.isDish&&x.isPrime===prime);
      if(!item)throw Error("raw unavailable");
      feedMember(id,item.uid);
      if(state.bag.some(x=>x.uid===item.uid))throw Error("raw not eaten");
    }
    function cookHeld(ids, name) {
      for(const ingredient of ids)addIngredientToBag(ingredient);
      switchTab("cook");
      for(const ingredient of ids){
        const i=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).findIndex(x=>x.baseId===ingredient);
        el.cookIngGrid.children[i].click();
      }
      el.btnCookNow.click();
      const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(dish?.baseDishName!==name)throw Error("expected authored dish " + name);
      return dish;
    }
    function cookStew() {
      return cookHeld(["obsidian_rib","cinder_nectar"],"발광 심해 스튜");
    }
    function cookFerment() {
      return cookHeld(["ferment_tongue","chitin_marrow"],"삭힌 발효 찜");
    }
    function feedStew(id) {
      const dish=cookStew();
      feedMember(id,dish.uid);
      if(state.bag.some(x=>x.uid===dish.uid))throw Error("stew not eaten");
    }
    function prepare(stacks=2,nova=true,floor=24,biome="obsidianpeak",extra=1) {
      // Staged shop offers, earned-gold budget and held ingredients; no fabricated
      // battle stats, food passives or resonances. Each meal and exchange is paid via UI.
      Math.random=()=>.9;startNewRun();
      camp(8,"saltflats"); state.gold=150;
      buy("kain");buy("serin");
      for(let f=8;f<=11;f++){
        camp(f,"saltflats");
        feedRaw("bardo","salt_scallop");
        if(extra>1)feedRaw("bardo","salt_scallop",true);
        feedRaw("kain",f%2 ? "smoked_eel":"ember_husk");
        if(extra>0)feedRaw("serin","onsen_yolk");
      }
      if(nova)handover("kain","bram");
      for(let f=12;f<=14;f++){
        camp(f,"caldera");
        feedRaw("bardo","onsen_yolk");
        if(extra>1)feedRaw("bardo","chitin_marrow");
        if(nova)feedRaw("bram","ember_husk");
        if(extra>0)feedRaw("serin","ember_husk");
      }
      if(nova)handover("bram","luna");
      const id=nova?"luna":"kain";
      for(let f=15;f<15+stacks;f++){camp(f,"obsidianpeak");feedStew(id);}
      for(let f=15+stacks;extra>0&&f<floor;f++){
        camp(f,biome);
        feedRaw("bardo",biome==="obsidianpeak"?"chitin_marrow":"salt_scallop");
        if(extra>1)feedRaw("bardo","onsen_yolk",true);
        if(f%2===0)feedRaw("serin","ember_husk");
        else feedRaw(id,nova?"obsidian_rib":"smoked_eel");
      }
      camp(floor,biome);
      const unit=state.party.find(p=>p.id===id);
      if(hasPassive(unit,"res_nova")!==nova||getPassiveStacks(unit,"aug_splash")!==stacks)throw Error("wrong dish/resonance setup "+JSON.stringify([unit.passives,stacks,state.stage]));
      return unit;
    }
    function profile(unit) {
      return {id:unit.id,hp:unit.hp,maxHp:unit.maxHp,atk:unit.atk,def:unit.def,spd:unit.spd,crit:unit.crit,
        passives:unit.passives.map(v=>[v.id,v.stacks??null,v.label])};
    }
    function exact(stacks,nova=true,single=false) {
      const unit=prepare(stacks,nova,24,"saltflats",0);
      const setup=profile(unit);
      [unit.x,unit.y]=[710,235];
      const targets=state.enemies;
      if(single)state.enemies=targets.slice(0,1);
      state.enemies.forEach((e,i)=>{e.x=750+i*43;e.y=235+i*6;});
      const before=state.enemies.map(e=>e.hp);
      state.battleStats[unit.id]={dmg:0,heal:0};
      Math.random=()=>.5;
      partyAct(unit);
      const dmg=state.enemies.map((e,i)=>before[i]-e.hp);
      return {dmg,setup,gold:state.gold,effect:state.battleStats[unit.id]};
    }
    function replay(seed,stacks=2,nova=true,floor=24,biome="obsidianpeak",extra=1) {
      const u=prepare(stacks,nova,floor,biome,extra);
      const setup=state.party.map(profile);
      setSeed(seed);beginBattle();
      let frames=0,firstSplash=null,splash=0,w1=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        const hits=state.floatTexts.filter(x=>x.text.startsWith("✨-"));
        if(firstSplash===null&&hits.length)firstSplash=Number(hits[0].text.slice(2));
        splash+=hits.reduce((sum,x)=>sum+Number(x.text.slice(2)),0);
        if(state.subWave===1)w1=frames;
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,w1,firstSplash,splash,hp:state.party.map(p=>[p.id,p.hp]),dead:state.party.filter(p=>p.hp<=0).length,
        wave:state.subWave,foes:state.enemies.filter(p=>p.hp>0).length,setup,damage:state.battleStats[u.id]?.dmg};
    }
    function previewCards() {
      renderPartyTab();
      renderBagTab();
      return {party:el.partyGrid.children.slice(0,state.party.length).map(x=>x.innerHTML),
        bag:document.getElementById("detail-feed-btns").children.slice(-state.party.length).map(x=>x.textContent)};
    }
    function inspectAndChoose(seed,stacks=6,nova=false,decision="feed") {
      const u=prepare(stacks,nova,24,"saltflats",1);
      state.gold=44;
      const d=cookStew();
      const cards=previewCards(), price=getSellPrice(d);
      const setup=profile(u), cost=getNextRecruitCost();
      if(decision==="feed")feedMember(u.id,d.uid);
      if(decision==="sell")sellItem(d.uid);
      const canHire=state.gold>=cost, goldBeforeHire=state.gold;
      if(decision==="sell"&&canHire)buy("mina");
      setSeed(seed);beginBattle();
      const float=[];
      let ticks=0;
      while(state.phase==="battle"&&ticks++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        const text=state.floatTexts.find(t=>t.text.startsWith("✨-"));
        if(text&&float.length===0)float.push(text.text);
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {cards,price,cost,setup,goldBeforeHire,canHire,party:state.party.map(profile),phase:state.phase,ticks,float,gold:state.gold};
    }
    function fermentFixture(stacks=6) {
      Math.random=()=>.9;startNewRun();
      for(let f=15;f<15+stacks;f++){camp(f,"sporemire");const d=cookFerment();feedMember("bardo",d.uid);}
      camp(22,"saltflats");
      const d=cookFerment();
      return {u:state.party[0],d};
    }
    function exactFerment(stacks,feedLast=false){
      const {u,d}=fermentFixture(stacks);
      if(feedLast)feedMember(u.id,d.uid);
      u.hp=30;
      [u.x,u.y]=[710,235];
      const targets=state.enemies;state.enemies=targets.slice(0,1);
      state.enemies[0].x=750;state.enemies[0].y=235;
      state.battleStats[u.id]={dmg:0,heal:0};
      Math.random=()=>.5;partyAct(u);
      return {effect:state.battleStats[u.id],stacks:getPassiveStacks(u,"aug_ferment"),hp:u.hp};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  test("actual two food-feeding surfaces preview sixth-stew partial gain and seventh-stew cap by recipient",()=>{
    for(const [n,expect] of [[5,"60% → 65%"],[6,"65% → 65% (상한)"]]){
      const g=boot();g.run(`prepare(${n},false,24,"saltflats",1);const dish=cookStew();`);
      const t=g.read("previewCards()");
      assert.ok(t.party[1].includes("심해 파장 "+expect));
      assert.ok(t.bag[1].includes("심해 파장 "+expect));
      assert.match(t.party[0],/심해 파장 0% → 12%/);
      assert.match(t.bag[0],/심해 파장 0% → 12%/);
      assert.equal(g.run('state.bag.some(x=>x.uid===dish.uid)'),true);
      assert.equal(g.run('state.party[1].fullness'),0);
    }
  });
  test("the party card and actual damage show the same capped splash ratio, not a second guaranteed flat damage number",()=>{
    const g=boot();g.run('prepare(7,false,24,"saltflats",0);');
    const party=g.read("previewCards()").party[1];
    assert.match(party,/×7 · 심해 파장 65%/);
    const hits=g.read("exact(7,false).dmg");
    assert.deepEqual(hits.slice(1),Array(5).fill(Math.round(hits[0]*.65)));
  });
  test("the first stew on an actual paid Nova heir is identified as superseded on both screens",()=>{
    const g=boot();g.run('prepare(0,true,24,"saltflats",1);cookStew();');
    const t=g.read("previewCards()");
    assert.match(t.party[1],/심해 파장 75% → 75% \(초신성 우선\)/);
    assert.match(t.bag[1],/심해 파장 75% → 75% \(초신성 우선\)/);
    assert.ok(t.party[2].includes("심해 파장 0% → 12%"));
    const hits=g.read("exact(2,true).dmg");
    assert.deepEqual(hits.slice(1),Array(5).fill(Math.round(hits[0]*.75)));
  });
  test("ferment preview tops out at 45%; another meal still increases ATK and may increase effective HP restored",()=>{
    const g=boot();
    for(const [n,label] of [[5,"40% → 45%"],[6,"45% → 45% (상한)"]]){
      g.run(`fermentFixture(${n});`);
      const t=g.read("previewCards()");
      assert.ok(t.party[0].includes("흡혈 "+label));
      assert.ok(t.bag[0].includes("흡혈 "+label));
    }
    const a=g.read("exactFerment(6)"),b=g.read("exactFerment(6,true)");
    assert.equal(a.effect.heal,Math.round(a.effect.dmg*.45));
    assert.equal(b.effect.heal,Math.round(b.effect.dmg*.45));
    assert.ok(b.effect.dmg>a.effect.dmg);
    assert.ok(b.effect.heal>a.effect.heal);
  });
  test("cap labels do not suggest a meal for a fallen or full hunter or ordinary raw food",()=>{
    const g=boot();
    g.run('prepare(6,false,24,"saltflats",0);const dish=cookStew();const u=state.party[1];');
    const p=()=>g.read("previewCards()");
    g.run("u.hp=0");
    assert.doesNotMatch(p().bag[1],/65%/);
    assert.doesNotMatch(p().party[1],/p-feed-effect/);
    g.run("u.hp=1;u.fullness=1");
    assert.doesNotMatch(p().bag[1],/65%/);
    g.run('u.fullness=0;addIngredientToBag("salt_scallop");state.selectedBagUid=state.bag.find(x=>x.baseId==="salt_scallop").uid;');
    assert.doesNotMatch(p().bag[1],/65%/);
  });
  test("clicking the capped party feed still consumes normally and grants the full plated stats",()=>{
    const g=boot();g.run('prepare(6,false,24,"saltflats",0);const u=state.party[1];const dish=cookStew();');
    const before=g.read("[u.atk,u.maxHp,dish.atk,dish.hp]");
    g.run("previewCards();el.partyGrid.children[1].click()");
    assert.deepEqual(g.read('[u.atk,u.maxHp,u.fullness,getPassiveStacks(u,"aug_splash"),state.bag.some(x=>x.uid===dish.uid)]'),
      [before[0]+before[2],before[1]+before[3],2,7,false]);
  });
  test("without spending it on a capped holder, selling this dish crosses the actual paid 70G hire threshold",()=>{
    const g=boot(),x=g.read('inspectAndChoose(1013904226,6,false,"feed")'),y=g.read('inspectAndChoose(1013904226,6,false,"sell")');
    assert.equal(x.cost,70);
    assert.equal(x.price,83);
    assert.deepEqual([x.goldBeforeHire,x.canHire,y.goldBeforeHire,y.canHire],[44,false,127,true]);
    assert.ok(y.party.some(x=>x.id==="mina"));
    assert.equal(x.phase,"transition");
    assert.equal(y.phase,"transition");
  });
}
