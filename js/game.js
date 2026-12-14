'use strict';

/* 게임 루프, 카메라, 몬스터 스폰 관리, 렌더 순서 조립 */

const Game = {
  canvas: null,
  ctx: null,
  player: null,
  enemies: [],
  respawnQueue: [],   // 죽은 몬스터가 다시 나올 때까지 남은 시간
  cam: { x: 0, y: 0 },
  lastTime: 0,
  seed: 0,
  showInventory: false,
  showMap: false,
  confirmNewGame: false,
  forestBanner: 0,   // 맵 이름표(태초의 숲 / 작열하는 사막)가 남는 시간 — 시작·텔레포트·동굴에서 나올 때 뜬다
  gateBanner: 0,     // 보스를 잡아 새 맵으로 가는 비석이 깨어났음을 알리는 표시
  gateText: '',      // 그 표시에 적을 글 — 어디가 열렸는가
  finaleBanner: 0,   // 아홉 보스를 모두 쓰러뜨린 순간의 축하 표시
  bossSlain: {},     // 한 번이라도 잡은 보스 (관문을 여는 열쇠)
  mapStates: {},     // 다른 맵에 있는 동안 접어둔 맵들 (맵·몬스터·드랍) — 텔레포트로 돌아오면 그대로 펼친다
  portalPrompt: false,   // 텔레포트 비석 앞에 서 있는가
  boss: null,        // 살아있는 보스
  bossReadyIn: {},   // 맵마다 동굴마다 다시 도전할 수 있게 되기까지 남은 시간 { forest:[...], desert:[...] }
  cavePrompt: null,  // 앞에 서 있는 동굴 입구 (입장 안내가 뜬다) — 없으면 null
  cavePeek: null,    // 가까이 다가간 동굴 입구 — 입구 위에 안에 사는 보스의 이름판이 뜬다
  arenaCave: 0,      // 지금 들어가 있는 보스 방이 몇 번째 동굴 것인가 (CONFIG.maps.forest.caves 순서)
  exitPrompt: false, // 보스 방에서 나가는 굴 앞에 서 있는가
  inArena: false,    // 지금 보스 방 안인가
  overworld: null,   // 보스 방에 있는 동안 접어둔 겉맵 (맵·몬스터·드랍·플레이어 자리)
  transition: null,  // 화면이 어두워졌다 밝아지는 장면 전환
  failTimer: 0,      // 보스 방에서 쓰러진 뒤 밖으로 쫓겨나기까지
  lairBanner: 0,     // 보스 방에 들어섰음을 알리는 표시
  shopPrompt: false, // 상인 앞에 서 있어서 안내가 떠 있는가
  soundFlash: 0,     // 소리를 켜고 끌 때 뜨는 표시
  title: true,       // 시작 화면 — 아무 키나 누르면 시작 (첫 입력이 있어야 브라우저가 소리를 허락한다)
  heartbeat: 0,      // 체력이 낮을 때 심장 소리 간격

  init() {
    // 세상은 보이지 않는 384x216 캔버스에 원본 해상도로 그리고, 매 프레임 화면 캔버스로 옮겨 찍는다 (present)
    this.screen = document.getElementById('game');
    this.screenCtx = this.screen.getContext('2d');
    this.canvas = makeCanvas(CONFIG.VIEW_W, CONFIG.VIEW_H);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    UI.initLayer(document.getElementById('ui'));   // 글자·창을 그릴 고운 레이어
    this.fitScreen();
    window.addEventListener('resize', () => this.fitScreen());

    buildSprites();
    Input.init(this.screen);
    Sound.init();
    PatchNotes.init();
    Tutorial.init();   // 패치노트가 만든 칸(#patchnotes) 맨 위에 버튼을 붙이므로 그 뒤에

    // 저장된 게임이 있으면 이어서 시작한다
    this.hasSave = Save.has();
    this.startGame(Save.read());
    this.title = true;

    // 탭을 닫기 직전에 마지막 상태를 한 번 더 저장한다
    window.addEventListener('beforeunload', () => Save.write(this));

    this.lastTime = performance.now();
    requestAnimationFrame(this.frame.bind(this));
  },

  /* 화면 크기 — **창이 허락하는 만큼 크게** 채운다 (아래 조작 안내 한 줄만 남기고).
     예전엔 한 도트 = 3 CSS px(1152x648)에서 멈춰서, 큰 모니터에서는 창의 절반 남짓밖에 안 됐다
     (1080p 에서 가로 60%, 1440p 에서 45%). 지금은 1080p 100% 화면에서 4배(1536x864)가 된다.
     F11 로 전체 화면을 켜면 모니터를 거의 꽉 채운다. 아주 큰 화면에서 캔버스가 터무니없이 커지지 않게 8배에서만 멈춘다.

     잠깐 '기기 픽셀 기준 정수 배율만' 썼더니, 윈도 125%·150% 화면에서는 3.75배 대신 3배로 떨어져
     화면이 20% 작아졌다. 그래서 크기는 예전대로 두고 **그리는 방법**을 바꾼다 (sharp bilinear):
       1. 원본(384x216)을 그 크기보다 큰 가장 작은 정수배로 먼저 키운다 — 도트가 정확한 정사각형 (present)
       2. 남은 비정수 몫(예: 4배 → 3.75배)만 브라우저가 부드럽게 줄인다
     그대로 비정수로 늘리면 줄마다 3칸·4칸이 섞여 들쭉날쭉하지만, 이렇게 하면 도트 크기는 고르고
     도트 경계에만 한 픽셀 정도가 섞인다. 배율이 정수에 가까우면(5% 이내) 정수로 맞춰 완전히 또렷하게 그린다. */
  fitScreen() {
    const dpr = window.devicePixelRatio || 1;
    // 아래 조작 안내가 실제로 차지하는 높이만큼만 비운다 (안내와 화면 사이 간격 10px 포함)
    const below = ['controls', 'savenote'].reduce((s, id) => { const e = document.getElementById(id); return s + (e ? e.offsetHeight + 10 : 0); }, 0);
    const css = Math.min(8, (window.innerWidth - 16) / CONFIG.VIEW_W, (window.innerHeight - below - 12) / CONFIG.VIEW_H);
    let k = Math.max(1, css * dpr);                    // 한 도트가 기기 픽셀 몇 개인가
    if (Math.floor(k) / k >= 0.95) k = Math.floor(k);
    // 384x216 = 24 x (16x9) — 24분의 1 단위로 끊으면 가로·세로가 둘 다 정수 픽셀이 된다
    const n = Math.max(24, Math.floor(k * 24 + 1e-6));
    const key = n + '@' + dpr;
    if (key === this.screenKey) return;
    this.screenKey = key;
    k = n / 24;
    this.screenPre = Math.ceil(k - 1e-6);              // 1단계 — 정수배
    this.screen.width = CONFIG.VIEW_W * this.screenPre;
    this.screen.height = CONFIG.VIEW_H * this.screenPre;
    // 2단계 — 남은 몫은 CSS 가 줄인다. 정수배면 줄일 것이 없으니 도트 그대로(pixelated)
    this.screen.style.imageRendering = this.screenPre === k ? '' : 'auto';
    const cssW = (CONFIG.VIEW_W * k / dpr) + 'px', cssH = (CONFIG.VIEW_H * k / dpr) + 'px';
    for (const c of [this.screen, UI.layer]) { c.style.width = cssW; c.style.height = cssH; }
    UI.resizeLayer(k);
  },

  // 원본 그림을 화면 캔버스에 정수배로 옮겨 찍는다 (fitScreen 의 1단계)
  present() {
    const c = this.screenCtx, p = this.screenPre || 1;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, this.screen.width, this.screen.height);
    c.drawImage(this.canvas, 0, 0, CONFIG.VIEW_W * p, CONFIG.VIEW_H * p);
  },

  // saved 가 있으면 그 시드로 같은 맵을 되살리고 진행 상황을 얹는다
  startGame(saved) {
    this.seed = (saved && saved.seed) || Math.floor(Math.random() * 100000);
    this.mapStates = {};
    Landmarks.deserialize(saved && saved.landmarks);   // 이미 연 상자는 열린 채로 다시 선다
    Fog.deserialize(saved && saved.fog);                // 밝혀둔 지도도 그대로
    this.bossSlain = Object.assign({}, (saved && saved.bossSlain) || {});
    if (typeof Village !== 'undefined') Village.reset();
    // 불러오기면 거점 데이터를 먼저 얹어 마을 배치에 반영한다 (연금술사 이사 여부)
    if (typeof Village !== 'undefined' && saved && saved.village) {
      Village.lootSold = Math.max(0, saved.village.lootSold | 0);
      Village.announced = Object.assign({}, saved.village.announced || {});
    }
    // 대장장이 이사 여부 (사막에 들어갔는가) — 이 값이 없던 옛 저장은 지금 맵·잡은 보스로 짐작한다
    if (typeof Village !== 'undefined' && saved) {
      const v = saved.village;
      Village.desertSeen = (v && typeof v.desertSeen === 'boolean') ? v.desertSeen : Village.guessDesertSeen(saved);
    }
    World.init(this.seed, (saved && CONFIG.maps[saved.map]) ? saved.map : 'forest');
    Minimap.build();
    FX.reset();
    Items.reset();
    Projectiles.reset();
    PlayerShots.reset();
    Ambient.reset();
    Shop.reset();
    Quests.reset();
    Forge.reset();
    Portal.reset();
    if (typeof Events !== 'undefined') Events.deserialize(saved && saved.events);   // 며칠째 몇 시인가
    this.showInventory = false;
    this.showMap = false;
    this.confirmNewGame = false;
    Save.timer = Save.interval;

    // 시작 지점은 숲 한가운데 — 사방 어디로 가든 점점 위험해진다
    this.player = new Player(World.startX, World.startY);
    if (saved) Save.apply(saved, this.player);
    Quests.deserialize(saved && saved.quests, this.player);   // 저장된 의뢰를 되살리고 빈자리를 채운다
    if (typeof Village !== 'undefined') Village.deserialize(saved && saved.village, this.player);
    this.forestBanner = 2.8;   // 맵 이름을 한 번 띄운다
    this.boss = null;
    // 동굴은 맵마다 셋 — 다시 열리기까지의 시간도 맵마다 따로 센다
    this.bossReadyIn = {};
    for (const id in CONFIG.maps) this.bossReadyIn[id] = CONFIG.maps[id].caves.map(() => 0);
    this.cavePrompt = null;
    this.cavePeek = null;
    this.exitPrompt = false;
    this.inArena = false;
    this.overworld = null;
    this.transition = null;
    this.lairBanner = 0;
    this.shopPrompt = false;

    this.enemies = [];
    this.respawnQueue = [];
    for (let i = 0; i < CONFIG.spawn.maxAlive; i++) this.spawnEnemy();

    this.updateCamera(true);
  },

  // 종류 이름 -> 클래스. 몬스터를 추가할 때 여기에 한 줄만 넣으면 된다
  ENEMY_TYPES: {
    slime: (x, y, lv) => new Slime(x, y, lv),
    mushroom: (x, y, lv) => new Mushroom(x, y, lv),
    wolf: (x, y, lv) => new Wolf(x, y, lv),
    // 사막
    scorpion: (x, y, lv) => new Scorpion(x, y, lv),
    cactus: (x, y, lv) => new Cactus(x, y, lv),
    sandworm: (x, y, lv) => new Sandworm(x, y, lv),
    // 설원
    wisp: (x, y, lv) => new Wisp(x, y, lv),
    yeti: (x, y, lv) => new Yeti(x, y, lv),
    golem: (x, y, lv) => new Golem(x, y, lv),
  },

  /* 보스 종류 -> 클래스 (CONFIG.bosses[*].type).
     보스는 그 땅 몬스터 하나씩을 키운 것이라 종류마다 딱 하나다 — 숲 셋, 사막 셋, 설원 셋 */
  BOSS_TYPES: {
    slime: (x, y) => new GiantSlime(x, y),
    wolf: (x, y) => new AlphaWolf(x, y),
    mushroom: (x, y) => new ElderShroom(x, y),
    // 사막
    scorpion: (x, y) => new QueenScorpion(x, y),
    cactus: (x, y) => new ThornTyrant(x, y),
    sandworm: (x, y) => new SandLord(x, y),
    // 설원
    wisp: (x, y) => new WraithKing(x, y),
    yeti: (x, y) => new YetiChief(x, y),
    golem: (x, y) => new IceColossus(x, y),
  },

  /* 몇 번째 동굴의 보스 설정인가 — **지금 맵의** caves 순서다.
     (보스 방 안에서도 World.spec 은 들어온 겉맵 것이라 그대로 쓸 수 있다) */
  bossSpec(caveIndex) {
    const caves = (World.spec && World.spec.caves) || [];
    const cave = caves[caveIndex];
    return cave ? CONFIG.bosses[cave.boss] : null;
  },

  // 이 동굴 보스의 설정 id (CONFIG.bosses 의 열쇠) — 처치 기록과 관문이 이걸 쓴다
  bossKey(caveIndex) {
    const caves = (World.spec && World.spec.caves) || [];
    return caves[caveIndex] ? caves[caveIndex].boss : null;
  },

  // 이 맵 이 동굴이 다시 열리기까지 (초)
  readyIn(caveIndex) {
    const list = this.bossReadyIn[World.mapId];
    return (list && list[caveIndex]) || 0;
  },

  /* ── 몬스터를 맵 아무 데나, 플레이어와 충분히 떨어진 빈 자리에 놓는다.
     종류와 레벨은 "그 자리가 시작점에서 얼마나 먼가"(위험도)가 정한다 — 가까운 곳은 약한 슬라임,
     중간은 늑대, 가장자리는 고레벨 버섯이 많다. */
  spawnEnemy() {
    const cs = CONFIG.spawn;

    for (let attempt = 0; attempt < 60; attempt++) {
      const x = Util.rand(30, World.w - 30);
      const y = Util.rand(60, World.h - 30);
      if (!World.isFreeSpot(x, y, 9)) continue;
      if (Util.dist(x, y, this.player.x, this.player.y) < cs.minDistFromPlayer) continue;
      // 거점 안전구역 안에는 스폰하지 않는다 — 마을은 쉬는 곳이다
      if (typeof Village !== 'undefined' && Village.isSafe && Village.isSafe(x, y)) continue;

      // 레벨은 그 자리의 기준 레벨에서 조금 흔들린다 (숲 1 -> 23, 사막 24 -> 40)
      const spread = World.spec.levelSpread, range = World.spec.levelRange;
      const level = Util.clamp(World.levelAt(x, y) + Util.randInt(-spread, spread), range[0], range[1]);
      const weights = World.typeWeightsAt(x, y);
      const names = Object.keys(weights);
      const type = names[Util.weightedIndex(names.map(n => weights[n]))];
      const make = this.ENEMY_TYPES[type] || this.ENEMY_TYPES.slime;

      const e = make(x, y, level);
      // 밤에 태어났으면 더 세다 — 날이 밝아도 그대로다 (Events)
      if (typeof Events !== 'undefined') Events.applySpawn(e);
      // 몇 마리는 엘리트로 — 접두사가 붙고 덩치와 보상이 커진다 (나머지는 Elite 가 다 한다)
      const prefix = Elite.roll(level, (typeof Events !== 'undefined') ? Events.eliteChanceMult() : 1);
      if (prefix) Elite.make(e, prefix);
      this.enemies.push(e);
      // 등장 연출 — 그 종류의 색으로 터진다 (엘리트는 접두사 색으로 한 번 더)
      const pal = e.palette;
      FX.burst(x, y, 8, [pal.M, pal.n], { speed: 30, life: 0.35, gravity: 40 });
      if (prefix) {
        FX.burst(x, y - 2, 16, [CONFIG.elite.prefixes[prefix].color, '#ffffff'], { speed: 60, life: 0.5, gravity: -10 });
      }
      return e;
    }
    return null;
  },

  /* ── 동굴 드나들기 ─────────────────────────────────────
     지역마다 하나씩 있는 동굴 입구에 서서 F 를 누르면 그 지역 보스의 방으로 들어간다.
     들어가고 나오는 F 는 무기 줍기와 같은 키이므로, 발밑에 무기가 있으면 그쪽이 먼저다.
     (그래서 이 검사는 Items.update 보다 먼저 돌려 F 입력을 가로챈다) */
  updateGates(dt) {
    for (const id in this.bossReadyIn) {
      const list = this.bossReadyIn[id];
      for (let i = 0; i < list.length; i++) list[i] = Math.max(0, list[i] - dt);
    }
    this.cavePrompt = null;
    this.cavePeek = null;
    this.exitPrompt = false;
    this.shopPrompt = false;
    this.portalPrompt = false;
    this.boardPrompt = false;
    this.forgePrompt = false;
    this.alchemistPrompt = false;
    this.stashPrompt = false;
    this.chestPrompt = null;
    if (this.inArena) this.updateArenaGate(dt);
    else {
      this.updateCaveGate();
      this.updateShopGate();
      this.updateBoardGate();
      this.updateForgeGate();
      this.updateAlchemistGate();
      this.updateStashGate();
      this.updateChestGate();
      this.updatePortalGate();
    }
  },

  // 대장장이 앞에서 F — 무기에 속성을 박는다
  updateForgeGate() {
    const n = World.smith;
    if (!n || this.player.dead || this.cavePrompt || this.shopPrompt || this.boardPrompt || Items.nearWeapon) return;
    if (Util.dist(this.player.x, this.player.y, n.x, n.y) > CONFIG.forge.interactRange) return;

    this.forgePrompt = true;
    if (!Items.pickupRequested) return;
    Items.pickupRequested = false;
    Forge.openForge();
  },

  // 연금술사 앞에서 F — 포션·해독제를 빚는다 (이사 와야 있다)
  updateAlchemistGate() {
    const n = World.alchemist;
    if (!n || this.player.dead || this.cavePrompt || this.shopPrompt || this.boardPrompt || this.forgePrompt || Items.nearWeapon) return;
    if (Util.dist(this.player.x, this.player.y, n.x, n.y) > CONFIG.alchemy.interactRange) return;

    this.alchemistPrompt = true;
    if (!Items.pickupRequested) return;
    Items.pickupRequested = false;
    Village.openAlchemy();
  },

  // 창고 앞에서 F — 가방 밖 보관
  updateStashGate() {
    const c = World.stashChest;
    if (!c || this.player.dead || this.cavePrompt || this.shopPrompt || this.boardPrompt || this.forgePrompt || this.alchemistPrompt || Items.nearWeapon) return;
    if (Util.dist(this.player.x, this.player.y, c.x, c.y) > CONFIG.stash.interactRange) return;

    this.stashPrompt = true;
    if (!Items.pickupRequested) return;
    Items.pickupRequested = false;
    Village.openStash();
  },

  // 보물 상자 앞에서 F — 아직 안 연 상자만 받는다
  updateChestGate() {
    if (this.player.dead || this.cavePrompt || this.shopPrompt || this.boardPrompt || Items.nearWeapon) return;
    if (!World.chests) return;
    for (const c of World.chests) {
      if (Landmarks.isOpened(c.mapId, c.index)) continue;
      if (Util.dist(this.player.x, this.player.y, c.x, c.y) > CONFIG.landmarks.interactRange) continue;
      this.chestPrompt = c;
      if (!Items.pickupRequested) return;
      Items.pickupRequested = false;
      Landmarks.open(c, this.player);
      this.chestPrompt = null;
      return;
    }
  },

  // 게시판 앞에서 F — 상인·동굴 다음 차례다
  updateBoardGate() {
    const b = World.board;
    if (!b || this.player.dead || this.cavePrompt || this.shopPrompt || Items.nearWeapon) return;
    if (Util.dist(this.player.x, this.player.y, b.x, b.y) > CONFIG.quests.interactRange) return;

    this.boardPrompt = true;
    if (!Items.pickupRequested) return;
    Items.pickupRequested = false;
    Quests.openBoard();
  },

  /* 비석이 깨어났는가 — 숲 보스 셋 중 하나라도 잡았으면.
     보스를 '있어도 그만'이 아니라 다음 무대를 여는 열쇠로 만드는 장치다. */
  portalUnlocked() {
    return Portal.entries().some(e => !e.here && e.ok);
  },

  // 텔레포트 비석 앞에서 F — 다른 맵의 비석 앞으로 옮겨간다
  updatePortalGate() {
    const p = World.portal;
    if (!p || this.player.dead || this.cavePrompt || this.shopPrompt || Items.nearWeapon) return;
    if (Util.dist(this.player.x, this.player.y, p.x, p.y + 4) > CONFIG.portal.interactRange) return;

    this.portalPrompt = true;
    if (!Items.pickupRequested) return;
    Items.pickupRequested = false;
    // 무대가 셋이 되면서 "반대편"이 성립하지 않는다 — 어디로 갈지 고르는 창을 연다
    if (Portal.entries().every(e => e.here || !e.ok)) {
      FX.number(p.x, p.y - 30, '봉인됨', '#ff6b6b');
      Sound.play('error');
      return;
    }
    Portal.openPortal();
  },

  /* ── 맵 옮겨가기 ───────────────────────────────────────
     지금 맵(지형·몬스터·바닥 드랍)은 통째로 접어두고, 목적지 맵은 접어둔 게 있으면 펼치고 없으면 새로 만든다.
     같은 시드에서 만들므로 처음 가도 저장을 다시 켜도 같은 사막이 나온다. 도착 자리는 그 맵의 비석 앞. */
  travel(mapId) {
    const from = World.mapId;
    this.mapStates[from] = {
      world: World.snapshot(),
      enemies: this.enemies,
      respawnQueue: this.respawnQueue,
      drops: Items.drops.slice(),
    };
    Projectiles.reset();
    PlayerShots.reset();
    FX.reset();
    Items.reset();

    // 작열하는 사막에 처음 들어서면 대장장이가 이사 온다 — 맵을 세우기 전에 적어야 사막 마을에도 선다
    if (typeof Village !== 'undefined' && Village.markMapEntered) Village.markMapEntered(mapId);

    const saved = this.mapStates[mapId];
    if (saved) {
      World.restore(saved.world);
      this.enemies = saved.enemies;
      this.respawnQueue = saved.respawnQueue;
      for (const d of saved.drops) Items.drops.push(d);
      delete this.mapStates[mapId];
    } else {
      World.init(this.seed, mapId);
      this.enemies = [];
      this.respawnQueue = [];
    }
    if (typeof Village !== 'undefined' && Village.syncZone) Village.syncZone();
    Minimap.build();
    Ambient.reset();

    const p = this.player;
    const portal = World.portal;
    p.x = portal.x; p.y = portal.y + 22;
    p.spawnX = p.x; p.spawnY = p.y;
    p.kx = p.ky = 0; p.invuln = 0.9; p.attackTimer = 0; p.activeSkill = null;
    if (!saved) for (let i = 0; i < CONFIG.spawn.maxAlive; i++) this.spawnEnemy();

    // 의뢰도 이 맵 것으로 — 여기서 못 하는 것(숲의 슬라임 처치 등)은 바꾼다. 다 한 것은 남는다
    if (Quests.onMapChange(p, mapId) > 0) FX.number(p.x, p.y - 34, '의뢰가 이 땅의 것으로 바뀌었다', '#e8dcc0');

    this.forestBanner = 2.8;
    this.updateCamera(true);
    FX.burst(p.x, p.y, 30, ['#5ff0ff', '#ffffff', '#2a8fa0'], { speed: 80, life: 0.7, gravity: -20 });
    Sound.play('caveOut');
    /* 사막에 처음 들어선 순간 대장장이가 온다는 걸 바로 알린다.
       접어뒀던 숲으로 돌아올 때도 여기서 빈 모루 옆에 대장장이를 세운다 */
    if (typeof Village !== 'undefined') Village.checkMoveIns(false);
  },

  // 상인 앞에서 F — 무기 줍기와 동굴 입장이 먼저이고, 둘 다 아니면 상점이다
  updateShopGate() {
    const npc = World.merchant;
    if (!npc || this.player.dead || this.cavePrompt) return;   // 동굴 안내가 떠 있으면 그쪽이 먼저
    if (Util.dist(this.player.x, this.player.y, npc.x, npc.y) > CONFIG.shop.interactRange) return;
    if (Items.nearWeapon) return;

    this.shopPrompt = true;
    if (!Items.pickupRequested) return;
    Items.pickupRequested = false;
    Shop.openShop();
  },

  updateCaveGate() {
    if (this.player.dead) return;
    for (let index = 0; index < World.caves.length; index++) {
      const cave = World.caves[index];
      if (!cave) continue;
      const d = Util.dist(this.player.x, this.player.y, cave.x, cave.y);
      if (d > CONFIG.arena.peekRange) continue;
      this.cavePeek = cave;   // 이름판은 입구에 닿기 전부터 보인다 — 누가 사는지 보고 들어갈지 정한다
      if (d > CONFIG.arena.enterRange || Items.nearWeapon) return;   // 무기 교체가 먼저다

      this.cavePrompt = cave;
      if (this.readyIn(index) > 0) return;   // 잡은 지 얼마 안 됐으면 아직 비어 있다
      if (!Items.pickupRequested) return;

      Items.pickupRequested = false;      // 이 F 입력은 입장에 쓴다
      this.beginTransition(() => this.enterArena(index));
      return;
    }
  },

  updateArenaGate(dt) {
    // 쓰러지면 잠깐 뒤 굴 밖으로 쫓겨난다. 벌칙은 없고 바로 다시 들어갈 수 있다
    if (this.player.dead) {
      this.failTimer = Math.max(0, this.failTimer - dt);
      if (this.failTimer <= 0) this.beginTransition(() => this.exitArena());
      return;
    }
    this.failTimer = 1.2;

    const exit = World.arenaExit;
    if (!exit) return;
    if (Util.dist(this.player.x, this.player.y, exit.x, exit.y) > CONFIG.arena.enterRange) return;
    if (Items.nearWeapon) return;

    this.exitPrompt = true;
    if (!Items.pickupRequested) return;
    Items.pickupRequested = false;
    this.beginTransition(() => this.exitArena());
  },

  /* 장면 전환 — 화면이 까맣게 덮였다가 다시 걷힌다.
     한가운데(완전히 까매진 순간)에 맵을 갈아끼우므로 바뀌는 장면이 보이지 않는다.
     전환 중에는 시간이 멈춰서 맞거나 때릴 수 없다. */
  beginTransition(action) {
    if (this.transition) return;
    this.transition = { t: 0, dur: 0.85, action: action, fired: false };
  },

  updateTransition(dt) {
    const tr = this.transition;
    tr.t += dt;
    if (!tr.fired && tr.t >= tr.dur / 2) {
      tr.fired = true;
      tr.action();
    }
    if (tr.t >= tr.dur) this.transition = null;
  },

  // 0(밝음) -> 1(완전히 검음) -> 0
  fadeAlpha() {
    const tr = this.transition;
    if (!tr) return 0;
    return 1 - Math.abs(1 - (tr.t / tr.dur) * 2);
  },

  /* 동굴 안으로 — 겉맵은 통째로 접어두고 보스 방을 펼친다.
     겉맵을 버리지 않으므로 나왔을 때 몬스터도 바닥에 떨어진 물건도 그대로 있다. */
  enterArena(caveIndex) {
    const cave = World.caves[caveIndex];
    this.arenaCave = caveIndex;
    this.overworld = {
      world: World.snapshot(),
      enemies: this.enemies,
      respawnQueue: this.respawnQueue,
      drops: Items.drops.slice(),
      x: cave.x, y: cave.y + 24,        // 나왔을 때 설 자리 — 입구 안내(남은 시간)가 보이는 거리
      spawnX: this.player.spawnX, spawnY: this.player.spawnY,
    };

    World.initArena(this.seed + 7777 + caveIndex * 131, caveIndex);
    Items.reset();
    Projectiles.reset();
    PlayerShots.reset();
    FX.reset();
    this.enemies = [];
    this.respawnQueue = [];

    const p = this.player;
    p.x = World.startX; p.y = World.startY;
    p.spawnX = World.startX; p.spawnY = World.startY;
    p.kx = p.ky = 0;
    p.invuln = 0.9;
    p.attackTimer = 0;
    p.activeSkill = null;

    const spec = this.bossSpec(caveIndex);
    const b = this.BOSS_TYPES[spec.type](World.bossX, World.bossY);
    this.enemies.push(b);
    this.boss = b;
    this.inArena = true;
    this.failTimer = 1.2;
    this.forestBanner = 0;
    this.lairBanner = 2.4;
    this.updateCamera(true);
    FX.addShake(6);
    Sound.play('caveIn');
    const pal = b.palette;
    FX.burst(b.x, b.y + 8, 40, [pal.M, pal.n, '#12100e'], { speed: 110, life: 0.8 });
  },

  // 동굴 밖으로 — 접어뒀던 겉맵을 그대로 펼치고 동굴 입구 앞에 세운다
  exitArena() {
    const o = this.overworld;
    if (!o) return;
    // 미처 줍지 못한 무기는 동굴 밖까지 들고 나온다 (보상을 문턱에서 잃지 않도록)
    const carried = Items.drops.filter(d => d.kind === 'weapon');

    World.restore(o.world);
    if (typeof Village !== 'undefined' && Village.syncZone) Village.syncZone();
    this.enemies = o.enemies;
    this.respawnQueue = o.respawnQueue;
    Projectiles.reset();
    PlayerShots.reset();
    FX.reset();
    Items.reset();
    for (const d of o.drops) Items.drops.push(d);

    const p = this.player;
    p.spawnX = o.spawnX; p.spawnY = o.spawnY;
    // 동굴 입구 앞 — 막혀 있으면 주변으로 조금씩 밀어가며 설 자리를 찾는다
    let px = o.x, py = o.y;
    for (let i = 0; i < 24 && World.blocked({ x: px - 5, y: py + 1, w: 10, h: 6 }); i++) {
      const a = i * 1.1;
      px = o.x + Math.cos(a) * (8 + i * 2);
      py = o.y + Math.sin(a) * (8 + i * 2);
    }
    if (p.dead) p.reviveAt(px, py);
    else { p.x = px; p.y = py; p.kx = p.ky = 0; p.invuln = 0.9; }

    for (const d of carried) {
      Items.spawnWeapon(px, py, d.weapon, d.level, { legend: d.legend, element: d.element, pickupDelay: 0.4 });
    }

    this.boss = null;
    this.inArena = false;
    this.overworld = null;
    this.lairBanner = 0;
    this.forestBanner = 2.4;   // 숲으로 돌아왔다
    this.updateCamera(true);
    Sound.play('caveOut');
  },

  updateEnemies(dt) {
    for (const e of this.enemies) e.update(dt, this.player);

    // 죽은 몬스터는 목록에서 빼고 재등장 타이머에 넣는다
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!this.enemies[i].dead) continue;
      const e = this.enemies[i];
      Items.dropFor(e);
      // 조용히 물러난 것(습격 종료·밤의 교대)은 잡은 게 아니므로 의뢰에도 안 센다
      if (!e.noDrop) Quests.onKill(e);
      this.enemies.splice(i, 1);
      if (e.isBoss) {
        // 보스는 일반 몬스터 정원과 무관하다. 한참 뒤에 다시 도전할 수 있다
        this.boss = null;
        const list = this.bossReadyIn[World.mapId];
        if (list) list[this.arenaCave] = CONFIG.arena.respawnDelay;
        /* 처음 잡은 보스라면 — 이게 다음 무대를 여는 열쇠다.
           **보스 설정의 id** 로 적는다 (종류 이름이 아니라) — 모래의 군주는 종류가 'sandworm' 이라
           종류로 적으면 평범한 모래벌레와 구별되지 않고 관문 열쇠가 안 맞는다.
           앞선 보스 셋은 id 와 종류가 같아서 옛 저장도 그대로 열린다. */
        const type = this.bossKey(this.arenaCave);
        if (type && !this.bossSlain[type]) {
          /* 비석 표시는 **이 처치로 새로 열린 맵이 있을 때만** 띄운다.
             예전엔 "갈 수 있는 곳이 하나라도 있으면"이었는데, 사막·설원에서는 숲이 늘 열려 있어서
             아무것도 안 열린 보스를 잡아도 "비석이 깨어났다"가 떴다 */
          const locked = Object.keys(CONFIG.maps).filter(id => !Portal.unlocked(id));
          this.bossSlain[type] = true;
          const opened = locked.filter(id => Portal.unlocked(id));
          if (opened.length) {
            this.gateText = '비석이 깨어났다 · ' + opened.map(id => CONFIG.maps[id].name).join(', ');
            this.gateBanner = 3.6;
          }
          // 아홉 보스를 모두 쓰러뜨렸다 — 이 게임의 끝이다. 무지개 꽃가루와 함께 한 번 축하한다
          if (Object.keys(CONFIG.bosses).every(k => this.bossSlain[k])) {
            this.finaleBanner = 6;
            const p = this.player;
            FX.burst(p.x, p.y - 12, 70, CONFIG.weapons.rainbow, { speed: 130, life: 1.4, gravity: 50 });
            FX.flash('#ffd93d', 0.3, 0.5);
            Sound.play('levelup');
          }
          // 이사 조건을 다시 본다 (대장장이는 이제 사막 입장이 조건이라 여기서 오지는 않는다)
          if (typeof Village !== 'undefined') Village.checkMoveIns(false);
        }
      } else if (!this.inArena) {
        this.respawnQueue.push(Util.rand(CONFIG.spawn.respawnMin, CONFIG.spawn.respawnMax));
      }
    }
    // 보스 방에서는 겉맵 몬스터가 새로 나오지 않는다 (분열한 새끼도 다시 채우지 않는다)
    if (this.inArena) return;
    for (let i = this.respawnQueue.length - 1; i >= 0; i--) {
      this.respawnQueue[i] -= dt;
      if (this.respawnQueue[i] <= 0) {
        this.respawnQueue.splice(i, 1);
        this.spawnEnemy();
      }
    }
  },

  paused() {
    if (typeof Village !== 'undefined' && (Village.stashOpen || Village.alchemyOpen)) return true;
    return this.showInventory || this.showMap || this.confirmNewGame || Shop.open || Quests.open || Forge.open || Portal.open || PatchNotes.open
      || (typeof Tutorial !== 'undefined' && Tutorial.open);
  },

  // 이름표 시간과 배경음 — 시작점에서 멀어질수록 곡이 무거워진다 (맵마다 spec.bgm 에 곡과 경계가 있다)
  updateBanners(dt) {
    this.lairBanner = Math.max(0, this.lairBanner - dt);
    this.forestBanner = Math.max(0, this.forestBanner - dt);
    this.gateBanner = Math.max(0, this.gateBanner - dt);
    this.finaleBanner = Math.max(0, this.finaleBanner - dt);
    if (this.inArena) { Sound.setTrack('boss'); return; }
    const t = World.dangerAt(this.player.x, this.player.y), bgm = World.spec.bgm;
    Sound.setTrack(t < bgm.edges[0] ? bgm.tracks[0] : (t < bgm.edges[1] ? bgm.tracks[1] : bgm.tracks[2]));
  },

  // 체력이 낮으면 심장이 뛴다 (화면 가장자리는 UI 가 붉게 칠한다)
  updateHeartbeat(dt) {
    const p = this.player;
    if (p.dead || p.hp > p.maxHp * CONFIG.fx.lowHpRatio) { this.heartbeat = 0; return; }
    this.heartbeat -= dt;
    if (this.heartbeat <= 0) { this.heartbeat = 1.0; Sound.play('heartbeat'); }
  },

  // 인벤토리 / 지도 / 새 게임 확인 — 시간이 멈춰 있어도 입력은 받아야 한다
  handleMenuInput() {
    if (this.transition) return;   // 장면이 넘어가는 동안에는 아무것도 열리지 않는다
    if (this.confirmNewGame) {
      // 확인 창이 떠 있는 동안에는 Y / N 만 받는다
      if (Input.pressed.KeyY) {
        Save.clear();
        this.startGame(null);
      } else if (Input.pressed.KeyN || Input.pressed.Escape) {
        this.confirmNewGame = false;
      }
      return;
    }
    // 상점이나 인벤토리가 열려 있으면 그쪽이 키를 다 가져간다
    if (Shop.open) { Shop.handleInput(this.player); return; }
    if (Quests.open) { Quests.handleInput(this.player); return; }
    if (Forge.open) { Forge.handleInput(this.player); return; }
    if (Portal.open) { Portal.handleInput(this.player); return; }
    if (typeof Village !== 'undefined') {
      if (Village.stashOpen) { Village.handleStashInput(this.player); return; }
      if (Village.alchemyOpen) { Village.handleAlchemyInput(this.player); return; }
    }
    if (this.showInventory) { Inventory.handleInput(this.player); return; }
    if (Input.pressed.KeyV) { Sound.toggle(); Sound.play('toggle'); this.soundFlash = 1.4; }
    // 가방을 열면 지도는 닫는다 — 지도 위에 가방이 겹쳐 열리면 M 도 먹히지 않아 지도가 뒤에 남았다
    if (Input.inventoryPressed()) { this.showInventory = true; this.showMap = false; Inventory.message = ''; }
    // 보스 방에서는 겉맵 지도를 펼칠 수 없다 (여기는 그 지도에 없는 곳이다)
    if (Input.mapPressed() && !this.inArena) this.showMap = !this.showMap;
    if (Input.newGamePressed()) this.confirmNewGame = true;
  },

  updateCamera(snap) {
    const targetX = this.player.x - CONFIG.VIEW_W / 2;
    const targetY = this.player.y - CONFIG.VIEW_H / 2;
    const maxX = Math.max(0, World.w - CONFIG.VIEW_W);
    const maxY = Math.max(0, World.h - CONFIG.VIEW_H);
    if (snap) {
      this.cam.x = Util.clamp(targetX, 0, maxX);
      this.cam.y = Util.clamp(targetY, 0, maxY);
    } else {
      this.cam.x = Util.clamp(Util.lerp(this.cam.x, targetX, 0.18), 0, maxX);
      this.cam.y = Util.clamp(Util.lerp(this.cam.y, targetY, 0.18), 0, maxY);
    }
  },

  frame(now) {
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    // 탭을 다시 켰을 때 한 번에 확 튀지 않도록 — 그리고 0 아래로도 내려가지 않게
    // (첫 프레임의 시각이 init 때 잰 시각보다 앞설 수 있다. 음수면 흔들림·히트스톱이 줄지 않고 커진다)
    dt = Math.max(0, Math.min(dt, 0.05));
    this.frameDt = dt;         // 그리기 쪽 연출(나무 옅어지기)도 시간에 맞춰 움직이도록

    // 개발 중 에러 하나로 게임이 통째로 멈추지 않도록 감싼다 (에러는 콘솔에 남는다)
    try {
      // 시작 화면 — 아무 키나 누르면 시작한다. 그 전까지는 세상이 멈춰 있다
      if (this.title) {
        if (Object.keys(Input.pressed).length) { this.title = false; }
        Input.endFrame();
        // 시작 화면 뒤의 세상은 멈춰 있지만 풀은 흔들리고 꽃가루·잎은 날린다 — 살아 있는 숲 위에 제목을 띄운다
        World.update(dt);
        Ambient.update(dt, this.cam);
        this.render();
        requestAnimationFrame(this.frame.bind(this));
        return;
      }
      // 입력은 시간이 멈춘 프레임에도 사라지면 안 되므로 가장 먼저 받아둔다
      this.handleMenuInput();
      this.player.bufferInput();
      if (Input.pickupPressed()) Items.pickupRequested = true;
      // 귀환 주문 — B 를 누르고 5초 동안 맞지 않으면 돌아간다
      if (Input.pressed.KeyB && typeof Village !== 'undefined') Village.pressRecall(this.player);

      Save.tick(dt, this);
      this.soundFlash = Math.max(0, this.soundFlash - dt);

      // 동굴을 드나드는 장면 전환 중에도 시간이 멈춘다 (전환 도중에 맞으면 억울하다)
      if (this.transition) {
        this.updateTransition(dt);
        FX.update(dt);
      } else if (!this.paused()) {
        // 인벤토리·지도를 펼쳐둔 동안에는 시간이 완전히 멈춘다 (읽는 사이에 맞지 않도록)
        if (FX.hitStop > 0) {
          FX.hitStop -= dt;   // 타격 순간에 아주 짧게 멈춘다 — 때리는 맛이 살아난다
        } else {
          this.player.update(dt, this.enemies);
          this.updateEnemies(dt);
          if (typeof Village !== 'undefined' && Village.update) Village.update(dt);
          Projectiles.update(dt, this.player);
          // F 입력을 먼저 가져갈 수 있도록 아이템 처리보다 앞에 둔다
          this.updateGates(dt);
          Items.update(dt, this.player);
          this.updateCamera(false);
          World.update(dt);
          Ambient.update(dt, this.cam);
          this.updateBanners(dt);
          if (typeof Events !== 'undefined') Events.update(dt);   // 하루·모래폭풍·습격
          this.updateHeartbeat(dt);
          Quests.update(dt, this.player);
          Landmarks.update(dt, this.player);
          Fog.update(dt, this.player);
          if (typeof Village !== 'undefined') Village.updateRecall(dt, this.player);
        }
        FX.update(dt);
      }
      Input.endFrame();
      this.render();
    } catch (err) {
      console.error('[frame]', err);
    }
    requestAnimationFrame(this.frame.bind(this));
  },

  /* 나무 뒤에 서면 나무가 반투명해진다 — 플레이어나 몬스터가 잎사귀에 가려 안 보이는 일을 막는다.
     "뒤"란 나무보다 위쪽(y가 작아 먼저 그려지는) 자리에서 몸통 상자가 나무 그림과 겹치는 것.
     사람 눈에 머리까지 보여야 하므로 몸통 상자를 위로 조금 늘려 본다.
     알파는 단번에 튀지 않고 부드럽게 오간다 (나무 하나마다 fade 값을 기억). */
  fadeTrees(drawables, dt) {
    const cfg = CONFIG.world.treeFade;
    const bodies = [];
    // 플레이어 + 살아 있는 몬스터. 상인처럼 몸통 상자가 없는 것(맞을 일이 없는 것)은 뺀다
    for (const d of drawables) if (d.draw && !d.dead && d.hurtBox) bodies.push(d);
    const k = Math.min(1, dt * cfg.speed);
    for (const p of drawables) {
      if (!p.tree) continue;
      if (p.fade === undefined) p.fade = 1;
      const left = p.x + p.ox, right = left + p.sprite.width;
      const top = p.y + p.oy, bottom = top + p.sprite.height;
      let hidden = false;
      for (const b of bodies) {
        if (b.y >= p.depth) continue;          // 나무 앞에 서 있으면 가려지지 않는다
        const hb = b.hurtBox;
        const bx0 = hb.x, bx1 = hb.x + hb.w, by0 = hb.y - 8, by1 = hb.y + hb.h;
        if (bx1 < left || bx0 > right || by1 < top || by0 > bottom) continue;
        hidden = true; break;
      }
      const target = hidden ? cfg.alpha : 1;
      p.fade += (target - p.fade) * k;
    }
  },

  render() {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    // 화면 흔들림은 카메라를 살짝 밀어서 표현한다
    const shakeX = FX.shake > 0 ? Util.rand(-FX.shake, FX.shake) : 0;
    const shakeY = FX.shake > 0 ? Util.rand(-FX.shake, FX.shake) : 0;
    const cam = { x: Math.round(this.cam.x + shakeX + FX.kick.x), y: Math.round(this.cam.y + shakeY + FX.kick.y) };

    ctx.clearRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);
    UI.clearLayer();   // 글자·창 레이어도 매 프레임 새로 그린다
    World.drawGround(ctx, cam);
    Ambient.drawWater(ctx, cam);
    // 보스의 바닥 예고(돌진 경로, 착지 범위, 포자비 표시)는 바닥 바로 위, 캐릭터 아래에
    /* 바닥 예고는 화면 안에 있는 것만 그린다 — 설원의 설인·골렘은 250마리가 모두
       빙판과 범위 원을 그리려 들어서, 안 걸러주면 프레임이 두 배로 무거워진다.
       **보스는 거르지 않는다** — 몸은 화면 밖에 있어도 그 수(쫓아오는 혼불, 방을 쓰는 눈사태,
       내 발밑에 떨어지는 결정)는 내 곁에 있다 */
    for (const e of this.enemies) {
      if (!e.drawGround || e.dead) continue;
      if (!e.isBoss) {
        if (e.x < cam.x - 80 || e.x > cam.x + CONFIG.VIEW_W + 80) continue;
        if (e.y < cam.y - 80 || e.y > cam.y + CONFIG.VIEW_H + 80) continue;
      }
      e.drawGround(ctx, cam);
    }

    // ── 화면에 보이는 것만 모아서 y좌표 순으로 그린다 (아래쪽이 앞)
    const drawables = [];
    const pad = 60;
    for (const p of World.props) {
      if (p.x < cam.x - pad || p.x > cam.x + CONFIG.VIEW_W + pad) continue;
      if (p.y < cam.y - pad || p.y > cam.y + CONFIG.VIEW_H + pad) continue;
      drawables.push(p);
    }
    for (const e of this.enemies) {
      if (!e.isBoss) {   // 보스는 화면 밖에 있어도 그린다 (날아오는 눈덩이·혼불이 몸과 함께 그려진다)
        if (e.x < cam.x - pad || e.x > cam.x + CONFIG.VIEW_W + pad) continue;
        if (e.y < cam.y - pad || e.y > cam.y + CONFIG.VIEW_H + pad) continue;
      }
      drawables.push(e);
    }
    // 바닥 드랍도 같은 목록에 넣어야 나무 앞뒤 관계가 맞는다
    for (const it of Items.drops) {
      if (it.x < cam.x - pad || it.x > cam.x + CONFIG.VIEW_W + pad) continue;
      if (it.y < cam.y - pad || it.y > cam.y + CONFIG.VIEW_H + pad) continue;
      drawables.push(it);
    }
    if (!this.player.dead) drawables.push(this.player);

    drawables.sort((a, b) => (a.depth !== undefined ? a.depth : a.y) - (b.depth !== undefined ? b.depth : b.y));
    this.fadeTrees(drawables, this.frameDt || 0);

    for (const d of drawables) {
      if (d.kind) {
        Items.drawOne(ctx, cam, d);          // 바닥 드랍 (포션 / 무기)
      } else if (d.draw) {
        d.draw(ctx, cam);                    // 플레이어 / 몬스터
      } else {
        // 흔들리는 풀은 프레임이 여러 장이다
        const sp = d.frames ? d.frames[World.swayFrame(d)] : d.sprite;
        // 뒤에 누가 서 있는 나무는 옅게 그린다
        if (d.fade !== undefined && d.fade < 0.995) ctx.globalAlpha = d.fade;
        ctx.drawImage(sp, Math.round(d.x - cam.x + d.ox), Math.round(d.y - cam.y + d.oy));
        ctx.globalAlpha = 1;
      }
    }

    Projectiles.draw(ctx, cam);   // 탄은 캐릭터 위로 지나간다
    PlayerShots.draw(ctx, cam);   // 내가 날린 검기·비수도
    FX.drawRings(ctx, cam);
    FX.drawParticles(ctx, cam);
    FX.drawSparks(ctx, cam);
    FX.drawNumbers(ctx, cam);
    Ambient.drawOverlay(ctx);
    // 하늘빛(밤·황혼)과 모래폭풍은 세상 위에 한 겹 덮는다 — 글자와 창(고운 레이어)은 그 위다
    if (typeof Events !== 'undefined') {
      Events.drawSky(ctx, this.player, cam);
      Events.drawStorm(ctx);
    }
    ctx.drawImage(SPRITES.vignette, 0, 0);   // 가장자리를 어둡게 해 화면 중앙에 시선을 모은다
    UI.drawLowHp(ctx, this.player);
    FX.drawFlashes(ctx);

    /* 여기부터는 고운 레이어(ui 캔버스)에 그린다 — 창과 덮개가 글자보다 위에 와야 하고,
       세상에 떠 있는 글자(이름표·데미지 숫자)도 이미 그 레이어에 있기 때문이다 */
    const ui = UI.fx;
    // 보스 방은 겉맵 지도에 없는 곳이라 미니맵을 띄우지 않는다
    if (!this.showMap && !this.inArena && !this.title) Minimap.drawCorner(ui, this.player, this.enemies);
    // 화면 밖 엘리트는 가장자리에 별로 — 평범한 사냥 중에 '어, 저거'가 생기는 자리
    if (!this.showMap && !this.title && !this.player.dead) Elite.drawMarkers(ui, cam, this.enemies, this.player);
    // 마을 간판 — 안에 들어와 있을 때만 시설 이름이 뜬다
    if (!this.showMap && !this.title && typeof Village !== 'undefined') Village.drawSigns(ui, cam, this.player);
    if (!this.title) UI.draw(ui, this.player, this.showInventory);   // 시작 화면에서는 체력바·스킬칸을 감춘다 — 제목만 보이게
    if (this.showMap) Minimap.drawFull(ui, this.player, this.enemies);
    if (this.boss && !this.boss.dead && !this.showMap) UI.drawBossBar(ui, this.boss);
    if (this.cavePeek && !this.showMap) {
      const i = this.cavePeek.caveIndex, key = this.bossKey(i);
      UI.drawCaveSign(ui, this.cavePeek, cam, this.bossSpec(i), {
        slain: !!(key && this.bossSlain[key]),
        readyIn: this.readyIn(i),
        atDoor: this.cavePrompt === this.cavePeek,
        playerLevel: this.player.level,
        bannerUp: this.lairBanner > 0 || this.forestBanner > 0 || this.gateBanner > 0 || this.finaleBanner > 0 || (typeof Events !== 'undefined' && Events.notice > 0),
      });
    }
    if (this.exitPrompt) UI.drawCavePrompt(ui, World.arenaExit, cam, 0, '나가기');
    if (this.shopPrompt && !this.showMap) Shop.drawPrompt(ui, cam);
    if (this.boardPrompt && !this.showMap) Quests.drawPrompt(ui, cam);
    if (this.forgePrompt && !this.showMap) Forge.drawPrompt(ui, cam);
    if (this.alchemistPrompt && !this.showMap && typeof Village !== 'undefined') Village.drawAlchemistPrompt(ui, cam);
    if (this.stashPrompt && !this.showMap && typeof Village !== 'undefined') Village.drawStashPrompt(ui, cam);
    if (this.chestPrompt && !this.showMap) Landmarks.drawPrompt(ui, cam, this.chestPrompt);
    if (this.portalPrompt && !this.showMap) Portal.drawPrompt(ui, cam);
    if (!this.showMap && typeof Village !== 'undefined') Village.drawRecall(ui, cam, this.player);
    if (!this.paused() && !this.title) Quests.drawTracker(ui, this.player);   // 창이 떠 있으면 가장자리에 잘리므로 숨긴다
    if (Shop.open) Shop.draw(ui, this.player);
    if (Quests.open) Quests.draw(ui, this.player);
    if (Forge.open) Forge.draw(ui, this.player);
    if (Portal.open) Portal.draw(ui, this.player);
    if (typeof Village !== 'undefined') {
      if (Village.stashOpen) Village.drawStashWindow(ui, this.player);
      if (Village.alchemyOpen) Village.drawAlchemy(ui, this.player);
    }
    /* 배너와 날짜 시계는 창보다 나중에 그려지므로, 창(지도·인벤토리·상점·창고 …)이 떠 있으면 비켜준다 —
       안 그러면 창 위에 맵 이름표나 시계가 겹쳐 둘 다 못 읽는다 (paused 가 곧 '창이 떠 있다'이다) */
    const windowUp = this.paused();
    // 방 이름표는 보스 방을 나와 다른 맵으로 가 있는 동안에도 남아 있을 수 있다 —
    // 그 맵에 그 동굴이 없으면 설정이 비어 있으므로 확인하고 그린다
    if (this.lairBanner > 0 && !windowUp) {
      const lair = this.bossSpec(this.arenaCave);
      if (lair) UI.drawBanner(ui, lair.lairName, '#ff6b6b', this.lairBanner);
    }
    if (this.forestBanner > 0 && !windowUp && !this.title) UI.drawBanner(ui, World.spec.name, World.spec.color, this.forestBanner);
    if (this.gateBanner > 0 && !windowUp) UI.drawBanner(ui, this.gateText || '비석이 깨어났다', '#5ff0ff', this.gateBanner);
    if (this.finaleBanner > 0 && !windowUp && this.gateBanner <= 0) UI.drawBanner(ui, '아홉 보스를 모두 쓰러뜨렸다 — 고마워요, 모험가!', '#ffd93d', this.finaleBanner);
    if (typeof Events !== 'undefined') {
      // 보스 방에서는 화면 위를 보스 체력바가 쓴다 — 날짜 시계는 비켜준다
      if (!windowUp && !this.title && !this.inArena) Events.drawHud(ui);
      if (Events.notice > 0 && !windowUp) UI.drawBanner(ui, Events.noticeText, Events.noticeColor, Events.notice);
    }
    if (this.confirmNewGame) UI.drawConfirm(ui);
    if (this.soundFlash > 0 && !windowUp) UI.drawSoundState(ui, Sound.enabled);   // 창 아래쪽 안내와 같은 자리라 창이 떠 있으면 비켜준다
    // 장면 전환은 맨 위를 덮는다
    if (this.transition) UI.drawFade(ui, this.fadeAlpha());
    if (this.title) UI.drawTitle(ui, this.hasSave);
    // 조준점은 무엇보다 위에 — 창이 열려 있어도 마우스 자리는 보여야 한다
    else UI.drawCrosshair(ui, this.player, cam, this.enemies, this.paused());   // 창이 떠 있으면 화살표
    this.present();
  },
};

window.addEventListener('load', () => Game.init());
