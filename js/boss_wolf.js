'use strict';

/* 우두머리 늑대 — 숲 둘째 보스 (동굴 '늑대 굴').

   이 보스만의 규칙 — **무리가 우두머리를 지킨다.**
     - 늑대 둘을 거느리고 나온다. 무리가 하나라도 살아 있으면 우두머리는 받는 피해가 60% 준다
       (발밑에 은빛 고리, 무리와 점선으로 이어져 있다). 그래서 무리부터 잡는 것이 정석이다
     - 우두머리가 돌진하면 가까운 무리도 함께 덮친다
     - 무리를 다 잡으면 '외톨이' — 패턴이 빨라지고 앞을 두 번 할퀸다.
       외톨이는 가끔 길게 울부짖어 무리를 다시 부르는데, **우는 동안 세게 때리면 끊긴다**
     단계를 정하는 것은 체력이 아니라 무리다 (무리를 다시 부르면 다시 무리를 거느린 우두머리가 된다)

     LUNGE   돌진     — 직선으로 쏜살같이 달려든다. 벽에 부딪히면 휘청 (빈틈)
     POUNCE  덮치기   — 뛰어올라 예고가 끝난 순간의 내 자리에 떨어진다
     CIRCLE  돌기     — 주위를 빙 돌다가 짧은 예고로 곧바로 돌진
     REND    할퀴기   — 외톨이일 때만. 앞쪽 부채꼴을 두 번. 방향은 예고 시작에 정해진다 (비키면 피한다)
                        (예전의 '세 번 연속 돌진'은 셋째를 피할 길이 없어서 12-14 에 이것으로 바꿨다)
     HOWL    울부짖음 — 외톨이일 때만. 무리를 다시 부른다 (끊을 수 있다) */

class AlphaWolf extends Boss {
  constructor(x, y) {
    super(x, y, CONFIG.bosses.wolf, CONFIG.wolf.levels);
    this.facing = 1;         // 1 오른쪽 / -1 왼쪽
    this.stepTime = 0;       // 다리 움직임
    this.lungeDir = 0;
    this.lungesLeft = 0;     // 돌진 남은 횟수
    this.aim = 0;            // 할퀴기가 겨눈 방향 (예고 시작에 정해진다)
    this.rendsLeft = 0;      // 할퀴기 남은 횟수
    this.flashT = 0;         // 방금 할퀸 자리가 번쩍이는 시간
    this.airHeight = 0;
    this.target = { x: x, y: y };
    this.circleDir = 1;      // 도는 방향
    this.pack = [];          // 거느린 늑대들
    this.packCalled = false; // 무리를 한 번이라도 불렀는가 (등장 직후에는 아직 없다)
    this.howlCool = this.spec.howl.cooldown * 0.5;
    this.howlHit = 0;        // 울부짖는 동안 받은 피해 — 넘치면 끊긴다
    this.wasLone = false;    // 한 번이라도 외톨이가 된 적이 있는가 (처음만 크게 알린다)
    this.guardTip = 0;       // '무리가 지킨다' 글자를 너무 자주 띄우지 않게
    // 몸통 판정 — 늑대 몸(28x20)을 덩치만큼 키운 것의 안쪽. 아랫단은 y+7
    this.bodyW = Math.round(28 * this.scale * 0.85);
    this.bodyH = Math.round(20 * this.scale * 0.9);
    this.bodyBottom = 7;
  }

  packAlive() {
    let n = 0;
    for (const w of this.pack) if (!w.dead) n++;
    return n;
  }

  // 무리가 살아 있으면 덜 아프다
  damageTakenMult() {
    return this.packAlive() > 0 ? 1 - this.spec.pack.guard : 1;
  }

