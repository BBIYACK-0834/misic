// 60 Seconds!-Style Survival & Wilderness Gourmet Events

function pickCurrentBiomeIngredientId() {
  const biome = BIOMES[state.biomeId];
  if (biome && biome.monsters && biome.monsters.length > 0) {
    const m = biome.monsters[Math.floor(Math.random() * biome.monsters.length)];
    return Math.random() < 0.35 ? m.dropTable.rare : m.dropTable.common;
  }
  const keys = Object.keys(INGREDIENTS);
  return keys[Math.floor(Math.random() * keys.length)];
}

const EVENT_INJURY = {
  fleeWithoutFood: { rate: 0.15, label: "빈 가방으로 도망칠 때 HP" },
  failedRaid: { rate: 0.20, label: "전투 실패 시 HP" },
  heatwaveMarch: { rate: 0.18, label: "강행군 후 HP" },
  tombGas: { rate: 0.25, label: "도굴 실패 시 HP" },
  waterfallRush: { rate: 0.18, useCurrentHp: true, label: "급류 돌파 후 HP" },
};

function getEventInjuryHp(hunter, injury) {
  const basis = injury.useCurrentHp ? hunter.hp : hunter.maxHp;
  return Math.max(10, hunter.hp - Math.round(basis * injury.rate));
}

function applyEventInjury(injury) {
  state.party.forEach((hunter) => { hunter.hp = getEventInjuryHp(hunter, injury); });
}

function describeEventInjury(injury) {
  const changes = state.party
    .filter((hunter) => hunter.hp > 0)
    .map((hunter) => `${hunter.name.split(" ").pop()} ${hunter.hp}→${getEventInjuryHp(hunter, injury)}`);
  return changes.length ? `${injury.label}: ${changes.join(" · ")}` : "";
}

