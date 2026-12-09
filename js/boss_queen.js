'use strict';

/* 여왕 전갈 — 사막의 첫째 보스 (동굴 '전갈 소굴').

   전갈은 "붙어 와서 꼬리로 찌르고 독을 올리는" 몬스터였다. 여왕은 그 꼬리가 **몸보다 훨씬 멀리 닿는다.**
   그래서 이 싸움은 거리가 아니라 **방향**을 읽는 싸움이다 — 수마다 비킬 쪽이 다르다.

   이 보스만의 규칙 — **알과 탈피.**
     - 새끼를 부르는 대신 방 곳곳에 **알**을 낳는다. 6초 뒤 깨어나 전갈이 둘씩 나온다 — 그 전에 부수면 아무것도 안 나온다
     - 체력이 절반 아래로 내려가면 **탈피** — 모래 속으로 숨었다가(그동안은 칠 수 없다) 허물을 벗고 다른 곳에서 나온다.
       새 껍질은 빠르지만(1.35배) 아직 무르다 (받는 피해 1.4배). 벗어 둔 허물이 한동안 바닥에 남는다

     STING   꼬리 찌르기  겨눈 쪽으로 긴 띠가 깔리고, 예고가 끝나는 순간 띠 전체를 찌른다   → 옆으로 한 발
     PINCER  집게 휩쓸기  앞쪽 부채꼴을 통째로 쓸어 버린다                              → 뒤로 빠지거나 등 뒤로
     VENOM   독 뱉기      내 주변에 독 덩이가 떨어지고, 그 자리에 독 웅덩이가 남는다      → 표시 밖으로, 웅덩이 밖에서 싸운다
     EGGS    산란         방 곳곳에 알 무더기를 낳는다                                     → 깨어나기 전에 부순다

   찌르기와 독 웅덩이는 중독을 건다 (자연 회복이 멈춘다). 해독제를 마셔 두면 웅덩이를 밟고 싸울 수 있다.

   상태 흐름
     intro → idle(붙어 와서 옆걸음) → (패턴)Wind → [stingRecover | pincerRecover] → idle
     체력 절반 → molt(땅속, 칠 수 없다) → idle */

class QueenScorpion extends Boss {
  constructor(x, y) {
    super(x, y, CONFIG.bosses.queen, CONFIG.scorpion.levels);
    this.facing = 1;           // 1 오른쪽 / -1 왼쪽
    this.stepTime = 0;
    this.aim = 0;              // 찌르기·집게가 겨눈 방향
    this.aimLocked = false;    // 찌르기 예고의 끝 1/3 — 방향이 굳었다
    this.windTotal = 1;        // 지금 예고에 넣은 타이머 값 (진행도 계산용)
    this.stingsLeft = 0;       // 이어서 찌를 남은 횟수
    this.flashT = 0;           // 방금 찌른·휩쓴 자리가 번쩍이는 시간
    this.flashKind = '';
    this.strafe = Math.random() < 0.5 ? 1 : -1;   // 옆걸음 방향
    this.strafeTimer = 0;
    this.pools = [];           // 독 웅덩이 {x, y, life}
    this.poolTimer = 0;        // 웅덩이가 다시 갉아먹기까지
    this.eggs = [];            // 낳아 둔 알 무더기
    this.husk = null;          // 벗어 둔 허물 {x, y, facing, life}
    this.from = null;          // 탈피 — 숨은 자리와 나올 자리
    this.to = null;
    // 몸통 판정 — 전갈 도트(24x17 의 0.85배)를 덩치만큼 키운 것의 안쪽. 감아 올린 꼬리는 뺀다
    this.bodyW = Math.round(24 * 0.85 * this.scale * 0.78);
    this.bodyH = Math.round(17 * 0.85 * this.scale * 0.72);
    this.bodyBottom = 7;
  }

  // 여왕의 껍질은 호박빛이 아니라 검붉다 — 피 튀김·체력바도 그 색으로
  get palette() { return QueenScorpion.PALETTE; }

  // 탈피하는 동안은 모래 속이다
  get untargetable() { return this.state === 'molt'; }

  // 갓 벗은 껍질은 무르다
  damageTakenMult() { return this.phase2 ? this.spec.molt.soft : 1; }