  // 무리 상태가 단계를 정한다 — 무리가 있으면 '무리 N마리', 다 잡으면 '외톨이'
  updateStance() {
    this.pack = this.pack.filter(w => !w.dead);
    const alive = this.pack.length, lone = this.packCalled && alive === 0;
    if (lone && !this.phase2) {
      // 무리를 잃었다 — 처음엔 크게, 다시 부른 무리를 또 잃었을 때는 짧게 알린다
      FX.number(this.x, this.y - 30, '외톨이!', '#ff6b6b', true);
      Sound.play(this.wasLone ? 'growl' : 'roar');
      if (!this.wasLone) {
        FX.addShake(7);
        FX.flash('#ff3b3b', 0.25, 0.35);
        const pal = this.palette;
        FX.burst(this.x, this.y, 26, [pal.M, pal.n, '#ffffff'], { speed: 90, life: 0.6 });
      }
      this.wasLone = true;
      // 외톨이가 되자마자 무리를 다시 부르지는 않는다 — 외톨이 시간을 겪게 한다
      this.howlCool = Math.max(this.howlCool, this.spec.howl.cooldown * 0.6);
    }
    this.phase2 = lone;
    this.speedMult = lone ? this.spec.lone.speed : 1;
    this.phaseName = lone ? '외톨이' : (alive ? '무리 ' + alive + '마리' : '');
    this.phaseColor = lone ? '#ff6b6b' : '#c2cddb';
  }

