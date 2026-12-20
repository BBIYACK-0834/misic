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
  Object.assign(ctx,{ testSettle:()=>fire(750) });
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
const eventIds=["raiders","heatwave","tomb","waterfall_encounter"];
function open(h,id,{hp=56,companionHp=88,food=false}={}){
 const index=eventIds.indexOf(id);
 assert(index>=0);
 h.run(`
   initialize("caldera",417);
   camp(5,"caldera");
   state.party[0].hp=${hp};
   state.party.push(instantiateHunter("kain",0,1));
   state.party[1].hp=${companionHp};
   ${food?'gain("ember_husk")':''};
   let eventDisplayRolls=0;
   Math.random=()=>{eventDisplayRolls++;return (${index}+.1)/4;};
   openSurvivalEvent(5);
 `);
 assert.equal(h.result("eventDisplayRolls"),1);
 assert.deepEqual(h.result("state.party.map(p=>p.hp)"),[hp,companionHp]);
 assert.equal(h.result("state.phase"),"event");
 return h.result("el.eventChoices.children.map(x=>x.innerHTML)");
}
function click(h,idx,random){
 h.run(`Math.random=()=>${random};el.eventChoices.children[${idx}].click()`);
 return h.result("state.party.map(p=>p.hp)");
}
function quote(markup,[first,second],label){
 const esc=label.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
 assert.match(markup,new RegExp(`<br><span>${esc}: 바르도 ${first} · 카인 ${second}</span>$`));
}
function noQuote(markup){assert.doesNotMatch(markup,/<br><span>.*HP:/);}
test("empty-bag flight alone shows max-HP injury and exact current-to-next HP",()=>{
 const h=boot(),cards=open(h,"raiders");
 quote(cards[0],["56→27","88→71"],"빈 가방으로 도망칠 때 HP");
 assert.deepEqual(click(h,0,.9),[27,71]);
 const stocked=boot();
 noQuote(open(stocked,"raiders",{food:true})[0]);
 assert.deepEqual(click(stocked,0,.9),[56,88]);
});
test("raider fight quote is conditional: failure injures, success pays +25G without injury",()=>{
 const loses=boot(), win=boot();
 const a=open(loses,"raiders",{food:true}),b=open(win,"raiders",{food:true});
 quote(a[1],["56→17","88→66"],"전투 실패 시 HP");
 assert.deepEqual(a,b);
 assert.deepEqual(click(loses,1,.9),[17,66]);
 assert.deepEqual(click(win,1,.2),[56,88]);
 assert.equal(win.result("state.gold"),40);
});
test("only heatwave march option previews exact HP; weather still ages food by existing amounts",()=>{
 const h=boot(),cards=open(h,"heatwave",{food:true});
 noQuote(cards[0]);
 quote(cards[1],["56→21","88→68"],"강행군 후 HP");
 const age=h.result("state.bag[0].freshness");
 assert.deepEqual(click(h,1,.9),[21,68]);
 assert.equal(h.result("state.bag[0].freshness"),age-1);
 const safe=boot();
 open(safe,"heatwave",{food:true});
 assert.deepEqual(click(safe,0,.9),[56,88]);
 assert.equal(safe.result("state.bag[0].freshness"),Math.max(0,age-3));
});
test("Tomb's conditional quote reflects the nonlethal floor and payout options do not harm",()=>{
 const fail=boot(),safe=boot(),win=boot();
 const cards=open(fail,"tomb");
 quote(cards[0],["56→10","88→60"],"도굴 실패 시 HP");
 noQuote(cards[1]);
 assert.deepEqual(click(fail,0,.9),[10,60]);
 open(safe,"tomb"); assert.deepEqual(click(safe,1,.9),[56,88]); assert.equal(safe.result("state.gold"),30);
 open(win,"tomb"); assert.deepEqual(click(win,0,.2),[56,88]); assert.equal(win.result("state.gold"),45);
});
test("waterfall preview takes 18% of current HP and labels the safe collect as uninjured by omission",()=>{
 const h=boot(),cards=open(h,"waterfall_encounter");
 quote(cards[0],["56→46","88→72"],"급류 돌파 후 HP");
 noQuote(cards[1]);
 assert.deepEqual(click(h,0,.8),[46,72]);
 assert.equal(h.result("state.gold"),30);
 assert.equal(h.result("state.bag.reduce((n,x)=>n+x.qty,0)"),2);
});
test("predictor preserves legacy 10 HP floor behavior instead of silently changing balance",()=>{
 const h=boot(),cards=open(h,"heatwave",{hp:7,companionHp:10});
 quote(cards[1],["7→10","10→10"],"강행군 후 HP");
 assert.deepEqual(click(h,1,.9),[10,10]);
});