  face(dx) { if (Math.abs(dx) > 0.5) this.facing = dx > 0 ? 1 : -1; }

  // 정해진 방향으로 걷는다. 벽에 막혀 못 움직였으면 false
  run(angle, speed, dt) {
    const bx = this.x, by = this.y;
    this.moveWithCollision(Math.cos(angle) * speed * dt, Math.sin(angle) * speed * dt);
    this.stepTime += dt * (speed / 40);
    return Math.abs(this.x - bx) + Math.abs(this.y - by) > 0.02;
  }

  think(dt, player) {
    const cfg = this.spec;
    this.checkPhase2();
    this.tick(dt);
    const speedUp = this.speedUp();
    this.flashT = Math.max(0, this.flashT - dt);
    this.eggs = this.eggs.filter(e => !e.dead);
    if (this.husk && (this.husk.life -= dt) <= 0) this.husk = null;
    // 독 덩이와 웅덩이는 상태와 무관하게 흘러간다 — 다음 수의 예고와 겹칠 수 있다
    this.updateBlasts(dt, player);
    this.updatePools(dt, player);

    switch (this.state) {
      case 'intro':
        this.squash = Math.sin(this.timer * 10) * 0.3;     // 집게를 치켜들고 으르렁댄다
        if (this.timer <= 0) this.toIdle();
        break;

      case 'idle': {
        this.squash *= Math.pow(0.02, dt);
        if (!player.dead) {
          const d = this.distanceTo(player), a = this.angleTo(player);
          this.face(player.x - this.x);
          if (d > cfg.keepDistance + 10) this.run(a, this.stats.speed * speedUp, dt);
          else {
            // 붙었으면 옆걸음으로 돈다 — 등 뒤를 잡으려는 나를 따라 돈다
            this.strafeTimer -= dt;
            if (this.strafeTimer <= 0) { this.strafe = Math.random() < 0.5 ? 1 : -1; this.strafeTimer = Util.rand(0.8, 1.8); }
            if (!this.run(a + this.strafe * Math.PI / 2, this.stats.speed * 0.45 * speedUp, dt)) this.strafe *= -1;
          }
        }
        if (this.timer <= 0) this.choose(player);
        break;
      }

      /* ── 꼬리 찌르기 ── */
      case 'stingWind': {
        const k = this.progress(this.windTotal);
        this.squash = 0.6 * k;                              // 뒤로 움츠리며 꼬리를 당긴다
        // 예고의 앞 2/3 는 나를 따라 겨누고, 끝 1/3 은 굳힌다 — 굳은 뒤에 비켜야 빗나간다
        this.aimLocked = k > 0.66;
        if (!this.aimLocked && !player.dead) { this.aim = this.angleTo(player); this.face(Math.cos(this.aim)); }
        if (this.timer <= 0) this.doSting(player);
        break;
      }

      case 'stingRecover':
        this.squash *= Math.pow(0.004, dt);
        if (this.timer > 0) break;
        if (this.stingsLeft > 0 && !player.dead) this.startSting(player, cfg.sting.gapWindup, 0.3);
        else this.toIdle();
        break;

      /* ── 집게 휩쓸기 ── */
      case 'pincerWind':
        this.squash = 0.5 * this.progress(this.windTotal);  // 몸을 일으켜 집게를 벌린다
        if (this.timer <= 0) this.doPincer(player);
        break;

      case 'pincerRecover':
        this.squash *= Math.pow(0.004, dt);
        if (this.timer <= 0) this.toIdle();
        break;

      /* ── 독 뱉기 ── */
      case 'venomWind':
        this.squash = 0.45 * this.progress(this.windTotal); // 꼬리를 치켜든다
        if (this.timer <= 0) { this.spitVenom(player); this.toIdle(); }
        break;

      /* ── 산란 ── */
      case 'eggsWind':
        this.squash = -0.5 * this.progress(this.windTotal); // 납작 엎드린다
        if (this.timer <= 0) { this.layEggs(player); this.toIdle(); }
        break;

      /* ── 탈피 — 모래 속을 지나 다른 곳에서 새 껍질로 나온다 ── */
      case 'molt': {
        const k = this.progress(this.spec.molt.time);
        this.x = Util.lerp(this.from.x, this.to.x, k);
        this.y = Util.lerp(this.from.y, this.to.y, k);
        if (Math.random() < 0.5) FX.burst(this.x, this.y + 4, 1, ['#e6d191', '#c9b06e'], { speed: 24, life: 0.4, gravity: 50, size: 1 });
        if (this.timer <= 0) this.emerge();
        break;
      }
    }

    if (this.state !== 'molt') this.touchPlayer(player, cfg.contactCooldown);
  }

