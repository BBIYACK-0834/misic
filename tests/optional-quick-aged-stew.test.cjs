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
  Object.assign(ctx,{ testSettle:()=>fire(750), testAuto:()=>[...timers].some(([,t])=>t.delay===350) && (fire(350),true) });
  run(String.raw`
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
    function fights(seed,settle=true,alreadyStarted=false) {
      if(!alreadyStarted){setSeed(seed);el.btnStartBattle.click();}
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

    function rankOffer(policy) {
      const picks={
        offer: [],
        serin: ["serin","mina","bram","arin","kain","luna","marco","bardo"],
        ranged: ["kain","marco","serin","bram","arin","luna","mina","bardo"],
        melee: ["bram","arin","mina","luna","kain","marco","serin","bardo"]
      }[policy];
      if (!picks.length) return state.shopCandidates[0];
      return picks.find(id=>state.shopCandidates.includes(id));
    }

  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

const stew = "삭힌 발효 찜";
function fixture(z="sporemire",marco=false,known=true){
  const b=boot(known ? new Map([["gourmet_rogue_codex_v5",JSON.stringify([stew])]]) : new Map());
  b.run(`initialize(${JSON.stringify(z)},6170431);camp(7,${JSON.stringify(z)});
    if(${marco}){
      state.gold=25;state.shopCandidates=["marco"];shopAction("marco");
    }`);
  return b;
}
function pot(b,more=1){
 b.run(`for(let i=0;i<${more};i++){gain("chitin_marrow");gain("ferment_tongue");}
   addToPot(state.bag.find(x=>!x.isDish&&x.baseId==="chitin_marrow").uid);
   addToPot(state.bag.find(x=>!x.isDish&&x.baseId==="ferment_tongue").uid);`);
}
function shown(b){return b.result('!el.btnCookQuickAge.disabled&&!el.btnCookQuickAge.classList.contains("hidden")');}
function newDish(b,quick=false){
 b.run(quick?"el.btnCookQuickAge.click();":"el.btnCookNow.click();");
 return b.result("state.bag.find(x=>x.uid===state.selectedBagUid && x.isDish)");
}
function clear(b,fix=.99){
 b.run(`state.visitedEvents.add(state.stage+1);state.biomeTransitionDone.add(state.stage+1);
 el.btnStartBattle.click();Math.random=()=>${fix};state.enemies.forEach(e=>e.hp=0);
 stepCombat(1/30);testSettle();`);
}

test("cannot choose speed before discovery; standard cooking discovers the canonical recipe and retains four shelf points",()=>{
 const b=fixture("sporemire",false,false);pot(b);
 assert.equal(shown(b),false);
 b.run("el.btnCookQuickAge.click();"); // Mock deliberately permits a stale click.
 assert.deepEqual(b.result("[state.bag.length,state.cooksLeftThisStage,state.discoveredDishes.size]"),[2,1,0]);
 assert.equal(newDish(b).baseDishName,stew);
 assert.equal(b.result("state.bag[0].freshness"),4);
 b.run('camp(8,"sporemire");');pot(b);
 assert.equal(shown(b),true);
});

test("explicit faster button uses the same two raws and cooking turn, with same HP, stats, augmentation and base price",()=>{
 const a=fixture(),b=fixture();pot(a);pot(b);
 const normal=newDish(a),fast=newDish(b,true);
 assert.equal(normal.freshness,4);assert.equal(fast.freshness,3);
 assert.equal(normal.baseDishName,stew);assert.equal(fast.baseDishName,stew);
 assert.match(fast.name,/빠른 숙성/);assert.match(fast.desc,/숙성 회복\(⏳3/);
 const canonical=({name,desc,freshness,...d})=>d;
 assert.deepEqual(canonical(fast),canonical(normal));
 assert.deepEqual(b.result("[state.bag.length,state.cooksLeftThisStage,state.discoveredDishes.size]"),[1,0,1]);
 assert.equal(shown(b),false);
});

test("a fast batch does not merge into a stored standard batch of the same age and quality",()=>{
 const b=fixture();pot(b);newDish(b);clear(b);pot(b);
 const batch=newDish(b,true);
 assert.ok(batch);
 assert.deepEqual(b.result("state.bag.filter(x=>x.isDish).map(x=>[x.freshness,x.qty,x.name.includes('빠른 숙성')])"),[[3,1,false],[3,1,true]]);
 b.run("normalizeBagStacks();saveRunState();state.bag=[];loadRunState();");
 assert.deepEqual(b.result("state.bag.filter(x=>x.isDish).map(x=>[x.freshness,x.qty,x.name.includes('빠른 숙성')])"),[[3,1,false],[3,1,true]]);
});

test("capacity revalidation permits consuming both input slots or merging an existing fast batch, but never invents slot nine",()=>{
 const full=b=>b.run(`for(const id of ["seafoam_roe","prism_roe","onsen_yolk","ember_husk","quartz_plate","salt_scallop","zephyr_fin"]){
  if(state.bag.length>=8)break;gain(id);
 }`);
 const a=fixture();pot(a,2);full(a);
 assert.equal(shown(a),false);a.run("el.btnCookQuickAge.click();");
 assert.deepEqual(a.result("[state.bag.length,state.cooksLeftThisStage]"),[8,1]);
 const b=fixture();pot(b);full(b);
 assert.equal(shown(b),true);newDish(b,true);
 assert.deepEqual(b.result("[state.bag.length,state.cooksLeftThisStage]"),[7,0]);
 const c=fixture();pot(c);newDish(c,true);
 c.run('camp(7,"sporemire");');pot(c,2);full(c);
 assert.equal(shown(c),true);newDish(c,true);
 assert.deepEqual(c.result("[state.bag.length,state.bag.find(x=>x.isDish).qty]"),[8,2]);
});

test("fast peaks after two ordinary wins but can expire before the 10F boss; normal remains ripe there",()=>{
 const a=fixture(),b=fixture();pot(a);pot(b);newDish(a);newDish(b,true);
 clear(a);clear(b);clear(a);clear(b);
 assert.deepEqual([a.result("state.bag[0].freshness"),b.result("state.bag[0].freshness")],[2,1]);
 assert.deepEqual([a.result("getSellPrice(state.bag[0])"),b.result("getSellPrice(state.bag[0])")],[47,88]);
 clear(a);clear(b);
 assert.deepEqual([a.result("[state.stage,isFermentPeak(state.bag[0])]"),b.result("[state.stage,state.bag[0].isSpoiled]")],[[10,true],[10,true]]);
});

test("Marco and full-bag cold conservation both retain their existing timing; the shelf delta is only the opt-in",()=>{
 const a=fixture("aurorasea",true),b=fixture("aurorasea",true);pot(a);pot(b);
 assert.deepEqual([newDish(a).freshness,newDish(b,true).freshness],[5,4]);
 clear(a,.01);clear(b,.01);
 assert.deepEqual([a.result("state.bag[0].freshness"),b.result("state.bag[0].freshness")],[5,4]);
 clear(a,.9);clear(b,.9);
 assert.deepEqual([a.result("state.bag[0].freshness"),b.result("state.bag[0].freshness")],[4,3]);
});

test("other learned aging recipes do not offer quick cooking and a stale opt-in cannot spend their ingredients",()=>{
 const b=fixture();
 b.run(`state.discoveredDishes.add("발효 탄산 절임");const a=gain("frost_nerve"),c=gain("ferment_tongue");addToPot(a.uid);addToPot(c.uid);`);
 assert.equal(shown(b),false);
 b.run("el.btnCookQuickAge.click();");
 assert.deepEqual(b.result("[state.bag.length,state.cooksLeftThisStage]"),[2,1]);
 assert.equal(newDish(b).freshness,5);
});
