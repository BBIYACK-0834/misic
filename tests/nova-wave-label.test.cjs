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
    function buyRole(id) {
      state.shopCandidates=[id];shopAction(id);
      const p=state.party.find(x=>x.id===id);
      if(!p)throw Error("hire missing");
      return p;
    }
    function inheritRole(from,to){
      if(!state.shopCandidates.includes(to)||state.gold<20)return false;
      const idx=state.party.findIndex(p=>p.id===from);
      if(idx<0||state.party[idx].eaten<3||state.party[idx].hp<=0)return false;
      if(!shopAction(to,"inherit"))throw Error("offer not in shop");
      el.inheritList.children[idx].click();
      return state.party.some(p=>p.id===to)&&!state.party.some(p=>p.id===from);
    }
    function stagedLineage(f,zone,kind="nova",heir="marco") {
      camp(Math.max(1,f-6),zone);
      state.gold=200;
      buyRole("kain");
      serve("kain","ember_husk");serve("kain","onsen_yolk");
      camp(Math.max(1,f-5),zone);serve("kain","ember_husk",true);
      state.shopCandidates=["bram"];
      if(!inheritRole("kain","bram"))throw Error("Bram inheritance blocked");
      if(kind==="burn")return "bram";
      camp(Math.max(1,f-4),zone);
      serve("bram","chitin_marrow");serve("bram","cloud_breast");
      camp(Math.max(1,f-3),zone);serve("bram","ember_husk");
      state.shopCandidates=[heir];
      if(!inheritRole("bram",heir))throw Error("heir inheritance blocked");
      if(!hasPassive(state.party.find(p=>p.id===heir),"res_nova"))throw Error("Nova not discovered by legal lineage");
      return heir;
    }

    function stockColdHit(zone,low){
      setSeed(39711201);
      const id=stagedLineage(11,zone,"nova","marco");
      camp(11,zone);
      const p=state.party.find(x=>x.id===id);
      state.enemies=state.enemies.slice(0,3);
      p.x=250;p.y=230;
      state.enemies.forEach((e,i)=>{e.x=270+i*90;e.y=230;e.hp=e.maxHp=999;});
      if(low)state.enemies[0].hp=1;
      const before=state.enemies.map(e=>e.hp);
      Math.random=()=>0.5;
      partyAct(p);
      const text=state.floatTexts.findLast(x=>x.text.startsWith("🌋-")).text;
      return {display:Number(text.split("-")[1]),loss:state.enemies.map((e,i)=>before[i]-e.hp)};
    }
    function useDish(id,a,b){
      const x=gain(a), y=gain(b);
      addToPot(x.uid);addToPot(y.uid);el.btnCookNow.click();
      const dish=state.bag.find(p=>p.uid===state.selectedBagUid&&p.isDish);
      if(!dish)throw Error("no dish from legitimate cook");
      feedMember(id,dish.uid);
      return dish.baseDishName;
    }
    function coldHit(zone="saltflats",kind="nova",solo=false,heir="marco",stew=false){
      setSeed(39711201);
      const id=stagedLineage(11,zone,kind,heir);
      camp(11,zone);
      if(stew)useDish(id,"ember_husk","cinder_nectar");
      const p=state.party.find(x=>x.id===id);
      state.enemies=state.enemies.slice(0,solo?1:3);
      p.x=250;p.y=230;
      state.enemies.forEach((e,i)=>{e.x=270+i*90;e.y=230;e.hp=e.maxHp=999;});
      Math.random=()=>0.5;
      const a=p.atk;const before=state.enemies.map(e=>[e.hp,e.def,e.rangeType,e.x]);
      partyAct(p);
      return {id,a,before,after:state.enemies.map(e=>999-e.hp),type:p.rangeType,passives:p.passives.map(t=>t.id),gold:state.gold,
        expectedMod:((getBiomeTrait().allDmgTakenMult||1)*(p.rangeType==="ranged"?(getBiomeTrait().rangedDmgMult||1):1))};
    }
  `);
  return {run,result:(exp)=>JSON.parse(run("JSON.stringify(("+exp+"))"))};
}
module.exports={boot};
if(require.main===module){
  test("locked Nova is not revealed in the codex before legitimate discovery",()=>{
    const b=boot();
    const x=b.result('(renderCodexTab(),el.codexGrid.children.map(x=>x.innerHTML))');
    assert.ok(x.filter(msg=>msg.includes("미발견 계승 공명")).length===4);
    assert.ok(x.every(msg=>!msg.includes("초신성")&&!msg.includes("화염 포함")));
  });

  test("legally discovered Nova explains that its other targets receive a wave from displayed damage including burn",()=>{
    const b=boot();
    const c=b.result('(stagedLineage(11,"saltflats"),renderPartyTab(),renderCodexTab(),[el.partyGrid.children.map(c=>c.innerHTML),el.codexGrid.children.map(c=>c.innerHTML)])');
    const text="다른 적마다 화염을 포함한 주 타격 표시 피해의 75%";
    for(const area of c){
      assert.equal(area.filter(v=>v.includes(text)).length,1);
      assert.ok(area.filter(v=>v.includes(text))[0].includes("기본 화염 +24"));
    }
    assert.ok(c[0].some(v=>v.includes("작열 가루")));
    assert.equal(c[1].filter(v=>v.includes("미발견 계승 공명")).length,3);
  });

  test("a stored old label is only refreshed in present UI; stored labels, passives and unrelated chips remain unchanged",()=>{
    const b=boot();
    const x=b.result('(stagedLineage(11,"saltflats"),state.party[1].passives.find(x=>x.id==="res_nova").label="구형 초신성",saveRunState(),renderPartyTab(),[el.partyGrid.children[1].innerHTML, state.party[1].passives, JSON.parse(localStorage.getItem(STORAGE_RUN_KEY)).party[1].passives])');
    assert.match(x[0],/화염을 포함한 주 타격 표시 피해의 75%/);
    assert.doesNotMatch(x[0],/구형 초신성/);
    assert.equal(x[1].find(p=>p.id==="res_nova").label,"구형 초신성");
    assert.deepEqual(x[1],x[2]);
    assert.match(x[0],/작열 가루/);
  });

  test("actual wave uses displayed primary including +24, even when the primary has 1 HP, and after regional damage scaling",()=>{
    const b=boot().result('stockColdHit("saltflats",true)');
    const c=boot().result('stockColdHit("meteorcrater",false)');
    assert.equal(b.loss[0],1);
    assert.equal(b.loss[1],Math.round(b.display*.75));
    assert.ok(b.loss[1]>Math.round((b.display-24)*.75));
    assert.ok(c.display>b.display);
    assert.equal(c.loss[1],Math.round(c.display*.75));
  });

  test("ordinary burn/Bram and a solo Nova attack preserve existing ±damage behavior",()=>{
    const a=boot().result('coldHit("saltflats","burn")');
    assert.deepEqual(a.passives,["leg_burn"]);
    assert.equal(a.after[0],a.a-a.before[0][1]+12);
    assert.equal(a.after[1],Math.round(a.after[0]*.75));
    const b=boot().result('coldHit("saltflats","nova",true)');
    assert.deepEqual(b.after,[b.a-b.before[0][1]+24]);
  });
}