  /* 탈피 — 허물을 남기고 모래 속으로. 내게서 먼 곳으로 가서 나온다 (하던 수는 그대로 끊긴다) */
  onPhase2() {
    const player = Game.player, F = this.floorRect();
    this.husk = { x: this.x, y: this.y, facing: this.facing, life: 9 };
    this.from = { x: this.x, y: this.y };
    let best = { x: this.x, y: this.y }, bd = -1;
    for (let i = 0; i < 24; i++) {
      const x = Util.rand(F.x0 + 40, F.x1 - 40), y = Util.rand(F.y0 + 30, F.y1 - 30);
      if (!World.isFreeSpot(x, y, 16)) continue;
      const d = player.dead ? 0 : Util.dist(x, y, player.x, player.y);
      if (d > 90 && d < 220 && d > bd) { bd = d; best = { x: x, y: y }; }
    }
    this.to = best;
    this.state = 'molt';
    this.timer = this.spec.molt.time;
    this.stingsLeft = 0;
    this.flashT = 0;
    this.warn = 0;
    FX.burst(this.x, this.y + 2, 26, ['#e6d191', '#c9b06e', '#ffffff'], { speed: 90, life: 0.6, gravity: 50 });
    Sound.play('caveIn');
  }

  emerge() {
    this.x = this.to.x; this.y = this.to.y;
    this.speedMult = this.spec.molt.speed;
    this.phaseColor = '#ff9a8a';
    this.squash = 0.7;
    FX.addShake(6);
    FX.burst(this.x, this.y, 34, ['#e6d191', '#c9b06e', QueenScorpion.PALETTE.n, '#ffffff'], { speed: 120, life: 0.7, gravity: 60 });
    FX.ring(this.x, this.y + 2, 30, '#ffe0a0');
    Sound.play('quake');
    this.toIdle();
  }

  /* 알을 몇 개 더 낳을 수 있나 — 지금 있는 전갈에 알에서 나올 전갈까지 쳐서 cap 마리까지만.
     내버려 둬도 방이 전갈로 메워지지는 않는다 */
  eggRoom() {
    const cfg = this.spec.eggs;
    const others = this.minionCount() - this.eggs.length;
    return Math.min(cfg.max - this.eggs.length, Math.floor((cfg.cap - others - this.eggs.length * cfg.brood) / cfg.brood));
  }

  // 다음 수를 고른다 — 멀리 있으면 집게는 닿지 않으니 빼고, 알이 넉넉하면 더 낳지 않는다
  choose(player) {
    const cfg = this.spec;
    const names = ['sting', 'venom'];
    if (this.distanceTo(player) < cfg.pincer.radius + 14) names.push('pincer');
    if (this.eggRoom() > 0) names.push('eggs');
    const pick = this.pickPattern(names);
    this.windTotal = cfg[pick].windup;
    this.aim = this.angleTo(player);
    this.aimLocked = false;
    this.face(Math.cos(this.aim));
    if (pick === 'sting') this.stingsLeft = this.byPhase(cfg.sting.count);
  }

  startSting(player, windup, warn) {
    this.state = 'stingWind';
    this.timer = windup;
    this.windTotal = windup;
    this.warn = warn;
    this.aim = this.angleTo(player);
    this.aimLocked = false;
  }

