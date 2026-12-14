'use strict';

/* 게임 밸런스 수치는 전부 여기 모아둔다. 다른 파일은 이 값을 읽기만 한다. */

// 몬스터의 최대 레벨 (바닥에 떨어지는 무기도 잡은 몬스터 레벨을 따르므로 여기까지)
const LEVEL_MAX = 23;
/* 무기 레벨 표의 끝. 보스의 신화 무기(보스 레벨 + 10)와 대장간 강화가
   23을 넘어 계속 세져야 한다. 사막 몬스터(24~40)가 떨구는 무기도 자기 레벨을 그대로 따른다. */
const WEAPON_LEVEL_MAX = 60;

/* 레벨을 색 등급으로 묶는다 — 이제 무기(칼날 색)와 드랍 양에만 쓴다.
   몬스터 색은 종류가 정하고(ENEMY_COLORS), 위험도는 이름표 색이 알려준다.
   (1~4 / 5~8 / 9~13 / 14~18 / 19~23 — 숲, 24~29 / 30~35 / 36~ — 사막) */
const LEVEL_TIER_BREAKS = [4, 8, 13, 18, 23, 29, 35, 41, 48, 54];
/* 보스의 신화 무기 한 자루 — { key, weapon, level, name, unique }.
   종류는 그 맵에서 몇 번째 보스인가로 (첫째 단검, 둘째 검, 셋째 도끼), 레벨은 보스 레벨 + 10 */
function legendSpec(bossKey) {
  const L = CONFIG.weapons.legends[bossKey], boss = CONFIG.bosses[bossKey];
  if (!L || !boss) return null;
  let order = 0;
  for (const id in CONFIG.maps) {
    const i = CONFIG.maps[id].caves.findIndex(c => c.boss === bossKey);
    if (i >= 0) { order = i; break; }
  }
  return {
    key: bossKey, name: L.name, unique: L.unique,
    weapon: CONFIG.weapons.legendOrder[order] || 'sword',
    level: Math.min(WEAPON_LEVEL_MAX, boss.level + CONFIG.weapons.legendLevelBonus),
  };
}

/* 저장된 무기 칸·바닥 무기의 신화 표식을 읽는다.
   예전의 '성장 무기'(growing)는 그 종류의 숲 보스 신화 무기로 바꿔 읽는다 (SLIMELORD → SLIME MONARCH 등) */
function legendKeyOf(s) {
  if (!s) return null;
  if (CONFIG.weapons.legends[s.legend]) return s.legend;
  if (s.growing) return { dagger: 'slime', sword: 'wolf', axe: 'mushroom' }[s.weapon] || null;
  return null;
}

// 신화 무기의 레벨 — 예전 성장 무기를 읽을 때는 저장된 레벨과 신화 무기 레벨 중 높은 쪽 (갖고 있던 힘을 잃지 않게)
function legendLevelOf(s, key) {
  const L = legendSpec(key);
  const saved = Math.max(1, Math.round((s && (s.level || s.weaponLevel)) || 1));
  return (s && s.growing && !s.legend && L) ? Math.max(saved, L.level) : saved;
}

function levelTier(level) {
  for (let i = 0; i < LEVEL_TIER_BREAKS.length; i++) {
    if (level <= LEVEL_TIER_BREAKS[i]) return i;
  }
  return LEVEL_TIER_BREAKS.length;
}

/* 몬스터 색 — 종류마다 하나로 고정한다.
   예전에는 레벨 등급이 색을 정해서 같은 슬라임도 레벨에 따라 초록·파랑·빨강이었는데,
   그러면 색을 보고 "저게 무슨 몬스터인가"를 알 수 없었다.
   이제 색은 종류를 뜻하고, "나한테 센가"는 이름표 색(difficultyColor)이 알려준다.
   m = 어두운면, M = 본체, n = 하이라이트 */
const ENEMY_COLORS = {
  slime:    { m: '#1a6b4a', M: '#35c08a', n: '#9ff0c8' },   // 숲 — 민트빛 젤리 (풀밭 위에서 묻히지 않게 잔디보다 맑게)
  mushroom: { m: '#6e1c1c', M: '#c93f3f', n: '#ffa08f' },   // 숲 — 붉은 갓
  wolf:     { m: '#39414f', M: '#6d7a8c', n: '#c2cddb' },   // 숲 — 잿빛 털
  scorpion: { m: '#7a4a10', M: '#d98a2b', n: '#ffd27a' },   // 사막 — 호박빛 껍질
  cactus:   { m: '#4a6a12', M: '#8fbf3a', n: '#e0f08a' },   // 사막 — 라임빛 (배경 선인장보다 밝아야 몬스터로 읽힌다)
  sandworm: { m: '#3e2d4a', M: '#7a5f96', n: '#c7b0e0' },   // 사막 — 자줏빛 (모래 위에서 한눈에 보인다)
  wisp:     { m: '#1b4a66', M: '#4fb8e0', n: '#d8f6ff' },   // 설원 — 푸른 불꽃 (눈 위에서 빛나 보인다)
  yeti:     { m: '#5a4630', M: '#b89a74', n: '#f0e2cc' },   // 설원 — 누런 털 (흰 눈과 구별되게 탁하게)
  golem:    { m: '#2a5a72', M: '#7fd4e8', n: '#e8fbff' },   // 설원 — 얼음덩이
};

/* 이름표 색 — 그 몬스터가 지금 나에게 얼마나 벅찬가 (레벨 차이로 잰다).
   몬스터 몸 색이 종류로 고정됐으므로, 위험도는 이 색이 혼자 짊어진다.
     내 레벨보다 3 이상 높다  -> 빨강 (버겁다)
     ±2 안쪽                 -> 주황 (해볼 만하다)
     3 이상 낮다             -> 흰색 (쉽다) */
const DIFFICULTY = {
  hardAt: 3,
  easyAt: -3,
  hard: '#ff5c5c',
  normal: '#ffb35c',
  easy: '#f0f4f8',
};

function difficultyColor(enemyLevel, playerLevel) {
  const diff = enemyLevel - (playerLevel || 1);
  if (diff >= DIFFICULTY.hardAt) return DIFFICULTY.hard;
  if (diff <= DIFFICULTY.easyAt) return DIFFICULTY.easy;
  return DIFFICULTY.normal;
}

// 몬스터가 주는 경험치 전체 배수 — 성장 속도를 한 곳에서 조절한다
const ENEMY_XP_MULT = 0.7;

/* 레벨별 능력치를 23줄짜리 표로 적는 대신 곡선으로 만든다.
   base 에서 시작해 레벨이 1 오를 때마다 growth 배씩 커진다.
   레벨 폭이 넓어졌으므로 한 레벨당 차이는 작게 잡았다. */
function buildLevels(base, growth, extra) {
  const out = [];
  for (let lv = 1; lv <= LEVEL_MAX; lv++) {
    const k = lv - 1;
    const s = {};
    for (const key in base) {
      const g = growth[key] === undefined ? 1 : growth[key];
      let v = base[key] * Math.pow(g, k);
      if (key === 'xp') v *= ENEMY_XP_MULT;
      s[key] = (key === 'scale') ? +v.toFixed(3) : Math.max(1, Math.round(v));
    }
    if (extra) Object.assign(s, extra(lv));
    out.push(s);
  }
  return out;
}

/* 레벨당 증가율 — 세 몬스터가 같은 곡선을 쓰고 시작값만 다르다.
   체력 +11.5%/레벨, 공격력 +9%/레벨 정도로 완만하다.
   (1레벨 대비 23레벨은 체력 약 11배, 공격력 약 6.7배)

   11주차 밸런싱: 공격력 시작값을 올리고 증가율도 조금 높였다.
   전에는 같은 레벨 슬라임에게 20번을 맞아야 죽어서 위협이 없었다.
   목표는 '같은 레벨 슬라임 기준 1레벨 12번 -> 12레벨 11번 -> 23레벨 7번' —
   초반은 여유 있게 배우고, 깊이 갈수록 둘러싸이면 정말 위험해지도록. */
/* 표(1~23) 밖의 레벨이 필요할 때 — 사막 몬스터(24~40)와 늙은 버섯(30)이 쓴다.
   23레벨 값에서 더 완만한 증가율(ENEMY_GROWTH_HIGH)로 늘려 잡는다.
   숲의 증가율을 그대로 쓰면 지수 곡선이 플레이어의 직선 성장을 앞질러
   40레벨에서는 세 대에 죽고 열두 대를 때려야 했다 — 완만하게 잡으면 다섯 대 / 일곱 대 정도가 된다. */
function enemyStatsAt(levels, level) {
  if (level <= levels.length) return levels[level - 1];
  const top = levels[levels.length - 1], k = level - levels.length;
  const s = Object.assign({}, top);
  for (const key in ENEMY_GROWTH) {
    if (top[key] === undefined) continue;
    const g = ENEMY_GROWTH_HIGH[key] === undefined ? ENEMY_GROWTH[key] : ENEMY_GROWTH_HIGH[key];
    const v = top[key] * Math.pow(g, k);
    s[key] = key === 'scale' ? +v.toFixed(3) : Math.max(1, Math.round(v));
  }
  return s;
}

// 23레벨 너머의 증가율 (사막) — 체력 +7.5%, 공격 +5.5%, 경험치 +8%
const ENEMY_GROWTH_HIGH = { hp: 1.075, atk: 1.055, xp: 1.08, scale: 1.01 };

const ENEMY_GROWTH = {
  hp: 1.115,
  atk: 1.09,
  speed: 1.010,       // 너무 빨라지면 도망칠 수 없으므로 아주 조금만
  detect: 1.012,
  scale: 1.022,       // 덩치로도 레벨이 보이게
  xp: 1.115,
  knockback: 0.988,   // 레벨이 높을수록 덜 밀린다
};

