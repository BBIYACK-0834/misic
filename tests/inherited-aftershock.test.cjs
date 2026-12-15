const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
function fixture() {
  const ctx = vm.createContext({
    document: { getElementById: () => ({ getContext: () => ({}), addEventListener() {}, classList: { add() {} } }) },
    localStorage: { getItem: () => null, setItem() {} },
    sfx: { play() {} },
  });
  vm.runInContext("Math.random = () => .5", ctx);
  for (const rel of ["src/data/biomes.js", "src/data/hunters.js", "src/engine/state.js", "src/engine/combat.js", "src/engine/ui.js"]) {
    let code = readFileSync(path.join(root, rel), "utf8");
    if (rel.endsWith("/ui.js")) {
      const listeners = code.indexOf('\ndocument.querySelectorAll(".tab-btn").forEach');
      if (listeners < 0) throw new Error("UI listeners not found");
      code = code.slice(0, listeners);
    }
    vm.runInContext(code, ctx, { filename: rel });
  }
  return vm.runInContext(`
    renderPartyTab = renderDpsMeter = renderDeck = updateHud = () => {};
    ({
      run({ id = "bardo", donor, passives = [], hps = [500, 500, 500], hitCount = 0, injured = false }) {
        state.biomeId = "saltflats";
        const unit = instantiateHunter(donor || id, 1, 1, 25);
        unit.eaten = 3;
        state.party = [unit];
        state.gold = 100;
        if (donor) executeInheritance(donor, id, 20);
        const hunter = state.party[0];
        hunter.atk = 100;
        hunter.crit = .05;
        hunter.hitCount = hitCount;
        if (injured) hunter.hp = 1;
        hunter.passives.push(...passives);
        state.battleStats = { [id]: { dmg: 0, heal: 0 } };
        state.floatTexts = [];
        state.enemies = hps.map((hp, i) => ({
          id: "e" + i, x: hunter.x + 10 + i * 20, y: hunter.y, def: 0, hp, maxHp: hp,
          dropTable: { rareP: 0, commonP: 0, common: "salt_scallop" }
        }));
        partyAct(hunter);
        return {
          health: state.enemies.map(e => e.hp),
          dealt: state.battleStats[id].dmg,
          inherited: hunter.passives.some(p => p.id === "leg_echo"),
          splashes: state.floatTexts.filter(t => t.text.startsWith("✨-")).length,
          heal: state.battleStats[id].heal,
        };
      }
    })
  `, ctx);
}
const plain = (obj) => JSON.parse(JSON.stringify(obj));
const echo = { id: "leg_echo" };
const dish = (stacks = 1) => ({ id: "aug_splash", stacks });

test("real Bram → Bardo inheritance applies 40% once to each non-primary target", () => {
  const r = plain(fixture().run({ donor: "bram" }));
  assert.equal(r.inherited, true);
  assert.deepEqual(r.health, [400, 460, 460]);
  assert.equal(r.splashes, 2);
  assert.equal(r.dealt, 180);
});

test("plain attacks and dish splash are unchanged; echo plus dish uses the existing cap", () => {
  const { run } = fixture();
  for (const [passives, hp] of [[[], 500], [[dish()], 488], [[echo, dish()], 448], [[echo, dish(5)], 435]]) {
    assert.deepEqual(plain(run({ passives })).health, [400, hp, hp]);
  }
});

test("Nova supersedes inherited echo and dish splash instead of proccing twice", () => {
  const r = plain(fixture().run({ passives: [echo, dish(5), { id: "res_nova" }] }));
  assert.deepEqual(r.health, [376, 407, 407]);
  assert.equal(r.splashes, 2);
});

test("a secondary killed by Bram's cleave is excluded from echo", () => {
  const r = plain(fixture().run({ id: "bram", passives: [echo], hps: [500, 70, 500] }));
  assert.deepEqual(r.health, [400, 0, 460]);
  assert.equal(r.splashes, 1);
  assert.equal(r.dealt, 215);
});

test("no splash on solo targets, healing actions, or a secondary killed by shock", () => {
  const { run } = fixture();
  assert.equal(run({ passives: [echo], hps: [500] }).splashes, 0);
  const healed = plain(run({ id: "serin", passives: [echo], injured: true }));
  assert.deepEqual(healed.health, [500, 500, 500]);
  assert.equal(healed.heal, 170);
  assert.equal(healed.splashes, 0);
  const shocked = plain(run({ passives: [echo, { id: "aug_shock" }], hps: [500, 5, 500], hitCount: 3 }));
  assert.equal(shocked.health[1], 0);
  assert.equal(shocked.splashes, 1);
});
