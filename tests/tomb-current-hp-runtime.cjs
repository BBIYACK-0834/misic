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
      return {
        party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness]),
        wallet:state.gold,biome:state.biomeId,floor:state.stage,
        bag:state.bag.map(p=>[p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isPrime,!!p.isSpoiled]),
      };
    }
    function initialize(zone,seed){
      setSeed(seed);
      const rng=Math.random,index=Object.keys(BIOMES).indexOf(zone);
      let first=true;
      Math.random=()=>first?(first=false,(index+.2)/Object.keys(BIOMES).length):rng();
      startNewRun();
      if(state.biomeId!==zone)throw Error("unexpected region");
      for(let f=2;f<=10;f++)state.visitedEvents.add(f);
    }
    function fight(seed){
      setSeed(seed);
      el.btnStartBattle.click();
      let ticks=0;
      while(state.phase==="battle"&&ticks++<8000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid true arena");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      const battle={phase:state.phase,ticks,wave:state.subWave,data:snapshot(),drop:state.groundDrops.filter(p=>!p.collected).map(p=>[p.ingId,!!p.isPrime])};
      if(state.phase==="transition")testSettle();
      return battle;
    }
    function preferredRecruit(){
      return ["bram","kain","arin","mina","serin","luna","marco"].find(id=>state.shopCandidates.includes(id));
    }
    function tryHire(sell){
      const candidate=preferredRecruit();
      const cost=getNextRecruitCost();
      if(!candidate||cost===null||state.party.length>=3)return null;
      if(sell){
        const lot=state.bag.filter(p=>!p.isSpoiled).sort((a,b)=>getSellPrice(a)-getSellPrice(b));
        while(state.gold<cost&&lot.length){sellItem(lot[0].uid);if(!state.bag.some(p=>p.uid===lot[0].uid))lot.shift();}
      }
      if(state.gold<cost)return null;
      const before=state.gold;
      if(!shopAction(candidate))throw Error("displayed offer absent: "+candidate);
      return {candidate,cost:before-state.gold};
    }
    function feedOne(){
      const a=state.party.find(p=>p.id==="bardo")||state.party[0];
      const raw=state.bag.filter(p=>!p.isSpoiled&&!p.isDish).sort((x,y)=>((y.atk||0)+(y.def||0)*2)-((x.atk||0)+(x.def||0)*2))[0];
      if(a&&raw)feedMember(a.id,raw.uid);
    }
    function uncover(which,eventSeed,explicitRoll=null) {
      function runEvent(index){
        const native=Math.random;
        Math.random=()=>.55;
        openSurvivalEvent(state.stage);
        Math.random=native;
        if(!el.eventTitle.textContent.includes("지하 식량고"))throw Error("wrong actual event");
        if(explicitRoll===null)setSeed(eventSeed);else Math.random=()=>explicitRoll;
        el.eventChoices.children[index].click();
        const phrase=el.eventOutcomeText.textContent;
        return {phrase,after:snapshot(),seenEvent:state.visitedEvents.has(state.stage),rng:Math.random()};
      }
      return runEvent(which==="risk"?0:1);
    }
    function attempt(zone,floor,seed,profile,which,forced=null) {
      initialize(zone,seed);
      const prefix=[];
      for(let f=1;f<floor;f++){
        let bought=null;
        if(f>1&&profile==="buy"&&state.party.length===1)bought=tryHire(true);
        if(f>1)feedOne();
        const turn=fight((seed+Math.imul(f,2654435761))>>>0);
        prefix.push({bought,turn});
        if(turn.phase!=="transition")return {prefix,reached:false};
      }
      if(state.stage!==floor||state.phase!=="prep")throw Error("unexpected event camp");
      const before=snapshot();
      const eventSeed=(seed^Math.imul(floor,1597334677))>>>0;
      const tr=uncover(which,eventSeed,forced);
      el.btnEventContinue.click();
      if(state.phase!=="prep")throw Error("native event did not continue");
      const recruited=profile==="buy"?tryHire(false):null;
      feedOne();
      const beforeBattle=snapshot();
      const battle=fight((seed+Math.imul(floor,2654435761))>>>0);
      return {prefix,reached:true,before,event:tr,failed:which==="risk"&&tr.phrase.includes("독가스 함정"),recruited,beforeBattle,battle,after:snapshot()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};
