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
const helper=`
  const ids=["salt_scallop","smoked_eel","frost_nerve","chitin_marrow","glow_liver","prism_roe"];
  function addLocalPair(c0=1,c1=1){let a,b;for(let i=0;i<c0;i++)a=gain("onsen_yolk");for(let i=0;i<c1;i++)b=gain("ember_husk");return [a,b];}
  function showPot(a,b){addToPot(a.uid);addToPot(b.uid);return el.potResultBox.children.find(x=>x.className?.includes("caldera-broth-cook"));}
  function result(a,b){
    const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
    return {qty:[a.qty,b.qty],left:state.cooksLeftThisStage,slots:state.bag.length,gold:state.gold,dish:dish?.baseDishName||null,qtyDish:dish?.qty||null,fresh:dish?.freshness||null,
      heal:dish?.healPct||null,stage:state.stage,learned:[...state.discoveredDishes]};
  }
`;
function make(z="caldera"){
 const h=boot();h.run(helper);h.run(`initialize("${z}",0x415d182);camp(4,"${z}");switchTab("cook");`);
 return h;
}
test("unknown local option does not spoil the name, and choosing it discovers the existing recipe only",()=>{
 const r=make().result(`(()=>{
  const [a,b]=addLocalPair(),button=showPot(b,a),label=button.textContent;
  const before=[...state.discoveredDishes];
  button.click();const x=result(a,b);
  const target=state.party[0];target.hp=30;feedMember(target.id,state.selectedBagUid);
  return {x,label,before,hp:target.hp,max:target.maxHp,f:target.fullness};
 })()`);
 assert.match(r.label,/미발견/);assert.doesNotMatch(r.label,/수란/);
 assert.deepEqual(r.before,[]);assert.deepEqual(r.x.learned,["온천수 수란 탕"]);
 assert.deepEqual(r.x.qty,[0,0]);assert.equal(r.x.left,0);
 assert.equal(r.x.heal,.45);assert.equal(r.x.fresh,4);assert.equal(r.f,2);
 assert.equal(r.hp,30+Math.round(r.max*.45));
});
test("regular cook still makes stock ★★ carpaccio from the local pair",()=>{
 const r=make().result(`(()=>{
  const [a,b]=addLocalPair();showPot(a,b);el.btnCookNow.click();
  const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
  return {...result(a,b),quality:dish.qualityLabel};
 })()`);
 assert.equal(r.dish,"고압 혈류 카르파초");assert.deepEqual(r.learned,["고압 혈류 카르파초"]);
 assert.equal(r.quality,"★★");assert.equal(r.heal,null);assert.equal(r.fresh,2);
});
test("other biomes and wrong ingredients do not expose local route even with the same taste tags",()=>{
 const neutral=make("saltflats").result(`(()=>{const [a,b]=addLocalPair();return [!!showPot(a,b),getRecipeResult(a,b).name];})()`);
 assert.deepEqual(neutral,[false,"고압 혈류 카르파초"]);
 const fish=make().result(`(()=>{const a=gain("aged_loin"),b=gain("ember_husk");return [!!showPot(a,b),getRecipeResult(a,b).name];})()`);
 assert.deepEqual(fish,[false,"고압 혈류 카르파초"]);
});
test("the existing rich+umami broth still works globally",()=>{
 const r=make("saltflats").result(`(()=>{const a=gain("salt_scallop"),b=gain("aged_loin");const local=!!showPot(a,b);el.btnCookNow.click();return {local,...result(a,b)};})()`);
 assert.equal(r.local,false);assert.equal(r.dish,"온천수 수란 탕");
});
test("sold or spoiled reserved ingredient invalidates a queued local click",()=>{
 for(const mode of ["sale","spoil"]){
  const r=make().result(`(()=>{const [a,b]=addLocalPair(),b0=showPot(a,b);
    if("${mode}"==="sale")sellItem(a.uid);else convertToSpoiled(a);b0.click();return result(a,b);
  })()`);
  assert.equal(r.left,1);assert.equal(r.qty[1],1);assert.equal(r.dish,null);
 }
});
test("full bag refuses the extra cook unless a slot clears or the identical quality dish merges",()=>{
 const blocked=make().result(`(()=>{const [a,b]=addLocalPair(2,2);ids.forEach(id=>gain(id));const btn=showPot(a,b);btn.click();return {disabled:btn.disabled,...result(a,b)};})()`);
 assert.equal(blocked.disabled,true);assert.deepEqual(blocked.qty,[2,2]);assert.equal(blocked.left,1);assert.equal(blocked.slots,8);
 const allowed=make().result(`(()=>{const [a,b]=addLocalPair(1,2);ids.forEach(id=>gain(id));const btn=showPot(a,b);btn.click();return {disabled:btn.disabled,...result(a,b)};})()`);
 assert.equal(allowed.disabled,false);assert.equal(allowed.slots,8);assert.equal(allowed.dish,"온천수 수란 탕");
 const merge=make().result(`(()=>{let [a,b]=addLocalPair();showPot(a,b).click();camp(5,"caldera");[a,b]=addLocalPair(2,2);ids.slice(0,5).forEach(id=>gain(id));const btn=showPot(a,b);btn.click();return {disabled:btn.disabled,...result(a,b)};})()`);
 assert.equal(merge.disabled,false);assert.equal(merge.qtyDish,2);assert.equal(merge.slots,8);
});
test("known local recipe is named and a second stale click cannot spend another cook",()=>{
 const r=make().result(`(()=>{state.discoveredDishes.add("온천수 수란 탕");const [a,b]=addLocalPair(2,2),btn=showPot(a,b);btn.click();btn.click();return {label:btn.textContent,...result(a,b)};})()`);
 assert.match(r.label,/온천수 수란 탕/);assert.equal(r.qtyDish,1);assert.deepEqual(r.qty,[1,1]);assert.equal(r.left,0);
});

test("clicking the old local button after leaving Caldera cannot bypass the location gate",()=>{
 const r=make().result(`(()=>{
  const [a,b]=addLocalPair(),btn=showPot(a,b);
  state.biomeId="saltflats";btn.click();return result(a,b);
 })()`);
 assert.equal(r.left,1);assert.deepEqual(r.qty,[1,1]);assert.equal(r.dish,null);
});
test("a legacy overfull bag can shrink but cannot replace a slot without shrinking",()=>{
 const r=make().result(`(()=>{
   const [a,b]=addLocalPair(1,2);
   ids.forEach(id=>gain(id));
   state.bag.push({...state.bag[2],uid:-123,baseId:"ember_legacy_extra"});
   const first=showPot(a,b);
   first.click();
   const old={count:state.bag.length,left:state.cooksLeftThisStage,blocked:first.disabled};
   b.qty=1;
   renderCookTab();
   const now=el.potResultBox.children.find(x=>x.className?.includes("caldera-broth-cook"));
   now.click();
   return {old,now:result(a,b),allowed:!now.disabled};
 })()`);
 assert.deepEqual(r.old,{count:9,left:1,blocked:true});
 assert(r.allowed);assert.equal(r.now.slots,8);assert.equal(r.now.dish,"온천수 수란 탕");
});