const CONFIG = {
  // 내부 렌더링 해상도 (CSS로 3배 확대되어 도트가 보인다)
  VIEW_W: 384,
  VIEW_H: 216,

  TILE: 16,
  /* 맵 크기. 시작점에서 가장자리까지 레벨 1~23이 펼쳐지므로 넉넉해야 멀리 나갈 맛이 난다.
     나무·수풀 같은 장식 개수와 몬스터 수는 이 크기에 맞춰 자동으로 늘어난다
     (World.scaled 기준값 80x60=4800타일). */
  MAP_W: 160,  // 타일 단위 -> 2560px
  MAP_H: 120,  // 타일 단위 -> 1920px

  // 지형 생성 기준값. 노이즈가 이 값을 넘으면 해당 지형이 된다 (0~1)
  world: {
    waterLevel: 0.86,      // 연못 — 너무 낮추면 맵이 물로 갈라진다
    shoreLevel: 0.80,      // 연못 둘레 모래사장
    oasisLevel: 0.90,      // 사막의 오아시스 (더 드물다)
    oasisGrassLevel: 0.85, // 오아시스 둘레 풀밭
    clearingLevel: 0.24,   // 흙바닥 공터
    meadowLevel: 0.71,     // 꽃밭
    treeLevel: 0.42,       // 이 값을 넘는 곳부터 나무가 자란다 (낮출수록 숲이 빽빽해진다)
    startClearTiles: 8,    // 시작 지점 주변은 물·나무 없이 비운다 (타일)
    pathWidth: 1,          // 흙길 반폭 (타일)
    // 나무 뒤에 캐릭터가 서면 그 나무가 이만큼 옅어진다 (잎사귀에 가려 안 보이는 일을 막는다)
    treeFade: { alpha: 0.38, speed: 14 },   // speed: 클수록 빨리 옅어지고 돌아온다 (1/초)
  },

  // 분위기 연출 — 떠다니는 꽃가루, 떨어지는 나뭇잎, 화면 가장자리 어둡게
  ambient: {
    motes: 30,
    leaves: 14,
    vignette: 0.5,
    swaySpeed: 1.6,        // 풀이 흔들리는 속도
  },

  player: {
    speed: 66,             // px/초
    maxHp: 60,
    /* 데스 페널티 — 쓰러지면 들고 있던 골드의 이만큼을 잃는다 (창고에는 골드가 없으니 피할 곳은 없다).
       죽어도 잃는 게 없으면 보스 방에 몸으로 부딪혀 보는 것밖에 안 된다. 절반이면 아프지만 판을 엎을 만큼은 아니다 */
    deathGoldLoss: 0.5,
    attackDamage: 7,       // 기본 공격력 — 실제 데미지 = 이 값 x 무기 종류 배수 x 무기 레벨 배수
    attackCooldown: 0.40,  // 초
    attackDuration: 0.26,  // 휘두르는 데 걸리는 시간
    hitWindow: [0.04, 0.20], // 이 구간에만 판정이 살아있다
    reach: 21,             // 무기 사거리 (px)
    arcHalfWidth: 0.95,    // 부채꼴 반각 (라디안)
    invulnTime: 0.75,      // 피격 후 무적 시간
    /* 자연 회복 — 피해를 받지 않고 regenDelay 초가 지나면 초당 최대 체력의 regenRate 만큼 찬다.
       포션을 아끼며 잠깐 물러나 숨을 고르는 선택지를 주되, 싸움 중에는 안 찬다 (맞을 때마다 다시 기다린다) */
    regenDelay: 6,
    regenRate: 0.02,       // 초당 2% — 0 에서 가득 차는 데 50초
    knockbackTaken: 95,
    critChance: 0.10,
    critMult: 1.8,
    // 쿨다운이 끝나기 직전에 누른 공격을 이 시간만큼 기억했다가 바로 이어서 낸다.
    // 없으면 정확한 타이밍에 눌러야만 연속 공격이 되어 손맛이 나쁘다.
    attackBuffer: 0.18,
    // 마우스가 이 거리보다 가까우면 겨냥이 흔들리므로 직전 방향을 유지한다
    aimDeadzone: 7,
  },

  /* 대시 — 충전식. 최대 2회까지 모아뒀다가 연달아 쓸 수 있다.
     짧은 무적이 붙어 있어 늑대의 돌진이나 포자를 통과해 피하는 용도로 쓴다. */
  dash: {
    charges: 2,
    speed: 265,
    time: 0.16,          // 대시가 이어지는 시간
    invuln: 0.22,        // 대시하는 동안 붙는 무적 (대시 시간보다 살짝 길게)
    recharge: 2.27,      // 충전 하나가 다시 차기까지 (초) — 3.4초에서 1.5배 빠르게 (12-14)
    gap: 0.18,           // 연속으로 쓸 때 최소 간격
    buffer: 0.18,        // 대시 입력도 잠깐 기억해둔다
  },

  /* 스킬 — 평타 말고 따로 쓰는 공격 수단. 쿨다운이 있고 플레이어 레벨로 열린다.
       Q 10레벨 · R 20레벨 · Z 30레벨 · X 40레벨

     무기마다 자기한테 어울리는 스킬 넷을 따로 가진다. 스킬도 그 무기 평타의 성격을 잇는다.
       검   CROSS 십자베기 / SPIN 회전베기 / WAVE 검기 / STORM 검무        — 좌우로 베고, 마무리가 크다
       단검 FLURRY 연속 찌르기 / SHADOW 그림자 밟기 / KNIVES 비수 / REAPER 사신 — 곧게, 급소(치명타), 빠르게 파고든다
       도끼 QUAKE 땅 찍기 / RAGE 광폭화 / RIFT 대지 가르기 / TITAN 거인의 일격 — 무겁게, 넓게, 기절과 밀어내기

     **높은 레벨 스킬일수록 세다.** 한 대상이 한 번에 받는 위력(아래 damageMult 들을 합친 것)이
     10 < 20 < 30 < 40 레벨 순으로 커지도록 맞췄다 — 대신 쿨다운도 길어진다.
                 10레벨       20레벨              30레벨          40레벨
       검        3.8          7.5                 11              16
       단검      5.8          7.5 (매복 포함)      최대 12         최대 17
       도끼      2.4 + 기절   약 10 (6초 동안)      15              20 + 기절

     위력(damageMult)은 "무기 종류 배수를 뺀 평타" 에 곱한다 (기본 공격 x 무기 레벨 배수).
     안 그러면 단검(0.55배) 스킬이 도끼(1.55배) 스킬보다 늘 약해진다 — 스킬은 무기 종류와 무관하게
     각자의 수치로만 세기가 정해져야 공평하다.
     움직임이 특별한 스킬(phases·launchAt·strikes·leap 등)은 js/skills.js 의 SkillKit 이 굴린다. */
  skills: {
    buffer: 0.18,          // 스킬 입력도 잠깐 기억해둔다
    keys: ['Q', 'R', 'Z', 'X'],
    byWeapon: {
      sword: [
        {
          // 십자베기 — 누르기만 하면 넓게 두 번 벤다: 한쪽에서 베고, 반대쪽에서 되받아 더 세게. 벨 때마다 앞으로 파고든다
          id: 'cross', name: '십자베기', key: 'Q', unlockLevel: 10,
          cooldown: 6.0,
          arc: 1.5,            // 평타(0.95)보다 훨씬 넓게
          reachBonus: 6,
          duration: 0.58,
          lunge: 110,
          phases: [
            { at: [0.05, 0.21], dir: 1, damageMult: 1.5, knockMult: 1.2 },
            { at: [0.29, 0.47], dir: -1, damageMult: 2.3, knockMult: 2.4 },   // 되받아 베기 — 1.5 + 2.3 = 3.8
          ],
          shake: 4.5,
          color: '#ffb35c',
        },
        {
          id: 'spin', name: '회전베기', key: 'R', unlockLevel: 20,
          cooldown: 10.5,
          damageMult: 0.63,    // 한 번 맞는 위력은 낮다 — 대신 오래 돌며 여러 번 맞힌다
          arc: Math.PI,        // 360도 — 둘러싸였을 때 빠져나오는 기술
          reachBonus: 22,
          duration: 1.65,
          hitWindow: [0.08, 1.58],
          hitInterval: 0.17,   // 도는 동안 이 간격으로 다시 맞는다 (약 9번)
          moveScale: 0.45,     // 도는 동안 평소의 45% 속도로 걸을 수 있다
          knockMult: 1.4,
          // 다 돌고 나면 마무리 일격 — 둘레를 한 번 더 크게 베어 멀리 날린다 (0.63 x 9 + 1.8 = 7.5)
          finalBurst: { damageMult: 1.8, reachBonus: 26, knockMult: 2.6 },
          shake: 3,
          color: '#7ec8ff',
        },
        {
          // 검기 — 크게 한 번 휘둘러 초승달 검기를 날린다. 멀리(180px) 날아가며 닿는 적을 전부 벤다 (x11)
          id: 'wave', name: '검기', key: 'Z', unlockLevel: 30,
          cooldown: 13,
          damageMult: 11,
          duration: 0.38,
          launchAt: 0.12,
          shot: { kind: 'wave', speed: 280, range: 180, halfWidth: 20, depth: 7, pierce: true, knockMult: 1.8 },
          shake: 5,
          color: '#7ec8ff',
        },
        {
          /* 검무 — 1초 동안 좌우로 몰아 베고(열 번, 마우스를 따라간다) 마지막에 크게 마무리 (0.9 x 10 + 7 = 16).
             베는 동안 천천히 걸을 수 있다 */
          id: 'storm', name: '검무', key: 'X', unlockLevel: 40,
          cooldown: 18,
          damageMult: 0.9,
          arc: 1.2,
          reachBonus: 10,
          duration: 1.32,
          hitWindow: [0.04, 0.98],
          hitInterval: 0.09,
          slashes: 10,         // 정확히 열 번 (프레임에 따라 하나 더 끼거나 빠지지 않게)
          aimFollow: true,
          moveScale: 0.3,
          knockMult: 0.5,
          finale: { at: 1.04, damageMult: 7, arc: 1.6, reachBonus: 16, knockMult: 3 },
          shake: 3,
          color: '#7ec8ff',
        },
      ],
      dagger: [
        {
          /* 연속 찌르기 — 다섯 번 찌른다. 평타처럼 판정이 가는 띠이고, 찌를 때마다 **마우스 쪽으로 다시 겨눈다**
             (훑으며 찌를 수 있다). 찌르는 동안 걸을 수 있고, 다섯 번째는 반드시 급소 (1 x 4 + 1.8 = 5.8) */
          id: 'flurry', name: '연속찌르기', key: 'Q', unlockLevel: 10,
          cooldown: 6.0,
          damageMult: 1.0,
          lineWidth: 6,
          reachBonus: 8,       // 단검 22 + 8 = 30
          duration: 0.5,
          hitWindow: [0.04, 0.48],
          hitInterval: 0.1,
          stabs: 5,
          lastCrit: true,
          moveScale: 0.6,
          knockMult: 0.5,
          shake: 2,
          color: '#c8ffd8',
        },
        {
          // 그림자 밟기 — 겨냥한 쪽으로 순간 이동하듯 파고들며 지나친 적을 전부 치명타로 벤다. 지나가는 동안 무적
          id: 'shadow', name: '그림자밟기', key: 'R', unlockLevel: 20,
          cooldown: 9.0,
          damageMult: 3.6,
          forceCrit: true,     // 반드시 치명타 (x1.8) — 실질 6.5배, 매복 찌르기까지 약 7.5
          arc: Math.PI,
          reachBonus: -6,      // 몸에 스친 적만 (사거리 16 + 적 반지름)
          duration: 0.26,
          hitWindow: [0, 0.26],
          dashSpeed: 420,      // 0.26초 x 420 = 약 110px
          invuln: true,
          ambush: 1.5,         // 빠져나온 뒤 이 안에 찌르면 그 찌르기는 반드시 급소 (매복)
          knockMult: 0.4,
          shake: 3,
          color: '#c79ce8',
        },
        {
          /* 비수 — 부채꼴로 다섯 자루를 던진다. 비수는 급소만 노린다 (전부 치명타 2.2 x 1.8 = 4).
             처음 닿은 적에서 멈추고, 한 적은 한 번에 세 자루까지만 맞는다 (최대 12) */
          id: 'knives', name: '비수', key: 'Z', unlockLevel: 30,
          cooldown: 12,
          damageMult: 2.2,
          forceCrit: true,
          duration: 0.3,
          launchAt: 0.08,
          shot: { kind: 'knife', count: 5, spread: 0.16, speed: 340, range: 165, radius: 3, perTarget: 3, knockMult: 0.5 },
          moveScale: 0.6,
          shake: 2,
          color: '#c8ffd8',
        },
        {
          /* 사신 — 둘레 120 안의 적에게 차례로 순간 이동하며 일곱 번 벤다. 전부 급소, 그동안 무적.
             한 적은 세 번까지 (보스 하나면 2.8 x 1.8 x 3 + 마지막 일격 x1.4 = 약 17), 끝나면 매복 */
          id: 'reaper', name: '사신', key: 'X', unlockLevel: 40,
          cooldown: 18,
          damageMult: 2.8,
          forceCrit: true,
          range: 120,
          strikes: 7,
          perTarget: 3,
          stepTime: 0.09,
          finalMult: 1.4,
          duration: 0.8,       // 실제 길이는 벨 횟수로 다시 정한다
          ambush: 1.5,
          knockMult: 0.3,
          shake: 3,
          color: '#c79ce8',
        },
      ],
      axe: [
        {
          // 땅 찍기 — 도끼를 들어올렸다 내리찍어 주위 전체를 때리고 멀리 밀어낸다. 예고(들어올림)가 길다
          id: 'quake', name: '땅찍기', key: 'Q', unlockLevel: 10,
          cooldown: 8.0,
          damageMult: 2.4,
          arc: Math.PI,
          reachBonus: 23,      // 도끼 사거리 24 + 23 = 47 반경
          duration: 0.7,
          windup: 0.38,        // 들어올리는 시간 — 이 동안은 무방비
          hitWindow: [0.38, 0.5],
          knockMult: 2.6,
          stun: 1.3,           // 맞은 적은 이만큼 기절한다 (엘리트는 절반, 보스는 안 걸린다)
          shake: 7,
          color: '#ffb35c',
        },
        {
          /* 광폭화 — 도끼의 약점을 한동안 지운다.
             손이 빨라지고(쿨다운 x1.5, 휘두르기 자체도 x1.4 빠르게) 위력 x1.2,
             휘두르면서 걸을 수 있고(15% → 55%), 맞아도 밀리지 않는다.
             6초 내내 휘두르면 평소보다 약 10 만큼 더 넣는다 (30레벨 스킬보다 약하게 맞췄다) */
          id: 'rage', name: '광폭화', key: 'R', unlockLevel: 20,
          cooldown: 20.0,
          duration: 0.3,       // 발동 동작
          buff: { time: 6, attackSpeed: 1.5, damageMult: 1.2, swingSpeed: 1.4, moveScale: 0.55, steady: true },
          shake: 3,
          color: '#ff6b6b',
        },
        {
          /* 대지 가르기 — 들어올렸다 내리찍으면 겨눈 쪽으로 땅이 150px 갈라지며 솟는다.
             찍은 자리 둘레(반경 30)는 x5, 갈라진 금 위의 적은 x10 을 맞고 1.6초 기절 (찍은 자리 앞이면 둘 다 — 15) */
          id: 'rift', name: '대지가르기', key: 'Z', unlockLevel: 30,
          cooldown: 14,
          damageMult: 10,
          windup: 0.3,
          slam: { damageMult: 5, radius: 30 },
          length: 150,
          halfWidth: 14,
          travel: 0.4,         // 금이 끝까지 가는 데 걸리는 시간
          stun: 1.6,
          duration: 0.85,
          knockMult: 0.6,
          shake: 6,
          color: '#ffb35c',
        },
        {
          /* 거인의 일격 — 마우스 쪽(최대 120px)으로 뛰어올라 내리찍는다. 공중에선 무적,
             착지하면 반경 64 안 전부 x20, 2초 기절, 크게 날린다 */
          id: 'titan', name: '거인의일격', key: 'X', unlockLevel: 40,
          cooldown: 22,
          damageMult: 20,
          leap: 120,
          air: 0.45,
          radius: 64,
          stun: 2.0,
          duration: 0.72,
          knockMult: 3,
          shake: 10,
          color: '#ff6b6b',
        },
      ],
    },
  },

  /* 무기 3종. 한 상대에게 넣는 초당 데미지는 셋이 거의 같다 (damageMult / cooldown ≈ 2.5).
     차이는 **평타의 모양**이다 (아래 style 참고) —
       단검  빠른 찌르기. 한 줄만 맞히지만 세 번째마다 급소(치명타)라 치명타 피해 옵션과 궁합이 좋다
       검    좌우 번갈아 베기 + 세 번째 마무리 베기. 가장 무난하다
       도끼  들어올렸다 크게 휩쓸기. 판정이 반원에 가까워 여럿을 한 번에 치고 멀리 밀어낸다 */
  weapons: {
    order: ['dagger', 'sword', 'axe'],
    /* 평타는 무기마다 모양이 다르다 (style). 판정·그림·소리·걸음이 전부 여기서 갈린다.
       thrust 단검 — 겨눈 쪽으로 곧게 찌른다. 판정은 부채꼴이 아니라 가는 띠(반폭 lineWidth).
                     찌르는 동안에도 거의 제 속도로 걷고, 이어 찌르면 세 번째는 반드시 치명타 (급소)
       slash  검   — 오른쪽·왼쪽을 번갈아 벤다. 세 번째는 앞으로 내디디며 넓게 베는 마무리 (finisher)
       cleave 도끼 — 뒤로 들어올렸다가(windup) 반원 가까이 크게 휩쓴다. 맞은 적은 바깥으로 튕겨 나가고,
                     휘두르는 동안은 거의 못 걷는다
       moveScale 휘두르는 동안 걸음 배수 · combo 이어 치기 칸 수 */
    dagger: { name: '단검', style: 'thrust', damageMult: 0.55, cooldown: 0.26, duration: 0.18, hitWindow: [0.03, 0.12],
              reach: 22, arc: 0.86, lineWidth: 5, knockMult: 0.60, moveScale: 0.8, combo: 3,
              blurb: '찌르기 · 셋째는 급소' },
    sword:  { name: '검', style: 'slash', damageMult: 1.00, cooldown: 0.40, duration: 0.26, hitWindow: [0.04, 0.20],
              reach: 21, arc: 0.95, knockMult: 1.00, moveScale: 0.4, combo: 3, blurb: '베기 · 셋째는 마무리',
              // 마무리 — 1.3배 위력에 1.3배 쿨다운이라 초당 데미지는 그대로, 대신 넓고 멀리 밀어낸다
              finisher: { damageMult: 1.3, cooldownMult: 1.3, arc: 1.3, reachBonus: 4, knockMult: 1.8, lunge: 70 } },
    axe:    { name: '도끼', style: 'cleave', damageMult: 1.55, cooldown: 0.62, duration: 0.40, windup: 0.12, hitWindow: [0.15, 0.32],
              reach: 24, arc: 1.45, knockMult: 1.70, moveScale: 0.15, combo: 2,
              blurb: '휩쓸기 · 넓게 밀어낸다' },
    comboWindow: 0.45,   // 공격이 끝나고 이 안에 다시 휘두르면 이어 치기가 이어진다 (넘기면 첫 타부터)

    /* 무기 레벨 — 레벨당 +2.5% 로 아주 완만하다 (L1 x1.00 -> L23 x1.55 -> L36 x1.875 -> L60 x2.475).
       바닥 드랍은 몬스터 레벨을 따르고, 보스의 신화 무기는 보스 레벨 + 10 이다.
       이 게임은 무기가 아니라 플레이어 레벨이 중심이므로, 무기는 거들 뿐이다.
       좋은 무기를 주우면 조금 수월해지지만, 진짜로 강해지는 건 레벨업이다. */
    levelMult: (function () {
      const a = [];
      for (let lv = 1; lv <= WEAPON_LEVEL_MAX; lv++) a.push(+(1 + (lv - 1) * 0.025).toFixed(3));
      return a;
    })(),
    // 칼날 색 — 레벨이 아니라 색 등급(levelTier)으로 고른다
    levelColor: ['#c8d0d8', '#8fe0a8', '#7ec8ff', '#c79ce8', '#ffb35c', '#ffb08a', '#f0f4f8', '#b48fd8', '#9fe8ff', '#7dffe0', '#fff2a0'],
    /* 보스의 신화 무기 — 보스가 확률로 떨구는 이름 있는 무기.
       **종류는 그 맵에서 몇 번째 보스인가**가 정한다 (legendOrder: 첫째 단검, 둘째 검, 셋째 도끼),
       **레벨은 보스 레벨 + legendLevelBonus** 로 고정이다 (예전 '성장 무기'는 내 레벨을 따라 올랐다).
       이름표가 무지개로 흐르고, 바닥에선 오라가 돌고, 휘두르면 무지개 잔상이 남는 것은 그대로다.
       이름은 떨군 보스에게서 따 왔고, 고유 효과(CONFIG.uniques)를 하나씩 들고 온다 — 전설 장비와 같은 규칙.
         한자어 두 글자로 짧고 묵직하게 — '~의 ~' 꼴은 설명이라 무게가 실리지 않는다
         거대 슬라임   → 부식(腐蝕)  찔린 자리가 녹아내리는 독침
         우두머리 늑대 → 혈랑(血狼)  피에 젖은 무리의 우두머리
         늙은 버섯     → 고사(枯死)  찍힌 것은 말라 죽는다
         여왕 전갈     → 극독(劇毒)  스치기만 해도 독이 오른다
         가시 폭군     → 형극(荊棘)  쥔 손까지 찌르는 가시밭의 칼
         모래의 군주   → 유사(流沙)  발밑을 삼키는 모래
         서리 망령왕   → 청염(靑焰)  차갑게 타는 푸른 불
         설인 족장     → 설붕(雪崩)  한 번 휘두르면 눈사태가 따라온다
         만년빙 거상   → 혹한(酷寒)  닿은 것은 다시 녹지 않는다 */
    legendColor: '#ffd93d',          // 이름표를 무지개로 못 쓰는 곳(창고 목록 등)에 쓰는 금색
    legendOrder: ['dagger', 'sword', 'axe'],
    legendLevelBonus: 10,
    legends: {
      slime:    { name: '부식', unique: 'momentum' },
      wolf:     { name: '혈랑', unique: 'swiftFoot' },
      mushroom: { name: '고사', unique: 'executioner' },
      queen:    { name: '극독', unique: 'venomFang' },
      tyrant:   { name: '형극', unique: 'thorns' },
      sandlord: { name: '유사', unique: 'phantom' },
      wraith:   { name: '청염', unique: 'overload' },
      chief:    { name: '설붕', unique: 'secondWind' },
      colossus: { name: '혹한', unique: 'aegis' },
    },
    /* 신화 무기의 이름표와 바닥 오라에 쓰는 무지개.
       hsl 로 매끈하게 돌리지 않고 일곱 색을 딱딱 끊어 쓴다 — 도트 그림에는 이쪽이 어울린다 */
    rainbow: ['#ff5c5c', '#ffb35c', '#ffe066', '#7dff8a', '#5cd8ff', '#8f8fff', '#e08fff'],
  },

  equipment: {
    startWeapon: 'sword',    // 게임 시작 장착 무기
    startWeaponLevel: 1,
    // 몬스터 종류·레벨과 무관하게 모두 같은 확률로 무기를 떨군다
    dropChance: 0.10,
    // 몬스터 종류마다 떨구는 무기가 정해져 있다. 성능은 셋 다 같으므로
    // "어떤 무기를 쓸지"는 취향이고, 원하는 무기를 얻으려면 그 몬스터를 노리면 된다.
    weaponByType: {
      slime: 'dagger',
      wolf: 'sword',
      mushroom: 'axe',
      scorpion: 'dagger',
      cactus: 'axe',
      sandworm: 'sword',
    },
    // 떨어지는 무기의 레벨은 잡은 몬스터의 레벨과 같다.
    weaponLifetime: 60,      // 바닥 무기가 사라지기까지 (초)
  },

  levelUp: {
    /* n레벨 -> n+1레벨에 필요한 경험치.
       몬스터 레벨 폭이 넓어진 만큼 성장을 빠르게 하려고 요구량을 크게 낮췄다.
       (Lv5 기준 268 -> 90, Lv10 기준 718 -> 270) */
    xpNeed: (lv) => Math.round(10 + lv * lv * 2 + lv * 6),
    /* 레벨업이 이 게임의 성장 축이다. 무기 레벨 배수를 완만하게(x1.55까지) 낮춘 대신
       레벨당 증가폭을 크게 잡아, 강해지는 체감이 레벨업에서 나오도록 했다.
       기본 공격력 7에서 시작해 30레벨이면 65 — 약 9배로 늘어난다. */
    hpGain: 8,
    damageGain: 2.0,
  },

  spawn: {
    /* 맵에 동시에 존재하는 몬스터 수.
       80마리면 화면(약 324타일)에 평균 1.4마리라 너무 휑했다.
       250마리면 평균 4마리쯤 보여서 돌아다니는 내내 교전이 이어진다. */
    maxAlive: 250,
    respawnMin: 2.5,        // 죽은 뒤 다시 등장하기까지 (초)
    respawnMax: 6.0,
    minDistFromPlayer: 78,  // 플레이어 코앞에 튀어나오지 않도록
    // 어떤 몬스터가 몇 레벨로 나올지는 그 자리의 "위험도"(시작점에서의 거리)가 정한다 (CONFIG.maps)
  },

  /* ── 엘리트 몬스터 (로드맵 9주차) ───────────────────────
     250마리가 전부 똑같으면 사냥은 배경음이 된다. 그중 몇 마리에 접두사를 붙여
     "어, 저거"를 만든다 — 덩치가 크고, 발밑에 고리가 돌고, 이름표에 별이 붙는다.

     엘리트는 보스가 아니다. 보스는 동굴에 들어가 약속하고 싸우지만 엘리트는 길에서 마주친다.
     그래서 숫자를 보스만큼 올리지 않았다 — 체력 2.6배 정도라 피해 갈 수도, 붙어볼 수도 있다.
     대신 보상은 확실하게 올렸다 (경험치 4배, 골드 3배, 전리품 2배, 장비는 RARE 이상 확정).

     접두사는 수치만 바꾸는 것이 아니라 **싸우는 법을 바꾼다** —
     날쌘 놈에게서는 못 도망치고, 단단한 놈은 밀리지 않아 치고 빠지기가 안 통하고,
     불타는 놈은 죽을 때가 위험하고, 분열하는 놈은 죽인 뒤에도 끝나지 않는다. */
  elite: {
    chance: 0.03,           // 스폰 때 이 확률로 엘리트가 된다 (250마리 중 7~8마리)
    minLevel: 4,            // 시작점 바로 옆(1~3레벨)에는 안 나온다 — 첫 걸음은 배우는 시간이다
    hp: 2.6, atk: 1.4, xp: 4, gold: 3, loot: 2,
    scale: 1.2,             // 덩치
    rarityFloor: 2,         // 떨구는 장비의 최소 등급 (2 = RARE)
    markerRange: 260,       // 화면 밖에 있어도 이 거리 안이면 가장자리에 별이 뜬다
    prefixes: {
      // weight = 뽑히는 비율. speed/hp 같은 값은 그 몬스터 능력치에 곱한다
      swift: {
        name: '날쌘', color: '#7ec8ff', weight: 30,
        speed: 1.6, interval: 0.6, hp: 0.8,     // 빠르고 자주 쏘는 대신 물렁하다
      },
      tough: {
        name: '단단한', color: '#c8d0d8', weight: 30,
        hp: 1.5, knockback: 0.12, scale: 1.12,  // 거의 밀리지 않는다
      },
      burning: {
        name: '불타는', color: '#ff8a3c', weight: 22,
        atk: 1.1, burn: true, novaRadius: 42,   // 닿으면 화상, 죽을 때 불꽃이 퍼진다
      },
      splitting: {
        name: '분열하는', color: '#9be564', weight: 18,
        hp: 0.85, split: 2, splitLevelBelow: 2, // 죽으면 평범한 개체 둘로 갈라진다
      },
    },
  },

  /* ── 맵 — 지금은 둘: 태초의 숲과 작열하는 사막 (텔레포트 비석으로 오간다) ────
     두 맵은 크기가 같고 같은 뼈대로 만든다. 지역 경계 대신 "시작점에서 얼마나 멀리 왔는가"
     (위험도 t, 0~1)가 몬스터 레벨·종류, 초목, 소품을 정한다.
       - 몬스터 레벨: 가운데 levelRange[0] 에서 가장자리 levelRange[1] 까지 서서히 오른다
       - 몬스터 종류: typeWeights 세 지점(t = 0 / 0.5 / 1)의 값을 사이사이 보간한다
       - 초목: 멀수록 빽빽해지고 종류가 바뀐다
       - 동굴(보스): 맵마다 셋. 위험도 고리 위에 하나씩, 방향은 120도씩 벌려 세운다
     위험도는 맵 모양을 따르는 둥근 사각형 거리(4제곱 노름)라 가장자리 어디서나 1에 닿는다. */
  maps: {
    forest: {
      id: 'forest', theme: 'forest',
      name: '태초의 숲',     // 태초의 숲 (도트 폰트가 영문 대문자뿐이라 영문으로 띄운다)
      color: '#9be564',
      wobble: 0.10,                // 위험도 고리를 울퉁불퉁하게 흔드는 정도

      // 몬스터 레벨 곡선 — t 가 safeRadius 안이면 최소, 거기서부터 가장자리(1.0)까지 curve 승으로 오른다.
      // 지수가 1보다 크면 낮은 레벨 구간이 넓어진다 (t=0.5 에서 약 7레벨, 0.7 에서 12, 0.85 에서 17)
      levelRange: [1, 23],
      safeRadius: 0.12,
      curve: 1.6,
      levelSpread: 2,              // 그 자리 기준 레벨에서 ±이만큼 흔들린다

      typeWeights: [
        { slime: 70, wolf: 20, mushroom: 10 },   // 시작 부근 — 약한 슬라임 위주라 처음 몇 분이 안전하다
        { wolf: 60, slime: 25, mushroom: 15 },   // 중간 — 늑대가 많다. 돌진을 피하며 싸우는 구간
        { mushroom: 55, wolf: 30, slime: 15 },   // 가장자리 — 버섯이 지천. 포자를 피해 다니는 구간
      ],

      // 초목·소품 — [t=0 값, t=1 값] 사이를 보간
      treeDensity: [1.0, 1.5],
      pineChance: [0.10, 0.55],    // 침엽수 비율
      deadChance: [0.03, 0.20],    // 고사목 비율
      boulders: [1.0, 2.2],
      shadeLevel: 0.60,            // 개방도 노이즈가 이보다 높은 빽빽한 숲 바닥은 그늘진 잔디로 그린다

      // 보스 동굴 — 위험도 고리(t)마다 하나. 가까운 것부터 슬라임 -> 늑대 -> 버섯
      caves: [
        { boss: 'slime', t: 0.38 },
        { boss: 'wolf', t: 0.68 },
        { boss: 'mushroom', t: 0.93 },
      ],

      bgm: { edges: [0.40, 0.75], tracks: ['forest', 'deep', 'cave'] },   // 위험도가 경계를 넘으면 곡이 바뀐다
      // 미니맵 색 — [볕 드는 바닥, 그늘진 바닥] x [풀, 흙, 모래, 물, 꽃밭], 나무 점
      minimap: {
        tiles: [
          [[63, 139, 64], [125, 95, 60], [194, 168, 119], [47, 111, 158], [86, 163, 90]],
          [[44, 100, 49], [110, 84, 53], [194, 168, 119], [47, 111, 158], [52, 112, 57]],
        ],
        tree: ['#1f5a2a', '#173f1f'],
      },
      portalTo: 'desert',          // 이 맵의 텔레포트 비석이 이어지는 곳
    },

    /* 작열하는 사막 — 숲 다음 무대. 텔레포트 비석으로만 오갈 수 있다.
       숲(1~23)보다 센 24~40레벨 몬스터가 나오고, 종류도 셋 다 새것이다.
         전갈    쫓아와서 꼬리로 찌른다. 찔리면 잠시 독이 오른다
         선인장  제자리에서 사방으로 가시를 쏜다 (버섯과 달리 조준하지 않고 고리로 퍼진다)
         모래벌레 땅속을 파고 다가와 발밑에서 솟구친다. 땅속에 있을 땐 때릴 수 없다
       바닥은 모래, 물기가 많은 곳만 오아시스(물 + 풀), 개방도가 낮은 곳은 갈라진 땅. */
    desert: {
      id: 'desert', theme: 'desert',
      name: '작열하는 사막',      // 작열하는 사막
      color: '#ffb35c',
      wobble: 0.10,

      levelRange: [24, 40],
      safeRadius: 0.10,
      curve: 1.3,
      levelSpread: 2,

      typeWeights: [
        { scorpion: 65, cactus: 25, sandworm: 10 },   // 비석 근처 — 전갈 위주
        { cactus: 40, scorpion: 35, sandworm: 25 },   // 중간 — 선인장 가시밭
        { sandworm: 45, scorpion: 30, cactus: 25 },   // 가장자리 — 모래벌레가 우글거린다
      ],

      treeDensity: [0.55, 1.0],    // 선인장·바위기둥 (숲보다 성기다)
      pineChance: [0.15, 0.45],    // 여기서는 '바위기둥' 비율
      deadChance: [0.05, 0.15],    // 고사목 비율
      boulders: [1.6, 3.0],
      shadeLevel: 2,               // 그늘 없음 (사막은 늘 볕이 든다)

      /* 보스 동굴 셋 — 가까운 것부터 여왕 전갈 -> 가시 폭군 -> 모래의 군주.
         **이 순서가 곧 '몇 번째 보스인가'다** (신화 무기: 첫째 단검, 둘째 검, 셋째 도끼).
           slot  방향 칸 — 120도씩 벌린 셋 중 어느 쪽인가 (안 적으면 순서 그대로)
           late  나중에 생긴 동굴 — 먼저 있던 동굴과 랜드마크를 다 놓은 뒤에 따로 자리를 잡는다.
                 그래야 예전 저장의 사막(군주의 동굴·보물 상자 자리)이 한 칸도 바뀌지 않는다 */
      caves: [
        { boss: 'queen', t: 0.36, slot: 1, late: true },
        { boss: 'tyrant', t: 0.60, slot: 2, late: true },
        { boss: 'sandlord', t: 0.82, slot: 0 },
      ],

      bgm: { edges: [0.55, 2], tracks: ['desert', 'cave', 'cave'] },
      minimap: {
        tiles: [
          [[63, 139, 64], [154, 107, 60], [217, 194, 127], [47, 111, 158], [224, 204, 138]],   // 오아시스 풀, 갈라진 땅, 모래, 물, 모래언덕
        ],
        tree: ['#2f7a3a'],
      },
      portalTo: 'tundra',
    },

    /* 얼어붙은 고원 — 세 번째이자 마지막 무대 (로드맵 12주차).
       사막 보스를 잡아야 비석이 이곳을 가리킨다. 41~60레벨.
         서리 망령  **벽을 통과해서** 온다. 나무 뒤에 숨는 게 안 통하는 첫 몬스터
         설인       눈덩이를 포물선으로 던진다 — 떨어진 자리가 잠깐 빙판이 된다
         얼음 골렘  느리고 단단하다. 죽을 때 사방으로 얼음 파편이 터진다
       바닥은 눈, 물기 많은 곳은 얼어붙은 못, 개방도 낮은 곳은 맨 얼음(미끄럽지는 않다). */
    tundra: {
      id: 'tundra', theme: 'snow',
      name: '얼어붙은 고원',    // 얼어붙은 고원
      color: '#bfe8ff',
      wobble: 0.10,

      levelRange: [41, 60],
      safeRadius: 0.10,
      curve: 1.25,
      levelSpread: 2,

      typeWeights: [
        { wisp: 60, yeti: 30, golem: 10 },   // 비석 근처 — 망령이 떠다닌다
        { yeti: 45, wisp: 30, golem: 25 },   // 중간 — 설인의 눈덩이밭
        { golem: 45, yeti: 35, wisp: 20 },   // 가장자리 — 골렘이 버티고 선다
      ],

      treeDensity: [0.75, 1.3],    // 눈 덮인 침엽수·얼음 기둥
      pineChance: [0.55, 0.85],    // 여기서는 '얼음 기둥' 비율
      deadChance: [0.10, 0.25],    // 얼어 죽은 나무
      boulders: [1.4, 2.6],
      shadeLevel: 0.72,            // 빽빽한 곳은 그늘진 눈 (푸르스름하게)

      // 보스 동굴 셋 — 서리 망령왕 -> 설인 족장 -> 만년빙 거상 (셋 다 나중에 생겼다. late 는 사막의 설명 참고)
      caves: [
        { boss: 'wraith', t: 0.38, late: true },
        { boss: 'chief', t: 0.62, late: true },
        { boss: 'colossus', t: 0.90, late: true },
      ],

      bgm: { edges: [0.45, 0.8], tracks: ['snow', 'snow', 'blizzard'] },   // 설원 전용 — 오르골 같은 '설원', 가장자리는 '눈보라'
      minimap: {
        tiles: [
          [[214, 232, 243], [150, 196, 218], [186, 212, 228], [40, 86, 120], [228, 240, 248]],  // 눈, 맨얼음, 서리모래, 얼어붙은 못, 눈더미
          [[176, 200, 218], [126, 170, 196], [166, 190, 208], [34, 74, 104], [192, 212, 228]],  // 그늘진 눈
        ],
        tree: ['#9fc4d8', '#6f93a8'],
      },
      portalTo: 'forest',
    },
  },

  /* ── 대장간 — 무기 속성 부여 (로드맵 8주차) ───────────────
     전리품이 '팔 것'에서 **재료**가 되는 자리. 무기 한 자루에 속성 하나를 박는다.

     속성은 때릴 때 상태이상을 걸고(chance), 추가 피해를 준다.
     추가 피해는 **몬스터마다 다르다**(affinity) — 1.6 약점 / 1.0 보통 / 0.4 강함.
     그래서 "숲에서는 불, 사막에서는 서리"가 생기고, 갈 곳에 맞춰 무기를 바꿔 끼게 된다.

     재료는 그 속성을 쓰고 싶은 곳에서 구할 수 있는 것으로 골랐다 —
     숲에서 불·뇌전·서리를 미리 만들어 두고 사막으로 간다. */
  forge: {
    interactRange: 26,
    /* 속성 부여 값 — 한 번 박으면 그 무기에 영영 남으므로 싸면 안 된다.
       예전(60 + 8/레벨, 재료 8~10개)에는 10레벨에 140골드로 약점 상대 화력이 거의 두 배가 됐다 */
    goldBase: 120,
    goldPerLevel: 15,
    bonus: 0.15,            // 추가 피해 = 그 일격 x 이 값 x 약점 배수 (약점 +30%, 보통 +15%, 강한 상대 +3%)
    /* 강화 — **지금 든 무기와 입은 장비**의 레벨을 한 번에 +1 (최대 60). 골드만 든다.
       값은 강화하기 **전** 레벨로 정해진 표다 — 무기든 장비든 같은 레벨이면 같은 값이다.
       cost[L - 1] = L레벨을 L+1레벨로 올리는 값. 오를수록 비싸진다 (20 → 60레벨 직전 1355) */
    upgrade: {
      maxLevel: 60,
      cost: [
        20, 25, 35, 40, 50, 55, 65, 75, 85, 95,                     //  1 ~ 10레벨
        105, 120, 130, 145, 160, 170, 185, 200, 220, 235,           // 11 ~ 20
        250, 270, 290, 310, 330, 350, 370, 390, 410, 435,           // 21 ~ 30
        460, 480, 505, 530, 560, 585, 610, 640, 665, 695,           // 31 ~ 40
        725, 755, 785, 815, 850, 880, 915, 945, 980, 1015,          // 41 ~ 50
        1050, 1085, 1125, 1160, 1200, 1235, 1275, 1315, 1355,       // 51 ~ 59 (60이 끝)
      ],
    },
    /* 제작 — **설원 자원으로만** 만드는 서리심 한 벌 (로드맵 12주차).
       떨어지지 않는 장비라 "설원에 가서 모아 와야만" 손에 들어온다.
       등급은 RARE 고정(옵션 셋), 레벨은 만들 때의 내 레벨을 따른다 —
       한 번 만들면 강화로 레벨을 올려 가며 계속 쓴다. */
    craft: {
      goldBase: 400, goldPerLevel: 20,
      rarity: 2,
      recipes: [
        { id: 'frostHelm',  loot: { wispEmber: 14, frostCore: 6 } },
        { id: 'frostPlate', loot: { yetiPelt: 16, frostCore: 10 } },
        { id: 'frostSigil', loot: { frostCore: 14, wispEmber: 8 } },
      ],
    },
    elements: {
      // chance 는 때릴 때 상태이상이 걸릴 확률. 뇌전은 감전(받는 피해 x1.3)이 늘 붙어 있으면 너무 세서 낮게 잡았다
      flame: { name: '불꽃', status: 'burn',   color: '#ff8a3c', chance: 0.6,  loot: 'cap',     cost: 12 },
      frost: { name: '서리', status: 'freeze', color: '#9fe8ff', chance: 0.3,  loot: 'gel',     cost: 15 },
      shock: { name: '뇌전', status: 'shock',  color: '#ffe066', chance: 0.25, loot: 'fang',    cost: 12 },
      venom: { name: '맹독', status: 'poison', color: '#7dff8a', chance: 0.6,  loot: 'stinger', cost: 9 },
    },
    /* 약점과 강함 — 적혀 있지 않은 것은 1.0.
       숲은 대체로 불, 사막은 대체로 서리. 늑대와 모래벌레만 뇌전이라 외우기만 해서는 안 된다 */
    affinity: {
      slime:    { flame: 2.0, venom: 0.2 },
      mushroom: { flame: 2.0, venom: 0.2 },
      wolf:     { shock: 2.0, flame: 1.5, frost: 0.2 },
      scorpion: { frost: 2.0, venom: 0.2 },
      cactus:   { frost: 2.0, flame: 0.2 },
      sandworm: { shock: 2.0, frost: 1.5, flame: 0.2 },
      // 설원 — 여기서는 불꽃이 답이다. 서리는 거의 안 통한다
      wisp:     { flame: 2.0, shock: 1.5, frost: 0.2 },
      yeti:     { flame: 2.0, frost: 0.2 },
      golem:    { shock: 2.0, flame: 1.5, frost: 0.2 },
    },
  },

  /* ── 상태이상 (로드맵 7주차) ────────────────────────────
     몬스터와 플레이어 **양쪽에 같은 규칙으로** 걸린다 (js/status.js 하나가 둘 다 다룬다).

       ratio      지속 피해 = '건 쪽의 힘' x 이 값 (플레이어면 그 일격의 피해, 몬스터면 공격력)
       tick       몇 초마다 아픈가
       blockRegen 걸려 있는 동안 자연 회복이 멈추는가
       puff       매 프레임 알갱이가 피어오를 확률

     화상은 짧고 세게, 중독은 길고 약한 대신 회복을 막는다.
     빙결은 피해 없이 느리게 만들고, 감전은 받는 피해를 늘려서 다른 것과 겹칠 때 무섭다. */
  status: {
    list: {
      burn: {
        name: '화상', short: '화상', color: '#ff8a3c',
        time: 4, tick: 0.5, ratio: 0.16, rise: true, puff: 0.5,
        puffColors: ['#ff8a3c', '#ffd27a', '#c93f3f'],
      },
      poison: {
        name: '중독', short: '중독', color: '#7dff8a',
        time: 6, tick: 0.5, ratio: 0.08, blockRegen: true, rise: true, puff: 0.3,
        puffColors: ['#7dff8a', '#3fa347'],
      },
      freeze: {
        name: '빙결', short: '빙결', color: '#9fe8ff',
        time: 2.5, slow: 0.5, puff: 0.3,
        puffColors: ['#9fe8ff', '#ffffff'],
      },
      shock: {
        name: '감전', short: '감전', color: '#ffe066',
        time: 3, amp: 1.3, rise: true, puff: 0.35,
        puffColors: ['#ffe066', '#ffffff'],
      },
      // 혼란 — 늙은 버섯의 환각 포자. 걷는 방향이 위아래·좌우로 뒤집힌다 (겨냥은 그대로)
      confuse: {
        name: '혼란', short: '혼란', color: '#d68cff',
        time: 2.5, rise: true, puff: 0.45,
        puffColors: ['#d68cff', '#ffffff'],
      },
    },
    /* 상태이상은 **막을 수 없다.** 저항 수치를 두면 "저항 올리면 그만"이 되어
       불·얼음·독을 설계한 보람이 사라진다 — 걸리면 걸리는 것이고, 대신 길이를 짧게 잡았다. */
    monsterPoison: 0.7,     // 몬스터가 거는 중독의 세기 배수 (몬스터 공격력 기준)
    monsterBurn: 0.5,       // 몬스터가 거는 화상의 세기 배수 (불타는 엘리트가 쓴다)
  },

  /* ── 발견 안개 (로드맵 6주차) ───────────────────────────
     지도가 처음부터 다 보이면 '내가 만든 기록'이 아니라 그냥 설명서다.
     가본 곳만 밝아지게 한다. */
  fog: {
    radius: 7,              // 걸으면 둘레 이만큼(타일)이 걷힌다 — 화면보다 조금 좁게
    color: 'rgba(9,11,8,0.93)',
  },

  /* ── 관문 (로드맵 6주차) ─────────────────────────────────
     보스가 '있어도 그만'이 아니라 **다음 무대를 여는 열쇠**가 되게 한다.
     숲 보스 셋 중 하나라도 잡아야 사막으로 가는 비석이 깨어난다. */
  /* 관문 — 어느 맵에 들어가려면 무엇을 잡아야 하는가.
     예전엔 앞 맵에서 가장 센 보스 하나만 잡으면 됐는데, 그러면 앞의 두 동굴은 건너뛰어도 됐다.
     이제 **앞 맵의 보스 셋을 모두** 잡아야 다음 맵이 열린다 — 각 무대를 끝까지 보고 가게.
       사막  숲의 보스 셋 (거대 슬라임 · 우두머리 늑대 · 늙은 버섯)
       설원  사막의 보스 셋 (여왕 전갈 · 가시 폭군 · 모래의 군주)
     숲은 시작하는 곳이라 조건이 없다. 돌아가는 길은 늘 열려 있다. */
  gate: {
    requiredBoss: 'mushroom',    // (옛 이름 — 쓰지 않는 UI.drawPortalPrompt 만 읽는다)
    needs: {
      desert: ['slime', 'wolf', 'mushroom'],
      tundra: ['queen', 'tyrant', 'sandlord'],
    },
  },

  /* ── 랜드마크와 보물 (로드맵 5주차) ──────────────────────
     맵에 눈에 띄는 지점을 흩뿌리고 그 한가운데에 보물 상자를 둔다.
     멀리 나갈 이유가 "레벨 높은 몬스터" 하나뿐이라 넓은 지형에 볼 것이 없었다.

     상자 보상의 등급은 **그 자리의 위험도**가 정한다 (가까우면 rarityNear, 멀면 rarityFar 쪽으로).
     한 번 열면 끝이고, 연 상자만 저장에 남는다 — 자리와 내용물은 시드에서 다시 나온다. */
  landmarks: {
    count: 7,               // 맵 하나당
    ringFrom: 0.18,         // 위험도를 이 구간에 고르게 나눠 놓는다
    ringTo: 0.95,
    minGap: 220,            // 랜드마크끼리 최소 거리 (px)
    interactRange: 24,
    kinds: {
      forest: ['ruin', 'camp', 'buried', 'ruin', 'camp'],
      desert: ['ruin', 'camp', 'buried', 'shrine', 'shrine'],
    },
    gold: { base: 30, perDanger: 190 },   // 가까운 상자 30G, 가장자리 220G
    potionChance: 0.5,
    rarityNear: [35, 42, 20, 3],    // COMMON / FINE / RARE / LEGEND
    rarityFar: [5, 28, 45, 22],
  },

  /* ── 의뢰 (로드맵 4주차) ────────────────────────────────
     늘 세 개가 걸려 있고, 그 셋이 화면 오른쪽에 항상 적혀 있다.
     이 게임에 가장 크게 비어 있던 것이 "다음에 뭘 하지?" 였다.

     보상은 골드만 준다. 예전엔 골드 + 장비 한 점이었는데, 장비는 몬스터·상자에서 넉넉히 나오므로
     그 몫을 골드로 돌려 예전의 1.4배쯤으로 올렸다 (대장간 강화·상점에 쓸 돈). */
  quests: {
    slots: 3,
    interactRange: 26,
    reachRange: 48,         // 탐험 의뢰 — 이 거리 안에 들어가면 가본 것으로 친다
    types: ['kill', 'collect', 'explore'],
    kill: { min: 8, max: 16 },
    collect: { min: 4, max: 9 },
    goldBase: 56,
    goldPerLevel: 20,
    goldMult: { kill: 1.0, collect: 0.9, explore: 1.25 },
    monsterNames: {
      slime: '슬라임', wolf: '늑대', mushroom: '버섯',
      scorpion: '전갈', cactus: '선인장', sandworm: '모래벌레',
      wisp: '서리 망령', yeti: '설인', golem: '얼음 골렘',   // 여기 없으면 불러올 때 그 의뢰가 버려진다
    },
  },

  // 텔레포트 비석 — 맵마다 시작점 옆에 하나. 앞에서 F 를 누르면 다른 맵의 비석 앞으로 옮겨간다
  portal: {
    interactRange: 26,
  },

  slime: {
    levels: buildLevels(
      { hp: 28, atk: 5, speed: 21, detect: 62, scale: 0.78, xp: 6, knockback: 62 },
      ENEMY_GROWTH
    ),
    hopCycle: 0.85,         // 한 번 통통 튀는 주기 (초)
    hopMoveRatio: 0.45,     // 주기 중 실제로 이동하는 비율
    contactCooldown: 0.9,   // 같은 슬라임에게 연속으로 맞지 않게
  },

  /* 버섯 — 제자리에 뿌리내린 포탑. 쫓아오지 않는 대신 포자를 쏜다.
     "다가가서 빨리 없앨까 / 피해서 지나갈까"를 고르게 만드는 몬스터. */
  mushroom: {
    levels: buildLevels(
      { hp: 40, atk: 5, detect: 82, scale: 0.85, xp: 8, knockback: 26 },   // 포자 한 발의 위력. 고레벨은 5발이라 슬라임과 같게
      ENEMY_GROWTH,
      (lv) => ({
        // 레벨이 오를수록 자주, 여러 발을 쏜다
        interval: +(2.6 - (lv - 1) / (LEVEL_MAX - 1) * 0.8).toFixed(2),
        shots: lv < 8 ? 1 : (lv < 16 ? 3 : 5),
      })
    ),
    windup: 0.55,           // 쏘기 전 부풀어오르는 예고 시간 — 이때 피할 수 있다
    spread: 0.34,           // 여러 발일 때 퍼지는 각도 (라디안)
    sporeSpeed: 62,
    sporeLife: 2.6,         // 포자가 날아가는 최대 시간 (초)
    contactCooldown: 1.1,
  },

  /* 늑대 — 빠르게 접근했다가 잠깐 웅크린 뒤 직선으로 돌진한다.
     예고 동작을 보고 피하는 재미를 담당한다. */
  wolf: {
    /* 체력이 셋 중 가장 낮다 — 빠르고 세게 때리는 대신 물렁하다.
       다만 웅크리는 예고를 보기도 전에 죽어버리면 돌진을 피하는 재미가 사라지므로
       너무 낮게는 잡지 않았다. */
    levels: buildLevels(
      { hp: 32, atk: 8, speed: 34, detect: 96, scale: 0.92, xp: 7, knockback: 70 },   // 슬라임의 1.6배 — 돌진을 피하는 게 답이다
      ENEMY_GROWTH,
      (lv) => ({ lunge: Math.round(150 + (lv - 1) / (LEVEL_MAX - 1) * 62) })
    ),
    spriteScale: 0.8,       // 도트(28x20)가 커진 만큼 그릴 때 줄인다 — 화면에서 약 22x16
    lungeRange: 52,         // 이 거리 안에 들어오면 돌진 준비
    windup: 0.42,           // 웅크리는 예고 시간
    lungeTime: 0.30,        // 돌진이 이어지는 시간
    recover: 0.55,          // 돌진 뒤 빈틈 — 이때가 때리기 좋다
    contactCooldown: 0.9,
  },

  /* ── 사막 몬스터 셋 ──────────────────────────────────────
     레벨 표는 1~23까지 만들지만 사막에서는 24~40으로 나오므로 enemyStatsAt 이 표 끝에서
     완만한 증가율(ENEMY_GROWTH_HIGH)로 늘려 잡는다. 시작값은 숲 몬스터와 같은 척도다. */

  // 전갈 — 늑대처럼 쫓아오지만 돌진 대신 짧게 찌른다. 찔리면 독이 올라 몇 초간 체력이 조금씩 준다
  scorpion: {
    levels: buildLevels(
      { hp: 36, atk: 7, speed: 30, detect: 92, scale: 0.9, xp: 8, knockback: 56 },
      ENEMY_GROWTH
    ),
    stingRange: 24,         // 이 거리 안이면 찌를 준비
    windup: 0.38,           // 꼬리를 치켜드는 예고
    stingTime: 0.16,        // 찌르며 앞으로 나가는 시간
    stingSpeed: 150,
    recover: 0.5,
    contactCooldown: 0.9,   // 찌르면 중독을 건다 (세기는 CONFIG.status 가 정한다)
  },

  // 선인장 — 뿌리내린 채 사방으로 가시를 쏜다. 조준하지 않는 대신 고리로 퍼져서 틈새로 피해야 한다
  cactus: {
    levels: buildLevels(
      { hp: 48, atk: 6, detect: 96, scale: 0.9, xp: 9, knockback: 20 },
      ENEMY_GROWTH,
      (lv) => ({ interval: +(3.0 - (lv - 1) / (LEVEL_MAX - 1) * 0.8).toFixed(2) })
    ),
    needles: 8,             // 한 번에 쏘는 가시 수 (고리)
    windup: 0.5,
    needleSpeed: 88,
    needleLife: 1.5,
    contactCooldown: 1.0,
    thornMult: 0.8,         // 몸에 닿으면 가시 피해
  },

  // 모래벌레 — 땅속(모래 언덕)으로 다가와 발밑에서 솟구친다. 땅속에선 안 맞고, 솟은 뒤 잠깐이 때릴 틈
  sandworm: {
    levels: buildLevels(
      { hp: 60, atk: 9, speed: 40, detect: 130, scale: 1.0, xp: 12, knockback: 30 },
      ENEMY_GROWTH
    ),
    riseRange: 18,          // 이 거리 안이면 솟구칠 준비
    chaseMax: 5,            // 땅속에서 이만큼 쫓으면 못 잡아도 솟구친다 (영원히 따라다니지 않게)
    windup: 0.55,           // 땅이 들썩이는 예고 — 이때 비켜야 한다
    eruptRadius: 20,        // 솟구칠 때 피해 범위
    eruptMult: 1.4,
    surfaced: 2.4,          // 밖에 나와 있는 시간 (이때 때린다)
    surfaceSpeed: 14,       // 밖에서는 아주 느리게 기어온다
    burrowTime: 0.4,
    contactCooldown: 1.0,
  },

  /* ── 보스 방 (모든 보스 공통) ─────────────────────────────
     숲에 셋 있는 동굴 입구로 들어가면 나오는 전용 공간.
     화면이 24x13타일이므로 세로는 화면보다 조금만 크게 잡아 보스가 늘 눈에 들어오게 하고,
     대신 가로를 넓혀 좌우로 도망치며 싸우는 방으로 만들었다. */
  /* ── 설원 몬스터 셋 (로드맵 12주차) ──────────────────────
     41~60레벨. 셋 다 지금까지 없던 수를 하나씩 들고 온다. */

  /* 서리 망령 — **벽을 통과해서** 온다.
     나무 뒤로 돌아 피하는 수가 처음으로 안 통하는 상대라, 설원에서는 도망치는 법이 달라진다.
     느리고 물렁한 대신 멈추지 않고, 닿으면 얼린다. */
  wisp: {
    levels: buildLevels(
      { hp: 26, atk: 7, speed: 26, detect: 190, scale: 0.78, xp: 9, knockback: 54 },
      ENEMY_GROWTH
    ),
    contactCooldown: 1.0,
    freezeChance: 0.55,      // 닿으면 이 확률로 빙결
    bobAmp: 3,               // 둥둥 떠 있는 높이
    bobSpeed: 2.4,
    wallAlpha: 0.45,         // 벽·나무 안에 있을 때의 투명도 (어디 있는지는 보인다)
  },

  /* 설인 — 눈덩이를 **포물선으로** 던진다. 날아오는 동안 그림자가 바닥을 따라오므로
     떨어질 자리가 미리 보인다. 떨어진 자리는 잠깐 빙판이 되어 밟으면 느려진다. */
  yeti: {
    levels: buildLevels(
      { hp: 52, atk: 10, speed: 30, detect: 170, scale: 1.0, xp: 12, knockback: 46 },
      ENEMY_GROWTH,
      (lv) => ({ interval: +(3.2 - (lv - 1) / (LEVEL_MAX - 1) * 1.0).toFixed(2) })
    ),
    windup: 0.6,             // 던지기 전 치켜드는 시간
    throwRange: 150,
    ballTime: 1.1,           // 눈덩이가 날아가는 시간 (초) — 그동안 그림자가 따라간다
    ballRadius: 20,          // 떨어진 자리 피해 반경
    damageMult: 1.1,
    slickTime: 3.5,          // 빙판이 남는 시간 (초)
    slickSlow: 0.62,         // 빙판 위에서의 이동 배수
    keepDistance: 86,        // 이 거리쯤을 유지하며 던진다
    contactCooldown: 1.0,
  },

  /* 얼음 골렘 — 느리고 단단하다. 넉백이 거의 안 통하고 받는 피해도 줄어든다.
     대신 죽을 때 사방으로 얼음 파편이 터지므로 마지막 일격을 넣고 물러서야 한다. */
  golem: {
    levels: buildLevels(
      { hp: 84, atk: 11, speed: 15, detect: 150, scale: 1.18, xp: 14, knockback: 14 },
      ENEMY_GROWTH
    ),
    armor: 0.72,             // 받는 피해 배수 (단단하다)
    contactCooldown: 1.2,
    slam: { range: 36, windup: 0.78, radius: 42, damageMult: 1.5, cooldown: 3.2 },
    shards: { count: 8, speed: 108, life: 1.1, damageMult: 0.8 },   // 죽을 때 터지는 파편
  },

  /* ── 사막 보스 — 모래의 군주 (로드맵 12주차) ─────────────
     사막에 보스가 없어서 관문이 끊겨 있었다. 모래벌레의 수법을 보스 규모로 키운다.
       잠행   땅속으로 사라져 발밑까지 따라온다 (땅속에서는 때릴 수 없다)
       솟구침 잠행 끝에 튀어나오며 넓은 범위를 때린다 — 바닥 표시를 보고 비켜야 한다
       모래비 사방으로 모래를 흩뿌린다 (고리 모양이라 사이로 빠져나간다)
       부름   전갈 새끼를 불러낸다 */
  arena: {
    w: 40, h: 17,
    enterRange: 26,         // 동굴 입구에서 이 거리 안이면 들어갈 수 있다
    peekRange: 64,          // 이 거리 안이면 입구 위에 안에 사는 보스의 이름판이 뜬다 (들어가기 전에 보고 고르도록)
    respawnDelay: 300,      // 잡은 뒤 다시 도전할 수 있게 되기까지 (초) — 5분
  },

  /* ── 보스 아홉 — 맵마다 셋, 동굴마다 하나 (maps[*].caves 의 boss 로 찾는다) ─────
     일반 몬스터처럼 돌아다니지 않고 정해진 패턴을 번갈아 쓰며, 모든 공격에 예고 동작이 있어서 보고 피할 수 있다.
     **보스마다 저만의 규칙이 하나씩 있다** — 몸이 곧 체력(슬라임), 무리가 지킨다(늑대), 균사망(버섯),
     알과 탈피(여왕 전갈), 가시 갑옷(가시 폭군), 개미지옥(모래의 군주), 분신(망령왕), 잡아 던지기(족장),
     얼음 갑옷과 세 단계(거상). 단계도 보스마다 다르다 — 없기도 하고, 체력이 아니라 무리가 정하기도 한다.

     레벨은 그 동굴 주변 몬스터보다 위로 잡았다.
       숲    거대 슬라임 12 · 우두머리 늑대 20 · 늙은 버섯 30
       사막  여왕 전갈 36   · 가시 폭군 41     · 모래의 군주 46
       설원  서리 망령왕 52 · 설인 족장 58     · 만년빙 거상 64
     수치는 아홉 다 같은 자에 맞췄다 — **몸통 한 대에 같은 레벨 플레이어 체력의 20% 안팎,
     같은 레벨 검 평타로 45~80대** (뒤로 갈수록 조금씩 길어진다). tools/balance.html 에서 확인한다.
     처치 보상은 포션 확정 + 전리품(trophy) 하나 + 20% 확률로 그 보스의 신화 무기 (weapons.legends 참고. 12-14 에 10~12% → 20%).

     12-14: 보스가 너무 약하다는 말에 **아홉 모두 체력·공격력 1.3배** (bossPower). 위의 "20% 안팎 / 45~80대" 는
     1.3배 하기 전의 자다 — 지금은 한 대에 26% 안팎, 평타 60~100대쯤. 패턴 위력·알·덩이·갑옷도 이 두 수를 따라 같이 오른다 */
  bossPower: { hp: 1.3, atk: 1.3 },
  bosses: {
    /* ── 숲 첫째 — 거대 슬라임: 몸이 곧 체력이다 ─────────────────
       맞을수록 몸이 줄고, 작아질수록 빨라진다 (격노 같은 단계 대신 몸집이 말해 준다).
       분열하면 몸 조각이 흩어졌다가 다시 기어 와서 합쳐진다 — 조각을 부수는 것이 곧 보스를 깎는 것이다 */
    slime: {
      type: 'slime', name: '거대 슬라임', lairName: '슬라임 굴',
      level: 12,
      hpMult: 18,             // 같은 레벨 슬라임의 18배
      atkMult: 2.2,
      xpMult: 30,
      scale: 2.6,
      speed: 26,              // 평소엔 느릿느릿 다가온다 (작아질수록 빨라진다)
      detect: 260,
      contactCooldown: 1.0,
      reward: { chance: 0.20, potions: 6, trophy: 'slimeCore' },   // 신화 무기 — 숲 첫째: 단검 부식 L22

      idleTime: [0.9, 1.7],   // 패턴과 패턴 사이 쉬는 시간
      shrink: { min: 0.62, quick: 1.6 },   // 체력이 바닥나면 몸집 62%, 걸음·패턴 1.6배 빠르게

      // 패턴별 수치. weight 는 뽑히는 비율 (이 보스는 단계가 없어 한 칸만 쓴다)
      slam: { windup: 0.62, air: 0.52, recover: 0.55, radius: 62, damageMult: 1.6, weight: [32] },   // 충격파는 몸집만큼 좁아진다
      roll: { windup: 0.5, time: 1.25, speed: 165, damageMult: 1.4, weight: [28] },
      /* 분열 — 몸 조각 count 개를 흩뿌린다. 조각 하나 = 최대 체력의 piece 만큼이 보스에게서 빠져나간다.
         조각의 제 체력은 품은 것의 own 배뿐이라 부수기 쉽다. rest 초 꿈틀대다가 crawl 속도로 돌아가
         남은 비율만큼 다시 합쳐진다. 체력이 minHp 아래면 쓰지 않는다 */
      split: { windup: 0.6, count: 4, piece: 0.05, own: 0.5, rest: 1.4, crawl: 40, minHp: 0.3, weight: [24] },
      spit: { windup: 0.45, shots: 9, speed: 74, life: 2.4, damageMult: 0.9, weight: [16] },
    },

    /* ── 숲 둘째 — 우두머리 늑대: 무리가 우두머리를 지킨다 ─────────
       늑대 둘을 거느리고 나온다. 무리가 하나라도 살아 있으면 받는 피해가 60% 줄고, 돌진하면 무리도 함께 덮친다.
       무리를 다 잡으면 '외톨이' — 빨라지고 앞을 두 번 할퀸다. 외톨이가 되면 가끔 길게 울부짖어
       무리를 다시 부르는데, 우는 동안 세게 때리면 끊긴다. 단계를 정하는 것은 체력이 아니라 무리다 */
    wolf: {
      type: 'wolf', name: '우두머리 늑대', lairName: '늑대 굴',
      level: 20,
      hpMult: 12,
      atkMult: 1.2,             // 늑대는 원래 공격이 세고 빨라서 배수는 낮게
      xpMult: 30,
      scale: 2,               // 늑대 도트(28x20)를 정수 배로 키운다 (도트가 깨지지 않게) — 약 56x40
      speed: 58,              // 평소에도 플레이어만큼 빠르다
      detect: 300,
      contactCooldown: 0.8,
      reward: { chance: 0.20, potions: 6, trophy: 'alphaFang' },   // 숲 둘째: 검 혈랑 L30

      idleTime: [0.5, 1.1],
      keepDistance: 70,       // 평소엔 이 거리쯤에서 서성이며 틈을 본다 (무리가 먼저 붙는다)
      pack: { start: 2, levelBelow: 6, guard: 0.6, rally: 150 },   // 무리 수·레벨, 받는 피해 감소, 함께 덮칠 거리
      lone: { speed: 1.3 },   // 외톨이 — 패턴이 이만큼 빨라진다

      // weight 는 [무리가 있을 때, 외톨이일 때]
      lunge: {
        windup: 0.5, gapWindup: 0.22,   // 돌진 예고 / 돌기 끝에 곧바로 돌진할 때의 짧은 예고
        speed: 320,
        time: [0.55, 0.45],
        /* 예전엔 외톨이가 세 번 연달아 돌진했는데(사이 예고 0.17초, 끝까지 나를 따라 겨눈다),
           대시가 두 번뿐이라 셋째는 어떻게 해도 못 피했다(12-14). 이제 돌진은 늘 한 번 — 외톨이는 대신 할퀴기(rend) */
        count: [1, 1],
        damageMult: 1.3,
        recover: 0.6,         // 벽에 부딪히거나 다 달린 뒤 빈틈
        weight: [40, 16],
      },
      /* 할퀴기 — 외톨이일 때만. 앞쪽 부채꼴을 두 번 연달아 할퀸다.
         방향은 예고가 **시작될 때** 정해지고 따라오지 않는다 — 붉은 부채꼴 밖으로 비키면(옆·뒤) 피한다.
         둘째는 첫째가 끝난 자리에서 나를 다시 겨누고 새로 예고한다 (외톨이 1.3배 빠르기로 약 0.58초 / 0.5초).
         코앞(38px)에서 옆으로 걸어 나가는 데 약 0.4초 — 예고가 그보다 길어야 대시 없이도 피한다 */
      rend: {
        windup: 0.75, gapWindup: 0.65,
        count: 2,
        radius: 50, half: 0.6,    // 반각 약 34도 — 앞쪽 약 70도
        damageMult: 1.2,
        gap: 0.12,            // 첫째와 둘째 사이 숨 고르기
        recover: 0.6,         // 둘째 뒤 빈틈
        weight: [0, 26],
      },
      pounce: {
        windup: 0.5, air: 0.38, recover: 0.45,
        radius: 30,           // 착지 범위 (좁지만 정확히 내가 있던 자리)
        damageMult: 1.5,
        weight: [28, 28],
      },
      circle: {
        time: 1.4, radius: 64, speed: 130,   // 주위를 돌다가 곧바로 돌진으로 이어진다
        weight: [18, 16],
      },
      // 울부짖음 — 외톨이일 때만, cooldown 초에 한 번. 우는 동안 최대 체력의 interrupt 만큼 맞으면 끊긴다
      howl: { windup: 1.6, count: 2, cooldown: 15, interrupt: 0.04, stagger: 0.9, weight: [0, 30] },
    },

    /* ── 숲 셋째 — 늙은 버섯: 균사망 ─────────────────────────────
       뿌리내린 채 걷지 않는다. 대신 방 곳곳에 균사 덩이를 심고, 땅속으로 가라앉아 그중 하나로 솟아오른다.
       균사 덩이를 다 부숴 두면 숨을 곳이 없다 — 가라앉으려다 뿌리가 드러나 한동안 무방비가 된다.
       환각 포자에 닿으면 잠깐 혼란 — 걷는 방향이 뒤집힌다 */
    mushroom: {
      type: 'mushroom', name: '늙은 버섯', lairName: '포자 둥지',
      level: 30,                // 몬스터 표(23)보다 위 — enemyStatsAt 이 같은 곡선으로 늘려 잡는다
      hpMult: 9,              // 버섯은 같은 레벨 체력이 가장 높아서 배수는 낮게
      atkMult: 1.15,
      xpMult: 35,
      scale: 3,
      speed: 0,               // 뿌리내렸다 — 걷지 않고 땅속으로 옮겨 다닌다
      detect: 300,
      contactCooldown: 1.0,
      reward: { chance: 0.20, potions: 6, trophy: 'elderSpore' },  // 숲 셋째: 도끼 고사 L40

      idleTime: [0.8, 1.4],
      // 균사 덩이 — 처음에 start 개, 많아야 max 개. 하나 = 최대 체력의 hp 만큼 (부숴도 보상은 없다)
      nodes: { start: 2, max: 3, hp: 0.05, minDist: 80 },
      plant: { windup: 0.6, count: 2, weight: [18] },
      // 땅속 이동 — 가라앉아(windup) 숨었다가(under) 표시(mark)가 뜬 균사 덩이에서 솟는다. 그 덩이는 쓰고 없어진다
      burrow: { windup: 0.7, under: 0.5, mark: 0.75, radius: 46, damageMult: 1.4, recover: 0.5, weight: [24] },
      // 숨을 곳이 없으면 — 뿌리가 드러나 time 초 동안 무방비, 받는 피해 mult 배
      exposed: { time: 5, mult: 1.5 },
      // 환각 포자 — 천천히 나를 따라오는 보랏빛 구름. 닿으면 혼란 (대시로 뚫으면 흩어진다)
      confuse: { windup: 0.55, clouds: 3, speed: 24, turn: 1.6, life: 6.5, radius: 12, weight: [22] },
      rain: {
        windup: 0.45, count: 6, radius: 24,
        delay: 1.0,           // 표시가 뜨고 터지기까지 — 이 안에 벗어나면 된다
        scatter: 70,          // 플레이어 주변 이 반경 안에 떨어진다
        damageMult: 1.2,
        weight: [20],
      },
      pulse: {
        windup: 0.8, radius: 88, speed: 120,   // 몸에서 퍼지는 고리 — 대시로 통과하거나 밖에 있어야 한다
        damageMult: 1.5,
        weight: [16],
      },
    },

    /* ── 사막 첫째 — 여왕 전갈: 알과 탈피 ─────────────────────────
       방 안을 붙어 다니고, 꼬리는 몸보다 훨씬 멀리 닿는다 — **어느 쪽으로 비킬지**를 묻는 싸움이다
       (찌르기는 옆으로, 집게는 뒤로, 독 웅덩이는 밖으로).
       새끼를 부르는 대신 **알**을 낳는다 — 깨어나기 전에 부수면 아무것도 나오지 않는다.
       체력이 절반 아래로 내려가면 **탈피** — 모래 속으로 숨었다가 허물을 벗고 나온다.
       새 껍질은 빠르지만 아직 무르다 (받는 피해 1.4배) */
    queen: {
      type: 'scorpion', name: '여왕 전갈', lairName: '전갈 소굴',
      level: 36,
      hpMult: 8.8,            // 36레벨 전갈(1011)의 8.8배 — 같은 레벨 검으로 62대
      atkMult: 0.72,          // 몸통 68 — 체력(340)의 20%
      xpMult: 34,
      scale: 2.4,
      speed: 52,
      detect: 400,
      contactCooldown: 0.9,
      reward: { chance: 0.20, potions: 7, trophy: 'queenStinger' },   // 사막 첫째: 단검 극독 L46

      phase2At: 0.5,
      phase2Name: '탈피',
      molt: { time: 1.6, speed: 1.35, soft: 1.4 },   // 숨어 있는 시간, 탈피 뒤 빠르기, 무른 껍질이 받는 피해 배수
      idleTime: [0.6, 1.2],
      keepDistance: 44,       // 이 거리쯤까지 붙어 와서 틈을 본다

      /* 꼬리 찌르기 — 겨눈 쪽으로 붉은 띠가 깔리고, 예고가 끝나는 순간 띠 전체를 한 번에 찌른다.
         달려드는 돌진이 아니라 **꼬리가 뻗는 것**이라 띠 밖으로 한 발만 비키면 된다. 맞으면 독 */
      sting: {
        windup: 0.55, gapWindup: 0.32,   // 첫 찌르기 예고 / 연달아 찌를 때의 짧은 예고
        reach: 108, width: 16,
        count: [1, 2],        // 탈피한 뒤에는 방향을 고쳐 잡고 한 번 더
        damageMult: 1.5,
        recover: 0.55,        // 꼬리를 거두는 빈틈
        weight: [36, 34],
      },
      /* 집게 휩쓸기 — 앞쪽 부채꼴을 쓸어 버린다. 옆으로는 못 피하고 뒤로 빠지거나 등 뒤로 돌아야 한다 */
      pincer: {
        windup: 0.6, radius: 64, half: 1.05,   // 반각 60도 — 앞쪽 120도
        damageMult: 1.25,
        recover: 0.45,
        weight: [28, 28],
      },
      /* 독 뱉기 — 내 주변에 독 덩이가 떨어지고(표시가 먼저 뜬다) 그 자리에 **독 웅덩이**가 남는다.
         웅덩이는 밟고 있는 동안 계속 갉아먹고 독을 올린다 — 방이 점점 좁아진다 */
      venom: {
        windup: 0.5, count: [3, 5], delay: 0.85, radius: 22, scatter: 84,
        damageMult: 0.9,
        pool: 5.5,            // 웅덩이가 남는 시간 (초)
        poolTick: 0.5, poolMult: 0.3,
        weight: [22, 26],
      },
      /* 산란 — 방 곳곳에 알 무더기를 낳는다. hatch 초 뒤 깨어나 전갈이 brood 마리씩 나온다 (보스보다 levelBelow 낮다).
         알 하나 = 최대 체력의 hp 만큼 — 깨어나기 전에 부수면 아무것도 안 나온다 (보상도 없다).
         알은 많아야 max 개, 그리고 **알에서 나올 것까지 쳐서** 방 안의 전갈이 cap 마리를 넘지 않게만 낳는다 */
      eggs: {
        windup: 0.6, count: [2, 3], hatch: 6, brood: 2, levelBelow: 10, hp: 0.035, max: 4, cap: 6,
        weight: [16, 14],
      },
    },

    /* ── 사막 둘째 — 가시 폭군: 가시 갑옷 ─────────────────────────
       천 년 묵은 선인장. **한 발짝도 움직이지 않는다** — 대신 방 전체가 사거리다.
       몸의 가시를 **세웠다 눕혔다** 한다 (체력바 아래 가는 막대가 그 주기). 세운 동안은 피해가 크게 줄고,
       붙어서 때리면 가시가 되찌른다 — 눕힌 틈에 파고들어야 한다.
       체력이 절반 아래로 내려가면 **가시밭** — 몸 둘레에 가시덤불 고리가 돌기 시작한다. 틈으로만 드나들 수 있다 */
    tyrant: {
      type: 'cactus', name: '가시 폭군', lairName: '가시 뜰',
      level: 41,
      hpMult: 5.4,            // 41레벨 선인장(1933)의 5.4배 — 가시를 세운 동안 덜 아파서 배수를 조금 낮췄다
      atkMult: 0.72,          // 76 — 체력(380)의 20%
      xpMult: 29,
      scale: 3,
      speed: 0,               // 뿌리내렸다
      detect: 400,
      contactCooldown: 0.8,
      thornMult: 0.8,         // 몸에 닿으면 가시에 찔린다
      reward: { chance: 0.20, potions: 7, trophy: 'tyrantBloom' },   // 사막 둘째: 검 형극 L51

      phase2At: 0.5,
      phase2Name: '가시밭',
      phase2Speed: 1.15,
      idleTime: [0.7, 1.3],

      /* 가시 세우기 — 패턴과 따로 도는 주기. on 초 동안 세우고 off 초 동안 눕힌다.
         세운 동안은 받는 피해가 guard 배, 몸 둘레 reach 안에서 때리면 가시가 되찌른다 (공격력의 thornMult 배) */
      bristle: { on: 3.5, off: 3.0, guard: 0.6, reach: 46, thornMult: 0.45 },

      /* 가시 소용돌이 — 몇 갈래의 가시 줄기가 **돌면서** 쏟아진다. 고리와 달리 틈이 계속 움직이므로
         도는 방향으로 같이 돌거나 줄기 사이로 파고든다. 가시밭이 되면 도중에 도는 방향이 뒤집힌다 */
      spiral: {
        windup: 0.6, time: [2.0, 2.4], arms: [3, 4],
        interval: 0.15,       // 이 간격으로 갈래마다 한 발씩
        turn: 1.7,            // 도는 빠르기 (라디안/초)
        speed: 84, life: 3.0,
        damageMult: 0.75,
        weight: [34, 30],
      },
      /* 뿌리 가시 — 땅속 뿌리가 몇 줄로 뻗어 나가며 차례로 솟는다. 표시가 줄지어 깔리고
         몸에서 먼 쪽이 나중에 터진다. 줄과 줄 사이가 안전하다 */
      roots: {
        windup: 0.55, lines: [3, 5], spread: 0.52,
        steps: 10, gap: 24, first: 34,   // 한 줄에 표시 몇 개, 간격, 첫 표시까지의 거리
        delay: 0.6, stepDelay: 0.06,     // 첫 표시가 터지기까지 / 그 다음 표시마다 더 늦게
        radius: 13,
        damageMult: 1.3,
        weight: [30, 30],
      },
      /* 가시비 — 하늘로 쏘아 올린 가시가 **바둑판처럼** 쏟아진다. 내 둘레 reach 안의 칸이 한 칸씩 건너
         번갈아 터진다 (두 차례, 가시밭이 되면 세 차례). 붉은 칸에서 빈 칸으로 한 발씩 옮겨 디디면 된다 */
      rain: {
        windup: 0.6, cell: 30, reach: 112,
        delay: 1.0, gap: 0.75,           // 첫 차례가 떨어지기까지 / 다음 차례까지
        waves: [2, 3],
        damageMult: 1.2,
        weight: [24, 26],
      },
      /* 가시밭 (둘째 단계) — 몸 둘레에 가시덤불 고리가 천천히 돈다 (안쪽 inner ~ 바깥 outer, 틈 gaps 개).
         덤불 안에 서 있으면 tick 초마다 찔리고 가까운 가장자리로 튕겨 나간다. 틈으로만 드나든다 */
      thicket: { inner: 70, outer: 104, gaps: 4, gapHalf: 0.32, turn: 0.3, tick: 0.5, damageMult: 0.5 },
    },

    /* ── 사막 셋째 — 모래의 군주: 개미지옥 (로드맵 12주차). 설원 비석의 열쇠 ──
       모래벌레의 수법("땅속으로 와서 발밑에서 솟구친다")을 보스 규모로 키운다.
       땅속에 있는 동안은 때릴 수 없으므로, 이 보스는 **때릴 틈을 기다리는** 싸움이다.
       부하를 부르지 않는 대신 방을 떠도는 **모래 회오리**를 일으키고,
       체력이 절반 아래로 내려가면 **개미지옥** — 방 한가운데에 구덩이를 파고 나를 끌어당긴다 */
    sandlord: {
      type: 'sandworm', name: '모래의 군주', lairName: '모래 구덩이',
      level: 46,
      /* 46레벨 모래벌레의 표는 이미 숫자가 크다. 앞선 보스들은 모두
         "한 대에 플레이어 체력의 20% 안팎, 50~70대쯤 때려야 잡힌다"에 맞춰져 있어서
         여기에도 같은 자를 댔다 — 배수를 그대로 1.5로 두면 한 방에 죽었다
         (체력 420에 피해 525). 배수가 1보다 작은 것은 표가 센 탓이다.
         체력 배수도 5에서는 같은 레벨 검으로 85대나 걸려, 4로 낮춰 68대에 맞췄다. */
      hpMult: 4,
      atkMult: 0.42,
      xpMult: 30,
      scale: 2.4,
      speed: 96,              // 땅속에서는 빠르다 (밖에 나오면 거의 안 움직인다)
      detect: 400,
      contactCooldown: 1.0,
      reward: { chance: 0.20, potions: 8, trophy: 'lordScale' },   // 사막 셋째: 도끼 유사 L56

      phase2At: 0.5,
      phase2Name: '개미지옥',
      phase2Speed: 1.2,
      idleTime: [0.5, 1.0],   // 밖에 나와 있는 시간 — 때릴 틈이다

      /* 잠행 → 솟구침. 땅속으로 사라져 발밑까지 따라온 뒤 튀어나온다.
         바닥에 붉은 원이 뜨고 나서 터지므로, 보고 비키면 맞지 않는다 */
      dive: {
        windup: 0.5,          // 파고드는 시간
        chase: [1.3, 0.9],    // 땅속에서 쫓아다니는 시간 [1단계, 2단계]
        mark: 0.75,           // 솟구치기 전 바닥 표시가 떠 있는 시간
        radius: 52,
        damageMult: 1.7,
        weight: [38, 30],
      },
      /* 모래비 — 사방으로 고리처럼 흩뿌린다. 고리라서 사이로 빠져나갈 수 있다 */
      spray: {
        windup: 0.55, rings: [2, 3], shots: [10, 14], speed: 78, life: 2.6,
        damageMult: 0.85,
        weight: [30, 24],
      },
      /* 모래 회오리 — 방을 떠도는 회오리. 나를 느릿느릿 따라오고 벽에 튕긴다. 닿으면 아프고 튕겨 나간다.
         칠 수 없으니 피해 다녀야 한다 — 회오리가 떠도는 동안 군주를 때리는 것이 이 수의 맛이다 */
      twister: {
        windup: 0.6, count: [2, 3], time: 6.5, speed: 42, turn: 0.8, radius: 11,
        damageMult: 0.8,
        weight: [24, 20],
      },
      /* 개미지옥 (둘째 단계) — 방 한가운데로 파고들어 모래 구덩이를 만든다. time 초 동안 반경 radius 안의 나를
         pull 빠르기로 가운데로 끌어당기고, 가운데에 머리를 내밀어 snap 초마다 둘레 bite 를 문다 (warn 초 전에 원이 뜬다).
         내민 머리는 때릴 수 있다 — 물기 사이에 대시로 파고들어 때리고 빠진다 */
      pit: {
        windup: 0.6, time: 7, radius: 150, pull: 34,
        snap: 1.6, warn: 0.55, bite: 40,
        damageMult: 1.5,
        weight: [0, 26],
      },
    },

    /* ── 설원 첫째 — 서리 망령왕: 분신 ────────────────────────
       망령은 '벽 뒤에 숨는 게 안 통하는' 몬스터였다. 그 왕은 **달아나는 게 안 통한다** —
       혼불은 쫓아오고, 숨결은 멀리 있을수록 빨리 훑고, 얼음 우리는 내가 선 자리를 조여 온다.
       그리고 **똑같이 생긴 분신**을 만든다 — 진짜만 그림자가 또렷하다. 가짜를 때리면 서리가 터진다.
       체력이 절반 아래로 내려가면 **군세** — 분신이 셋이 되고, 분신도 혼불을 쏜다 */
    wraith: {
      type: 'wisp', name: '서리 망령왕', lairName: '얼음 묘실',
      level: 52,
      hpMult: 7.5,            // 52레벨 망령(2321)의 7.5배 — 같은 레벨 검으로 71대
      atkMult: 0.42,          // 93 — 체력(468)의 20%
      xpMult: 27,
      scale: 2.6,
      speed: 30,
      detect: 400,
      contactCooldown: 1.0,
      freezeChance: 0.5,      // 몸에 닿으면 이 확률로 빙결
      reward: { chance: 0.20, potions: 8, trophy: 'wraithFlame' },   // 설원 첫째: 단검 청염 L60

      phase2At: 0.5,
      phase2Name: '군세',
      phase2Speed: 1.15,
      idleTime: [0.7, 1.3],
      keepDistance: 80,

      /* 혼불 — 나를 **쫓아오는** 불덩이. 걷는 것보다 조금 느려서 달아날 수는 있지만 한참 따라온다.
         대시로 뚫고 지나가면 꺼진다. 닿으면 아프고 언다 */
      orbs: {
        windup: 0.6, count: [3, 4],
        speed: 58, turn: 2.4,   // 방향을 트는 빠르기 (라디안/초) — 느려서 급히 꺾으면 따돌린다
        life: 5.0, radius: 7,
        damageMult: 0.9,
        max: 7,                 // 분신이 쏜 것까지 쳐서 한꺼번에 떠 있는 혼불은 이만큼까지
        weight: [30, 24],
      },
      /* 서리 숨결 — 긴 빛줄기가 부채처럼 방을 훑는다. 시작 방향과 훑을 범위가 먼저 보인다.
         줄기 끝은 걸음보다 빠르지만 **몸 가까이는 느리다** — 붙어서 같이 돌거나 대시로 가로지른다 */
      beam: {
        windup: 0.9, sweep: [1.7, 2.1], time: [1.5, 1.7],
        length: 240, width: 12,
        damageMult: 1.2,
        weight: [28, 28],
      },
      /* 얼음 우리 — 내가 선 자리 둘레에 얼음 조각이 고리로 맺혔다가 한가운데로 쏟아진다.
         맺혀 있는 동안 고리 밖으로 빠져나가야 한다 (조각 사이는 넓다) */
      cage: {
        windup: 0.55, shards: [10, 12], radius: 76,
        hold: 0.75,           // 맺혀서 떠 있는 시간 — 이 안에 빠져나간다
        speed: 108, life: 1.45,
        damageMult: 0.85,
        weight: [26, 26],
      },
      /* 분신 — 똑같이 생긴 분신을 count 개 만들고 진짜와 자리를 뒤섞는다 (shuffle 초마다 다시 뒤섞는다).
         **진짜만 발밑 그림자가 또렷하고**, 분신은 가끔 일렁인다. 분신을 때리면 깨지면서 둘레 burst 에
         서리가 터져 얼린다 (멀리서 던진 비수로 깨면 안전하다). 진짜를 때리면 분신이 모두 흩어진다.
         분신은 life 초 뒤 스러진다. 군세가 되면 분신도 orbEvery 초마다 혼불을 하나씩 쏜다 */
      mirror: {
        windup: 0.7, count: [2, 3], life: 12, shuffle: 3.5,
        burst: 38, burstMult: 0.8,
        orbEvery: 4.5,
        weight: [22, 28],
      },
    },

    /* ── 설원 둘째 — 설인 족장: 분노 ───────────────────────────
       설인은 눈덩이로 '설 자리를 좁혀 오는' 몬스터였다. 족장은 그걸 방 전체로 한다 —
       눈덩이를 연달아 던져 빙판을 깔고, 눈사태로 방을 통째로 쓸어 버린다.
       멀리서는 던지고, **붙으면 움켜잡아 내던진다.** 부하를 부르지 않는 대신 사람만 한 눈덩이를 굴린다.
       체력이 절반 아래로 내려가면 **분노** — 크게 포효하고, 그 뒤로는 천장에서 고드름이 쉴 새 없이 떨어진다 */
    chief: {
      type: 'yeti', name: '설인 족장', lairName: '눈보라 굴',
      level: 58,
      hpMult: 3.0,            // 58레벨 설인(7164)의 3배 — 같은 레벨 검으로 74대
      atkMult: 0.24,          // 105 — 체력(516)의 20%
      xpMult: 16,
      scale: 2.3,
      speed: 40,
      detect: 400,
      contactCooldown: 1.0,
      reward: { chance: 0.20, potions: 8, trophy: 'chiefHorn' },   // 설원 둘째: 검 설붕 L60

      phase2At: 0.5,
      phase2Name: '분노',
      phase2Speed: 1.2,
      idleTime: [0.7, 1.3],
      keepDistance: 92,       // 던지기 좋은 거리를 지킨다

      /* 눈덩이 연사 — 포물선으로 연달아 던진다. 떨어질 자리마다 그림자가 먼저 깔리고,
         떨어진 자리는 한동안 빙판이 된다 (밟으면 느려진다) */
      barrage: {
        windup: 0.6, count: [3, 4], gap: 0.34,
        air: 1.0, radius: 26,
        damageMult: 1.3,
        slick: 6.5, slickSlow: 0.62,
        weight: [32, 28],
      },
      /* 눈사태 — 방 천장에서 눈더미가 줄지어 쏟아져 내려온다. 붉게 칠해진 줄이 맞는 줄이고
         **칠해지지 않은 줄이 살길**이다. 예고 동안 그 줄까지 달려가야 한다 */
      avalanche: {
        windup: 1.15, lanes: 12, safe: [3, 2],
        speed: 175, reach: 15,    // 눈더미가 내려오는 빠르기 / 앞뒤 판정 폭
        damageMult: 1.6,
        weight: [24, 26],
      },
      /* 움켜잡기 — 가까이 붙어 있으면 앞쪽 부채꼴(반경 reach, 반각 half)을 움켜쥔다. 부채꼴은 처음 겨눈 쪽에 굳는다.
         잡히면 hold 초 동안 꼼짝 못 하다가 멀리 내던져진다 (throwMult 배 피해, 평소보다 fling 배 멀리).
         잡힌 동안 대시를 쓰면 빠져나온다. 헛잡으면 miss 초 동안 비틀거린다 — 그때가 기회 */
      grab: {
        windup: 0.55, reach: 46, half: 0.9, hold: 0.7,
        throwMult: 1.8, fling: 5.5, miss: 0.7,
        weight: [34, 30],
      },
      /* 큰 눈덩이 — 사람만 한 눈덩이를 내 쪽으로 굴린다. 벽에 튕길 때마다 grow 만큼 커지고 조금 빨라지며,
         bounces 번 튕긴 뒤 다음 벽에서 부서진다. 칠 수 없다 — 굴러오는 길에서 비킨다 */
      boulder: {
        windup: 0.7, speed: 150, radius: 9, grow: 2.5, bounces: 3,
        damageMult: 1.4,
        weight: [22, 24],
      },
      /* 분노 (둘째 단계) — 넘어가는 순간 포효한다 (둘레 radius 를 얼리며 멀리 밀쳐 낸다) */
      roar: { radius: 68, damageMult: 0.9, push: 2.2 },
      /* 분노한 뒤로는 every 초마다 천장에서 고드름이 내 둘레(scatter)에 떨어진다 (표시가 delay 초 먼저 뜬다) */
      icicles: { every: 1.1, delay: 0.9, radius: 16, scatter: 70, damageMult: 1.0 },
    },

    /* ── 설원 셋째 — 만년빙 거상 (마지막 보스): 빙갑 ───────────────
       얼음 골렘의 '느리고 단단한 벽'을 끝까지 밀어붙인다. 걸음은 가장 느리지만
       한 수 한 수가 방의 큰 덩어리를 차지한다 — **어디가 언제 터지는지 읽고 미리 가 있는** 싸움이다.
       몸에 **얼음 갑옷**을 둘렀다 — 갑옷을 먼저 깨야 제대로 들어간다. 깨지면 주저앉아 한동안 무방비.
       단계가 둘이다 — 60%에서 **빙하**(가장자리부터 얼음이 밀려든다), 30%에서 **심장**(갑옷이 영영 깨진다) */
    colossus: {
      type: 'golem', name: '만년빙 거상', lairName: '빙하의 심장',
      level: 64,
      hpMult: 1.2,            // 64레벨 골렘(17865)의 1.2배 — 같은 레벨 검으로 66대. 갑옷이 막아 주는 몫이 있어 실제로는 80대 남짓
      atkMult: 0.17,          // 112 — 체력(564)의 20%
      xpMult: 12,
      scale: 2.5,
      speed: 20,
      detect: 400,
      contactCooldown: 1.1,
      reward: { chance: 0.20, potions: 10, trophy: 'glacierHeart' },   // 설원 셋째: 도끼 혹한 L60

      phase2At: 0.6,
      phase2Name: '빙하',
      heartAt: 0.3,
      idleTime: [0.7, 1.3],

      /* 빙갑 — 최대 체력의 share 만큼 되는 얼음 갑옷 (체력바 아래 흰 막대). 갑옷이 있는 동안은 받는 피해의
         absorb 만큼을 갑옷이 대신 받는다. 갑옷이 깨지면 stun 초 동안 주저앉고, 깨진 때부터 exposed 초 동안
         무방비다 (받는 피해 mult 배). 그 뒤 갑옷이 다시 덮인다 */
      armor: { share: 0.2, absorb: 0.75, stun: 3, exposed: 7, mult: 1.5 },
      /* 빙하 (둘째 단계) — 방 가장자리부터 얼음이 밀려든다 (grow 초에 걸쳐 width 까지). 얼음 위에서는 걸음이 slow 배 */
      glacier: { width: 30, grow: 14, slow: 0.62 },
      /* 심장 (셋째 단계) — 갑옷이 영영 깨지고 심장이 드러난다. 빨라지고(speed 배) 더 아프다(mult 배) */
      heart: { speed: 1.3, mult: 1.25 },

      /* 지진 — 몸 둘레가 **안쪽부터 차례로** 터진다 (원판 → 그 바깥 고리 → 그 바깥 고리).
         바깥으로 달아나면 고리를 따라가며 맞는다. 안쪽이 터진 다음 **안으로 들어가는 것**이 답이다.
         값이 셋인 것은 [처음, 빙하, 심장] 이다 */
      tremor: {
        windup: 0.8, rings: [2, 3, 3], band: 52, gap: 0.6,
        damageMult: 1.5,
        weight: [32, 30, 30],
      },
      /* 빙극 — 몸에서 벽까지 얼음 가시가 십자로 솟는다. 한 줄은 늘 나를 겨눈다.
         심장이 드러나면 반 칸 돌려 한 번 더 (十 다음에 X) */
      spikes: {
        windup: 0.8, width: 18, waves: [1, 1, 2], waveGap: 0.8,
        damageMult: 1.35,
        weight: [28, 28, 32],
      },
      /* 빙정 — 얼음 결정이 떨어져 박힌다 (떨어질 때 한 번 아프다). 박힌 결정은 잠시 뒤
         **깨지면서 사방으로 파편을 날린다** — 결정 옆에 서 있으면 안 된다 */
      crystals: {
        windup: 0.6, count: [4, 5, 6], delay: 0.9, radius: 18, scatter: 110,
        damageMult: 1.1,
        fuse: 2.6,            // 박힌 뒤 깨지기까지 (초)
        shards: 6, speed: 100, life: 1.3, shardMult: 0.7,
        weight: [26, 30, 28],
      },
    },
  },

  /* 타격감. 히트스톱은 맞는 순간 화면이 아주 잠깐 멈추는 것 — 길수록 묵직하다.
     치명타와 처치는 조금 더 길게 멈춰 "제대로 들어갔다"는 느낌을 준다. */
  fx: {
    hitStop: 0.045,         // 보통 타격
    hitStopCrit: 0.075,     // 치명타
    hitStopKill: 0.09,      // 처치
    shakeOnHurt: 3.2,
    kick: 2.2,              // 맞힐 때 카메라가 휘두른 방향으로 살짝 밀리는 정도 (px)
    lowHpRatio: 0.25,       // 이 아래로 떨어지면 화면 가장자리가 붉게 뛴다 + 심장 소리
  },

  items: {
    // 2주차: 슬라임이 떨구는 건 회복 포션 한 종류. 레벨이 높을수록 잘 나온다
    potionDropChance: [0.10, 0.13, 0.17, 0.22, 0.30, 0.32, 0.34, 0.36, 0.38, 0.40, 0.42], // 색 등급별 (숲 다섯·사막 셋·설원 셋)
    potionDoubleChance: 0.25, // 높은 등급이 2개를 떨굴 확률
    /* 포션 1개 회복량 — 최대 체력의 비율로 잰다 (최소 30).
       11주차 밸런싱: 고정 30이면 23레벨(체력 236)에서는 13%밖에 안 채워 쓸모가 없었다 */
    potionHealRatio: 0.30,
    potionHealMin: 30,
    potionMax: 5,             // 최대 소지 수 (인벤토리)
    potionStart: 2,           // 게임 시작 지급 수
    potionCooldown: 0.5,      // 연속 마시기 방지
    pickupRadius: 11,         // 이 거리 안이면 자동 줍기
    magnetRadius: 30,         // 이 거리 안이면 포션이 끌려온다
    lifetime: 40,             // 바닥에 남아있는 시간 (초)
  },

  /* 9주차: 골드 — 몬스터를 잡으면 바닥에 떨어지지 않고 곧바로 주머니에 들어온다.
     (줍는 수고를 없앤 대신 확정 지급이고, 양은 그만큼 살짝 낮췄다)
     양은 레벨이 아니라 색 등급(5단계)으로 정해서, 멀리 나갈수록 벌이가 좋다. */
  gold: {
    amountByTier: [2, 5, 8, 13, 20, 28, 38, 50, 68, 90, 118],   // 숲 다섯 / 사막 셋 / 설원 셋 (36~41 / 42~48 / 49~)
    variance: 0.35,                     // 기본량의 ±35% 사이에서 흔들린다
    bossMult: 12,                       // 보스는 자기 등급 기본량의 12배
    color: '#ffe066',
  },

  /* 9주차: 상점 — 시작 지점 옆 가판대의 상인. F 로 말을 건다.
     파는 것은 포션과 '강화' 셋. 강화는 살 때마다 랭크가 오르고 값이 priceMult 배씩 뛴다.
     성장 축은 여전히 레벨이므로, 강화는 레벨업을 거드는 정도로 잡았다
     (공격력 +1 은 레벨업 한 번(+2)의 절반, 체력 +10 은 레벨업 하나(+8)와 비슷). */
  shop: {
    interactRange: 26,      // 상인에게서 이 거리 안이면 말을 걸 수 있다
    potionPrice: 20,
    /* 판매창에서 장비·무기를 팔 때의 값 — 전리품은 자기 value 그대로.
       장비는 (기본 + 레벨당) x 등급 배수, 무기는 기본 + 레벨당 (신화 무기는 legendMult 배).
       사는 값(강화)보다 한참 싸게 잡아서, 줍는 대로 팔아 강화를 다 사 버리지는 못하게 했다 */
    sell: { gearBase: 4, gearPerLevel: 1.2, rarityMult: [1, 1.6, 2.6, 4], weaponBase: 3, weaponPerLevel: 1, legendMult: 5,
            confirmRarity: 2 },   // 이 등급 이상의 장비와 신화 무기는 스페이스를 한 번 더 눌러야 팔린다
    upgrades: [
      // 체력·공격력은 20단계까지 오르므로(고원) 오름폭을 낮췄다 (12-14, 1.4 → 아래 값): 0→20단계 합이 각각 약 7만 골드
      { id: 'hp',    name: '최대 체력 +10',    stat: 'maxHp',      gain: 10, basePrice: 40, priceMult: 1.385, maxRank: 10 },
      { id: 'atk',   name: '공격력 +1',     stat: 'damage',     gain: 1,  basePrice: 60, priceMult: 1.351, maxRank: 10 },
      { id: 'bag',   name: '포션 소지 +1',    stat: 'maxPotions', gain: 1,  basePrice: 50, priceMult: 1.5, maxRank: 5 },
      { id: 'slots', name: '가방 +5칸',  stat: 'bagSlots',   gain: 5,  basePrice: 80, priceMult: 1.6, maxRank: 3 },
    ],
    /* 맵마다 상점이 다르다 (12-14). 여기 없는 맵(숲)은 위 목록을 그대로 판다.
       사막·고원 상인은 포션과 **최대 체력·공격력 강화만** 판다 — 포션 소지·가방 칸 강화는 없다.
       대신 단계 상한이 더 높다: 숲 10단계에 이어서 **사막은 둘 다 15단계, 고원은 둘 다 20단계** 까지.
       (단계는 맵마다 따로가 아니라 하나다 — 숲에서 산 10단계가 사막에서도 10단계다.)
       값은 같은 공식(basePrice × priceMult^단계)으로 계속 오른다 — 0→20단계를 다 사면 체력·공격력 각각 약 7만 골드 */
    byMap: {
      desert: { upgrades: { hp: 15, atk: 15 } },   // potion: false 를 넣으면 포션도 안 판다
      tundra: { upgrades: { hp: 20, atk: 20 } },
    },
  },

  /* ── 장비 — 무기 말고 몸에 걸치는 것 (다음 로드맵 1주차) ──────
     머리 / 몸 / 장신구 세 칸. 바닥에서 주워 가방에 담고, 인벤토리에서 Space 로 입는다.
     수치는 아이템 레벨(떨군 몬스터의 레벨)을 따라 [기본값, 레벨당 증가] 로 자란다.

       armor  받는 피해를 줄인다 (비율 = armor / (armor + softness), 최대 cap)
       maxHp  최대 체력 +
       power  기본 공격력 + (상점 강화와 같은 자리에 더해진다)
       speed  이동 속도 +% (음수면 느려진다)

     방어력을 '피해 -N' 이 아니라 비율로 잡은 이유: 몬스터 공격력은 레벨마다 9%씩 오르는데
     뺄셈으로 막으면 1레벨에서는 거의 무적이고 40레벨에서는 아무 쓸모가 없다.
     비율이면 어느 구간에서나 같은 일을 한다. */
  gear: {
    slots: ['head', 'body', 'trinket'],
    slotNames: { head: '머리', body: '몸', trinket: '장신구' },
    dropChance: 0.12,       // 몬스터 종류·레벨과 무관하게 모두 같은 확률
    armorSoftness: 70,      // armor 70 이면 딱 절반을 막는다
    armorCap: 0.70,         // 아무리 껴입어도 70% 까지만
    /* 입기 전 비교의 판정 — 수치마다 무게를 달아 더한다. 합이 compareEven 안쪽이면 '비슷함'.
       방어력은 비율로 막으니 체력보다 무겁고, 공격력은 한 점이 레벨업 하나의 절반이라 가장 무겁다.
       골드·넉백저항·포션처럼 싸움을 바로 바꾸지 않는 것은 숫자가 커 보여도 가볍게 쳤다.
       고유 효과는 수치가 아니라서 판정에 넣지 않고 따로 적는다 */
    compareWeight: { armor: 1.5, maxHp: 0.3, power: 3, speed: 0.8, attackSpeed: 1.5, crit: 1.5, critMult: 0.5,
                     lifesteal: 2, potion: 0.2, cooldown: 1, knockRes: 0.2, gold: 0.1,
                     fiery: 0.4, frosty: 0.4, shocking: 0.4, venomous: 0.4 },
    compareEven: 1,

    items: {
      // 머리 — 가벼운 가죽이냐, 무겁고 단단한 쇠냐
      leatherCap: { slot: 'head', name: '가죽 모자', sprite: 'cap', unique: 'executioner',
        stats: { armor: [4, 0.14], maxHp: [4, 0.6] } },
      ironHelm: { slot: 'head', name: '쇠 투구', sprite: 'helm', unique: 'thorns',
        stats: { armor: [8, 0.26], speed: [-2, 0] } },

      // 몸 — 방어력의 중심. 사슬 갑옷은 느려지는 대신 가장 단단하다
      leatherArmor: { slot: 'body', name: '가죽 조끼', sprite: 'vest', unique: 'swiftFoot',
        stats: { armor: [7, 0.2], maxHp: [6, 0.9] } },
      chainMail: { slot: 'body', name: '사슬 갑옷', sprite: 'mail', unique: 'aegis',
        stats: { armor: [13, 0.38], speed: [-6, 0] } },
      travelCloak: { slot: 'body', name: '여행 망토', sprite: 'cloak', unique: 'phantom',
        stats: { armor: [4, 0.12], speed: [7, 0] } },

      // 장신구 — 방어력 대신 성격을 준다
      swiftRing: { slot: 'trinket', name: '바람 반지', sprite: 'ring', unique: 'momentum',
        stats: { speed: [9, 0] } },
      powerAmulet: { slot: 'trinket', name: '힘의 목걸이', sprite: 'amulet', unique: 'overload',
        stats: { power: [1, 0.3] } },
      vitalCharm: { slot: 'trinket', name: '생명 부적', sprite: 'charm', unique: 'secondWind',
        stats: { maxHp: [14, 1.8] } },

      /* ── 서리심 — 설원 자원으로만 **만드는** 최상위 한 벌 (로드맵 12주차).
         떨어지지 않는다 (craftOnly). 대장간에서 설원 전리품으로 빚어야 한다.
         바탕 수치가 기존 최고치보다 한 단 위고, 세 점을 다 갖추면 서리 보호막이 생긴다. */
      frostHelm: { slot: 'head', name: '서리심 왕관', sprite: 'helm', craftOnly: true, unique: 'thorns',
        stats: { armor: [12, 0.34], maxHp: [8, 1.0] } },
      frostPlate: { slot: 'body', name: '서리심 판금', sprite: 'mail', craftOnly: true, unique: 'aegis',
        stats: { armor: [18, 0.46], maxHp: [12, 1.4], speed: [-3, 0] } },
      frostSigil: { slot: 'trinket', name: '서리심 인장', sprite: 'amulet', craftOnly: true, unique: 'overload',
        stats: { power: [2, 0.4], maxHp: [10, 1.2] } },
    },
  },

  /* ── 세트 (로드맵 3주차) ────────────────────────────────
     같은 세트의 아이템을 두 점 이상 입으면 덤이 붙는다. 칸이 셋뿐이라 세 점이 최대다.
     덤은 그냥 수치라서 recalcStats 가 장비 수치와 똑같이 더한다 (상한도 같이 적용된다).

     이걸 넣는 이유: 옵션만 있으면 "제일 센 거 아무거나"가 되는데,
     세트가 있으면 **조금 약한 걸 일부러 입는 선택**이 생긴다. */
  sets: {
    ranger: {
      name: '사냥꾼', items: ['leatherCap', 'leatherArmor', 'swiftRing'],
      bonus: { 2: { speed: 8, attackSpeed: 8 }, 3: { crit: 8 } },
    },
    guardian: {
      name: '파수꾼', items: ['ironHelm', 'chainMail', 'vitalCharm'],
      bonus: { 2: { armor: 12 }, 3: { maxHp: 40, knockRes: 25 } },
    },
    wanderer: {
      name: '방랑자', items: ['travelCloak', 'powerAmulet'],
      bonus: { 2: { cooldown: 10, gold: 25 } },
    },
    /* 서리심 — 설원에서 빚는 한 벌. 세 점이 최대이고, 다 갖추면 덤이 가장 크다.
       "그 지역 자원으로만 만드는 최상위 장비 한 벌"이라 세 점을 다 모으는 것이 목표가 된다 */
    frostheart: {
      name: '서리심', items: ['frostHelm', 'frostPlate', 'frostSigil'],
      bonus: { 2: { armor: 20, frosty: 20 }, 3: { maxHp: 90, critMult: 40, knockRes: 40 } },
    },
  },

  /* ── 전설 고유 효과 (로드맵 3주차) ───────────────────────
     전설(LEGEND) 등급으로 떨어진 장비에만 켜진다. 바탕 아이템마다 정해져 있어서
     "그 효과를 노리고 그 아이템을 모은다"가 된다.

     수치가 아니라 **규칙을 바꾸는 한 줄**이어야 한다 — +10% 는 옵션이 할 일이고,
     여기서는 '포션을 마시면 무적', '치명타가 쿨다운을 깎는다' 같은 것만 둔다.
     보스의 신화 무기 아홉 자루도 같은 목록에서 하나씩 가져간다 (weapons.legends).
     독니는 신화 무기 '극독'에만 있다 — 장비에는 안 붙는다. */
  uniques: {
    executioner: { name: '처형자', text: '빈사의 적에게 피해 +50%',      ratio: 0.25, mult: 1.5 },
    thorns:      { name: '가시',      text: '맞으면 주위에 되돌려준다',      ratio: 0.6, radius: 34 },
    swiftFoot:   { name: '빠른 발',  text: '대시 충전 +1' },
    aegis:       { name: '수호',       text: '포션을 마시면 3초 무적',     time: 3 },
    phantom:     { name: '환영',     text: '대시가 두 배로 빨리 찬다', mult: 2 },
    momentum:    { name: '기세',    text: '치명타가 스킬 대기시간을 줄인다',   cut: 0.7 },
    overload:    { name: '과부하',    text: '스킬 피해 +25%',          mult: 1.25 },
    secondWind:  { name: '재기', text: '위급하면 포션을 알아서 마신다',      ratio: 0.3, cooldown: 30 },
    venomFang:   { name: '독니', text: '치명타가 적을 중독시킨다',        mult: 2 },
  },

  /* ── 등급과 랜덤 옵션 (로드맵 2주차) ─────────────────────
     장비는 떨어질 때 등급을 하나 굴리고, 등급이 정한 수만큼 옵션이 붙는다.
     **몬스터 레벨이 옵션의 크기를, 운이 개수를 정한다** — 그래서 같은 '가죽 모자'라도
     버리기 아까운 것과 아닌 것이 생긴다 (그게 이 주차의 목표다).

     이름은 가장 센 옵션이 앞에 붙어 지어진다: SWIFT LEATHER CAP, VAMPIRIC CHAIN MAIL.

     수치는 range 에서 하나 뽑고 레벨마다 perLevel 만큼 더한다.
     퍼센트 옵션(pct)은 여러 점을 겹쳐 입으면 금세 터무니없어지므로 caps 로 총합을 묶는다. */
  rarity: {
    // [이름, 색, 옵션 수, 뽑기 가중치]
    list: [
      { name: '일반', color: '#c8d0d8', affixes: 1, weight: 60 },
      { name: '고급',   color: '#8fe0a8', affixes: 2, weight: 27 },
      { name: '희귀',   color: '#7ec8ff', affixes: 3, weight: 10 },
      { name: '전설', color: '#ffb35c', affixes: 4, weight: 3 },
    ],
  },

  affixes: {
    /* word  — 이름 앞에 붙는 말
       label — 인벤토리에 찍히는 짧은 이름
       range — 1레벨에서 뽑는 범위, perLevel — 레벨마다 더해지는 양
       pct   — 퍼센트로 읽는 값 */
    list: {
      attackSpeed: { word: '재빠른',    label: '공속',  range: [3, 7],  perLevel: 0.12, pct: true },
      crit:        { word: '예리한',     label: '치명',  range: [2, 5],  perLevel: 0.08, pct: true },
      critMult:    { word: '잔혹한',    label: '치명피해',  range: [6, 14], perLevel: 0.25, pct: true },
      speed:       { word: '날렵한',    label: '이속',   range: [3, 7],  perLevel: 0.08, pct: true },
      lifesteal:   { word: '흡혈의', label: '흡혈', range: [1, 3],  perLevel: 0.05, pct: true },
      potion:      { word: '치유사의',  label: '포션',range: [5, 12], perLevel: 0.3,  pct: true },
      cooldown:    { word: '비전의',   label: '대기시간',   range: [3, 8],  perLevel: 0.12, pct: true },
      knockRes:    { word: '굳건한',   label: '넉백저항', range: [6, 14], perLevel: 0.3,  pct: true },
      gold:        { word: '황금의',   label: '골드',  range: [8, 18], perLevel: 0.4,  pct: true },
      armor:       { word: '튼튼한',   label: '방어',   range: [2, 5],  perLevel: 0.12 },
      maxHp:       { word: '강인한',   label: '체력',    range: [5, 12], perLevel: 0.8 },
      power:       { word: '난폭한',   label: '공격',   range: [1, 2],  perLevel: 0.12 },
      // 때릴 때 확률로 상태이상을 건다 (7주차) — 이 넷이 붙어야 플레이어도 불을 붙일 수 있다
      fiery:       { word: '불타는',    label: '화상',  range: [6, 12], perLevel: 0.15, pct: true, status: 'burn' },
      frosty:      { word: '얼어붙은',   label: '빙결',range: [6, 12], perLevel: 0.15, pct: true, status: 'freeze' },
      shocking:    { word: '전격의', label: '감전', range: [6, 12], perLevel: 0.15, pct: true, status: 'shock' },
      venomous:    { word: '맹독의', label: '중독', range: [6, 12], perLevel: 0.15, pct: true, status: 'poison' },
    },
    // 여러 점을 겹쳐 입었을 때의 총합 상한 (없는 것은 안 묶는다)
    caps: {
      attackSpeed: 40, crit: 25, critMult: 120, speed: 40,
      lifesteal: 20, potion: 100, cooldown: 45, knockRes: 80, gold: 150,
      fiery: 45, frosty: 45, shocking: 45, venomous: 45,
    },
  },

  /* ── 인벤토리 — 여러 칸짜리 가방 ──────────────────────────
     첫 칸은 늘 포션 주머니(개수는 player.potions, 상한은 maxPotions 그대로)이고,
     나머지 칸에 무기와 전리품이 하나씩 들어간다. 전리품은 같은 종류끼리 한 칸에 쌓인다.
     칸 수는 상점의 'BAG +5 SLOTS' 강화로 늘어난다 (20 -> 35). */
  inventory: {
    cols: 5,
    baseSlots: 20,
    lootStack: 20,          // 전리품 한 칸에 쌓이는 최대 개수
    trophyStack: 5,         // 보스 전리품은 귀하니 조금만 쌓인다
    drinkStack: 10,         // 해독제·강장제 한 칸
  },

  /* ── 전리품 — 몬스터가 떨구는 수집품. 쓸모는 상인에게 파는 것 하나뿐이지만
     "잡은 만큼 가방이 차고, 마을(상인)에 돌아와 판다"는 RPG 의 순환을 만든다.
     양은 색 등급이 정한다 (1~4레벨 1개 … 19~23레벨 3개). 보스는 자기 전리품을 하나 확정으로 준다. */
  loot: {
    dropChance: 0.20,
    amountByTier: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6],
    byType: { slime: 'gel', wolf: 'fang', mushroom: 'cap', scorpion: 'stinger', cactus: 'cactusFruit', sandworm: 'wormScale',
              wisp: 'wispEmber', yeti: 'yetiPelt', golem: 'frostCore' },
    items: {
      gel:        { name: '슬라임 젤',   value: 4,   color: '#8fe098' },
      fang:       { name: '늑대 이빨',   value: 6,   color: '#e9f1f7' },
      cap:        { name: '포자 갓',   value: 5,   color: '#e08a4f' },
      stinger:    { name: '독침',     value: 12,  color: '#ffd27a' },   // 사막
      cactusFruit:{ name: '선인장 열매', value: 10, color: '#e56b7a' },
      wormScale:  { name: '벌레 비늘',  value: 15,  color: '#c9bb9c' },
      wispEmber:  { name: '망령 불씨',  value: 26,  color: '#4fb8e0' },   // 설원
      yetiPelt:   { name: '설인 가죽',   value: 32,  color: '#f0e2cc' },
      frostCore:  { name: '서리 핵',  value: 40,  color: '#e8fbff' },
      slimeCore:  { name: '슬라임 핵',  value: 150, color: '#7ec8ff', trophy: true },
      alphaFang:  { name: '우두머리 송곳니',  value: 250, color: '#ff6b6b', trophy: true },
      elderSpore: { name: '늙은 포자', value: 400, color: '#c79ce8', trophy: true },
      queenStinger: { name: '여왕의 독침', value: 500, color: '#9dff4a', trophy: true },   // 여왕 전갈
      tyrantBloom:  { name: '폭군의 꽃',   value: 600, color: '#e04a5a', trophy: true },   // 가시 폭군
      lordScale:  { name: '군주 비늘',  value: 700, color: '#ffb35c', trophy: true },   // 모래의 군주
      wraithFlame:  { name: '망령왕의 혼불', value: 900,  color: '#5fd8ff', trophy: true },   // 서리 망령왕
      chiefHorn:    { name: '족장의 뿔',     value: 1100, color: '#f0e2cc', trophy: true },   // 설인 족장
      glacierHeart: { name: '만년빙 심장',   value: 1400, color: '#bfe8ff', trophy: true },   // 만년빙 거상
      // 연금술로 빚는 약 — 전리품처럼 쌓이고 맡기고 팔 수 있지만, 인벤토리에서 마실 수 있다 (drink)
      antidote:   { name: '해독제', value: 8,  color: '#7dff8a', drink: 'antidote' },
      tonic:      { name: '강장제', value: 12, color: '#5ff0ff', drink: 'tonic' },
    },
    magnetRadius: 30,       // 이 거리 안이면 끌려온다 (포션과 같다)
    lifetime: 60,           // 바닥에 남아있는 시간 (초)
  },

  /* ── 거점 (로드맵 10주차) ───────────────────────────────
     상인 옆을 마을로 키운다. 마을은 "돌아오는 곳"이다 —
     팔고, 박고, 빚고, 맡기고, 다시 나간다.

       대장장이  강화·속성 부여·제작 (작열하는 사막에 들어가면 이사 온다)
       연금술사  포션·해독제 제작 (전리품 50개 팔면 이사 온다)
       창고      가방 밖 보관 (처음부터 있다 — 맡기는 데 조건은 없다)
       귀환 주문 B 를 누르고 recallTime 초 동안 피해를 받지 않으면 마을로 순간이동한다 (보스 방 안에서는 안 된다)

     이사 조건을 테라리아처럼 건 이유: "보스가 관문"에 이어
     "마을이 커지는 맛"을 주려고. 조건을 채우면 다음에 마을에 갈 때
     새 집과 함께 배너가 뜬다. */
  /* ── 이벤트 — 낮과 밤, 모래폭풍, 습격 (로드맵 11주차) ────
     이 세계는 가만히 서 있으면 아무 일도 없었다. 몬스터가 다시 차오를 뿐이었다.
     하루가 돌아가고, 사막에 폭풍이 불고, 밤에 마을이 습격당하게 만든다.

     하루는 5분이다. 길게 잡으면 한 판에 밤을 한 번도 못 보고,
     짧게 잡으면 낮밤이 깜빡여서 피곤하다. 5분이면 한 번 나갔다 오면 해가 진다. */
  events: {
    dayLength: 300,        // 하루 (초)
    startAt: 0.12,         // 새 게임은 아침에 시작한다
    // 하루의 경계 (0~1). 낮 47% / 밤 37% — 밤이 길면 어두운 화면을 너무 오래 본다
    dawnEnd: 0.08,
    duskStart: 0.55,
    nightStart: 0.63,

    /* 밤에 태어난 몬스터는 더 세다. 날이 밝아도 그대로라서
       밤에 깊이 들어갔다가 아침에 돌아오는 길이 여전히 위험하다. */
    night: {
      hp: 1.5, atk: 1.35, xp: 1.5, gold: 1.5,
      eliteMult: 3,        // 엘리트가 이만큼 더 자주 나온다 (3% -> 9%)
      lamp: 88,            // 플레이어 둘레 이만큼은 밝다 (px) — 얼마나 밝게 뚫리는지는 sky 의 lamp 가 정한다
      /* 밤이 '도착'하게 하는 장치 — 몬스터는 죽어야 다시 나므로, 가만히 서 있으면
         해가 져도 낮에 태어난 놈들만 서성인다. 멀리 있는 낮 개체를 이 주기로 하나씩
         조용히 물려 밤 개체로 갈아 끼운다 (밤 110초면 약 90마리). */
      turnover: 1.2,
      turnoverDist: 400,   // 이보다 가까우면 건드리지 않는다 — 눈앞에서 사라지면 안 된다
      turnoverSlack: 8,    // 교대 중 정원이 이만큼까지는 비어 있어도 된다
      /* 마을 안은 모닥불 덕에 밝은 범위가 넓다. 다만 2.3배(202px)로 잡았더니
         화면 전체가 밝아져서 마을에서는 밤이 아예 안 느껴졌다 — 1.7배면
         간판과 시설은 다 읽히면서 가장자리는 어두워 밤인 줄은 안다 */
      villageLamp: 1.7,
    },
    /* 하늘빛 — 하루(0~1) 위의 기준점들. 기준점 사이는 색·짙기·등불을 **부드럽게 이어** 칠한다.
       예전엔 황혼·밤·새벽을 구간마다 따로 칠해서, 구간이 바뀌는 순간(노을 → 밤) 화면이 한꺼번에 어두워졌다.
       이제 해가 기우는 0.45 부터 깊은 밤 0.68 까지 약 70초에 걸쳐
       맑음 → 금빛 → 노을 → 보랏빛 땅거미 → 푸른 밤으로 조금씩 넘어간다. 새벽도 같은 길을 거꾸로 간다.
         tint  덮는 색   alpha  짙기 (0 이면 안 덮는다)
         lamp  내 둘레가 등불처럼 밝게 뚫리는 정도 (0 없음 ~ 1 깊은 밤)
       몬스터가 세지는 '밤'의 판정(duskStart·nightStart)과는 따로다 — 이건 보이는 것만 정한다. */
    sky: [
      { t: 0.00, tint: '#0a1430', alpha: 0.54, lamp: 1 },     // 깊은 밤
      { t: 0.035, tint: '#2a2050', alpha: 0.46, lamp: 0.8 },  // 동트기 전 — 보랏빛이 돈다
      { t: 0.07, tint: '#c86a6a', alpha: 0.24, lamp: 0.25 },  // 여명 — 붉은 빛
      { t: 0.11, tint: '#ffd09a', alpha: 0.08, lamp: 0 },     // 아침 햇살
      { t: 0.15, tint: '#ffd09a', alpha: 0, lamp: 0 },        // 한낮 — 맑다
      { t: 0.45, tint: '#ffc070', alpha: 0, lamp: 0 },
      { t: 0.52, tint: '#ffb050', alpha: 0.10, lamp: 0 },     // 해가 기운다 — 금빛
      { t: 0.57, tint: '#ff7a3c', alpha: 0.22, lamp: 0.1 },   // 노을
      { t: 0.61, tint: '#6a3060', alpha: 0.34, lamp: 0.45 },  // 땅거미 — 보랏빛
      { t: 0.68, tint: '#0a1430', alpha: 0.54, lamp: 1 },     // 밤
      { t: 1.00, tint: '#0a1430', alpha: 0.54, lamp: 1 },
    ],

    /* 모래폭풍 — 사막에만. 앞이 안 보이고 바람이 밀고 조금씩 깎인다.
       마을 안은 안전하므로 "폭풍이 오면 들어간다"가 생긴다. */
    storm: {
      chance: 0.55,        // 쉬는 시간이 끝날 때마다 이 확률로 분다
      minGap: 100, maxGap: 200,
      dur: [34, 52],
      fade: 3,             // 시작·끝에서 짙어지고 옅어지는 시간 (초)
      tint: '#d9b779', alpha: 0.40,
      grains: 90,
      wind: 26,            // 플레이어를 미는 속도 (px/초)
      tick: 1.5, damage: 1,// 바깥에 있으면 이만큼씩 깎인다 (체력 1 아래로는 안 내려간다)
      eliteMult: 1.6,      // 폭풍 속에서는 엘리트가 조금 더 나온다
    },

  },

  village: {
    interactRange: 26,
    // 대장장이 = 작열하는 사막 입장, 연금술사 = 전리품 50개 판매
    smithNeedMap: 'desert',
    alchemistNeedLootSold: 50,
    recallTime: 5,   // 귀환 주문 — 이만큼(초) 맞지 않고 버티면 마을로 돌아간다
    /* 안전구역 — 시작점을 중심으로 한 직사각형 안에는 몬스터가 들어오지 못한다.
       시작점 주위 8타일(128px)은 나무·물이 비워져 있으므로, 모서리도 그 안에 들게
       rx 96 / ry 64 로 잡았다 (모서리까지 약 116px). 울타리가 경계를 보여주고,
       울타리 빈틈(입구)으로 플레이어는 드나들지만 몬스터는 논리로 막는다. */
    safeRX: 96,
    safeRY: 64,
    gapSouth: 26,    // 남쪽 입구 반폭 (px) — 게시판·연금술사 쪽
    gapEast: 20,     // 동쪽 입구 반폭 (px) — 대장간 쪽
    pushSpeed: 90,   // 이미 안에 들어와 있는 몬스터를 바깥으로 미는 속도 (px/초)
    signMargin: 30,  // 간판이 보이는 범위 — 구역 바깥 이만큼까지 (울타리 앞에서도 읽힌다)
    signMinY: 22,    // 간판이 올라갈 수 있는 한계 — 날짜 시계(y 4~12) 아래로 내려 붙인다
  },

  /* ── 연금술 (로드맵 10주차) ─────────────────────────────
     전리품이 '팔 것'과 '대장간 재료'에 이어 **세 번째 쓸 곳**을 갖는다.
     상점 포션(20G)보다 싸게 먹히도록 값을 잡아, 모은 전리품으로 빚어 쓰게 한다. */
  alchemy: {
    interactRange: 26,
    recipes: {
      // 가벼운 전리품 몇 개로 포션 한 병 — 상점(20G)보다 싸다
      potion: { name: '포션 빚기', desc: '포션 1병을 만든다. 상점에서 사는 것(20골드)보다 싸다', color: '#e5484d', gold: 4, loot: { gel: 3 }, gain: 1 },
      // 묵직한 전리품으로 포션 두 병
      potionBig: { name: '포션 2병 빚기', desc: '포션 2병을 한 번에 만든다', color: '#ffd93d', gold: 8, loot: { fang: 3, cap: 3 }, gain: 2 },
      // 걸린 상태이상을 전부 지우고 잠깐 해독 상태가 된다 (그 동안 새로 안 걸린다)
      antidote: { name: '해독제', effect: '상태이상 치료',
        desc: '가방에 들어간다. 마시면 독·화상·빙결·감전이 풀리고, 30초 동안 새로 걸리지 않는다', color: '#7dff8a', gold: 10, loot: { cap: 2, stinger: 1 }, wardTime: 15 },
      // 중독·화상에 걸려도 자연 회복이 멈추지 않는 약 (다음에 걸릴 때부터 적용, 60초)
      tonic: { name: '강장제', effect: '독에 걸려도 회복',
        desc: '가방에 들어간다. 마시면 45초 동안 독·화상 중에도 체력이 찬다. 3초만 쉬어도 차고, 두 배 빠르다', color: '#5ff0ff', gold: 14, loot: { cactusFruit: 2, wormScale: 1 }, tonicTime: 60 },
    },
    /* 해독제·강장제는 빚으면 가방에 들어가는 물건이다 (CONFIG.loot.items 의 antidote / tonic — drink 가 붙은 것).
       인벤토리에서 골라 스페이스(또는 클릭)로 마신다 */
    wardTime: 30,     // 해독제 — 이만큼 새 상태이상에 걸리지 않는다
    tonicTime: 45,    // 강장제 지속
    tonicRegen: 2,    // 강장제 — 자연 회복이 이 배로 빠르고, 기다리는 시간은 이 배로 짧다
  },

  /* ── 창고 (로드맵 10주차) ───────────────────────────────
     가방 밖 보관. 무기·장비·전리품을 맡긴다 (포션 주머니는 못 맡긴다).
     칸 제한은 두지 않았다 — "맡기는 데 조건은 없다"가 이 시설의 성격이다.
     대신 한 번에 한 칸씩 옮긴다 (Space 로 맡기고, 창고 쪽에서 Space 로 찾는다). */
  stash: {
    interactRange: 26,
    maxItems: 200,
  },
};
