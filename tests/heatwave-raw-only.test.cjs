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
  Object.assign(ctx,{ testSettle() {
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("Missing victory timer");
    timers.delete(entry[0]);entry[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="saltflats") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed);beginBattle();
      let frames=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,x.isPrime])};
    }
    function settle(event=null) {
      const rolls=event===null?[]:[.1,event];
      Math.random=()=>rolls.shift()??.9;
      testSettle();
    }
    function dismiss() {
      Math.random=()=>.9;
      el.btnEventContinue.click();
    }
    function choose(id) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function feedAll(id) {
      for(const item of [...state.bag]) for(let i=item.qty;i>0;i--)feedMember(id,item.uid);
      if(state.bag.length)throw Error("expected actual F1/F2 food to fit the stomach budget");
    }
    function selFood(id){return state.bag.find(p=>p.baseId===id&&!p.isSpoiled);}
    function cookSoup(){
      const q=selFood("quartz_plate"),roe=selFood("prism_roe");
      if(!q||!roe)return null;
      addToPot(q.uid);
      addToPot(roe.uid);
      el.btnCookNow.click();
      const dish=state.bag.find(p=>p.uid===state.selectedBagUid);
      if(dish?.baseDishName!=="온천수 수란 탕")throw Error("real authored recipe failed");
      return dish;
    }
    function bag(){
      return state.bag.map(p=>({name:p.baseDishName||p.baseId,freshness:p.freshness,qty:p.qty,price:getSellPrice(p),spoiled:!!p.isSpoiled,quality:p.qualityLabel||null}));
    }
    function party(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.def,p.fullness,p.eaten]);
    }
    function gather(seed1,seed2,seed3){
      Math.random=()=>.285;startNewRun();
      if(state.biomeId!=="prismcavern")throw Error("expected actual Prism start");
      const first=fight(seed1);
      if(first.phase!=="transition")return {skip:"F1 did not clear"};
      settle();
      const second=fight(seed2);
      if(second.phase!=="transition")return {skip:"F2 did not clear"};
      settle();
      if(!choose("serin"))throw Error("expected 25G earned to hire Serin");
      const dish=cookSoup();
      if(!dish)return {skip:"not enough real raw pieces"};
      const soup=dish.uid;
      const cooked={food:bag().find(x=>x.name==="온천수 수란 탕"),party:party()};
      const third=fight(seed3);
      if(third.phase!=="transition")return {skip:"F3 did not clear"};
      settle(.3);
      if(!el.eventTitle.textContent.includes("이상 폭염"))throw Error("F4 heatwave expected");
      if(!state.bag.find(p=>p.uid===soup))throw Error("soup no longer exists");
      return {soup,first,second,third,cooked,before:{bag:bag(),party:party(),gold:state.gold}};
    }
    function route(seed1,seed2,seed3,seed4,choice=0,method="sell"){
      const first=gather(seed1,seed2,seed3);
      if(first.skip)return first;
      el.eventChoices.children[choice].click();
      const after={party:party(),bag:bag(),message:el.eventOutcomeText.textContent};
      dismiss();
      const dish=state.bag.find(p=>p.uid===first.soup);
      const changed=!!dish&&!dish.isSpoiled;
      let recruited=false;
      if(changed&&method==="sell"){sellItem(dish.uid);recruited=choose("kain");}
      if(changed&&method==="feed")feedMember("bardo",dish.uid);
      const next={party:party(),bag:bag(),gold:state.gold};
      const fourth=fight(seed4);
      return {first,after,changed,recruited,next,fourth};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module){
  const prices="387276917,3816266512,1013904223,303602125";
  const gatherRoute="gather(387276917,3816266512,1013904223)";

  test("real Prism loot makes a finite soup that survives a 4F heatwave while raw quartz and roe still expire",()=>{
    const r=boot().read(`route(${prices},0,"sell")`);
    assert.deepEqual(r.first.cooked.food,{name:"온천수 수란 탕",freshness:4,qty:1,price:43,spoiled:false,quality:"★★"});
    assert.deepEqual(r.after.bag.map(p=>[p.name,p.freshness,p.price,p.spoiled]),
      [["prism_roe",0,0,true],["온천수 수란 탕",3,43,false],["quartz_plate",0,0,true]]);
    assert.deepEqual(r.after.party,r.first.before.party);
  });

  test("the protected soup can pay for the actual 45G third hunter who fights on the floor",()=>{
    const r=boot().read(`route(${prices},0,"sell")`);
    assert.deepEqual([r.first.before.gold,r.after.bag[1].price,r.recruited,r.next.gold],[8,43,true,6]);
    assert.deepEqual(r.fourth.hp,[["bardo",146],["serin",115],["kain",110]]);
    assert.equal(r.fourth.phase,"transition");
  });

  test("the same finite soup can be eaten instead, restoring the actual tank and retaining the party size",()=>{
    const r=boot().read(`route(${prices},0,"feed")`);
    assert.equal(r.next.gold,8);
    assert.deepEqual(r.next.party,[["bardo",229,229,8,2,1],["serin",115,115,3,0,0]]);
    assert.deepEqual(r.fourth.hp,[["bardo",186],["serin",115]]);
  });

  test("march retains its real 18% max HP loss and one-day raw protection, not a free salvage",()=>{
    const r=boot().read(`route(${prices},1,"sell")`);
    assert.deepEqual(r.after.party.map(p=>[p[0],p[1]]),[["bardo",126],["serin",94]]);
    assert.deepEqual(r.after.bag.map(p=>[p.name,p.freshness,p.price]),
      [["prism_roe",0,0],["온천수 수란 탕",3,43],["quartz_plate",2,15]]);
    assert.match(r.after.message,/HP -18%, 생재료 유통기한 -1/);
  });

  test("the next normal victorious stage still decays a protected nonpermanent cooked dish",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      const g=${gatherRoute};el.eventChoices.children[0].click();dismiss();
      const before=bag().find(x=>x.name==="온천수 수란 탕");
      const w=fight(303602125);if(w.phase!=="transition")throw Error("normal F4 must clear");
      settle();
      const after=bag().find(x=>x.name==="온천수 수란 탕");
      return [before.freshness,before.spoiled,after.freshness,after.spoiled,after.price,state.stage];
    })()`);
    assert.deepEqual(r,[3,false,2,false,37,5]);
  });

  test("raw-only and already spoiled stacks retain their old heatwave rules; permanent dishes stay unaffected",()=>{
    const r=boot().read(`(()=>{
      camp(4,"ambercanyon");
      addIngredientToBag("sun_jerky");
      addIngredientToBag("venom_gland");
      addIngredientToBag("onsen_yolk");convertToSpoiled(state.bag.at(-1));
      addDishToBag(TAG_RECIPES.find(x=>x.preserveType==="permanent"),1,"★★",1);
      SURVIVAL_EVENTS.find(x=>x.id==="heatwave").choices[0].run();
      return bag().map(x=>[x.freshness,x.spoiled]);
    })()`);
    assert.deepEqual(r,[[4,false],[0,true],[0,true],[99,false]]);
  });

  test("shown event text distinguishes raw ingredients and does not promise any continuing timer immunity",()=>{
    const g=boot();
    g.run(gatherRoute);
    assert.match(g.run("el.eventDesc.textContent"),/생재료 유통기한이 3일/);
    assert.match(g.run("el.eventDesc.textContent"),/이번 폭염/);
  });
}
