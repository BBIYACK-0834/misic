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
      set innerHTML(value) {
        html = value; this.children = []; queries.clear();
        if(value.includes('id="detail-feed-btns"')) elements.get("detail-feed-btns")?.children.splice(0);
      },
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

    function cookExact(a,b) {
      addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
      return state.bag.find(x=>x.uid===state.selectedBagUid&&x.isDish&&!x.isSpoiled);
    }
    function authoredMeal(which="broth",peak=false) {
      const pairs={broth:["starlight_gel","pearl_claw"], soup:["salt_scallop","onsen_yolk"], stew:["chitin_marrow","ferment_tongue"], skewer:["frost_nerve","ember_husk"]};
      const food=cookExact(...pairs[which].map(i=>gain(i)));
      if(peak){while(food.freshness>1)decayIngredientFreshness();}
      return food;
    }
    function readQuotes(food){
      const quotes=typeof getPrepDishRecovery==="function"?
        state.party.map(p=>[p.id,getPrepDishRecovery(food,p)]):null;
      state.selectedBagUid=food.uid;
      switchTab("bag");
      return {buttons:document.getElementById("detail-feed-btns").children.map(x=>x.textContent),quotes};
    }
    function feedClick(food,who) {
      const view=readQuotes(food);
      const index=state.party.findIndex(p=>p.id===who);
      const hpBefore=state.party.map(p=>[p.id,p.hp,p.maxHp,p.eaten,p.fullness]);
      document.getElementById("detail-feed-btns").children[index].click();
      const hpAfter=state.party.map(p=>[p.id,p.hp,p.maxHp,p.eaten,p.fullness]);
      const actual=hpAfter.map((p,i)=>[p[0],p[1]-hpBefore[i][1]]);
      return {view,before:hpBefore,after:hpAfter,actual,stock:snapshot(),kind:[food.baseDishName,food.qualityLabel,food.freshness]};
    }
    function generalHealMeal() {
      let meal=state.bag.find(x=>x.isDish&&!x.isSpoiled&&(x.healPct||x.partyHealPct));
      if(meal)return meal;
      if(state.cooksLeftThisStage<1)return null;
      const raw=state.bag.filter(x=>!x.isDish&&!x.isSpoiled);
      const pairs=[];
      for(let i=0;i<raw.length;i++)for(let j=i;j<raw.length;j++){
        const [a,b]=[raw[i],raw[j]];
        if(i===j&&a.qty<2)continue;
        const r=getRecipeResult(a,b);
        if(!r.partyHealPct&&!r.healPct)continue;
        const q=getFreshnessQuality(a,b);
        pairs.push({a,b,r,score:q.mult*(r.partyHealPct*state.party.length||r.healPct),cost:getSellPrice(a)+getSellPrice(b)});
      }
      const best=pairs.sort((a,b)=>b.score-a.score||a.cost-b.cost)[0];
      return best?cookExact(best.a,best.b):null;
    }
    function trainAndRecruit(style) {
      const order=style==="chef"?["mina","bram","kain","serin","arin","marco","luna"]:["serin","kain","bram","arin","mina","marco","luna"];
      if(state.party.length<3&&state.stage>=2){
        const choice=order.find(x=>state.shopCandidates.includes(x));
        if(choice){
          const price=getNextRecruitCost();
          if(state.gold<price&&state.stage%2===0&&state.gold+state.bag.reduce((n,x)=>n+(x.isDish?0:getSellPrice(x)*x.qty),0)>=price){
            while(state.gold<price){
              const sale=state.bag.find(x=>!x.isDish&&!x.isSpoiled);if(!sale)break;
              sellItem(sale.uid);
            }
          }
          if(state.gold>=price)shopAction(choice);
        }
      }
    }
    function ordinaryPath(zone,seed,goal,style,policy="injury") {
      initialize(zone,seed);
      const result=[];
      for(let f=1;f<=goal;f++){
        trainAndRecruit(style);
        const hungry=state.party.filter(p=>p.hp>0&&p.fullness===0).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp);
        const injured=hungry.some(p=>p.hp/p.maxHp<.76);
        let food=null, outcome=null, alternatives=null, chosen=null, candidate=null, opts=null;
        if(injured)food=generalHealMeal();
        if(food){
          if(typeof getPrepDishRecovery==="function"){
            const sum=(p)=>getPrepDishRecovery(food,p)?.reduce((n,q)=>n+q.restored,0)??0;
            opts=hungry.map(p=>[p.id,sum(p)]);
            const best=[...hungry].sort((a,b)=>sum(b)-sum(a))[0];
            if(best?.id!==hungry[0]?.id) alternatives=[hungry[0].id,best.id];
            if(policy==="restore")candidate=best;
          }
          if(!candidate)candidate=hungry[0];
          chosen=candidate.id;
          outcome=feedClick(food,chosen);
        }else if(f%2===0){
          for(const p of hungry){
            const raw=state.bag.find(x=>!x.isSpoiled&&!x.isDish);
            if(raw)feedMember(p.id,raw.uid);
          }
        }
        const s=fights((seed+Math.imul(f+71,0x9e3779b9))>>>0,true);
        result.push({floor:f,combat:s,feed:outcome,alternatives,opts});
        if(s.phase!=="transition"||((policy==="alternative-stop"||policy==="restore")&&alternatives))break;
      }
      return result;
    }
    function fixture(which="broth",target="mina",phase="prep",kind="hurt"){
      setSeed(5618329);
      camp(6,which==="stew"?"sporemire":"sapforest");
      state.gold=150;
      state.shopCandidates=["mina","bram","serin"];
      shopAction("mina");shopAction("bram");
      const [b,m,h]=state.party;
      if(kind==="hurt"){b.hp=53;m.hp=41;h.hp=87;}
      if(kind==="fallen"){b.hp=0;m.hp=30;h.fullness=1;}
      if(kind==="fullTarget"){b.hp=60;}
      const food=authoredMeal(which,which==="stew");
      if(kind==="spoiled")convertToSpoiled(food);
      if(phase==="battle")el.btnStartBattle.click();
      if(phase==="transition")state.phase="transition";
      const selection={stage:state.stage,phase:state.phase,root:snapshot()};
      return {selection,out:feedClick(food,target)};
    }
  `);
  return {run,result:(exp)=>JSON.parse(run("JSON.stringify(("+exp+"))"))};
}
module.exports = {boot};

function observed(x, who) {
  const quote=x.view.quotes.find(t=>t[0]===who)?.[1];
  assert.ok(quote);
  assert.deepEqual(quote.map(q=>[q.id,q.restored]), x.actual.filter(t=>x.before.find(p=>p[0]===t[0])[1]>0));
  return quote.map(q=>q.restored);
}

if(require.main===module) {
  test("authored party soup, actual saved health and Mina-first ordering", () => {
    const c=boot(),x=c.result('fixture("broth","mina")').out;
    const amt=observed(x,"mina");
    assert.deepEqual(amt,[92,89,83]);
    assert.match(x.view.buttons[1], /바르도 \+\d+ · 미나 \+\d+ · 브람 \+\d+ HP/);
    assert.deepEqual(c.result('JSON.parse(localStorage.getItem(STORAGE_RUN_KEY)).party.map(p=>p.hp)'),x.after.map(p=>p[1]));
    assert.equal(x.after[1][4],2);
  });

  test("single-recipient meal uses post-meal ceiling, including Bram fixed max HP", () => {
    const x=boot().result('fixture("soup","bram")').out;
    const q=observed(x,"bram");
    assert.equal(q[0],0);assert.equal(q[1],0);
    assert.equal(q[2],125);
    assert.equal(x.after[2][2],222);
  });

  test("ripe Sporemire dish projects actual formula without changing healing policy", () => {
    const x=boot().result('fixture("stew","mina")').out;
    assert.equal(x.kind[2],1);
    const q=observed(x,"mina");
    assert.equal(q[0],25);assert.equal(q[2],25);
    assert.equal(q[1],151);
  });

  test("full/dying/ineligible recipients and dead allies are not forecast as valid healing", () => {
    const zero=boot().result('fixture("skewer","mina","prep","full")').out;
    assert.deepEqual(observed(zero,"mina"),[0,0,0]);
    assert.match(zero.view.buttons[1],/즉시 HP 회복 없음/);
    const x=boot().result('fixture("broth","mina","prep","fallen")').out;
    assert.equal(x.view.quotes[0][1],null);assert.equal(x.view.quotes[2][1],null);
    assert.equal(x.after[0][1],0);assert.ok(x.after[2][1]>0);
    observed(x,"mina");
    const f=boot().result('fixture("soup","bram","prep","full")').out;
    assert.equal(f.after[2][1]-f.before[2][1],f.after[2][2]-f.before[2][2]);
    assert.ok(f.actual[2][1]>0,"full recipient still heals newly created max HP");
    observed(f,"bram");
  });

  test("raw/spoiled, nonheal-nonMina, live battle and settlement retain existing buttons", () => {
    for(const [which,target,phase,kind] of [["broth","mina","battle","hurt"],["broth","mina","transition","hurt"],["broth","mina","prep","spoiled"]]){
      const x=boot().result("fixture("+[which,target,phase,kind].map(x=>JSON.stringify(x)).join(",")+")").out;
      assert.ok(x.view.quotes.every(a=>a[1]===null));
      assert.ok(x.view.buttons.every(q=>!q.includes("💚")));
    }
    const plain=boot().result('(state.selectedBagUid=gain("salt_scallop").uid,readQuotes(state.bag[0]))');
    assert.equal(plain.quotes[0][1],null);assert.doesNotMatch(plain.buttons[0],/💚/);
    const x=boot().result('fixture("skewer","bram")').out;
    assert.equal(x.view.quotes[2][1],null);assert.doesNotMatch(x.view.buttons[2],/💚/);
  });

  test("the visible Bag quote is cleared immediately when leaving prep for combat", () => {
    const c=boot();
    const pre=c.result('(camp(5,"sapforest"),state.party[0].hp=31,readQuotes(authoredMeal("soup")))');
    assert.match(pre.buttons[0],/💚/);
    const started=c.result('(el.btnStartBattle.click(),[state.phase,document.getElementById("detail-feed-btns").children.map(x=>x.textContent)])');
    assert.equal(started[0],"battle");
    assert.equal(started[1].length,1);
    assert.doesNotMatch(started[1][0],/💚/);
  });

  test("repeated quotes do not write storage, change HP, select an action or consume randomness",()=>{
    const c=boot();
    c.run('camp(5,"sapforest");state.party[0].hp=31;const d=authoredMeal("soup");Math.random=()=>{throw Error("RNG")}');
    const expr="[snapshot(),state.cooksLeftThisStage,localStorage.getItem(STORAGE_RUN_KEY),state.floatTexts.length,state.uidCounter]";
    const before=c.result(expr), a=c.result("readQuotes(d)"), b=c.result("readQuotes(d)");
    assert.deepEqual(a,b);
    assert.deepEqual(c.result(expr),before);
  });
}
