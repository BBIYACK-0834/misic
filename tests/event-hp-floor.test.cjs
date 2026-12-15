const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const source = fs.readFileSync(path.resolve(__dirname, "../src/data/events.js"), "utf8");
function fixture() {
  const state = { party: [0, 1, 6, 9, 10, 11, 80].map((hp) => ({ hp, maxHp: 100 })), bag: [], gold: 0 };
  const rewards = [];
  const ctx = vm.createContext({
    state, sfx: { play() {} }, BIOMES: {},
    INGREDIENTS: { prize: { name: "식재료" } },
    addIngredientToBag: (id) => rewards.push(id),
    removeRandomOneFromBag: () => null,
    normalizeBagStacks() {},
  });
  vm.runInContext("Math.random = () => 0.9", ctx);
  vm.runInContext(source, ctx);
  const run = (id, option) => vm.runInContext(`SURVIVAL_EVENTS.find((e) => e.id === '${id}').choices[${option}].run()`, ctx);
  return { state, rewards, run };
}

for (const [name, id, option, healthyHP] of [
  ["raiders without food", "raiders", 0, 65],
  ["raiders lost fight", "raiders", 1, 60],
  ["heatwave forced march", "heatwave", 1, 62],
  ["tomb poison trap", "tomb", 0, 55],
  ["waterfall risky collection", "waterfall_encounter", 0, 66],
]) {
  test(name + ": injuries never restore HP and healthy damage is unchanged", () => {
    const { state, rewards, run } = fixture();
    run(id, option);
    assert.deepEqual(state.party.map((p) => p.hp), [0, 1, 6, 9, 10, 10, healthyHP]);
    if (id === "waterfall_encounter") {
      assert.equal(state.gold, 15);
      assert.deepEqual(rewards, ["prize", "prize"]);
    }
  });
}

test("safe waterfall collection still grants a reward without damaging HP", () => {
  const { state, rewards, run } = fixture();
  run("waterfall_encounter", 1);
  assert.deepEqual(state.party.map((p) => p.hp), [0, 1, 6, 9, 10, 11, 80]);
  assert.equal(state.gold, 10);
  assert.deepEqual(rewards, ["prize"]);
});