  // 꼬리가 뻗는다 — 띠 전체를 한 번에 찌른다. 맞으면 독이 오른다
  doSting(player) {
    const cfg = this.spec.sting, a = this.aim;
    this.stingsLeft--;
    this.flashT = 0.16; this.flashKind = 'sting';
    this.squash = -0.9;                                     // 앞으로 길게 뻗는다
    FX.addShake(4);
    Sound.play('stab');
    // 꼬리가 지나간 자리를 따라 독이 튄다
    for (let d = 16; d <= cfg.reach; d += 14) {
      FX.burst(this.x + Math.cos(a) * d, this.y + Math.sin(a) * d - 3, 2, ['#9dff4a', '#e8ffd0', '#ffffff'],
        { speed: 26, life: 0.3, gravity: 30, size: 1 });
    }
    FX.spark(this.x + Math.cos(a) * cfg.reach, this.y + Math.sin(a) * cfg.reach - 3, a, true);
    if (!player.dead && this.inBand(player, this.x, this.y, a, cfg.reach, cfg.width / 2)) {
      const before = player.hp;
      player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), this.x, this.y);
      if (player.hp < before) Status.apply(player, 'poison', this.stats.atk * CONFIG.status.monsterPoison, this);
    }
    this.state = 'stingRecover';
    this.timer = this.stingsLeft > 0 ? 0.22 : cfg.recover;  // 이어 찌를 땐 곧바로, 마지막엔 꼬리를 거두는 빈틈
  }

  // 집게가 앞쪽 부채꼴을 쓸고 지나간다
  doPincer(player) {
    const cfg = this.spec.pincer;
    this.flashT = 0.18; this.flashKind = 'pincer';
    this.squash = -0.7;
    FX.addShake(5);
    Sound.play('cleave');
    // 집게가 쓸고 간 호 — 바깥 가장자리를 따라 흙이 튄다
    for (let i = 0; i <= 8; i++) {
      const a = this.aim - cfg.half + (i / 8) * cfg.half * 2;
      FX.burst(this.x + Math.cos(a) * cfg.radius * 0.85, this.y + Math.sin(a) * cfg.radius * 0.85, 2,
        ['#cbbfa2', '#8f7854', '#ffffff'], { speed: 40, life: 0.35, gravity: 60, size: 1 });
    }
    if (!player.dead && this.inFan(player, this.x, this.y, this.aim, cfg.half, cfg.radius)) {
      player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), this.x, this.y);
    }
    this.state = 'pincerRecover';
    this.timer = cfg.recover;
  }

  // 독 덩이 — 첫 발은 반드시 발밑, 나머지는 그 둘레에. 터진 자리마다 웅덩이가 남는다
  spitVenom(player) {
    const cfg = this.spec.venom, F = this.floorRect();
    const n = this.byPhase(cfg.count);
    const dmg = Math.round(this.stats.atk * cfg.damageMult);
    for (let i = 0; i < n; i++) {
      const r = i === 0 ? 0 : Util.rand(cfg.radius * 1.2, cfg.scatter), a = Math.random() * Math.PI * 2;
      const x = Util.clamp(player.x + Math.cos(a) * r, F.x0 + 10, F.x1 - 10);
      const y = Util.clamp(player.y + Math.sin(a) * r, F.y0 + 10, F.y1 - 10);
      this.addBlast(x, y, cfg.delay + i * 0.07, cfg.radius, dmg, {
        colors: ['#7dff8a', '#3fa347', '#e8ffd0'], quiet: i > 0,
        then: (b) => this.addPool(b.x, b.y),
      });
    }
    this.squash = -0.5;
    FX.burst(this.x, this.y - 14, 14, ['#7dff8a', '#3fa347', '#e8ffd0'], { speed: 80, life: 0.5, gravity: -30 });
    Sound.play('spit');
  }

  addPool(x, y) {
    this.pools.push({ x: x, y: y, life: this.spec.venom.pool });
    if (this.pools.length > 12) this.pools.shift();   // 방이 통째로 독밭이 되지는 않게
  }

  /* 독 웅덩이 — 밟고 있는 동안 독이 오르고 조금씩 갉아먹는다.
     상태이상과 같은 규칙으로 깎는다 (무적 시간을 주지 않고, 이것만으로는 죽지 않는다).
     대시로 지나가는 순간은 봐주고, 해독제를 마셨으면 아예 건드리지 못한다 */
  updatePools(dt, player) {
    const cfg = this.spec.venom;
    this.poolTimer = Math.max(0, this.poolTimer - dt);
    let inside = false;
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const z = this.pools[i];
      z.life -= dt;
      if (z.life <= 0) { this.pools.splice(i, 1); continue; }
      if (!player.dead && Util.dist(player.x, player.y, z.x, z.y) < cfg.radius) inside = true;
      // 웅덩이에서 독 거품이 오른다
      if (Math.random() < 0.06) FX.burst(z.x + Util.rand(-cfg.radius, cfg.radius) * 0.7, z.y + Util.rand(-6, 6), 1,
        ['#7dff8a', '#c8ff8a'], { speed: 6, life: 0.5, gravity: -22, size: 1 });
    }
    if (!inside || this.poolTimer > 0 || player.dashIFrames > 0 || player.wardTimer > 0) return;
    this.poolTimer = cfg.poolTick;
    Status.apply(player, 'poison', this.stats.atk * CONFIG.status.monsterPoison, this);
    Status.hurt(player, Math.max(1, Math.round(this.stats.atk * cfg.poolMult)), Status.spec('poison'), true, this);
  }

  /* 산란 — 방 곳곳에 알 무더기. 나와 여왕에게서 조금 떨어진 빈자리에.
     화면 밖에 떨어져 모르는 새 깨어나는 일이 없게, 내 둘레 화면 안쪽에만 낳는다 */
  layEggs(player) {
    const cfg = this.spec.eggs, F = this.floorRect();
    const n = Math.min(this.byPhase(cfg.count), this.eggRoom());
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 40; tries++) {
        const x = Util.rand(F.x0 + 24, F.x1 - 24), y = Util.rand(F.y0 + 22, F.y1 - 18);
        const dq = Util.dist(x, y, this.x, this.y);
        if (dq < 50 || dq > 190) continue;
        if (!player.dead && (Util.dist(x, y, player.x, player.y) < 44
          || Math.abs(x - player.x) > CONFIG.VIEW_W / 2 - 24 || Math.abs(y - player.y) > CONFIG.VIEW_H / 2 - 22)) continue;
        if (this.eggs.some(e => Util.dist(e.x, e.y, x, y) < 40)) continue;
        if (!World.isFreeSpot(x, y, 10)) continue;
        const egg = new ScorpionEggs(this, x, y, Math.round(this.maxHp * cfg.hp));
        this.eggs.push(egg);
        Game.enemies.push(egg);
        // 여왕에게서 알 자리까지 모래가 튄다 — 어디에 낳았는지 눈으로 따라갈 수 있게
        for (let k = 0.25; k < 1; k += 0.25) {
          FX.burst(Util.lerp(this.x, x, k), Util.lerp(this.y, y, k), 2, ['#e6d191', '#f2e6c8'], { speed: 20, life: 0.35, gravity: 40, size: 1 });
        }
        FX.burst(x, y, 10, ['#f2e6c8', '#e6d191', QueenScorpion.PALETTE.M], { speed: 50, life: 0.45 });
        break;
      }
    }
    FX.addShake(3);
    Sound.play('split');
  }

  // 바닥 예고 — 허물, 웅덩이, 독 덩이가 떨어질 자리, 찌를 띠, 휩쓸 부채꼴, 숨어 가는 모래 둔덕
  drawGround(ctx, cam) {
    const cfg = this.spec;
    if (this.husk) {
      // 벗어 둔 허물 — 희뿌연 빈 껍질 (천천히 사라진다)
      const h = this.husk;
      let cv = Creatures.scorpion(Math.round(24 * 0.85 * this.scale), Math.round(17 * 0.85 * this.scale), 0, 'walk', true, true);
      if (h.facing < 0) cv = Creatures.flip(cv);
      ctx.globalAlpha = 0.32 * Math.min(1, h.life / 1.5);
      Creatures.blit(ctx, cv, Math.round(h.x - cam.x), Math.round(h.y - cam.y));
      ctx.globalAlpha = 1;
    }
    for (const z of this.pools) this.drawPuddle(ctx, cam, z.x, z.y, cfg.venom.radius, z.life, '#4fbf3a', '#c8ff8a');
    this.drawBlasts(ctx, cam);
    if (this.state === 'molt') {
      const sx = Math.round(this.x - cam.x), sy = Math.round(this.y - cam.y);
      const wob = Math.round(Math.sin(World.time * 14) * 2);
      Creatures.blit(ctx, Creatures.wormMound(30), sx + wob, sy);
      return;
    }
    if (this.state === 'stingWind') {
      this.drawBand(ctx, cam, this.x, this.y, this.aim, cfg.sting.reach, cfg.sting.width, this.aimLocked);
    } else if (this.state === 'pincerWind') {
      this.drawFan(ctx, cam, this.x, this.y, this.aim, cfg.pincer.half, cfg.pincer.radius, this.timer < 0.2);
    }
    if (this.flashT <= 0) return;
    // 방금 찌른·휩쓴 자리 — 하얗게 번쩍였다 사라진다
    if (this.flashKind === 'pincer') {
      this.drawFan(ctx, cam, this.x, this.y, this.aim, cfg.pincer.half, cfg.pincer.radius, false, this.flashT / 0.18);
      return;
    }
    ctx.save();
    ctx.translate(Math.round(this.x - cam.x), Math.round(this.y + 2 - cam.y));
    ctx.rotate(this.aim);
    ctx.globalAlpha = (this.flashT / 0.16) * 0.85;
    ctx.fillStyle = '#c8ff8a';
    ctx.fillRect(0, -3, cfg.sting.reach, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, -1, cfg.sting.reach, 2);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  drawBody(ctx, sx, sy) {
    if (this.state === 'molt') return;   // 모래 속 — 둔덕은 drawGround 가 그린다
    const frame = this.state === 'idle' ? Math.floor(this.stepTime * 8) % 4 : 0;
    const winding = this.state === 'stingWind' || this.state === 'pincerWind' || this.state === 'venomWind';
    const pose = this.flashT > 0 ? 'sting' : (winding ? 'windup' : 'walk');
    // 눌림/늘어남 — 예고에서 움츠리고(좁고 높게) 찌를 때 길어진다(넓고 낮게). 그 크기로 새로 그린다
    const sq = this.squash;
    const W = Math.round(24 * 0.85 * this.scale * (1 - sq * 0.13)), H = Math.round(17 * 0.85 * this.scale * (1 + sq * 0.1));
    let cv = Creatures.scorpion(W, H, frame, pose, this.hurtFlash > 0, true);   // 여왕 — 검붉은 껍질, 가시 왕관, 큰 집게
    if (this.facing < 0) cv = Creatures.flip(cv);
    this.drawShadow(ctx, sx, sy, 8 * this.scale);
    const topY = Creatures.blit(ctx, cv, sx, sy);
    // 갓 벗은 새 껍질 — 희게 번들거린다 (무르다는 표시)
    if (this.phase2 && this.hurtFlash <= 0) {
      let sheen = Creatures.scorpion(W, H, frame, pose, true, true);
      if (this.facing < 0) sheen = Creatures.flip(sheen);
      ctx.globalAlpha = 0.16 + Math.abs(Math.sin(World.time * 3)) * 0.12;
      Creatures.blit(ctx, sheen, sx, sy);
      ctx.globalAlpha = 1;
    }
    if (this.warn > 0) this.drawWarning(ctx, sx, topY + 2, 1 - this.warn / 0.6);
  }
}