  // 바닥 예고 — 돌진은 경로를, 덮치기는 떨어질 자리를. 무리가 지키는 동안은 은빛 고리와 무리로 이어진 점선
  drawGround(ctx, cam) {
    const cfg = this.spec, player = Game.player;
    const alive = this.pack.filter(w => !w.dead);
    if (alive.length && this.state !== 'pounceAir') {
      ctx.fillStyle = 'rgba(214,224,236,0.6)';
      const steps = 30, r = this.bodyW * 0.55;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2 + World.time * 1.5;
        ctx.fillRect(Math.round(this.x - cam.x + Math.cos(a) * r), Math.round(this.y + 5 - cam.y + Math.sin(a) * r * 0.4), 1, 1);
      }
      ctx.fillStyle = 'rgba(214,224,236,0.32)';
      for (const w of alive) {
        const dx = w.x - this.x, dy = w.y - this.y, d = Math.hypot(dx, dy);
        for (let k = 10; k < d - 6; k += 7) ctx.fillRect(Math.round(this.x + dx * k / d - cam.x), Math.round(this.y + dy * k / d - cam.y + 4), 1, 1);
      }
    }
    if (this.state === 'lungeWind') this.drawPathBand(ctx, cam, this.lungeDir, this.bodyH * 0.8);
    else if (this.state === 'pounceWind' && !player.dead) this.drawLandingCircle(ctx, cam, player.x, player.y, cfg.pounce.radius, false);
    else if (this.state === 'pounceAir') this.drawLandingCircle(ctx, cam, this.target.x, this.target.y, cfg.pounce.radius, true);
    else if (this.state === 'rendWind') this.drawFan(ctx, cam, this.x, this.y, this.aim, cfg.rend.half, cfg.rend.radius, this.timer < 0.2);
    if (this.flashT > 0) this.drawFan(ctx, cam, this.x, this.y, this.aim, cfg.rend.half, cfg.rend.radius, false, this.flashT / 0.18);
  }

  face(dx) { if (Math.abs(dx) > 0.5) this.facing = dx > 0 ? 1 : -1; }

  // 정해진 방향으로 달린다. 벽에 막혀 못 움직이면 false
  run(angle, speed, dt) {
    const before = this.x + this.y;
    this.moveWithCollision(Math.cos(angle) * speed * dt, Math.sin(angle) * speed * dt);
    this.face(Math.cos(angle));
    this.stepTime += dt * (speed / 60);
    return Math.abs((this.x + this.y) - before) > 0.05;
  }

  think(dt, player) {
    const cfg = this.spec;
    this.updateStance();
    this.tick(dt);
    this.howlCool = Math.max(0, this.howlCool - dt);
    this.guardTip = Math.max(0, this.guardTip - dt);
    this.flashT = Math.max(0, this.flashT - dt);
    const speedUp = this.speedUp();

    switch (this.state) {
      case 'intro':
        this.squash = -0.3 + Math.sin(this.timer * 8) * 0.1;
        if (this.timer <= 0) { this.callPack(cfg.pack.start); this.toIdle(); }
        break;

      case 'idle': {
        this.squash *= Math.pow(0.02, dt);
        // 적당한 거리를 유지하며 서성인다 — 너무 멀면 다가오고 너무 가까우면 물러난다
        if (!player.dead) {
          const d = this.distanceTo(player), a = this.angleTo(player);
          if (d > cfg.keepDistance + 12) this.run(a, this.stats.speed * speedUp, dt);
          else if (d < cfg.keepDistance - 12) this.run(a + Math.PI, this.stats.speed * 0.7 * speedUp, dt);
          else this.face(player.x - this.x);
        }
        if (this.timer <= 0) this.choose();
        break;
      }

      /* ── 돌진 ── */
      case 'lungeWind':
        this.squash = -0.35 * this.windProgress('lunge');
        if (!player.dead) { this.lungeDir = this.angleTo(player); this.face(Math.cos(this.lungeDir)); }
        if (this.timer <= 0) {
          this.state = 'lunge';
          this.timer = this.byPhase(cfg.lunge.time);
          this.lungesLeft--;
          this.rallyPack(player);   // 무리도 함께 덮친다
          Sound.play('growl');
          FX.burst(this.x, this.y + 6, 8, ['#cbbfa2', '#8f7854'], { speed: 40, life: 0.3, gravity: 60, size: 1 });
        }
        break;

      case 'lunge': {
        this.squash = 0.18;
        const moved = this.run(this.lungeDir, cfg.lunge.speed * speedUp, dt);
        this.touchPlayer(player, cfg.contactCooldown, Math.round(this.stats.atk * cfg.lunge.damageMult));
        if (!moved) {
          // 벽에 부딪혔다 — 휘청이는 동안이 때릴 기회
          FX.addShake(5);
          FX.burst(this.x, this.y, 12, ['#cbbfa2', '#8f7854'], { speed: 60, life: 0.4 });
          Sound.play('slam');
          this.state = 'lungeRecover';
          this.timer = cfg.lunge.recover * 1.3;
          this.lungesLeft = 0;
        } else if (this.timer <= 0) {
          if (this.lungesLeft > 0) {
            // 연속 돌진 — 짧게 방향을 고쳐 잡고 다시 온다
            this.state = 'lungeWind';
            this.timer = cfg.lunge.gapWindup;
            this.warn = 0.3;
          } else {
            this.state = 'lungeRecover';
            this.timer = cfg.lunge.recover;
          }
        }
        break;
      }

      case 'lungeRecover':
        this.squash = -0.2 * Math.max(0, this.timer) / (cfg.lunge.recover / speedUp);
        if (this.timer <= 0) this.toIdle();
        break;

      /* ── 덮치기 ── */
      case 'pounceWind':
        this.squash = -0.45 * this.windProgress('pounce');
        if (!player.dead) this.face(player.x - this.x);
        if (this.timer <= 0) {
          this.target = { x: player.x, y: player.y };
          this.state = 'pounceAir';
          this.timer = cfg.pounce.air;
        }
        break;

      case 'pounceAir': {
        const p = 1 - Math.max(0, this.timer) / (cfg.pounce.air / speedUp);
        this.airHeight = Math.sin(p * Math.PI) * 34;
        this.squash = 0.25;
        this.x = Util.lerp(this.x, this.target.x, Math.min(1, dt * 8));
        this.y = Util.lerp(this.y, this.target.y, Math.min(1, dt * 8));
        this.face(this.target.x - this.x);
        if (this.timer <= 0) this.landPounce(player);
        break;
      }

      case 'pounceLand':
        this.squash = -0.35 * Math.max(0, this.timer) / (cfg.pounce.recover / speedUp);
        if (this.timer <= 0) this.toIdle();
        break;

      /* ── 울부짖음 — 고개를 들고 길게 운다. 이때 세게 때리면 끊긴다 ── */
      case 'howlWind':
        this.squash = 0.3 * this.windProgress('howl');
        if (Math.random() < 0.3) FX.burst(this.x + this.facing * 14, this.y - 26, 1, ['#ffffff', '#c2cddb'], { speed: 20, life: 0.4, gravity: -30, size: 1 });
        if (this.timer <= 0) {
          this.callPack(cfg.howl.count);
          this.howlCool = cfg.howl.cooldown;
          FX.addShake(4);
          FX.ring(this.x, this.y - 6, 16, '#ffffff');
          this.toIdle();
        }
        break;

      /* ── 할퀴기 — 웅크렸다가 앞쪽 부채꼴을 할퀸다. 예고 동안 방향은 그대로 (따라오지 않는다) ── */
      case 'rendWind':
        this.squash = -0.3;
        if (this.timer <= 0) this.strikeRend(player);
        break;

      case 'rendRecover':
        this.squash *= Math.pow(0.05, dt);
        if (this.timer <= 0) {
          if (this.rendsLeft > 0) this.startRend(player, cfg.rend.gapWindup);
          else this.toIdle();
        }
        break;

      case 'stagger':   // 울부짖음이 끊겨 휘청인다
        this.squash = -0.3;
        if (this.timer <= 0) this.toIdle();
        break;

      /* ── 돌기 ── */
      case 'circle': {
        if (!player.dead) {
          // 플레이어를 중심으로 원을 그리며 달린다 — 원 위의 목표점을 향해 계속 움직인다
          const a = this.angleTo(player) + Math.PI;
          const want = a + this.circleDir * 0.9;
          const tx = player.x + Math.cos(want) * cfg.circle.radius;
          const ty = player.y + Math.sin(want) * cfg.circle.radius;
          const moved = this.run(Math.atan2(ty - this.y, tx - this.x), cfg.circle.speed * speedUp, dt);
          if (!moved) this.circleDir *= -1;
        }
        if (this.timer <= 0) {
          // 돌다가 바로 돌진 — 예고는 짧다
          this.lungesLeft = 1;
          this.state = 'lungeWind';
          this.timer = cfg.lunge.gapWindup;
          this.warn = 0.3;
        }
        break;
      }
    }

    if (this.state !== 'pounceAir' && this.state !== 'lunge') {
      this.touchPlayer(player, cfg.contactCooldown);
    }
  }

  // 다음 수 — 할퀴기는 외톨이일 때만, 울부짖음은 외톨이이고 쿨이 찼을 때만
  choose() {
    const cfg = this.spec, names = ['lunge', 'pounce', 'circle'];
    if (this.phase2) names.push('rend');
    if (this.phase2 && this.howlCool <= 0) names.push('howl');
    const pick = this.pickPattern(names);
    if (pick === 'lunge') this.lungesLeft = this.byPhase(cfg.lunge.count);
    if (pick === 'rend') { this.rendsLeft = cfg.rend.count; this.startRend(Game.player, cfg.rend.windup); }
    if (pick === 'circle') { this.circleDir = Math.random() < 0.5 ? 1 : -1; this.state = 'circle'; this.timer = cfg.circle.time; this.warn = 0; }
    if (pick === 'howl') { this.howlHit = 0; Sound.play('growl'); }
  }

  toIdle() {
    super.toIdle();
    this.airHeight = 0;
  }

  // 무리를 부른다 — 우두머리 둘레의 빈자리에서 곧장 달려든다
  callPack(n) {
    const lv = Math.max(1, this.level - this.spec.pack.levelBelow);   // 울부짖어 부르는 무리도 같은 레벨
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 12; tries++) {
        const a = Math.random() * Math.PI * 2, r = Util.rand(30, 64);
        const x = this.x + Math.cos(a) * r, y = this.y + Math.sin(a) * r;
        if (!World.isFreeSpot(x, y, 9)) continue;
        const w = new Wolf(x, y, lv);
        w.state = 'chase';
        Game.enemies.push(w);
        this.pack.push(w);
        FX.burst(x, y, 10, ['#c2cddb', '#6d7a8c', '#ffffff'], { speed: 50, life: 0.4 });
        break;
      }
    }
    this.packCalled = true;
    Sound.play('howl');
  }

  // 우두머리가 돌진하는 순간, 가까이 있는 무리도 나를 향해 웅크렸다 덮친다 (조금씩 어긋나게)
  rallyPack(player) {
    if (player.dead) return;
    for (const w of this.pack) {
      if (w.dead || (w.state !== 'chase' && w.state !== 'wander')) continue;
      if (Util.dist(w.x, w.y, this.x, this.y) > this.spec.pack.rally) continue;
      w.state = 'windup';
      w.timer = CONFIG.wolf.windup * Util.rand(0.5, 0.9);
      w.lungeDir = Math.atan2(player.y - w.y, player.x - w.x);
      w.facing = Math.cos(w.lungeDir) >= 0 ? 1 : -1;
    }
  }

  // 할퀴기 예고 — 지금 내 쪽을 겨누고, 예고가 끝날 때까지 그 방향을 지킨다
  startRend(player, windup) {
    if (player && !player.dead) { this.aim = this.angleTo(player); this.face(Math.cos(this.aim)); }
    this.state = 'rendWind';
    this.timer = windup;
    this.warn = 0.6;
    Sound.play('growl');
  }

  // 할퀸다 — 그 순간 부채꼴 안에 있으면 맞는다
  strikeRend(player) {
    const cfg = this.spec.rend;
    this.rendsLeft--;
    this.flashT = 0.18;
    this.squash = 0.2;
    FX.addShake(3);
    Sound.play('hit');
    if (!player.dead && this.inFan(player, this.x, this.y, this.aim, cfg.half, cfg.radius)) {
      player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), this.x, this.y);
    }
    this.state = 'rendRecover';
    this.timer = this.rendsLeft > 0 ? cfg.gap : cfg.recover;
  }

  landPounce(player) {
    const cfg = this.spec;
    this.airHeight = 0;
    this.state = 'pounceLand';
    this.timer = cfg.pounce.recover;
    FX.addShake(6);
    FX.freeze(0.03);
    Sound.play('slam');
    FX.burst(this.x, this.y + 6, 16, ['#cbbfa2', '#8f7854', '#ffffff'], { speed: 70, life: 0.45 });
    FX.ring(this.x, this.y + 4, cfg.pounce.radius * 0.6, '#cbbfa2');
    if (!player.dead && Util.dist(this.x, this.y, player.x, player.y) < cfg.pounce.radius) {
      player.takeDamage(Math.round(this.stats.atk * cfg.pounce.damageMult), this.x, this.y);
    }
  }

  // 맞을 때 — 무리가 지키면 은빛 고리가 번쩍이고, 울부짖는 중이면 받은 만큼 쌓여 끊긴다
  onHit(damage, player) {
    if (this.packAlive() > 0) {
      FX.ring(this.x, this.y - 8, 12, '#d6e0ec');
      if (this.guardTip <= 0) { FX.number(this.x, this.y - 40, '무리가 지킨다', '#d6e0ec'); this.guardTip = 6; }
    }
    if (this.state !== 'howlWind') return;
    this.howlHit += damage;
    if (this.howlHit < this.spec.howl.interrupt * this.maxHp) return;
    this.state = 'stagger';
    this.timer = this.spec.howl.stagger;
    this.howlCool = this.spec.howl.cooldown * 0.6;
    FX.number(this.x, this.y - 32, '끊겼다!', '#ffe066', true);
    FX.addShake(4);
    Sound.play('crit');
  }

  // 공중에 있는 동안은 때릴 수 없다
  takeHit(damage, angle, crit, player, knockScale) {
    if (this.state === 'pounceAir') return;
    super.takeHit(damage, angle, crit, player, knockScale);
  }

  drawBody(ctx, sx, sy) {
    const y = sy - Math.round(this.airHeight);
    const moving = this.state === 'lunge' || this.state === 'circle' || this.state === 'idle';
    const frame = moving ? Math.floor(this.stepTime * 8) % 4 : 0;
    const pose = (this.state === 'lunge' || this.flashT > 0) ? 'lunge' : (this.squash < -0.15 ? 'crouch' : 'walk');

    const lift = this.airHeight / 34;
    this.drawShadow(ctx, sx, sy, 7 * this.scale * (1 - lift * 0.4));

    // 눌림/늘어남 — 예고에서 웅크리고 돌진에서 길어진다 (그 크기로 새로 그린다)
    const sq = this.squash;
    const W = Math.round(28 * this.scale * (1 - sq * 0.35)), H = Math.round(20 * this.scale * (1 + sq * 0.5));
    let cv = Creatures.wolf(W, H, frame, pose, this.hurtFlash > 0, true);   // 우두머리 — 붉은 눈·갈기·흉터
    if (this.facing < 0) cv = Creatures.flip(cv);
    const topY = Math.round(y + 8 - cv.height);
    ctx.drawImage(cv, sx - (cv.width >> 1), topY);
    if (this.warn > 0) this.drawWarning(ctx, sx, topY, 1 - this.warn / 0.6);
  }
}
