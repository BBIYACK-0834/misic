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
  `);
  return { run };
}


const json=(g,x)=>JSON.parse(g.run("JSON.stringify("+x+")"));
const fixture=(g,floor,biome)=>g.run("camp("+floor+","+JSON.stringify(biome)+")");
const add=(g,id,prime=false)=>g.run("addIngredientToBag("+JSON.stringify(id)+","+prime+")");
const pick=(g,uid)=>g.run("addToPot("+uid+")");
const clickCook=(g)=>g.run("el.btnCookNow.click()");
const menu=(g)=>g.run("el.potResultBox.innerHTML");
const result=(g)=>json(g,"state.bag.find(x=>x.uid===state.selectedBagUid)");
const choosePair=(g,pair,preference="fresh")=>{
  const candidates=json(g,"state.bag.filter(i=>!i.isSpoiled&&!i.isDish)");
  const rank=(i)=>i.cat==="ferment"&&i.freshness===1?4:i.freshness;
  const ordered=pair.map(id=>candidates.filter(i=>i.baseId===id).sort((a,b)=>preference==="fresh"?rank(b)-rank(a):rank(a)-rank(b)));
  for(const a of ordered[0])for(const b of ordered[1]){
    if(a.uid===b.uid&&a.qty<2)continue;return [a.uid,b.uid];
  }
  return null;
};
const make=(g,pair,preference)=>{
  const ids=choosePair(g,pair,preference);assert.ok(ids);
  for(const id of ids)pick(g,id);
  const before=menu(g);clickCook(g);
  const dish=result(g);assert.ok(dish?.isDish);
  return {before,dish};
};
const learn=(g,biome,pair)=>{
  fixture(g,1,biome);
  for(const id of pair)add(g,id);
  return make(g,pair);
};
const dine=(g,uid,index=0)=>g.run("switchTab('bag');state.selectedBagUid="+uid+";document.getElementById('detail-feed-btns').innerHTML='';renderBagTab();document.getElementById('detail-feed-btns').children["+index+"].click()");
const clear=(g,seed)=>{
  const fight=json(g,"fight("+seed+")");
  if(fight.phase==="transition")g.run("Math.random=()=>.9;testSettle()");
  return fight;
};
const pairs={
  prismcavern:["quartz_plate","prism_roe"],
  sapforest:["amber_sap","nectar_fig"],
  sporemire:["chitin_marrow","ferment_tongue"],
  geysermarsh:["pressure_jowl","mineral_crop"],
};
const quote=(html)=> Number(html.match(/최대 HP의 ([\d.]+)% 회복/)?.[1])||null;
const snapshot=(g)=>json(g,"({phase:state.phase,stage:state.stage,gold:state.gold,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.def,p.eaten,p.fullness]),bag:state.bag,stat:state.battleStats})");
function sample(boot,biome,seed,until,policy="fresh",feed=true){
  const g=boot(),pair=pairs[biome];
  learn(g,biome,pair);
  g.run("startInBiome("+JSON.stringify(biome)+")");
  const prior=[];
  for(let i=1;i<until;i++){
    if(g.run("state.stage")!==i)return {prior};
    if(i>=2){
      // Spend one spare native ingredient before progressing, leaving one of each for cooking if possible.
      g.run("const stash"+i+"=state.bag.filter(x=>!x.isDish&&!x.isSpoiled);const spare"+i+"=stash"+i+".find(item=>stash"+i+".some(o=>o!==item&&o.baseId===item.baseId)||item.qty>1);if(spare"+i+")feedMember('bardo',spare"+i+".uid);");
    }
    const c=clear(g,(seed+Math.imul(i,0x9e3779b1))>>>0); prior.push(c);
    if(c.phase!=="transition")return {prior};
  }
  if(!choosePair(g,pair,policy))return {prior};
  const before=snapshot(g), m=make(g,pair,policy);
  const hpBeforeFeed=g.run("state.party[0].hp");
  if(feed)dine(g,m.dish.uid);
  const after=snapshot(g);
  const battle=clear(g,(seed+Math.imul(until,0x9e3779b1))>>>0);
  return {prior,before,after,heal:after.party[0][1]-hpBeforeFeed,battle,quality:m.dish.qualityLabel,advertised:quote(m.before),stored:m.dish.healPct||m.dish.partyHealPct};
}

if(require.main===module){
 test("known native soup quotes stale and fresh tiers; blind discovery and state stay intact",()=>{
   for(const [age,want,q] of [[0,56,"★★★"],[1,45,"★★"]]){
     const g=boot(); const pair=pairs.prismcavern;
     const known=learn(g,"prismcavern",pair);
     assert.match(known.before,/미지의 요리/);
     assert.doesNotMatch(known.before,/지금 조리·급여/);
     fixture(g,3,"prismcavern");
     for(const id of pair)add(g,id);
     for(let n=0;n<age;n++)g.run("decayIngredientFreshness()");
     const ids=choosePair(g,pair);assert.ok(ids);
     for(const id of ids)pick(g,id);
     const before=snapshot(g);
     g.run("renderCookTab(); renderCookTab()");
     assert.deepEqual(snapshot(g),before);
     assert.equal(quote(menu(g)),want);
     clickCook(g);
     const dish=result(g);
     assert.equal(dish.qualityLabel,q);
     assert.equal(dish.healPct,want/100);
     g.run("state.party[0].hp=30");
     dine(g,dish.uid);
     assert.equal(g.run("state.party[0].hp-30"),Math.round(g.run("state.party[0].maxHp")*want/100));
   }
 });
 test("two expiry-one nonferments can yield a genuine one-star soup",()=>{
    const g=boot(),pair=pairs.prismcavern;
    learn(g,"prismcavern",pair);
    fixture(g,3,"prismcavern");
    add(g,pair[0]);g.run("decayIngredientFreshness();decayIngredientFreshness();");
    add(g,pair[1]);g.run("decayIngredientFreshness();");
    const m=make(g,pair);
    assert.equal(m.dish.qualityLabel,"★");
    assert.equal(quote(m.before),36);
    assert.equal(m.dish.healPct,.36);
    assert.match(m.before,/최소 12 HP/);
 });
 test("sapforest quote includes regional healing but not a future aging peak; stored recipe and aged feed stay unchanged",()=>{
    const g=boot(),pair=pairs.sapforest;
    learn(g,"sapforest",pair);
    fixture(g,31,"sapforest");
    add(g,pair[0]);add(g,pair[1]);
    const m=make(g,pair);
    assert.equal(m.dish.qualityLabel,"★★★");
    assert.equal(m.dish.healPct,.38);
    assert.equal(quote(m.before),47.5);
    assert.equal(m.dish.freshness,4);
    g.run("state.party[0].hp=1");
    dine(g,m.dish.uid);
    assert.equal(g.run("state.party[0].hp"),1+Math.round(g.run("state.party[0].maxHp")*.475));
    fixture(g,32,"sapforest");
    for(const id of pair)add(g,id);
    const later=make(g,pair);
    g.run("decayIngredientFreshness();decayIngredientFreshness();decayIngredientFreshness();state.party[0].hp=1;");
    dine(g,later.dish.uid);
    assert.equal(g.run("state.party[0].hp"),1+Math.round(g.run("state.party[0].maxHp")*.76));
 });
 test("team recovery quote excludes fallen, caps healthy recipients, and preserves Mina's separate passive",()=>{
    const g=boot(),pair=pairs.geysermarsh;
    learn(g,"geysermarsh",pair);
    fixture(g,5,"geysermarsh");
    g.run("state.gold=140;state.shopCandidates=['mina','kain','serin'];");
    assert.equal(g.run("choose('mina')&&choose('kain')&&choose('serin')"),true);
    g.run("state.party[0].hp=50;state.party[1].hp=32;state.party[2].hp=0;");
    for(const id of pair)add(g,id,true);
    const m=make(g,pair);assert.match(m.before,/생존 파티원 각각/);
    assert.equal(quote(m.before),31);
    assert.match(m.before,/최소 10 HP/);
    dine(g,m.dish.uid,1);
    assert.equal(g.run("state.party[0].hp"),50+25+Math.round(195*.31));
    assert.equal(g.run("state.party[1].hp"),32+25+Math.round(g.run("state.party[1].maxHp")*.31));
    assert.equal(g.run("state.party[2].hp"),0);
    assert.equal(g.run("state.party[3].hp"),115);
 });
 test("normal recipe has no recovery line, and generic emergency stew previews its own scaled rate",()=>{
    const g=boot();
    const non=["smoked_eel","salt_scallop"];
    learn(g,"saltflats",non);
    fixture(g,3,"saltflats");
    for(const id of non)add(g,id);
    const a=make(g,non);
    assert.doesNotMatch(a.before,/지금 조리·급여/);
    const stew=["salt_scallop","salt_scallop"];learn(g,"saltflats",stew);
    fixture(g,4,"saltflats");
    for(const id of stew)add(g,id);
    const b=make(g,stew);
    assert.equal(quote(b.before),31);
    assert.equal(b.dish.healPct,.31);
 });
}
module.exports={boot,sample,pairs,quote,fixture,add,make,dine,snapshot,clear};