QueenScorpion.PALETTE = { m: '#4a1220', M: '#b8283c', n: '#ff9a8a' };

/* 전갈 알 무더기 — 여왕이 낳는다. hatch 초 뒤 깨어나 전갈이 나온다. 깨어나기 전에 부수면 아무것도 안 나온다.
   깨어날 때가 다가올수록 떨림이 커지고 금이 간다 */
class ScorpionEggs extends BossMinion {
  constructor(owner, x, y, hp) {
    super(owner, x, y, hp, { scale: 1.4 });
    this.age = 0;
    this.hatchAt = owner.spec.eggs.hatch;
  }

  think(dt) {
    this.age += dt;
    if (this.age < this.hatchAt) return;
    // 깨어난다 — 전갈이 나오고 껍데기만 남는다
    const cfg = this.owner.spec.eggs, lv = Math.max(1, this.owner.level - cfg.levelBelow);
    for (let i = 0; i < cfg.brood; i++) {
      const a = Math.random() * Math.PI * 2;
      const x = this.x + Math.cos(a) * 6, y = this.y + Math.sin(a) * 4;
      const s = new Scorpion(World.isFreeSpot(x, y, 6) ? x : this.x, World.isFreeSpot(x, y, 6) ? y : this.y, lv);
      Game.enemies.push(s);
    }
    FX.burst(this.x, this.y - 3, 16, ['#f2e6c8', '#c9b06e', QueenScorpion.PALETTE.M], { speed: 60, life: 0.5 });
    Sound.play('split');
    this.vanish();
  }

