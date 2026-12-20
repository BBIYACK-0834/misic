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
    function shopAction(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      return true;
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
function newGame(){
 const game=boot();game.run(String.raw`function cookSoda(p){
 if(!p||p.hp<=0||p.fullness!==0||state.cooksLeftThisStage<=0)return false;
 const food=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).sort((x,y)=>x.freshness-y.freshness);
 const a=food.find(x=>x.cat==="crisp"),b=food.find(x=>x.cat==="ferment");
 if(!a||!b||state.bag.length>=MAX_BAG_SLOTS&&a.qty!==1&&b.qty!==1)return false;
 addToPot(a.uid);addToPot(b.uid);
 el.btnCookNow.click();
 const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
 if(dish?.augment?.id!=="aug_haste")throw Error("actual soda creation failed");
 feedMember(p.id,dish.uid);return true;
}
`);return game;
}
function probe(o={}){
 return newGame().result(`(()=>{
  const {heals=5,attacks=0,stack=3,zone="saltflats",midmeal=false,newFloor=false,wave2=false,other=false}=${JSON.stringify(o)};
  initialize(zone,0x8118da6);state.gold=100;state.shopCandidates=["serin","mina","luna"];
  shopAction("serin");
  const s=state.party.find(x=>x.id==="serin"),t=state.party.find(x=>x.id==="bardo");
  for(let floor=10-stack;floor<10;floor++){
    if(midmeal)break;
    camp(floor,zone);gain("smoked_eel");gain("ferment_tongue");
    if(!cookSoda(s))throw Error("real soda not fed");
  }
  camp(10,zone);el.btnStartBattle.click();s.hitCount=attacks;
  if(other){
    addOrStackPassive(s,{id:"aug_shock",label:"shock"});
    addOrStackPassive(s,{id:"aug_ferment",label:"leech"});
    addOrStackPassive(s,{id:"leg_regen",label:"regen"});
  }
  t.maxHp=800;t.hp=1;
  const beforeEnemy=state.enemies.map(x=>x.hp);
  const self=s.hp;
  for(let i=0;i<heals;i++)partyAct(s);
  const afterEnemy=state.enemies.map(x=>x.hp),healed=t.hp-1,afterSelf=s.hp;
  if(midmeal){
    gain("smoked_eel");gain("ferment_tongue");
    if(!cookSoda(s))throw Error("real midbattle soda not fed");
  }
  if(newFloor){camp(11,zone);el.btnStartBattle.click();}
  if(wave2){state.enemies.forEach(x=>x.hp=0);stepCombat(1/30);}
  t.atb=0;s.atb=0;
  const clock=state.biomeTickClock;
  stepCombat(1/30);
  return {gauge:s.atb,spd:s.spd,stack:getPassiveStacks(s,"aug_haste"),healed,hits:s.hitCount,sameEnemies:JSON.stringify(beforeEnemy)===JSON.stringify(afterEnemy),self,afterSelf,w:state.subWave,clock};
 })()`);
}
function close(x,y){assert(Math.abs(x-y)<.000001,`${x} versus ${y}`);}
test("three cooked sodas accelerate the next heal by 45% after five heals, but not further",()=>{
 const a=probe({heals:0}),b=probe(),c=probe({heals:7});
 assert.equal(a.stack,3);assert(b.healed>0);assert.equal(b.hits,0);
 close(a.gauge,56/30*a.spd);close(b.gauge,a.gauge*1.45);close(c.gauge,b.gauge);
});
test("ten total hits and heals share the existing cap",()=>{
 const one=probe({attacks:3,heals:0}),both=probe({attacks:3,heals:2}),past=probe({attacks:7,heals:3});
 assert.equal(one.hits,3);assert.equal(both.hits,3);assert.equal(past.hits,7);
 close(one.gauge,56/30*one.spd*1.27);close(both.gauge,56/30*both.spd*1.45);close(past.gauge,both.gauge);
});
test("healing never triggers shock, regen, or lifesteal",()=>{
 const p=probe({heals:1,attacks:3,other:true});
 assert(p.sameEnemies&&p.healed>0);assert.equal(p.self,p.afterSelf);assert.equal(p.hits,3);
});
test("without soda, heals do not accelerate the action gauge",()=>{
 assert.equal(probe({stack:0,heals:0}).gauge,probe({stack:0}).gauge);
});
test("reinforcements preserve the ramp; a new floor clears it",()=>{
 const a=probe({wave2:true,heals:0}),b=probe({wave2:true});
 assert.equal(a.w,2);assert.equal(b.w,2);close(b.gauge,a.gauge*1.45);
 assert.deepEqual(probe({newFloor:true,heals:0}).gauge,probe({newFloor:true}).gauge);
});
test("a soda eaten midbattle can use already made healing actions",()=>{
 const a=probe({midmeal:true,heals:0}),b=probe({midmeal:true});
 assert.equal(a.stack,1);close(b.gauge,a.gauge*1.15);
});
test("the old saved character label and dish description do not hide the heal effect",()=>{
 const game=newGame();
 const {bag,party,saved,reloaded,recipe}=game.result(`(()=>{
  initialize("saltflats",0x2448bc);state.gold=30;state.shopCandidates=["serin","luna","mina"];
  shopAction("serin");const s=state.party.find(x=>x.id==="serin");
  gain("smoked_eel");gain("ferment_tongue");cookSoda(s);
  s.passives[0].label="공격할수록 공속 가속";
  camp(2,"saltflats");gain("smoked_eel");gain("ferment_tongue");cookSoda(s);
  camp(3,"saltflats");gain("smoked_eel");gain("ferment_tongue");
  const a=state.bag.find(x=>x.cat==="crisp"),b=state.bag.find(x=>x.cat==="ferment");
  addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
  const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
  dish.desc="공격할수록 공속 가속";
  s.passives[0].label="공격할수록 공속 가속";
  el.btnStartBattle.click();state.party[0].hp=1;partyAct(s);saveRunState();
  const saved=JSON.parse(localStorage.getItem(STORAGE_RUN_KEY));
  loadRunState();const loaded=state.party.find(x=>x.id==="serin");
  renderBagTab();renderPartyTab();
  return {bag:el.bagDetailPanel.innerHTML,party:el.partyGrid.children[1].innerHTML,
   saved:Object.keys(saved.party[1]),reloaded:serinHasteHeals.get(loaded)??0,
   recipe:TAG_RECIPES.find(r=>r.augment?.id==="aug_haste").desc};
 })()`);
 assert.match(bag,/세린 회복마다/);assert.match(party,/세린 회복마다/);assert.match(recipe,/세린 회복마다/);
 assert(!saved.some(k=>/hasteheal/i.test(k)));assert.equal(reloaded,0);
});
test("a non-healer's ordinary attack uses the stock three-hit haste ramp",()=>{
 const x=newGame().result(`(()=>{
   initialize("saltflats",0x35571);
   const t=state.party[0];gain("smoked_eel");gain("ferment_tongue");cookSoda(t);
   camp(2,"saltflats");el.btnStartBattle.click();
   const e=state.enemies[0];state.enemies=[e];e.x=t.x+30;e.y=t.y;e.atb=0;
   t.hitCount=3;t.atb=0;stepCombat(1/30);
   return {spd:t.spd,atb:t.atb,hits:t.hitCount};
 })()`);
 assert.equal(x.hits,3);close(x.atb,56/30*x.spd*1.09);
});
