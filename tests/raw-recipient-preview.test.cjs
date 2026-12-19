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
    function stats(p){
      return [p.maxHp,p.atk,p.def,p.spd,Number((p.crit*100).toFixed(1))];
    }
    function visibleFeedOptions(food) {
      state.selectedBagUid=food.uid;switchTab("bag");
      const all=document.getElementById("detail-feed-btns").children;
      return all.slice(-state.party.length);
    }
    function nativeFeedRead(id,food) {
      const buttons=visibleFeedOptions(food);
      const quotes=buttons.map((b,i)=>[state.party[i].id,b.textContent]);
      const ix=state.party.findIndex(x=>x.id===id);
      if(ix<0)throw Error("unknown recipient");
      const p=state.party[ix], before=stats(p), hp=p.hp, eaten=p.eaten, fullness=p.fullness;
      buttons[ix].click();
      const after=stats(p),delta=after.map((x,i)=>Number((x-before[i]).toFixed(i===3?2:1)));
      return {id,food:food.baseId||food.baseDishName,quotes,before,after,delta,hpBefore:hp,hpAfter:p.hp,
        eaten:p.eaten-eaten,fullness:[fullness,p.fullness],phase:state.phase};
    }
    function doubleRecipient(food,recipient,biome="caldera",floor=4) {
      camp(1,biome);state.gold=70;state.shopCandidates=["arin","serin","kain"];
      const allowed=["arin","serin","kain"].filter(h=>h===recipient||h==="arin");
      for(const h of allowed)if(!shopAction(h))throw Error("required paid member missing");
      camp(floor,biome);
      const x=gain(food);
      return nativeFeedRead(recipient,x);
    }
    function capFixture(recipient="kain",seed=3668339987) {
      setSeed(seed);
      camp(1,"biolagoon");state.gold=70;state.shopCandidates=["kain","serin"];
      if(!shopAction("kain")||!shopAction("serin"))throw Error("fixture paid recruit failed");
      // Legal two raw feeds per camp, separate staging from actual next-floor battle.
      for(let s=2;s<=9;s++){
        camp(s,"biolagoon");serve("kain","photon_tail");serve("kain","photon_tail");state.bag=[];state.groundDrops=[];
      }
      camp(11,"biolagoon");
      state.visitedEvents.add(12);
      const x=gain("photon_tail"), meal=nativeFeedRead(recipient,x);
      const fight=fights(seed);
      return {meal,fight};
    }
  `);
  const result=(expr)=>JSON.parse(run(`JSON.stringify(${expr})`));
  return {result,run};
}

function parseQuote(line) {
  const mark=line.indexOf(" | 적용: ");
  if(mark<0)return null;
  const out={maxHp:0,atk:0,def:0,spd:0,crit:0,clipped:[]};
  const keys={"최대HP":"maxHp","공격":"atk","방어":"def","공속":"spd","치명":"crit"};
  const tail=line.slice(mark+" | 적용: ".length);
  for(const m of tail.matchAll(/(최대HP|공격|방어|공속|치명) ([+\-]?[\d.]+)(?:%p)?( \(한도\))?/g)){
    out[keys[m[1]]]=Number(m[2]);
    if(m[3])out.clipped.push(keys[m[1]]);
  }
  return out;
}
function quoteVec(line) {
  const q=parseQuote(line);
  return q ? [q.maxHp,q.atk,q.def,q.spd,q.crit] : null;
}

test("the same raw portion can actually apply different permanent armor",()=>{
  const a=boot().result('doubleRecipient("salt_scallop","arin","saltflats",4)');
  assert.deepEqual(a.delta,[18,0,10,-.04,0]);
  assert.deepEqual(quoteVec(a.quotes[0][1]),[18,0,6,-.04,0]);
  assert.deepEqual(quoteVec(a.quotes[1][1]),a.delta);
  assert.equal(a.hpBefore,a.hpAfter);
});
test("mire ferment preview includes raw maturity and Serin's lawful personal boost",()=>{
  const c=boot();
  const r=c.result(`(()=>{
    camp(1,"sporemire");state.gold=25;state.shopCandidates=["serin"];shopAction("serin");
    const item=gain("ferment_tongue");
    const steps=item.freshness-1;for(let i=0;i<steps;i++)decayIngredientFreshness();
    return nativeFeedRead("serin",item);
  })()`);
  assert.deepEqual(quoteVec(r.quotes.find(x=>x[0]==="serin")[1]),r.delta);
  assert.ok(r.delta[0]>45);
  assert.ok(quoteVec(r.quotes[0][1])[0]<r.delta[0]);
});
test("crit and speed at real accumulated caps show clipped gains, not nominal raw stats",()=>{
  const r=boot().result('capFixture("kain")').meal;
  const kain=r.quotes.find(x=>x[0]==="kain")[1],serin=r.quotes.find(x=>x[0]==="serin")[1];
  assert.deepEqual(quoteVec(kain),r.delta);
  assert.ok(parseQuote(kain).clipped.includes("crit"));
  assert.ok(parseQuote(kain).clipped.includes("spd"));
  assert.equal(quoteVec(kain)[4],0);
  assert.ok(quoteVec(serin)[4]>0);
});
test("dead/full recipients and cooked or spoiled items don't acquire a raw stat quote",()=>{
  const r=boot().result(`(()=>{
    camp(2,"caldera");state.gold=25;state.shopCandidates=["arin"];shopAction("arin");
    const x=gain("onsen_yolk"),y=gain("ember_husk");
    state.party[0].hp=0;state.party[1].fullness=2;
    const raw=visibleFeedOptions(x).map(b=>b.textContent);
    addToPot(x.uid);addToPot(y.uid);el.btnCookNow.click();
    const dish=state.bag.find(x=>x.isDish);
    state.party[0].hp=100;state.party[1].fullness=0;
    const cooked=visibleFeedOptions(dish).map(b=>b.textContent);
    const cursed=gain("onsen_yolk");convertToSpoiled(cursed);
    const spoiled=visibleFeedOptions(cursed).map(b=>b.textContent);
    return [raw,cooked,spoiled].flat();
  })()`);
  assert.ok(r.every(t=>parseQuote(t)===null));
});
test("looking at the recipient buttons consumes no RNG and makes no permanent stat or ledger edit",()=>{
  const r=boot().result(`(()=>{
    camp(2,"caldera");const food=gain("ember_husk");
    const before=readParty();
    Math.random=()=>{throw Error("preview used battle RNG");};
    const q=visibleFeedOptions(food)[0].textContent;
    return [q,before,readParty(),state.bag.length];
  })()`);
  assert.ok(parseQuote(r[0]));
  assert.deepEqual(r[1],r[2]);assert.equal(r[3],1);
});

module.exports={boot,parseQuote,quoteVec};
