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
    function readParty(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.gridCol,p.gridRow,p.eaten,p.fullness,p.passives.map(x=>[x.id,x.stacks||1])]);
    }
    function shopAction(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      return true;
    }
    function snapshot(){
      return {floor:state.stage,biome:state.biomeId,phase:state.phase,gold:state.gold,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness]),
        currentBag:state.bag.map(p=>[p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isPrime,!!p.isSpoiled,getSellPrice(p)])};
    }
    function initialize(zone,seed){
      setSeed(seed);
      const rng=Math.random,index=Object.keys(BIOMES).indexOf(zone);
      let first=true;
      Math.random=()=>first?(first=false,(index+.2)/Object.keys(BIOMES).length):rng();
      startNewRun();
      if(state.biomeId!==zone)throw Error("unexpected region");
      for(let f=2;f<=12;f++)state.visitedEvents.add(f);
      state.biomeTransitionDone.add(11);
    }
    function fights(seed,settle=true) {
      setSeed(seed);el.btnStartBattle.click();
      let ticks=0;
      let bonus=null;
      const old=onBattleVictory;
      onBattleVictory=()=>{
        const count=state.groundDrops.length;
        old();
        if(state.groundDrops.length>count){
          const d=state.groundDrops[count];
          bonus=[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY];
        }
      };
      while(state.phase==="battle"&&ticks++<8000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid native arena");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      onBattleVictory=old;
      const enemyDrops=state.groundDrops.slice(0,state.groundDrops.length-(bonus?1:0)).map(d=>[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY]);
      const phase=state.phase, party=state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.hitCount]), lootCount=state.dropsThisStage;
      const g=state.gold,step=state.subWave;
      if(phase==="transition"&&settle){
        testSettle();
        state.groundDrops=state.groundDrops.filter(p=>!p.collected);
      }
      return {phase,ticks,step,party,enemyDrops,bonus,lootCount,goldBeforeSettle:g,after:settle?snapshot():null,rng:Math.random()};
    }
    function cookedVector(d) {
      return [d.hp,d.atk,d.def,d.spdDelta,Number((d.critDelta*100).toFixed(1))];
    }
    function recipeRun(id0,id1,learn=true,feed=true) {
      const a=state.bag.find(x=>x.uid===id0),b=state.bag.find(x=>x.uid===id1);
      const target=getRecipeResult(a,b);
      if(learn) state.discoveredDishes.add(target.name);
      switchTab("cook");
      const select=(uid)=>{
        const idx=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).findIndex(x=>x.uid===uid);
        el.cookIngGrid.children[idx].click();
      };
      select(id0);select(id1);
      const text=el.potResultBox.innerHTML;
      const q=getFreshnessQuality(a,b).label;
      el.btnCookNow.click();
      const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(!dish?.isDish)throw Error("could not actually cook "+id0+" / "+id1);
      const vector=cookedVector(dish);
      const before=readParty();
      const afterCook=snapshot();
      if(feed){
        switchTab("bag");
        document.getElementById("detail-feed-btns").children.at(-state.party.length).click();
      }
      return {text,q,vector,dish:[dish.baseDishName,dish.uid,dish.freshness,dish.qty],before,afterCook,after:readParty()};
    }
    function nativeQuote(zone,seed) {
      initialize(zone,seed);
      const first=fights(seed);
      if(first.phase!=="transition")return {first};
      const raws=state.bag.filter(x=>!x.isDish&&!x.isSpoiled);
      const size=raws.reduce((acc,x)=>acc+x.qty,0);
      if(size<2)return {first};
      const a=raws[0], b=a.qty>1?a:raws[1];
      const cooked=recipeRun(a.uid,b.uid);
      if(cooked.after[0][8]!==cooked.before[0][8]+1)throw Error("bag action did not feed");
      return {first,cooked,next:fights((seed+333)>>>0)};
    }
    function tierFixture(floor,seed,preferNew,travelBasis=0) {
      setSeed(seed^0x318c9);
      state.gold=25;state.bag=[];state.groundDrops=[];
      camp(1,"crevasse");state.shopCandidates=["kain"];
      if(!shopAction("kain"))throw Error("paid hire missing");
      // Staged training, using actual food appraisals at already-cleared tiers.
      for(let s=2;s<floor-2;s+=travelBasis||3){
        camp(s,"crevasse");
        serve("bardo", s%2 ? "aged_loin" : "onsen_yolk");
        serve("kain", s%2 ? "ember_husk" : "aged_loin");
        state.bag=[];state.groundDrops=[];
      }
      const tierStart=Math.floor((floor-1)/10)*10+1;
      camp(tierStart-1,"crevasse");
      const old=gain("aged_loin").uid;
      Math.random=()=>0.9;decayIngredientFreshness();
      camp(tierStart,"crevasse");
      const recent=gain("aged_loin").uid;
      const frost=gain("frost_nerve",true).uid;
      Math.random=()=>0.9;decayIngredientFreshness();
      // Respect the old lot's shelf life; maintain identical, occupied 3-slot inventories.
      camp(floor,"crevasse");
      state.groundDrops=[];
      const ingredients=state.bag.map(p=>[p.uid,p.baseId,p.tierLv,p.freshness,!!p.isPrime]);
      const cooked=recipeRun(preferNew?recent:old,frost);
      return {ingredients,cooked,next:fights(seed)};
    }
  `);
  const result = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  return { result, run };
}

function statsFromQuote(html) {
  const m=html.match(/조리 후 기본 증가량: 최대HP ([+\-]?\d+) · ATK ([+\-]?\d+) · DEF ([+\-]?\d+) · 공속 ([+\-]?[\d.]+) · 치명 ([+\-]?[\d.]+)%p/);
  return m ? m.slice(1).map(Number) : null;
}

function match(r) {
  assert.deepEqual(statsFromQuote(r.text),r.vector);
}

test("known tag recipe quotes exact tier/grade output including percentage points", () => {
  const {result}=boot();
  const p=result(`(()=>{camp(31,"caldera");return recipeRun(gain("onsen_yolk",true).uid,gain("ember_husk",true).uid)})()`);
  assert.equal(p.q,"★★★");
  assert.deepEqual(p.vector,[62,13,0,0,3.7]);
  match(p);
  assert.match(p.text,/숙성·지역·헌터 시너지와 능력치 상하한 적용 전/);
  assert.equal(p.after[0][3]-p.before[0][3],13);
});

test("prepared alternatives use one craft at the same grade and compare actual output", () => {
  const a=boot().result('tierFixture(12,1013904226,false)');
  const b=boot().result('tierFixture(12,1013904226,true)');
  assert.deepEqual(a.ingredients,b.ingredients);
  assert.equal(a.cooked.q,b.cooked.q);
  assert.equal(a.cooked.q,"★★★");
  assert.deepEqual(a.cooked.vector,[15,6,0,0.1,0]);
  assert.deepEqual(b.cooked.vector,[17,7,0,0.1,0]);
  match(a.cooked);
  match(b.cooked);
});

test("generic stew uses actual ingredient stats and existing same-grade stack", () => {
  const {result}=boot();
  const r=result(`(()=> {
    camp(1,"saltflats");const a=gain("salt_scallop").uid;gain("salt_scallop");
    const first=recipeRun(a,a,true,false);
    camp(31,"saltflats");const b=gain("salt_scallop").uid;gain("salt_scallop");
    const second=recipeRun(b,b,true,false);
    return [first,second];
  })()`);
  match(r[0]);match(r[1]);
  assert.deepEqual(r[1].vector,r[0].vector);
  assert.equal(r[1].dish[1],r[0].dish[1]);
  assert.match(r[1].text,/기존 묶음에서 먼저 먹는 1개 기준/);
});

test("a different-freshness old dish does not substitute for a new cooked batch", () => {
  const {result}=boot();
  const r=result(`(()=> {
    camp(1,"saltflats");const a=gain("salt_scallop").uid;gain("salt_scallop");
    const first=recipeRun(a,a,true,false);
    Math.random=()=>.9;decayIngredientFreshness();camp(31,"saltflats");
    const b=gain("salt_scallop").uid;gain("salt_scallop");
    const second=recipeRun(b,b,true,false);
    return [first,second];
  })()`);
  match(r[0]);match(r[1]);
  assert.notEqual(r[1].dish[1],r[0].dish[1]);
  assert.ok(r[1].vector[0]>2*r[0].vector[0]);
  assert.doesNotMatch(r[1].text,/기존 묶음/);
});

test("unknown recipe remains blind until actual cook; stale materials get no quote", () => {
  const c=boot();
  const r=c.result(`(()=> {
    camp(2,"caldera");const a=gain("onsen_yolk").uid,b=gain("ember_husk").uid;
    return recipeRun(a,b,false,false);
  })()`);
  assert.match(r.text,/미지의 요리/);
  assert.equal(statsFromQuote(r.text),null);
  const stale=c.result(`(()=> {
    camp(3,"caldera");const a=gain("onsen_yolk"),b=gain("ember_husk");
    addToPot(a.uid);addToPot(b.uid);convertToSpoiled(a);renderCookTab();
    return el.potResultBox.innerHTML;
  })()`);
  assert.equal(statsFromQuote(stale),null);
});

module.exports={boot,statsFromQuote};