const SURVIVAL_EVENTS = [
  {
    id: "raiders",
    tag: "🏴‍☠️ 약탈 이벤트",
    icon: "🏴‍☠️",
    title: "어둠의 도굴단 습격!",
    desc: "어둠 속에서 도굴단이 야영지를 포위했습니다! 가방 속 식재료를 노리고 있습니다.",
    choices: [
      {
        title: "식재료 1개 던져주고 도망치기",
        sub: "상한 음식이 있으면 우선 던짐! (없으면 식재료 1개 상실)",
        describeInjury: () => state.bag.length === 0 ? describeEventInjury(EVENT_INJURY.fleeWithoutFood) : "",
        run: () => {
          const spoiled = state.bag.find((x) => x.isSpoiled);
          if (spoiled) {
            consumeOneFromStack(spoiled.uid);
            sfx.play("cook");
            return `🤣 [${spoiled.icon} ${spoiled.name}]을(를) 던져주자 도굴단이 배탈이 나 도망쳤습니다!!`;
          }
          const lost = removeRandomOneFromBag();
          if (lost) {
            sfx.play("rot");
            return `😢 [${lost.icon} ${lost.name}] 1개를 던져주고 무사히 빠져나왔습니다.`;
          }
          applyEventInjury(EVENT_INJURY.fleeWithoutFood);
          return "줄 음식이 없어 조금 얻어맞고 도망쳤습니다! (파티 HP -15%)";
        },
      },
      {
        title: "맞서 싸워 지켜내기! (도박 50%)",
        sub: "성공: +25G & 현재 사냥터 재료 1개 / 실패: 식재료 1개 강탈 & 파티 HP -20%",
        describeInjury: () => describeEventInjury(EVENT_INJURY.failedRaid),
        run: () => {
          if (Math.random() < 0.5) {
            state.gold += 25;
            const k = pickCurrentBiomeIngredientId();
            addIngredientToBag(k);
            sfx.play("cook");
            return `🔥 도굴단 격퇴! 전리품 +25G & [${INGREDIENTS[k].name}] 획득!`;
          }
          const lost = removeRandomOneFromBag();
          applyEventInjury(EVENT_INJURY.failedRaid);
          sfx.play("rot");
          return `💀 역습! 파티 HP -20%${lost ? ` & [${lost.name}] 강탈` : ""}!`;
        },
      },
    ],
  },
  {
    id: "heatwave",
    tag: "☀️ 재난 이벤트",
    icon: "☀️",
    title: "이상 폭염 경보! (3일치 부패 위기)",
    desc: "갑작스러운 열파가 덮쳤습니다! 영구 보존이 아닌 재료·요리가 한꺼번에 3일치나 상합니다!",
    choices: [
      {
        title: "그냥 버티기 (유통기한 -3!)",
        sub: "유한 음식 유통기한 -3 (영구 요리는 안전 · 상한 음식은 저주 칸!)",
        run: () => {
          const spoiled = [];
          state.bag.forEach((item) => {
            if (item.isPermanent || item.isSpoiled) return;
            item.freshness -= 3;
            if (item.freshness <= 0) {
              convertToSpoiled(item);
              spoiled.push(`${item.name}×${item.qty}`);
            }
          });
          normalizeBagStacks();
          sfx.play("rot");
          return spoiled.length ? `🤢 폭염으로 [${spoiled.join(", ")}]이(가) 상해버렸습니다!` : "☀️ 다행히 상한 재료가 없습니다!";
        },
      },
      {
        title: "얼음 협곡까지 강행군 (HP -18%)",
        sub: "파티 체력 소모로 유통기한 감소 -1로 방어",
        describeInjury: () => describeEventInjury(EVENT_INJURY.heatwaveMarch),
        run: () => {
          applyEventInjury(EVENT_INJURY.heatwaveMarch);
          state.bag.forEach((item) => {
            if (item.isPermanent || item.isSpoiled) return;
            item.freshness -= 1;
            if (item.freshness <= 0) convertToSpoiled(item);
          });
          normalizeBagStacks();
          return "🧊 강행군으로 폭염 피해를 최소화했습니다! (HP -18%, 유통기한 -1)";
        },
      },
    ],
  },
  {
    id: "tomb",
    tag: "🏚️ 도굴 스테이지",
    icon: "🏚️",
    title: "고대 미식가의 지하 식량고 도굴!",
    desc: "봉인된 고대 지하 창고를 발견했습니다. 금화와 희귀 특수부위가 보이지만 함정 냄새도 강합니다...",
    choices: [
      {
        title: "깊숙이 도굴하기! (성공 60%)",
        sub: "성공: +30G & 희귀 식재료 2개 / 실패: 독가스 (HP -25%)",
        describeInjury: () => describeEventInjury(EVENT_INJURY.tombGas),
        run: () => {
          if (Math.random() < 0.6) {
            state.gold += 30;
            const keys = Object.keys(INGREDIENTS);
            const k1 = pickCurrentBiomeIngredientId();
            const k2 = keys[Math.floor(Math.random() * keys.length)];
            addIngredientToBag(k1);
            addIngredientToBag(k2);
            sfx.play("cook");
            return `💎 도굴 대성공! +30G & [${INGREDIENTS[k1].name}], [${INGREDIENTS[k2].name}] 획득!`;
          }
          applyEventInjury(EVENT_INJURY.tombGas);
          sfx.play("rot");
          return "☠️ 독가스 함정 발동! 파티 HP -25%!";
        },
      },
      {
        title: "입구 금화만 살짝 챙기기 (안전)",
        sub: "안전하게 +15G 획득",
        run: () => {
          state.gold += 15;
          sfx.play("pickup");
          return "💰 안전하게 +15G를 챙겼습니다!";
        },
      },
    ],
  },
  {
    id: "waterfall_encounter",
    tag: "🌊 비경 모험 이벤트",
    icon: "🌊",
    title: "대폭포 비경의 미식 조우!",
    desc: "절벽 너머 거대한 무지개 폭포 아래에 희귀 괴수들이 낳은 신선한 특수 부위가 반짝이고 있습니다!",
    choices: [
      {
        title: "급류를 뚫고 채집하기 (HP -18%)",
        sub: "파티 현재 HP -18% 대신 현재 사냥터 식재료 2개 & +15G!",
        describeInjury: () => describeEventInjury(EVENT_INJURY.waterfallRush),
        run: () => {
          applyEventInjury(EVENT_INJURY.waterfallRush);
          state.gold += 15;
          const k1 = pickCurrentBiomeIngredientId();
          const k2 = pickCurrentBiomeIngredientId();
          addIngredientToBag(k1);
          addIngredientToBag(k2);
          sfx.play("cook");
          return `🌊 급류 돌파 성공! +15G & [${INGREDIENTS[k1].name}], [${INGREDIENTS[k2].name}] 수확!`;
        },
      },
      {
        title: "폭포 주변 안전 채집 (안전)",
        sub: "현재 사냥터 식재료 1개 & +10G 획득 (체력 손실 없음)",
        run: () => {
          state.gold += 10;
          const k = pickCurrentBiomeIngredientId();
          addIngredientToBag(k);
          sfx.play("pickup");
          return `🌈 안전한 폭포 가장자리에서 +10G & [${INGREDIENTS[k].name}] 1개를 채집했습니다!`;
        },
      },
    ],
  },
];
