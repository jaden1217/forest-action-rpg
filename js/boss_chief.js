'use strict';

/* 설인 족장 — 설원의 둘째 보스 (동굴 '눈보라 굴').

   설인은 눈덩이로 "설 자리를 좁혀 오는" 몬스터였다. 족장은 그걸 방 전체로 한다 —
   눈덩이를 연달아 던져 빙판을 깔고, 눈사태로 방을 통째로 쓸어 버린다.
   **빙판을 어디에 남기게 할지**를 내가 골라야 눈사태 때 달릴 길이 남는다.

   이 보스만의 규칙 — **멀리서는 던지고, 붙으면 움켜잡는다.**
     - 가까이 붙어 있으면 앞쪽을 움켜쥔다. 잡히면 꼼짝 못 하다가 멀리 내던져진다 (잡힌 동안 대시로 빠져나온다)
     - 부하를 부르지 않는 대신 사람만 한 눈덩이를 굴린다 — 벽에 튕길 때마다 커진다
     - 체력이 절반 아래로 내려가면 **분노** — 크게 포효하고(밀쳐 내고 얼린다), 그 뒤로는 천장에서 고드름이 쉴 새 없이 떨어진다

     BARRAGE    눈덩이 연사  포물선으로 연달아 던진다. 떨어진 자리는 빙판이 된다      → 멈추지 않고 걷는다. 빙판은 구석에 몰아 둔다
     AVALANCHE  눈사태      천장에서 눈더미가 줄지어 쏟아진다. 붉은 줄이 맞는 줄이다   → 칠해지지 않은 줄로 달린다 (대시로 뚫을 수도 있다)
     GRAB       움켜잡기    붙어 있으면 앞쪽 부채꼴을 움켜쥐고 내던진다              → 옆이나 등 뒤로. 잡혔으면 대시
     BOULDER    큰 눈덩이   큰 눈덩이를 굴린다. 벽에 튕길 때마다 커지고 빨라진다      → 굴러오는 길에서 비킨다

   상태 흐름
     intro → idle(던지기 좋은 거리를 지킨다) → (패턴)Wind → [barrage | avalanche | grabHold → grabRecover | grabMiss] → idle */

class YetiChief extends Boss {
  constructor(x, y) {
    super(x, y, CONFIG.bosses.chief, CONFIG.yeti.levels);
    this.facing = 1;
    this.stepTime = 0;
    this.windTotal = 1;
    this.lastPick = '';
    this.balls = [];           // 날아가는 눈덩이 {sx, sy, tx, ty, t, time}
    this.slicks = [];          // 빙판 {x, y, life}
    this.boulders = [];        // 굴러가는 큰 눈덩이 {x, y, vx, vy, r, bounces, spin, hitCd}
    this.throwsLeft = 0;
    this.throwTimer = 0;
    this.lanes = null;         // 눈사태 — 줄마다 '맞는 줄인가' [true, false, …]
    this.snowY = 0;            // 쏟아져 내려오는 눈더미의 앞머리
    this.roarFlash = 0;
    this.aim = 0;              // 움켜잡기가 겨눈 쪽
    this.pin = null;           // 움켜쥔 자리 — 잡힌 동안 나는 여기서 꼼짝 못 한다
    this.icicleT = 0;          // 분노 — 다음 고드름까지
    this.icicleN = 0;
    // 몸통 판정 — 설인 도트(16x22)를 덩치만큼 키운 것의 안쪽
    this.bodyW = Math.round(16 * this.scale * 0.8);
    this.bodyH = Math.round(22 * this.scale * 0.82);
    this.bodyBottom = 7;
  }

  // 족장의 털은 누렇지 않고 서리 앉은 흰빛이다 — 피 튀김·체력바도 그 색으로
  get palette() { return YetiChief.PALETTE; }

  walk(angle, speed, dt) {
    this.moveWithCollision(Math.cos(angle) * speed * dt, Math.sin(angle) * speed * dt);
    this.stepTime += dt * (speed / 34);
  }

