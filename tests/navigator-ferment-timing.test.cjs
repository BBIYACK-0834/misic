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
function install(g){
  g.run(`
    const harvest=[];
    const realCollect=collectDrop;
    collectDrop=function(drop) {
      if(drop.collected)return realCollect(drop);
      const base=INGREDIENTS[drop.ingId], withMarco=state.party.some(p=>p.humanType==="marco"&&p.hp>0);
      const bagCount=state.bag.filter(x=>x.baseId===base.id&&!!x.isPrime===drop.isPrime&&!x.isSpoiled).reduce((s,x)=>s+x.qty,0);
      realCollect(drop);
      if(base.cat!=="ferment")return;
      const bag=state.bag.filter(x=>x.baseId===base.id&&!!x.isPrime===drop.isPrime&&!x.isSpoiled);
      const stored=bag.reduce((s,x)=>s+x.qty,0)>bagCount;
      harvest.push({stage:state.stage,id:base.id,prime:drop.isPrime,withMarco,stored,shelf:stored?Math.max(...bag.map(i=>i.freshness)):null});
    };
    function takeMarco(){
      if(state.party.some(p=>p.id==="marco")||!state.shopCandidates.includes("marco"))return false;
      if(state.gold<25){
        const spare=state.bag.filter(x=>!x.isDish&&!x.isSpoiled&&x.cat!=="ferment"&&state.gold+getSellPrice(x)>=25).sort((a,b)=>getSellPrice(a)-getSellPrice(b))[0];
        if(spare)sellItem(spare.uid);
      }
      return choose("marco");
    }
    function chooseFermentMode(){
      switchTab("bag");
      const button=el.bagDetailPanel.children.find(x=>x.id==="btn-navigator-ferment");
      if(!button)return false;
      button.click();
      return state.fastNavigatorFerment;
    }
    function peakActions(policy) {
      const p=state.party.find(x=>x.id==="bardo")||state.party[0];
      const records=[];
      if(policy==="sell-even"&&state.stage%2!==0)return records;
      for(const x of [...state.bag]){
        if(x.isDish||!isFermentPeak(x))continue;
        if(policy!=="feed"){
          const n=x.qty;
          for(let i=0;i<n;i++){
            const proceeds=getSellPrice(x), prior=state.gold;sellItem(x.uid);
            if(state.gold-prior!==proceeds)throw Error("Actual sale failed");
            records.push({id:x.baseId,prime:x.isPrime,proceeds});
          }
        }else{
          for(let i=0;i<x.qty+1 && p.fullness<2;i++){
            if(!state.bag.some(j=>j.uid===x.uid))break;
            const prior=p.eaten;feedMember(p.id,x.uid);
            if(p.eaten!==prior+1)throw Error("Actual feeding failed");
            records.push({id:x.baseId,prime:x.isPrime,proceeds:0});
          }
        }
      }
      return records;
    }
    function buyThird(){
      if(state.party.length!==2||!state.party.some(p=>p.id==="marco")||state.gold<45)return null;
      const offer=["serin","kain","bram","arin","mina","luna"].find(id=>state.shopCandidates.includes(id));
      return offer&&choose(offer)?offer:null;
    }
    function sellUnripeForThird() {
      if(state.party.length!==2||!state.party.some(p=>p.id==="marco")||state.gold>=45||!state.shopCandidates.length)return 0;
      const x=state.bag.filter(i=>!i.isDish&&!i.isSpoiled&&i.cat==="ferment"&&!isFermentPeak(i)&&state.gold+getSellPrice(i)>=45)
        .sort((a,b)=>getSellPrice(a)-getSellPrice(b))[0];
      if(!x)return 0;
      const amount=getSellPrice(x);sellItem(x.uid);return amount;
    }
    function feedDefenders(){
      const p=state.party.find(x=>x.id==="bardo")||state.party[0];
      const raw=state.bag.filter(x=>!x.isDish&&!x.isSpoiled&&x.cat!=="ferment")
        .sort((a,b)=>(b.def*3+b.atk*2+b.hp*.15)-(a.def*3+a.atk*2+a.hp*.15));
      for(const x of raw.slice(0,2))if(p.fullness<2)feedMember(p.id,x.uid);
    }
    function profile(){
      return {stage:state.stage,gold:state.gold,phase:state.phase,bag:state.bag.map(i=>[i.baseId||i.baseDishName,i.qty,i.freshness,!!i.isPrime,!!i.isSpoiled,i.cat]),
        party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.eaten,p.fullness])};
    }
  `);return g;
}
function trial(boot,biome,seed,{policy="sell",end=8,hire=true,optIn=true}={}){
  const g=install(boot()), turn=[];
  g.run("startInBiome("+JSON.stringify(biome)+")");
  let bought=null,third=null,firstRipe=null,revenue=0;
  for(let i=1;i<=end;i++){
    if(g.run("state.phase")!=="prep")break;
    const before=json(g,"profile()");
    if(hire&&!bought&&i>=2&&g.run("takeMarco()")){
      bought={stage:i,gold:g.run("state.gold")};
      if(optIn)g.run("chooseFermentMode()");
    }
    const actions=json(g,"peakActions("+JSON.stringify(policy)+")");
    if(actions.length&&firstRipe===null)firstRipe=i;
    revenue+=actions.reduce((a,x)=>a+x.proceeds,0);
    if(!third&&i>=2&&policy==="sell-to-hire"){
      const sold=g.run("sellUnripeForThird()");
      if(sold)actions.push({unripeHireProceeds:sold});
    }
    if(!third&&i>=2){
      const candidate=g.run("buyThird()");
      if(candidate)third={stage:i,id:candidate,gold:g.run("state.gold")};
    }
    if(i>1)g.run("feedDefenders()");
    const prep=json(g,"profile()");
    const salt=(seed+Math.imul(i,0x9e3779b1))>>>0;
    const fight=json(g,"fight("+salt+")");
    if(fight.phase==="transition"){
      g.run("state.visitedEvents.add(state.stage+1);state.biomeTransitionDone.add(state.stage+1);setSeed("+((salt^0x315632ab)>>>0)+");testSettle();");
    }
    turn.push({before,actions,prep,fight,after:json(g,"profile()")});
    if(fight.phase!=="transition")break;
  }
  return {bought,third,firstRipe,revenue,turn,harvest:json(g,"harvest"),clears:turn.filter(x=>x.fight.phase==="transition").length};
}
function marcoAt(g,biome="aurorasea",floor=4,optIn=true){
  g.run("startInBiome("+JSON.stringify(biome)+");state.gold=25;state.shopCandidates=['marco'];");
  assert.equal(g.run("takeMarco()"),true);
  g.run("camp("+floor+","+JSON.stringify(biome)+");");
  if(optIn)assert.equal(g.run("chooseFermentMode()"),true);
}
if(require.main===module){
 test("only newly acquired raw ferment skips the navigator extension, with normal raw and unrelated freshness intact",()=>{
   const g=install(boot());marcoAt(g,"aurorasea");
   g.run("addIngredientToBag('starlight_gel'); addIngredientToBag('starlight_gel',true);addIngredientToBag('aurora_blubber');");
   assert.equal(g.run("state.bag[0].freshness===INGREDIENTS.starlight_gel.shelfLife"),true);
   assert.equal(g.run("state.bag[1].freshness===INGREDIENTS.starlight_gel.shelfLife+1"),true);
   assert.equal(g.run("state.bag[2].freshness===INGREDIENTS.aurora_blubber.shelfLife+1"),true);
   g.run("state.fullCourse={a:1,b:1,c:1,d:1,e:1,f:1};addIngredientToBag('starlight_gel',true);");
   assert.equal(g.run("state.bag[3].freshness===INGREDIENTS.starlight_gel.shelfLife+2"),true);
 });
 test("with actual Marco, finite and permanent cooked dishes keep their stock shelf rules",()=>{
   const g=install(boot());marcoAt(g,"sporemire");
   g.run("addIngredientToBag('chitin_marrow');addIngredientToBag('ferment_tongue');for(const i of state.bag)addToPot(i.uid);el.btnCookNow.click();");
   assert.equal(g.run("state.bag[0].baseDishName"),"삭힌 발효 찜");
   assert.equal(g.run("state.bag[0].freshness"),5);
   g.run("camp(5,'sporemire');addIngredientToBag('ferment_tongue');addIngredientToBag('aged_loin');for(const i of state.bag.filter(x=>!x.isDish))addToPot(i.uid);el.btnCookNow.click();");
   assert.equal(g.run("state.bag.find(i=>i.isPermanent).freshness"),99);
 });
 test("the same ground drop can age to the intended peak; freezing still works and sale uses the existing quote",()=>{
   const g=install(boot());marcoAt(g,"aurorasea",11);
   g.run("spawnGroundDrop('starlight_gel',560,235);collectDrop(state.groundDrops.at(-1));");
   const max=g.run("state.bag[0].freshness");
   g.run("Math.random=()=>.25;decayIngredientFreshness();");
   assert.equal(g.run("state.bag[0].freshness"),max);
   g.run("Math.random=()=>.9;for(let j=1;j<"+max+";j++)decayIngredientFreshness();");
   assert.equal(g.run("isFermentPeak(state.bag[0])"),true);
   const price=g.run("getSellPrice(state.bag[0])"), base=g.run("state.bag[0].sellPriceBase"), before=g.run("state.gold");
   assert.equal(price,Math.round(base*1.8));
   assert.equal(json(g,"peakActions('sell')")[0].proceeds,price);
   assert.equal(g.run("state.gold"),before+price);
 });
 test("a no-Marco expedition with matched real loot remains functional",()=>{
   const run=trial(boot,"aurorasea",2654435761,{policy:"sell",hire:false,end:4});
   assert.equal(run.bought,null);
   assert.ok(run.clears>=1);
   assert.ok(run.harvest.every(x=>!x.withMarco));
 });
 test("default +1 remains and an explicit bag choice survives same-run reload only",()=>{
   const storage=new Map(),g=install(boot(storage));marcoAt(g,"aurorasea",4,false);
   g.run("addIngredientToBag('starlight_gel');");
   assert.equal(g.run("state.bag[0].freshness"),g.run("INGREDIENTS.starlight_gel.shelfLife+1"));
   assert.equal(g.run("chooseFermentMode()"),true);
   g.run("addIngredientToBag('starlight_gel');");
   assert.deepEqual(json(g,"state.bag.map(x=>x.freshness)"),[3,2]);
   g.run("saveRunState();");
   const resumed=install(boot(storage));
   assert.equal(resumed.run("state.fastNavigatorFerment"),true);
   assert.deepEqual(json(resumed,"state.bag.map(x=>x.freshness)"),[3,2]);
   assert.equal(resumed.run("chooseFermentMode()"),false);
   resumed.run("addIngredientToBag('starlight_gel');");
   assert.deepEqual(json(resumed,"state.bag.map(x=>[x.freshness,x.qty])"),[[3,2],[2,1]]);
   resumed.run("chooseFermentMode();startNewRun();");
   assert.equal(resumed.run("state.fastNavigatorFerment"),false);
 });
 test("the old-save default and phase guard reject stale clicks without affecting other modes",()=>{
   const storage=new Map(),g=install(boot(storage));marcoAt(g,"sporemire",4,false);
   assert.equal(g.run('saveRunState();const old=JSON.parse(localStorage.getItem(STORAGE_RUN_KEY));delete old.fastNavigatorFerment;localStorage.setItem(STORAGE_RUN_KEY,JSON.stringify(old));true'),true);
   const record=install(boot(storage));
   assert.equal(record.run("state.fastNavigatorFerment"),false);
   assert.equal(record.run("switchTab('bag');const previous=el.bagDetailPanel.children.find(x=>x.id==='btn-navigator-ferment');beginBattle();previous.click();state.fastNavigatorFerment"),false);
   assert.equal(record.run("el.bagDetailPanel.children.some(x=>x.id==='btn-navigator-ferment')"),false);
   assert.equal(record.run("state.phase"),"battle");
 });

}
module.exports={boot,install,trial};