  // 0 매끈함 / 1 금 / 2 크게 갈라짐
  stage() { const k = this.age / this.hatchAt; return k < 0.55 ? 0 : (k < 0.82 ? 1 : 2); }

  drawBody(ctx, sx, sy) {
    const st = this.stage(), k = this.age / this.hatchAt;
    const wob = st === 0 ? 0 : Math.round(Math.sin(this.age * (st === 2 ? 46 : 22)) * (st === 2 ? 1.5 : 1));
    const cv = ScorpionEggs.art(this.hurtFlash > 0, st);
    this.drawShadow(ctx, sx, sy, 10);
    const top = Creatures.blit(ctx, cv, sx + wob, sy);
    // 깨어날 때까지 남은 시간 — 알 아래 가는 막대가 줄어든다
    if (k > 0.3) {
      const w = 14, x = sx - 7, y = sy + 9;
      ctx.fillStyle = '#17110d'; ctx.fillRect(x - 1, y - 1, w + 2, 3);
      ctx.fillStyle = st === 2 ? '#ff6b6b' : '#ffd27a';
      ctx.fillRect(x, y, Math.max(1, Math.round(w * (1 - k))), 1);
    }
    this.drawLabel(ctx, sx, top);
  }

  /* 그림 — 모래에 반쯤 묻힌 알 셋. 껍질은 희고 윤기가 돌며, 속에 웅크린 새끼가 붉게 비친다.
     겹친 알끼리는 어두운 테두리로 갈라 보이게 한다. 단계마다 금이 늘고 속이 더 짙어진다 */
  static art(flash, st) {
    return Creatures.get(['qegg2', flash ? 1 : 0, st].join(':'), () => {
      const p = new Pix(24, 18);
      for (let x = 1; x < 23; x++) for (let y = 13; y < 18; y++) {
        const nx = (x + 0.5 - 12) / 10.5, ny = (y + 0.5 - 15.5) / 2.4;
        if (nx * nx + ny * ny <= 1) p.set(x, y, (x * 3 + y) % 4 ? '#c9b06e' : '#e6d191');
      }
      const shell = ['#8a6a48', '#bfa078', '#dcc8a4', '#f2e8d0', '#fffaf0'];   // 어두운 쪽 → 밝은 쪽
      const inner = st === 2 ? 0.62 : (st === 1 ? 0.48 : 0.36);
      const egg = (cx, cy, rx, ry) => {
        for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
          for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
            const nx = (x + 0.5 - cx) / (rx + 1), ny = (y + 0.5 - cy) / (ry + 1);
            if (nx * nx + ny * ny <= 1) p.set(x, y, '#4a3020');
          }
        }
        for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
          for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
            const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, d = nx * nx + ny * ny;
            if (d > 1) continue;
            // 빛은 왼쪽 위에서
            const lit = Util.clamp(0.6 - nx * 0.3 - ny * 0.4 - d * 0.3, 0, 0.999);
            let c = shell[Math.floor(lit * shell.length)];
            // 속이 비친다 — 아래쪽에 웅크린 새끼
            const ex = (x + 0.5 - cx) / (rx * 0.6), ey = (y + 0.5 - (cy + ry * 0.22)) / (ry * 0.52);
            if (ex * ex + ey * ey <= 1) c = Art.mix(c, '#8a2a30', inner);
            p.set(x, y, c);
          }
        }
        p.set(Math.round(cx - rx * 0.45), Math.round(cy - ry * 0.55), '#ffffff');   // 윤기
      };
      egg(12, 7.5, 3.4, 4.4);      // 뒤
      egg(6.5, 10, 3.7, 4.7);      // 앞 왼쪽
      egg(17.5, 10, 3.7, 4.7);     // 앞 오른쪽
      const crack = '#2a1810';
      if (st >= 1) [[17, 7], [18, 8], [17, 9], [18, 10]].forEach(([x, y]) => p.set(x, y, crack));
      if (st >= 2) [[5, 7], [6, 8], [5, 9], [11, 4], [12, 5], [11, 6], [19, 11], [20, 12]].forEach(([x, y]) => p.set(x, y, crack));
      return Creatures.finish(p, flash);
    });
  }
}