  think(dt, player) {
    const cfg = this.spec;
    this.checkPhase2();
    this.tick(dt);
    const speedUp = this.speedUp();
    this.roarFlash = Math.max(0, this.roarFlash - dt);
    // 눈덩이·빙판·큰 눈덩이·고드름은 상태와 무관하게 흘러간다
    this.updateBalls(dt, player);
    this.updateSlicks(dt, player);
    this.updateBoulders(dt, player);
    this.updateBlasts(dt, player);
    if (this.phase2) this.updateIcicles(dt, player);
    const grabbing = this.state === 'grabWind' || this.state === 'grabHold';
    if (!player.dead && this.state !== 'avalanche' && !grabbing) this.facing = player.x >= this.x ? 1 : -1;

    switch (this.state) {
      case 'intro':
        this.squash = Math.abs(Math.sin(this.timer * 9)) * 0.3;   // 가슴을 두드린다
        if (this.timer <= 0) this.toIdle();
        break;

      case 'idle': {
        this.squash *= Math.pow(0.02, dt);
        if (!player.dead) {
          // 너무 멀면 다가가고 너무 가까우면 물러난다 — 던지기 좋은 거리를 지킨다
          const d = this.distanceTo(player), a = this.angleTo(player);
          if (d > cfg.keepDistance * 1.25) this.walk(a, this.stats.speed * speedUp, dt);
          else if (d < cfg.keepDistance * 0.55) this.walk(a + Math.PI, this.stats.speed * 0.7 * speedUp, dt);
        }
        if (this.timer <= 0) this.choose(player);
        break;
      }

      /* ── 눈덩이 연사 ── */
      case 'barrageWind':
        this.squash = 0.3 * this.progress(this.windTotal);        // 눈덩이를 머리 위로 치켜든다
        if (this.timer <= 0) {
          this.state = 'barrage';
          this.throwsLeft = this.byPhase(cfg.barrage.count);
          this.throwTimer = 0;
          this.timer = 99;
        }
        break;

      case 'barrage':
        this.throwTimer -= dt * speedUp;
        if (this.throwTimer > 0) break;
        if (this.throwsLeft <= 0 || player.dead) { this.toIdle(); break; }
        this.throwBall(player, this.throwsLeft === this.byPhase(cfg.barrage.count));
        this.throwsLeft--;
        this.throwTimer = cfg.barrage.gap;
        break;

      /* ── 눈사태 ── */
      case 'avalancheWind':
        this.squash = 0.4 * this.progress(this.windTotal);        // 고개를 젖히고 울부짖는다
        if (Math.random() < 0.5) {
          // 천장에서 눈가루가 떨어진다 — 맞는 줄에만
          const F = this.floorRect(), n = this.lanes.length, i = Util.randInt(0, n - 1);
          if (this.lanes[i]) FX.burst(F.x0 + (i + Math.random()) * (F.x1 - F.x0) / n, F.y0 + 4, 1, ['#eaf4fa', '#9fd4e4'],
            { speed: 10, life: 0.6, gravity: 120, size: 1 });
        }
        if (this.timer <= 0) {
          this.state = 'avalanche';
          this.timer = 99;
          this.snowY = this.floorRect().y0 - 14;
          FX.addShake(8);
          Sound.play('quake');
        }
        break;

      case 'avalanche':
        this.updateAvalanche(dt, player);
        break;

      /* ── 움켜잡기 ── */
      case 'grabWind':
        this.squash = 0.35 * this.progress(this.windTotal);       // 두 팔을 벌린다
        if (this.timer <= 0) this.grab(player);
        break;

      case 'grabHold':
        // 잡혀 있다 — 대시를 쓰면 빠져나온다
        if (player.dead) { this.pin = null; this.toIdle(); break; }
        if (player.dashTimer > 0) { this.escape(player); break; }
        player.x = this.pin.x; player.y = this.pin.y;
        player.kx = 0; player.ky = 0;
        this.squash = 0.25 + Math.sin(World.time * 40) * 0.05;   // 부르르 떨며 치켜든다
        if (Math.random() < 0.4) FX.burst(player.x, player.y - 8, 1, ['#eaf4fa', '#ffffff'], { speed: 30, life: 0.3, size: 1 });
        if (this.timer <= 0) this.fling(player);
        break;

      case 'grabRecover':
        this.squash *= Math.pow(0.02, dt);
        if (this.timer <= 0) this.toIdle();
        break;

      case 'grabMiss':          // 헛잡았다 — 앞으로 쏠려 비틀거린다
        this.squash = -0.25;
        if (this.timer <= 0) this.toIdle();
        break;

      /* ── 큰 눈덩이 ── */
      case 'boulderWind':
        this.squash = 0.4 * this.progress(this.windTotal);        // 큰 눈덩이를 들어 올린다
        if (this.timer <= 0) { this.throwBoulder(player); this.toIdle(); }
        break;

      /* ── 분노의 포효 (단계가 넘어갈 때 한 번) ── */
      case 'roarRecover':
        this.squash *= Math.pow(0.004, dt);
        if (this.timer <= 0) this.toIdle();
        break;
    }

    if (this.state !== 'avalanche' && this.state !== 'grabHold') this.touchPlayer(player, cfg.contactCooldown);
  }

