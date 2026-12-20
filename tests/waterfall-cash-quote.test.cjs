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
  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

const wrap=String.raw`
  function waterfallCase(f,z,slots,cash,order,choice,match="",flags={}){
    initialize(z,777);
    state.gold=100;state.shopCandidates=[flags.marco?"marco":"serin","luna","kain"];
    shopAction(flags.marco?"marco":"serin");
    if(flags.course) for(const p of FULL_COURSE_SLOTS.slice(0,6))state.fullCourse[p.id]="already filled";
    camp(f,z);
    const own=BIOMES[z].monsters.map(m=>m.dropTable.common);
    if(match){
      const sample=gain(own[0],match==="prime");
      if(match==="oldFresh")sample.freshness--;
      if(match==="oldTier")sample.tierLv--;
    }
    for(const k of Object.keys(INGREDIENTS).filter(i=>!own.includes(i)).slice(0,slots-state.bag.length))gain(k);
    state.gold=cash;
    const playBefore=snapshot(), beforeUid=state.uidCounter;
    let calls=0;
    const draws=[.99,...order.flatMap(j=>[(j+.25)/own.length,.9])];
    Math.random=()=>{calls++;return draws.shift()??.5;};
    openSurvivalEvent(f);
    const onlyOneOfferRoll=calls===1, afterOffer=snapshot(), offerUid=state.uidCounter;
    const quotes=el.eventChoices.children.map(n=>n.innerHTML);
    const expectedNextCost=getNextRecruitCost();
    el.eventChoices.children[choice].click();
    const after=snapshot();
    return {after,playBefore,afterOffer,beforeUid,offerUid,expectedNextCost,spent:calls,onlyOneOfferRoll,quotes,
      delta:after.gold-cash,received:after.currentBag.filter(x=>own.includes(x[0])),arena:[canvas.width,canvas.height]};
  }
`;
function fire({f=31,z="abyssreef",slots=8,cash=6,order=[0,1],choice=0,match="",flags={}}={}){
 const h=boot();h.run(wrap);
 return h.result(`waterfallCase(${[f,z,slots,cash,order,choice,match,flags].map(JSON.stringify).join(",")})`);
}
function line(res,i){
 return res.quotes[i].match(/<span class="event-gold-quote">([^<]+)<\/span>/)?.[1]??null;
}
function parse(line){
 if(line===null)return null;
 const m=line.match(/즉시 골드 \+(\d+)(?:~(\d+))?G/);
 return [+m[1],+(m[2]??m[1])];
}
test("full 31F Abyssreef bag previews true 31–39 safe vs 57–73 risk; exact 45G threshold",()=>{
 const clash=fire({order:[0],choice:1}),liver=fire({order:[1],choice:1}),both=fire();
 assert.deepEqual(parse(line(both,0)),[57,73]);assert.match(line(both,0),/45G 영입비 확정/);
 assert.deepEqual(parse(line(both,1)),[31,39]);assert.match(line(both,1),/45G 영입비 충족 가능/);
 assert.deepEqual([clash.delta,liver.delta,both.delta],[31,39,65]);
 assert.deepEqual([clash.after.gold,liver.after.gold],[37,45]);
 assert.deepEqual([liver.after.party.map(x=>x[1]),both.after.party.map(x=>x[1])],[[195,115],[160,94]]);
 assert.deepEqual(liver.arena,[1060,340]);assert.equal(both.received.length,0);
});
test("one free slot rewards identical draws without auto-sale and preserves draw order",()=>{
 const x=[[0,0],[0,1],[1,0],[1,1]].map(order=>fire({slots:7,cash:26,order}));
 assert.deepEqual(x.map(q=>q.delta),[15,44,36,15]);
 assert.deepEqual(x.map(q=>q.received.map(i=>i.slice(0,2))),[[["pearl_claw",2]],[["pearl_claw",1]],[["glow_liver",1]],[["glow_liver",2]]]);
 assert.deepEqual(parse(line(x[0],0)),[15,44]);assert.match(line(x[0],0),/45G 영입비 충족 가능/);
 assert.equal(line(x[0],1),null);
});
test("matching stacks merge at full capacity; old tier, age and prime variants never considered matching",()=>{
 const actual=fire({match:"equal",order:[0,0]}), prime=fire({match:"prime",order:[0,0]}),
 age=fire({match:"oldFresh",order:[0,0]}), tier=fire({match:"oldTier",order:[0,0]});
 assert.deepEqual([actual.delta,prime.delta,age.delta,tier.delta],[15,57,57,57]);
 assert.deepEqual(parse(line(actual,0)),[15,73]);assert.deepEqual(parse(line(actual,1)),[10,39]);
 assert.deepEqual(actual.received.map(q=>q[1]),[3]);
});
test("real Marco, full-course freshness and dry region bonus share the pickup calculation",()=>{
 const x=fire({f:51,z:"ambercanyon",match:"equal",flags:{marco:true,course:true},order:[0,0]});
 assert.equal(x.delta,15);
 assert.equal(x.received[0][1],3);
 assert.equal(x.received[0][2],9);
 assert.equal(x.onlyOneOfferRoll,true);
 assert.equal(x.spent,5);
 assert.equal(x.offerUid,x.beforeUid);
 assert.deepEqual({...x.afterOffer,phase:"prep"},x.playBefore);
});
test("no appended line with room or other event types; selection uses only original draws",()=>{
 const safe=fire({slots:6,choice:1,order:[1]}),risk=fire({slots:6});
 assert.deepEqual([line(safe,0),line(safe,1),line(risk,0),line(risk,1)],[null,null,null,null]);
 assert.deepEqual([safe.delta,risk.delta],[10,15]);
 assert.deepEqual([safe.spent,risk.spent],[3,5]);
 const h=boot();
 assert.deepEqual(h.result(`Array.from({length:3},(_,i)=>{initialize("abyssreef",530);Math.random=()=>(i+.15)/4;openSurvivalEvent(4);return el.eventChoices.children.some(n=>n.innerHTML.includes("event-gold-quote"));})`),[false,false,false]);
});
test("22 terrain paid outcomes bound the shown interval for all ordered native draws",()=>{
 const zones=boot().result("Object.keys(BIOMES)");
 for(const z of zones)for(const slots of [7,8])for(const choice of [0,1]){
  const orders=choice?[[0],[1]]:[[0,0],[0,1],[1,0],[1,1]];
  const cuts=orders.map(order=>fire({z,slots,choice,order}));
  const ds=cuts.map(x=>x.delta),min=Math.min(...ds),max=Math.max(...ds);
  for(const r of cuts){
   assert.deepEqual(parse(line(r,choice)),max>(choice?10:15)?[min,max]:null,[z,slots,choice]);
   assert(r.onlyOneOfferRoll);
  }
 }
});
