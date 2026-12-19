const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = process.env.MISIC_GAME_ROOT || path.resolve(__dirname, "..");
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
  Object.assign(ctx,{ testSettle:()=>fire(750), testAuto:()=>fire(350), testHasAuto:()=>[...timers.values()].some(t=>t.delay===350) });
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
    function fights(seed,settle=true,recovery=null,delay=null) {
      if(seed!==null)setSeed(seed);
      el.btnStartBattle.click();
      let used = null;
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
        if(recovery && !used && ticks===delay){
          const p=state.party.find(x=>x.id===recovery.eater);
          const before=state.party.map(x=>[x.id,x.hp]);
          const beforeFullness=p?.fullness;
          if(p){feedMember(p.id,recovery.uid);}
          used={before,after:state.party.map(x=>[x.id,x.hp]),spent:p?.fullness===beforeFullness+2};
        }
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
      return {phase,ticks,step,party,enemyDrops,bonus,lootCount,goldBeforeSettle:g,after:settle?snapshot():null,rng:Math.random(),used};
    }
    function recoveryOpportunity(){
      const alive=state.party.filter(p=>p.hp>0);
      const eaters=alive.filter(p=>p.fullness+2<=MAX_FULLNESS);
      const wounded=alive.filter(p=>p.hp*4<=p.maxHp);
      if(!eaters.length || !wounded.length)return null;
      for(const x of state.bag){
        if(!x.isDish||x.isSpoiled||!x.qty)continue;
        const who=x.partyHealPct>0?wounded[0]:x.healPct>0?wounded.find(p=>eaters.includes(p)):null;
        if(who){const eater=x.partyHealPct>0?(eaters.includes(who)?who:eaters[0]):who;return {who:who.id,eater:eater.id,uid:x.uid,dish:x.name,hp:who.hp,maxHp:who.maxHp,nominal:x.partyHealPct||x.healPct};}
      }
      return null;
    }
    function detCook(){
      if(state.bag.some(x=>x.isDish&&!x.isSpoiled&&(x.healPct>0||x.partyHealPct>0)))return null;
      const raw=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((a,b)=>getSellPrice(a)-getSellPrice(b));
      for(let i=0;i<raw.length;i++)for(let j=i;j<raw.length;j++){
        const [a,b]=[raw[i],raw[j]];
        if(i===j&&a.qty<2)continue;
        const recipe=getRecipeResult(a,b);
        if(!(recipe.healPct>0||recipe.partyHealPct>0))continue;
        addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
        return recipe.name;
      }
      return null;
    }
    function manageCamp(recruit){
      if(recruit&&state.party.length<2){
        const cost=getNextRecruitCost();
        const ready=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((a,b)=>getSellPrice(a)-getSellPrice(b));
        const candidate=["serin","kain","arin","bram","mina","marco","luna"].find(id=>state.shopCandidates.includes(id));
        if(candidate){
          if(state.gold<cost&&ready.length>=2&&state.gold+getSellPrice(ready[0])>=cost)sellItem(ready.shift().uid);
          if(state.gold>=cost)shopAction(candidate);
        }
      }
      const cooked=detCook();
      for(const p of state.party){
        const raw=state.bag.filter(x=>!x.isSpoiled&&!x.isDish).sort((a,b)=>{
          const score=x=>(x.atk||0)+(p.rangeType==="melee"?2:0.7)*(x.def||0)+(x.spdDelta||0)*15;
          return score(b)-score(a);
        })[0];
        if(raw&&state.stage%2===0&&p.hp>0)feedMember(p.id,raw.uid);
      }
      return cooked;
    }
    function nextResult(mode,seed){
      const before=snapshot();
      const clue=recoveryOpportunity();
      const timer=testHasAuto();
      setSeed(seed);
      if(timer)testAuto();
      const autoPhase=state.phase;
      const message=el.prepMsg.textContent;
      let used=null;
      if(mode==="use"&&autoPhase==="prep"&&timer&&clue){
        feedMember(clue.eater,clue.uid);
        used=snapshot();
      }
      const b=fights(null,true,mode==="delay"&&clue?clue:null,101);
      return {before,afterStart:autoPhase,message,timer,clue,used,b};
    }
    function nativeAuto(zone,seed,floor,recruit,mode){
      initialize(zone,seed);
      const prefix=[];
      for(let f=1;f<floor;f++){
        if(f>1)manageCamp(recruit);
        // Enable while preceding battle is underway; don't retroactively change earlier prep.
        const old=onBattleVictory;
        if(f===floor-1)onBattleVictory=()=>{if(!state.autoAdvance)el.btnAuto.click();old();};
        const b=fights((seed+3431857*f)>>>0);
        onBattleVictory=old;
        prefix.push(b);
        if(b.phase!=="transition")return {prefix};
      }
      if(state.stage!==floor||state.phase!=="prep")throw Error("unexpected camp");
      const outcome=nextResult(mode,(seed^0x74ca)>>>0);
      return {prefix,outcome};
    }
    function addMatchingDish(zone,stage){
      // Native ground drops + real pot + cook button; parts staged rather than won.
      const pair=BIOMES[zone].monsters.map(e=>e.dropTable.common);
      let [id1,id2]=pair;
      const base=INGREDIENTS;
      if(!getRecipeResult(base[id1],base[id2])?.healPct&&!getRecipeResult(base[id1],base[id2])?.partyHealPct)id2=id1;
      const a=gain(id1), b=gain(id2);
      addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
      const dish=state.bag.find(x=>x.isDish);
      if(!(dish?.healPct||dish?.partyHealPct))throw Error("fixture needs recovery recipe "+zone);
      return dish;
    }
    function stagedAuto(zone,seed,stage,profile,mode){
      setSeed(seed);
      camp(1,zone);state.gold=25;state.shopCandidates=["bram"];shopAction("bram");
      const pair=BIOMES[zone].monsters.map(m=>m.dropTable.common);
      for(let f=2;f<stage;f+=2){
        camp(f,zone);
        serve("bardo",pair[0]);serve("bram",pair[1]);
      }
      state.bag=[];state.groundDrops=[];
      camp(stage-1,zone);
      addMatchingDish(zone,stage-1);
      state.party.forEach((p,i)=>{p.hp=Math.round(p.maxHp*(i===0?profile:.75));});
      state.visitedEvents.add(stage);state.visitedEvents.add(stage+1);
      state.autoAdvance=true;enterPrepStage(stage);
      return nextResult(mode,(seed^0x74ca)>>>0);
    }
    function directAuto(hp,fullness=0,kind="self",afterToggle=false){
      camp(2,"saltflats");
      const dish=addMatchingDish("saltflats",2);
      const a=state.party[0];a.maxHp=200;a.hp=hp;a.fullness=fullness;
      if(kind==="raw"){dish.isDish=false;}
      if(kind==="spoiled"){dish.isSpoiled=true;}
      if(kind==="inert"){dish.healPct=0;dish.partyHealPct=0;}
      if(kind==="party") {
        dish.partyHealPct=.25;dish.healPct=0;
        state.gold=25;state.shopCandidates=["serin"];shopAction("serin");
      }
      if(afterToggle){
        state.autoAdvance=false;el.btnAuto.click();
      }else{
        state.autoAdvance=true;
        // To exercise the real scheduled path, schedule next prep, then set expected legal fullness.
        enterPrepStage(2);a.fullness=fullness;testAuto();
      }
      const at={phase:state.phase,text:el.prepMsg.textContent,saved:JSON.stringify(loadJSON(STORAGE_RUN_KEY,{})),gold:state.gold,quantity:dish.qty,full:a.fullness,auto:state.autoAdvance};
      el.btnStartBattle.click();
      return {at,manual:state.phase};
    }
  `);
  const result=(expr)=>JSON.parse(run(`JSON.stringify(${expr})`));
  return {result,run};
}

if (require.main === module) {
test("exact critical threshold: holds at 1-50 of 200, but not at 51/full or defeated",()=>{
  for(const hp of [1,50]){
    const r=boot().result(`directAuto(${hp})`);
    assert.equal(r.at.phase,"prep");assert.match(r.at.text,/자동 진행 대기/);
    assert.equal(r.at.quantity,1);assert.equal(r.at.full,0);assert.equal(r.at.auto,true);
    assert.equal(r.manual,"battle");
  }
  for(const hp of [51,200,0])assert.equal(boot().result(`directAuto(${hp})`).at.phase,"battle");
});

test("does not stop for full stomach, raw, spoiled or non-healing food",()=>{
  for(const [full,kind] of [[1,"self"],[0,"raw"],[0,"spoiled"],[0,"inert"]]){
    assert.equal(boot().result(`directAuto(50,${full},${JSON.stringify(kind)})`).at.phase,"battle");
  }
});

test("another living hunter can legally deliver party recovery to a full wounded ally",()=>{
  assert.equal(boot().result('directAuto(50,2,"party")').at.phase,"prep");
});

test("same policy for toggling automation, no mutation/fee on pause and manual start overrides",()=>{
  const r=boot().result('directAuto(50,0,"self",true)');
  assert.equal(r.at.phase,"prep");assert.equal(r.at.gold,15);assert.equal(r.at.quantity,1);
  assert.equal(r.manual,"battle");
});

test("rechecks at live scheduled callback, not before filling camp; boss no automatic timer",()=>{
  const r=boot().result(`(()=>{
    camp(3,"saltflats");addMatchingDish("saltflats",3);state.autoAdvance=true;enterPrepStage(3);
    const p=state.party[0];p.hp=p.maxHp;testAuto();
    const yes=state.phase;
    state.autoAdvance=true;enterPrepStage(10);
    return [yes,state.phase,testHasAuto()];
  })()`);
  assert.deepEqual(r,["battle","prep",false]);
});

test("sold before the timer and explicit stop do not hold or start respectively",()=>{
  const result=boot().result(`(()=>{
    camp(2,"saltflats");
    const meal=addMatchingDish("saltflats",2);
    state.autoAdvance=true;enterPrepStage(2);
    state.party[0].hp=20;sellItem(meal.uid);testAuto();
    const sold=state.phase;
    enterPrepStage(3);el.btnAuto.click();testAuto();
    return [sold,state.phase,state.autoAdvance];
  })()`);
  assert.deepEqual(result,["battle","prep",false]);
});

test("actual 4F Abyssreef native drops lead to a recovery hold, and the next healthy camp may auto-start",()=>{
  const r=boot().result('nativeAuto("abyssreef",1971296042,4,false,"use").outcome');
  assert.equal(r.afterStart,"prep");assert.equal(r.clue.hp,39);
  assert.equal(r.before.party[0][2],195);
  assert.match(r.clue.dish,/★★★ 백년 숙성 사골곰탕/);
  assert.equal(r.used.party[0][1],115);assert.equal(r.b.phase,"transition");
  assert.equal(r.b.party[0][1],6);
  const y=boot().result(`(()=>{
    camp(2,"saltflats");const meal=addMatchingDish("saltflats",2);
    state.autoAdvance=true;enterPrepStage(2);
    const p=state.party[0];p.hp=30;testAuto();
    const held=state.phase;
    feedMember(p.id,meal.uid);el.btnStartBattle.click();enterPrepStage(3);testAuto();
    return [held,state.phase,state.autoAdvance];
  })()`);
  assert.deepEqual(y,["prep","battle",true]);
});

}

module.exports={boot};