  /* 다음 수를 고른다 — 붙어 있으면 움켜잡기가 끼고, 큰 눈덩이는 하나씩만 굴린다.
     눈사태는 연달아 두 번 오지 않는다 (숨 돌릴 틈은 줘야 한다) */
  choose(player) {
    const cfg = this.spec;
    const names = ['barrage'];
    if (this.lastPick !== 'avalanche') names.push('avalanche');
    if (this.distanceTo(player) < cfg.grab.reach + 16) names.push('grab');
    if (!this.boulders.length) names.push('boulder');
    const pick = this.pickPattern(names);
    this.lastPick = pick;
    this.windTotal = cfg[pick].windup;
    if (pick === 'avalanche') this.planAvalanche();
    else if (pick === 'grab') { this.aim = this.angleTo(player); this.facing = Math.cos(this.aim) >= 0 ? 1 : -1; this.warn = 0.4; }
    else Sound.play('growl');
  }

  // 지금 서 있는 자리를 노리고 던진다 (던진 뒤에 움직이면 빗나간다). 첫 발 말고는 조금씩 흩어진다
  throwBall(player, first) {
    const cfg = this.spec.barrage, F = this.floorRect();
    const sc = first ? 0 : 14;
    this.balls.push({
      sx: this.x + this.facing * 6, sy: this.y - 34,
      tx: Util.clamp(player.x + Util.rand(-sc, sc), F.x0 + 8, F.x1 - 8),
      ty: Util.clamp(player.y + Util.rand(-sc, sc), F.y0 + 8, F.y1 - 8),
      t: 0, time: cfg.air,
    });
    this.squash = -0.35;                  // 던지며 몸이 앞으로 쏠린다
    Sound.play('swing');
  }

