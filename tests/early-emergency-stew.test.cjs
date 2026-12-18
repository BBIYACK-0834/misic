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


const json=(g,src)=>JSON.parse(g.run("JSON.stringify("+src+")"));
function install(g){
  g.run(`
    function demoPot(ids) {
      switchTab("cook");
      for(const id of ids){
        const raws=state.bag.filter(x=>!x.isDish&&!x.isSpoiled);
        const n=raws.findIndex(i=>typeof id==='number'?i.uid===id:i.baseId===id);
        if(n<0)throw Error("No raw "+id);
        el.cookIngGrid.children[n].click();
      }
      return {title:el.potResultBox.innerHTML,emergency:el.potResultBox.children[0]?.textContent||null};
    }
    function makeFood(ids,useEmergency) {
      const menu=demoPot(ids), had=state.cooksLeftThisStage;
      const alternate=el.potResultBox.children.find(x=>x.textContent?.includes("응급 전골"));
      if(useEmergency&&alternate)alternate.click(); else el.btnCookNow.click();
      const meal=state.bag.find(i=>i.uid===state.selectedBagUid);
      if(!(meal?.isDish)||had!==state.cooksLeftThisStage+1)throw Error("Cook did not consume a legal use");
      return {meal,menu,used:!!(useEmergency&&alternate)};
    }
    function unlockStew(){
      camp(1,"saltflats");
      addIngredientToBag("salt_scallop");
      addIngredientToBag("salt_scallop");
      return makeFood(["salt_scallop","salt_scallop"],false).meal.baseDishName;
    }
    function unlockNativeRecipe(biome) {
      camp(1,biome);
      state.bag=[];
      const ids=BIOMES[biome].monsters.slice(0,2).map(m=>m.dropTable.common);
      for(const id of ids)addIngredientToBag(id);
      return makeFood(ids,false).meal.baseDishName;
    }
    function bites(food){
      const b=state.party[0];
      const before=b.hp;
      feedMember(b.id,food.uid);
      return b.hp-before;
    }
    function partyState(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness,p.passives.map(i=>i.id)]);
    }
    function bagState(){
      return state.bag.map(x=>[x.baseId||x.baseDishName,x.qty,x.freshness,!!x.isPrime]);
    }
    function matchingPair(){
      const raws=state.bag.filter(i=>!i.isDish&&!i.isSpoiled);
      const q=(i)=>isFermentPeak(i)?4:i.freshness;
      raws.sort((a,b)=>q(b)-q(a));
      for(const a of raws)for(const b of raws){
        if(a.cat!==b.cat)continue;
        if(a.uid===b.uid&&a.qty<2)continue;
        if(a.baseId===b.baseId&&a!==b)continue;
        return [a.uid,b.uid];
      }
      const a=raws[0],b=raws.find(i=>i.cat!==a?.cat);
      return a&&b?[a.uid,b.uid]:null;
    }
    function feedBestRaw(p){
      const raws=state.bag.filter(x=>!x.isSpoiled&&!x.isDish);
      raws.sort((a,b)=>(b.def*3+b.atk*2+b.hp*.1)-(a.def*3+a.atk*2+a.hp*.1));
      const food=raws[0];
      if(food&&p.fullness<2){feedMember(p.id,food.uid);return [food.baseId,food.isPrime];}
      return null;
    }
  `);return g;
}
function match(boot,biome,seed,{threshold=.65,support=false,choice="signature",end=8,learn=true}={}){
  const g=install(boot());
  if(learn)g.run("unlockStew();unlockNativeRecipe("+JSON.stringify(biome)+")");
  g.run("startInBiome("+JSON.stringify(biome)+")");
  const stages=[];
  for(let i=1;i<=end;i++){
    if(g.run("state.phase")!=="prep")break;
    if(support&&i>=2)g.run("if(state.party.length===1&&state.shopCandidates.includes('serin')&&state.gold>=25)choose('serin');");
    const before=json(g,"partyState()");
    const bag=json(g,"bagState()");
    const eating=json(g,`(function(){
      const p=state.party[0], pair=matchingPair();
      if (p.hp/p.maxHp < THRESHOLD && pair) {
        const m=pair.map(uid=>state.bag.find(i=>i.uid===uid&&!i.isSpoiled));
        const sig=getRecipeResult(...m);
        if(CHOICE==="raw-when-nonhealing"&&!sig.healPct&&!sig.partyHealPct){
          return {raw:[feedBestRaw(p),feedBestRaw(p)]};
        }
        const {meal,used}=makeFood(pair,CHOICE==="emergency"&&!sig.healPct&&!sig.partyHealPct);
        return {dish:meal.baseDishName,quality:meal.qualityLabel,heal:bites(meal),replaced:used,signature:sig.name,pair:m.map(i=>i.baseId)};
      }
      if(state.stage>=2) return {raw:[feedBestRaw(p),feedBestRaw(p)]};
      return {};
    })()`.replace("THRESHOLD",threshold.toString()).replaceAll("CHOICE",JSON.stringify(choice)));
    const prepared=json(g,"partyState()");
    const tick=(seed+Math.imul(i,0x9e3779b1))>>>0;
    const result=json(g,"fight("+tick+")");
    let next=null;
    if(result.phase==="transition"){
      g.run("state.visitedEvents.add(state.stage+1);state.biomeTransitionDone.add(state.stage+1);setSeed("+((tick^0x2a5152fd)>>>0)+");testSettle();");
      next=json(g,"({party:partyState(),bag:bagState(),gold:state.gold})");
    }
    stages.push({floor:i,before,bag,eating,prepared,result,next});
    if(!next)break;
  }
  return stages;
}
const fixtures={
   saltflats:["salt_scallop","smoked_eel"],
   caldera:["onsen_yolk","ember_husk"],
   crevasse:["aged_loin","frost_nerve"],
   cloudsea:["cloud_breast","zephyr_fin"]
};
function lay(g,floor,biome,prelearn=true){
  if(prelearn)assert.equal(g.run("unlockStew()"),"야전 미식 전골");
  g.run("state.bag=[]; state.potUids=[null,null]; camp("+floor+","+JSON.stringify(biome)+"); state.party[0].hp=45;");
  for(const id of fixtures[biome])g.run("addIngredientToBag("+JSON.stringify(id)+");");
}
if(require.main===module){
 test("without prior stew discovery, a blind unrelated recipe shows no extra button or spoiler",()=>{
  const g=install(boot());lay(g,3,"caldera",false);
  const menu=json(g,"demoPot("+JSON.stringify(fixtures.caldera)+")");
  assert.match(menu.title,/미지의 요리/);
  assert.equal(menu.emergency,null);
  assert.equal(g.run("state.discoveredDishes.size"),0);
 });
 test("an already known emergency stew is a separate player choice; inputs and one cook still apply",()=>{
  const g=install(boot());lay(g,3,"caldera");
  const menu=json(g,"demoPot("+JSON.stringify(fixtures.caldera)+")");
  assert.match(menu.title,/미지의 요리/);
  assert.match(menu.emergency,/초반 응급 전골.*먹은 헌터 회복 \/ 증강 없음/);
  g.run("el.potResultBox.children[0].click();");
  const stew=json(g,"state.bag[0]");
  assert.equal(stew.baseDishName,"야전 미식 전골");
  assert.equal(g.run("state.cooksLeftThisStage"),0);
  assert.equal(g.run("state.bag.length"),1);
  assert.equal(g.run("state.discoveredDishes.size"),1);
  assert.equal(stew.augment,null);
  assert.equal(g.run("bites(state.bag[0])"),Math.round((195+stew.hp)*stew.healPct));
  assert.equal(g.run("state.bag.length"),0);
 });
 test("signature method, same-tag recovery and post-first chapter obey the base rules",()=>{
  const g=install(boot());lay(g,10,"saltflats");
  const normal=json(g,"makeFood("+JSON.stringify(fixtures.saltflats)+",false)");
  assert.equal(normal.meal.baseDishName,"결정 젤리 냉채");
  assert.equal(normal.meal.augment.id,"aug_frostguard");
  lay(g,11,"saltflats");
  const menu=json(g,"demoPot("+JSON.stringify(fixtures.saltflats)+")");
  assert.equal(menu.emergency,null);
  assert.equal(g.run("state.cooksLeftThisStage"),1);
  g.run('cookNow("emergency")');
  assert.equal(g.run("state.cooksLeftThisStage"),1);
  assert.equal(g.run("state.bag.length"),2);
  g.run("el.btnCookNow.click()");
  assert.equal(g.run("state.bag[0].baseDishName"),"결정 젤리 냉채");
 });
 test("the alternate needs camp planning and cannot create a ninth bag slot",()=>{
  const g=install(boot());lay(g,6,"saltflats");
  g.run('addIngredientToBag("salt_scallop");addIngredientToBag("smoked_eel");');
  for(const id of ["onsen_yolk","ember_husk","frost_nerve","aged_loin","cinder_nectar","obsidian_rib"])g.run("addIngredientToBag("+JSON.stringify(id)+");");
  assert.equal(g.run("state.bag.length"),8);
  assert.equal(json(g,"demoPot("+JSON.stringify(fixtures.saltflats)+")").emergency,null);
  g.run('cookNow("emergency")');
  assert.equal(g.run("state.cooksLeftThisStage"),1);
  assert.equal(g.run("state.bag.length"),8);
  g.run('const u=state.bag.find(i=>i.baseId==="aged_loin").uid; sellItem(u); beginBattle(); renderCookTab();');
  assert.equal(g.run("state.phase"),"battle");
  assert.equal(g.run("el.potResultBox.children.length"),0);
  g.run('cookNow("emergency")');
  assert.equal(g.run("state.cooksLeftThisStage"),1);
 });

}
module.exports={boot,install,match};