  updateBalls(dt, player) {
    const cfg = this.spec.barrage;
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.t += dt;
      if (b.t < b.time) continue;
      // 착탄 — 범위 안이면 맞고, 그 자리는 빙판이 된다
      this.balls.splice(i, 1);
      FX.burst(b.tx, b.ty, 20, ['#eaf4fa', '#9fd4e4', '#ffffff'], { speed: 80, life: 0.6, gravity: 30 });
      FX.ring(b.tx, b.ty + 2, cfg.radius, '#d8f6ff');
      FX.addShake(3);
      Sound.play('slam');
      if (!player.dead && Util.dist(player.x, player.y, b.tx, b.ty) < cfg.radius) {
        player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), b.tx, b.ty);
      }
      this.slicks.push({ x: b.tx, y: b.ty, life: cfg.slick });
      if (this.slicks.length > 10) this.slicks.shift();   // 방이 통째로 빙판이 되지는 않게 — 오래된 것부터 녹는다
    }
  }

  // 빙판 — 밟고 있는 동안 걸음이 느려진다 (플레이어 쪽에 자리가 이미 있다: onSlick)
  updateSlicks(dt, player) {
    const cfg = this.spec.barrage;
    for (let i = this.slicks.length - 1; i >= 0; i--) {
      const s = this.slicks[i];
      s.life -= dt;
      if (s.life <= 0) { this.slicks.splice(i, 1); continue; }
      if (!player.dead && Util.dist(player.x, player.y, s.x, s.y) < cfg.radius) player.onSlick = cfg.slickSlow;
    }
  }

  /* 눈사태의 줄을 정한다 — 살길(안 맞는 줄)을 고르게 띄워서 어디에 서 있든 하나는 달려갈 만한 거리에 있다.
     줄이 열둘이고 살길이 셋이면 넷마다 하나, 둘이면 여섯마다 하나 */
  planAvalanche() {
    const cfg = this.spec.avalanche, n = cfg.lanes;
    const every = Math.floor(n / this.byPhase(cfg.safe)), off = Util.randInt(0, every - 1);
    this.lanes = [];
    for (let i = 0; i < n; i++) this.lanes.push((i - off) % every !== 0);
    Sound.play('roar');
  }

  // 눈더미가 천장에서 바닥까지 쓸고 내려온다. 맞는 줄에서 앞머리에 걸리면 맞는다 (대시 무적으로 뚫을 수 있다)
  updateAvalanche(dt, player) {
    const cfg = this.spec.avalanche, F = this.floorRect();
    const n = this.lanes.length, laneW = (F.x1 - F.x0) / n;
    this.snowY += cfg.speed * dt;
    this.squash = 0.3;
    // 앞머리에서 눈보라가 인다
    for (let k = 0; k < 3; k++) {
      const i = Util.randInt(0, n - 1);
      if (!this.lanes[i]) continue;
      FX.burst(F.x0 + (i + Math.random()) * laneW, this.snowY + Util.rand(-6, 4), 1, ['#eaf4fa', '#ffffff', '#9fd4e4'],
        { speed: 46, life: 0.4, gravity: 20, size: 2 });
    }
    if (!player.dead) {
      const lane = Util.clamp(Math.floor((player.x - F.x0) / laneW), 0, n - 1);
      if (this.lanes[lane] && Math.abs(player.y - this.snowY) < cfg.reach) {
        player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), player.x, this.snowY - 20);
      }
    }
    if (this.snowY > F.y1 + 16) {
      this.lanes = null;
      FX.addShake(4);
      Sound.play('slam');
      this.toIdle();
    }
  }

  /* 움켜잡기 — 부채꼴 안에 있으면 붙잡힌다. 대시 중이거나 방금 맞아 무적이면 헛잡는다 */
  grab(player) {
    const cfg = this.spec.grab;
    FX.addShake(4);
    Sound.play('swingBig');
    const caught = !player.dead && player.dashIFrames <= 0 && player.invuln <= 0
      && this.inFan(player, this.x, this.y, this.aim, cfg.half, cfg.reach);
    if (!caught) {
      this.state = 'grabMiss';
      this.timer = cfg.miss;
      FX.burst(this.x + Math.cos(this.aim) * 20, this.y + Math.sin(this.aim) * 14, 10, ['#eaf4fa', '#9fd4e4'], { speed: 50, life: 0.4, gravity: 60 });
      return;
    }
    this.state = 'grabHold';
    this.timer = cfg.hold;
    // 족장의 손아귀로 끌려온다 — 몸 바로 앞, 조금 앞쪽(아래)에서 붙들린다 (벽이면 그 자리에서)
    const hx = this.x + Math.cos(this.aim) * 16, hy = Math.max(this.y + 3, this.y + Math.sin(this.aim) * 10);
    this.pin = World.isFreeSpot(hx, hy, 4) ? { x: hx, y: hy } : { x: player.x, y: player.y };
    player.x = this.pin.x; player.y = this.pin.y;
    player.kx = 0; player.ky = 0;
    // 붙잡힌 자리로 떨어지던 고드름은 족장의 팔에 맞고 부서진다 — 꼼짝 못 하는데 맞으면 억울하다
    this.blasts = this.blasts.filter(b => {
      if (Util.dist(b.x, b.y, this.pin.x, this.pin.y) >= b.r + 6) return true;
      FX.burst(b.x, b.y - 24, 8, ['#9fd4e4', '#eaf4fa', '#ffffff'], { speed: 50, life: 0.35, gravity: 60 });
      return false;
    });
    FX.number(player.x, player.y - 28, '잡혔다!', '#ffffff');
    Sound.play('heavy');
  }

  // 잡힌 동안 대시 — 빠져나온다 (족장은 잠깐 비틀거린다)
  escape(player) {
    this.pin = null;
    this.state = 'grabMiss';
    this.timer = this.spec.grab.miss * 0.7;
    FX.burst(player.x, player.y - 6, 12, ['#eaf4fa', '#ffffff'], { speed: 70, life: 0.4 });
    Sound.play('dash');
  }

  // 내던진다 — 크게 아프고, 평소보다 훨씬 멀리 날아간다
  fling(player) {
    const cfg = this.spec.grab;
    this.pin = null;
    this.state = 'grabRecover';
    this.timer = 0.5;
    this.squash = -0.4;
    FX.addShake(7);
    Sound.play('slam');
    player.invuln = 0;
    const before = player.hp;
    player.takeDamage(Math.round(this.stats.atk * cfg.throwMult), this.x, this.y);
    if (player.hp >= before || player.dead) return;
    player.kx *= cfg.fling; player.ky *= cfg.fling;
    FX.burst(player.x, player.y - 6, 18, ['#eaf4fa', '#9fd4e4', '#ffffff'], { speed: 90, life: 0.5 });
  }

  // 큰 눈덩이 — 내 쪽으로 굴린다
  throwBoulder(player) {
    const cfg = this.spec.boulder, a = this.angleTo(player);
    this.boulders.push({
      x: this.x + Math.cos(a) * 16, y: this.y + Math.sin(a) * 10,
      vx: Math.cos(a) * cfg.speed, vy: Math.sin(a) * cfg.speed,
      r: cfg.radius, bounces: 0, spin: 0, hitCd: 0,
    });
    this.squash = -0.45;
    FX.addShake(4);
    Sound.play('swingBig');
  }

  /* 큰 눈덩이가 구른다 — 벽에 닿으면 튕기면서 커지고 빨라진다. 정해진 만큼 튕긴 뒤 다음 벽에서 부서진다 */
  updateBoulders(dt, player) {
    if (!this.boulders.length) return;
    const cfg = this.spec.boulder, F = this.floorRect();
    for (let i = this.boulders.length - 1; i >= 0; i--) {
      const b = this.boulders[i];
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.spin += Math.hypot(b.vx, b.vy) * dt / Math.max(4, b.r);
      b.hitCd = Math.max(0, b.hitCd - dt);
      let wall = false;
      if (b.x - b.r < F.x0) { b.x = F.x0 + b.r; b.vx = Math.abs(b.vx); wall = true; }
      if (b.x + b.r > F.x1) { b.x = F.x1 - b.r; b.vx = -Math.abs(b.vx); wall = true; }
      if (b.y - b.r * 0.5 < F.y0) { b.y = F.y0 + b.r * 0.5; b.vy = Math.abs(b.vy); wall = true; }
      if (b.y > F.y1 - 2) { b.y = F.y1 - 2; b.vy = -Math.abs(b.vy); wall = true; }
      if (wall) {
        FX.burst(b.x, b.y - b.r, 14, ['#eaf4fa', '#9fd4e4', '#ffffff'], { speed: 70, life: 0.45, gravity: 60 });
        FX.addShake(3);
        if (b.bounces >= cfg.bounces) {
          this.boulders.splice(i, 1);
          FX.burst(b.x, b.y - b.r, 30, ['#eaf4fa', '#9fd4e4', '#ffffff'], { speed: 120, life: 0.6, gravity: 80 });
          Sound.play('slam');
          continue;
        }
        b.bounces++;
        b.r += cfg.grow;
        b.vx *= 1.08; b.vy *= 1.08;
        Sound.play('heavy');
      }
      if (Math.random() < 0.5) FX.burst(b.x + Util.rand(-b.r, b.r) * 0.6, b.y, 1, ['#eaf4fa', '#ffffff'], { speed: 12, life: 0.4, gravity: 20, size: 1 });
      // 붙잡혀 있는 동안은 눈덩이가 비켜 간다 (피할 수가 없다)
      if (!player.dead && b.hitCd <= 0 && this.state !== 'grabHold' && Util.dist(player.x, player.y, b.x, b.y) < b.r + 5) {
        b.hitCd = 0.8;
        player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), b.x, b.y);
      }
    }
  }

  /* 분노 — 넘어가는 순간 크게 포효한다. 잡고 있던 것은 그 자리에서 내던진다 */
  onPhase2() {
    const player = Game.player;
    if (this.state === 'grabHold') this.fling(player);
    this.roar(player);
    if (this.state !== 'avalanche' && this.state !== 'avalancheWind') {
      this.state = 'roarRecover';
      this.timer = 0.7;
      this.warn = 0;
    }
    this.icicleT = 1.6;
  }

  // 포효 — 몸 둘레를 얼리며 밀쳐 낸다
  roar(player) {
    const cfg = this.spec.roar;
    this.roarFlash = 0.2;
    this.squash = -0.3;
    FX.addShake(6);
    FX.ring(this.x, this.y + 2, cfg.radius, '#d8f6ff');
    FX.burst(this.x, this.y - 12, 28, ['#eaf4fa', '#9fd4e4', '#ffffff'], { speed: 130, life: 0.5, gravity: 20 });
    Sound.play('roar');
    if (player.dead || Util.dist(player.x, player.y, this.x, this.y) >= cfg.radius) return;
    player.invuln = 0;
    const before = player.hp;
    player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), this.x, this.y);
    if (player.hp >= before || player.dead) return;
    player.kx *= cfg.push; player.ky *= cfg.push;      // 평소보다 훨씬 멀리 날려 보낸다
    Status.apply(player, 'freeze', this.stats.atk, this);
  }

  /* 고드름 — 분노한 뒤로 쉴 새 없이 떨어진다. 세 번에 한 번은 내 발밑을 노린다.
     눈사태가 쏟아지는 동안과 붙잡혀 있는 동안은 쉰다 (그때는 피할 수가 없다) */
  updateIcicles(dt, player) {
    const st = this.state;
    if (player.dead || st === 'avalanche' || st === 'avalancheWind' || st === 'grabHold') return;
    this.icicleT -= dt;
    if (this.icicleT > 0) return;
    const cfg = this.spec.icicles, F = this.floorRect();
    this.icicleT = cfg.every;
    const r = (this.icicleN++ % 3 === 0) ? 0 : Util.rand(cfg.radius, cfg.scatter), a = Math.random() * Math.PI * 2;
    const x = Util.clamp(player.x + Math.cos(a) * r, F.x0 + 8, F.x1 - 8);
    const y = Util.clamp(player.y + Math.sin(a) * r, F.y0 + 8, F.y1 - 8);
    this.addBlast(x, y, cfg.delay, cfg.radius, Math.round(this.stats.atk * cfg.damageMult),
      { colors: ['#9fd4e4', '#eaf4fa', '#ffffff'], quiet: true, then: () => { FX.addShake(1.5); Sound.play('hit'); } });
  }

  /* ── 바닥 예고 — 빙판, 눈덩이가 떨어질 자리, 고드름, 눈사태의 줄, 움켜쥘 부채꼴 ── */
  drawGround(ctx, cam) {
    const cfg = this.spec;
    for (const s of this.slicks) this.drawPuddle(ctx, cam, s.x, s.y, cfg.barrage.radius, s.life, '#bfe8ff', '#eaf9ff');
    for (const b of this.balls) this.drawLandingCircle(ctx, cam, b.tx, b.ty, cfg.barrage.radius, b.t / b.time > 0.7);
    this.drawBlasts(ctx, cam);
    if (this.state === 'grabWind') this.drawFan(ctx, cam, this.x, this.y, this.aim, cfg.grab.half, cfg.grab.reach, this.timer < 0.2);
    if (this.roarFlash > 0) this.drawDonut(ctx, cam, this.x, this.y, 0, cfg.roar.radius, (this.roarFlash / 0.2) * 0.5, '#d8f6ff');
    if (this.lanes) this.drawAvalanche(ctx, cam);
    // 큰 눈덩이의 그림자 — 몸보다 먼저 바닥에
    for (const b of this.boulders) {
      fillEllipse(ctx, Math.round(b.x - cam.x) + 1, Math.round(b.y - cam.y) + 1, b.r, Math.max(2, b.r * 0.4), 'rgba(10,12,20,0.3)');
    }
  }

  drawAvalanche(ctx, cam) {
    const F = this.floorRect(), n = this.lanes.length, laneW = (F.x1 - F.x0) / n;
    const winding = this.state === 'avalancheWind';
    const top = Math.round(F.y0 - cam.y), h = F.y1 - F.y0;
    // 맞는 줄은 붉게 — 예고 동안 또렷이 뛰고, 쏟아지는 동안은 옅게 남는다
    ctx.fillStyle = '#ff3b3b';
    ctx.globalAlpha = winding ? 0.16 + Math.abs(Math.sin(World.time * 8)) * 0.1 : 0.09;
    for (let i = 0; i < n; i++) {
      if (!this.lanes[i]) continue;
      ctx.fillRect(Math.round(F.x0 + i * laneW - cam.x), top, Math.round(laneW), h);
    }
    // 살길은 양옆에 흰 점선 — "여기로 오라"가 붉은 것만큼 또렷해야 한다
    ctx.globalAlpha = winding ? 0.9 : 0.4;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < n; i++) {
      if (this.lanes[i]) continue;
      const x0 = Math.round(F.x0 + i * laneW - cam.x), x1 = Math.round(F.x0 + (i + 1) * laneW - cam.x) - 1;
      for (let y = 0; y < h; y += 5) { ctx.fillRect(x0, top + y, 1, 2); ctx.fillRect(x1, top + y, 1, 2); }
    }
    ctx.globalAlpha = 1;
    if (winding) return;
    // 눈더미 — 줄마다 굴러 내려오는 덩어리, 뒤로는 눈발이 옅게 따라온다
    const sy = Math.round(this.snowY - cam.y);
    for (let i = 0; i < n; i++) {
      if (!this.lanes[i]) continue;
      const cx = Math.round(F.x0 + (i + 0.5) * laneW - cam.x), wob = (i % 2 ? 2 : -1);
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#eaf4fa';
      ctx.fillRect(cx - Math.round(laneW / 2) + 2, sy - 30, Math.round(laneW) - 4, 26);
      ctx.globalAlpha = 1;
      fillEllipse(ctx, cx, sy + wob, laneW / 2 - 1, 10, '#9fd4e4');
      fillEllipse(ctx, cx - 1, sy + wob - 2, laneW / 2 - 3, 8, '#eaf4fa');
      fillEllipse(ctx, cx - 5, sy + wob - 4, laneW / 4, 4, '#ffffff');
    }
  }

  drawBody(ctx, sx, sy) {
    const frame = this.state === 'idle' ? Math.floor(this.stepTime * 6) % 4 : 0;
    const st = this.state;
    // 던질 땐 눈덩이를 치켜들고(움켜쥘 때도 두 팔을 든다), 눈사태·포효에서는 빈손을 치켜들고 울부짖는다
    const pose = (st === 'barrageWind' || st === 'boulderWind' || st === 'grabWind' || st === 'grabHold'
      || (st === 'barrage' && this.throwTimer < 0.2)) ? 'wind'
      : ((st === 'avalancheWind' || st === 'avalanche' || st === 'roarRecover' || st === 'intro') ? 'roar' : 'walk');
    const sq = this.squash;
    const W = Math.round(16 * this.scale * (1 - sq * 0.1)), H = Math.round(22 * this.scale * (1 + sq * 0.12));
    let cv = Creatures.yeti(W, H, frame, pose, this.hurtFlash > 0, true);   // 족장 — 흰 털, 큰 뿔, 뼈 목걸이
    if (this.facing < 0) cv = Creatures.flip(cv);
    this.drawShadow(ctx, sx, sy, 7.5 * this.scale);
    const topY = Creatures.blit(ctx, cv, sx, sy);
    if (this.warn > 0) this.drawWarning(ctx, sx, topY + 2, 1 - this.warn / 0.6);
    // 분노 — 숨이 하얗게 뿜어져 나온다
    if (this.phase2 && Math.random() < 0.15) {
      FX.burst(this.x + this.facing * 8, this.y - H * 0.7, 1, ['#ffffff', '#eaf4fa'], { speed: 14, life: 0.5, gravity: -14, size: 1 });
    }
  }

  // 날아가는 눈덩이·구르는 큰 눈덩이·떨어지는 고드름은 몸보다 위에 (머리 위를 넘어오는 게 보여야 한다)
  draw(ctx, cam) {
    super.draw(ctx, cam);
    if (this.dead) return;
    for (const b of this.balls) {
      const k = Math.min(1, b.t / b.time);
      const arc = Math.sin(k * Math.PI) * 46;      // 포물선 — 가운데에서 가장 높이 뜬다
      const bx = Math.round(Util.lerp(b.sx, b.tx, k) - cam.x), by = Math.round(Util.lerp(b.sy, b.ty, k) - cam.y - arc);
      fillCircle(ctx, bx, by, 6, '#9fd4e4');
      fillCircle(ctx, bx, by - 1, 5, '#eaf4fa');
      fillCircle(ctx, bx - 2, by - 2, 2, '#ffffff');
    }
    for (const b of this.boulders) {
      const bx = Math.round(b.x - cam.x), by = Math.round(b.y - cam.y - b.r);
      fillCircle(ctx, bx, by, b.r, '#8fbfd4');
      fillCircle(ctx, bx - 1, by - 1, b.r - 1, '#eaf4fa');
      fillCircle(ctx, bx - Math.round(b.r * 0.35), by - Math.round(b.r * 0.4), Math.max(1, Math.round(b.r * 0.3)), '#ffffff');
      // 구르는 게 보이게 — 겉에 박힌 자갈이 돈다
      ctx.fillStyle = '#9fb8c8';
      for (let k = 0; k < 3; k++) {
        const a = b.spin + k * 2.1, c = Math.cos(a);
        if (c < -0.2) continue;
        ctx.fillRect(Math.round(bx + Math.sin(a) * b.r * 0.7), Math.round(by + (k - 1) * b.r * 0.4), 2, 2);
      }
    }
    // 고드름 — 표시가 뜨고 조금 뒤 하늘에서 떨어진다
    for (const b of this.blasts) {
      const k = Util.clamp(b.t / b.total, 0, 1);
      if (k > 0.7) continue;
      const x = Math.round(b.x - cam.x), y = Math.round(b.y - cam.y - 4 - k * 140);
      ctx.fillStyle = '#9fd4e4'; ctx.fillRect(x - 2, y - 12, 5, 6);
      ctx.fillStyle = '#eaf4fa'; ctx.fillRect(x - 1, y - 12, 3, 9);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y - 12, 1, 12);
    }
  }
}

YetiChief.PALETTE = { m: '#56677a', M: '#c8d6e2', n: '#ffffff' };
