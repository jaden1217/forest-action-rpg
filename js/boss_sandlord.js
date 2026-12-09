'use strict';

/* 모래의 군주 — 사막의 셋째 보스 (동굴 '모래 구덩이'). 설원 비석의 열쇠다.

   앞선 보스들과 다른 점은 **때릴 수 있는 시간이 정해져 있다**는 것이다.
   모래의 군주는 **땅속에 있는 동안 아예 닿지 않는다.** 솟구쳐 나와 숨을 고르는 그 1초가
   때릴 수 있는 전부라, "피하고 기다렸다가 몰아친다"가 된다.

   이 보스만의 규칙 — **개미지옥.**
     - 부하를 부르지 않는다. 대신 방을 떠도는 **모래 회오리**를 일으킨다 (칠 수 없으니 피해 다닌다)
     - 체력이 절반 아래로 내려가면 **개미지옥** — 방 한가운데에 구덩이를 파고 나를 끌어당긴다.
       가운데에 머리를 내밀고 있어 때릴 수 있지만, 일정한 간격으로 둘레를 문다.
       물기 사이에 파고들어 때리고, 원이 뜨면 빠져나온다

     DIVE     잠행·솟구침  땅속으로 사라져 발밑까지 따라온 뒤 솟구친다 (바닥 표시를 보고 비킨다)
     SPRAY    모래비       모래를 고리로 흩뿌린다 (고리 사이로 빠져나갈 수 있다)
     TWISTER  모래 회오리  방을 떠도는 회오리 둘(둘째 단계 셋). 나를 느릿느릿 따라온다
     PIT      개미지옥     (둘째 단계) 한가운데 구덩이 — 끌어당기고, 문다

   상태 흐름
     intro → idle(밖, 때릴 수 있다) → (패턴)Wind → (패턴) → idle
     개미지옥: pitWind(가라앉음) → pitDig(땅속으로 한가운데까지) → pit(머리를 내밀고 끌어당김) → pitOut → idle */

class SandLord extends Boss {
  constructor(x, y) {
    super(x, y, CONFIG.bosses.sandlord, CONFIG.sandworm.levels);
    this.bodyW = this.radius * 1.5;
    this.bodyH = this.radius * 2.4;
    this.bodyBottom = 7;
    this.markX = 0; this.markY = 0;    // 솟구칠 자리
    this.sandTimer = 0;
    this.twisters = [];                // 떠도는 모래 회오리
    this.from = null;                  // 개미지옥 — 파고든 자리와 구덩이 한가운데
    this.center = null;
    this.biteT = 0;                    // 다음에 물기까지
    this.sink = 0;                     // 구덩이 속에 잠긴 정도 (0 ~ 1)
  }

  // 땅속에 있는 동안은 어디를 베어도 닿지 않는다 — 이 보스의 핵심
  get underground() {
    const s = this.state;
    return s === 'diveWind' || s === 'dive' || s === 'diveMark' || s === 'pitDig';
  }

  get untargetable() { return this.underground; }

  hitDistance(px, py) {
    if (this.underground) return Infinity;
    return super.hitDistance(px, py);
  }

  get hurtBox() {
    if (this.underground) return { x: -9999, y: -9999, w: 0, h: 0 };
    return this.bodyBox();
  }

  think(dt, player) {
    const cfg = this.spec;
    this.checkPhase2();
    this.tick(dt);
    this.sandTimer -= dt;
    this.twisters = this.twisters.filter(t => !t.dead);
    // 구덩이에서 내민 머리는 몸의 위쪽만 보인다 — 판정도 그만큼 낮다
    this.bodyH = this.radius * 2.4 * (1 - this.sink * 0.45);

    switch (this.state) {
      case 'intro':
        if (this.timer <= 0) this.toIdle();
        break;

      /* 밖에 나와 있는 시간 — **때릴 수 있는 유일한 틈**이다.
         거의 움직이지 않으므로 이때 몰아쳐야 한다 */
      case 'idle':
        this.sink = Math.max(0, this.sink - dt * 3);
        if (this.timer <= 0) this.choose();
        break;

      // ── 잠행 → 솟구침
      case 'diveWind':
        this.squash = -this.windProgress('dive');          // 몸을 낮춘다
        if (this.timer <= 0) {
          this.state = 'dive';
          this.timer = this.byPhase(cfg.dive.chase);
          FX.burst(this.x, this.y + 2, 24, ['#e6d191', '#c9b06e'], { speed: 80, life: 0.6, gravity: 50 });
          Sound.play('caveIn');
        }
        break;

      case 'dive': {
        // 땅속에서 플레이어를 따라온다 (여기서는 못 때린다)
        const a = this.angleTo(player);
        this.moveWithCollision(Math.cos(a) * cfg.speed * this.speedUp() * dt, Math.sin(a) * cfg.speed * this.speedUp() * dt);
        this.dust();
        if (this.timer <= 0) {
          // 지금 자리에 표시를 찍고 잠깐 멈춘다 — 그 사이에 비켜야 한다
          this.markX = this.x; this.markY = this.y;
          this.state = 'diveMark';
          this.timer = cfg.dive.mark;
          this.warn = cfg.dive.mark;
        }
        break;
      }

      case 'diveMark':
        if (this.timer <= 0) this.erupt(player);
        break;

      // ── 모래비
      case 'sprayWind':
        this.squash = this.windProgress('spray') * 0.5;     // 몸을 부풀린다
        if (this.timer <= 0) { this.spray(player); this.toIdle(); }
        break;

      // ── 모래 회오리
      case 'twisterWind':
        this.squash = -this.windProgress('twister') * 0.4;  // 몸을 비튼다
        if (this.timer <= 0) { this.raiseTwisters(player); this.toIdle(); }
        break;

      // ── 개미지옥
      case 'pitWind':
        this.squash = -this.windProgress('pit') * 0.6;
        if (this.timer <= 0) {
          const F = this.floorRect();
          this.from = { x: this.x, y: this.y };
          this.center = { x: (F.x0 + F.x1) / 2, y: (F.y0 + F.y1) / 2 + 4 };
          this.state = 'pitDig';
          this.timer = 0.7;
          FX.burst(this.x, this.y + 2, 24, ['#e6d191', '#c9b06e'], { speed: 80, life: 0.6, gravity: 50 });
          Sound.play('caveIn');
        }
        break;

      case 'pitDig': {
        const k = this.progress(0.7);
        this.x = Util.lerp(this.from.x, this.center.x, k);
        this.y = Util.lerp(this.from.y, this.center.y, k);
        this.dust();
        if (this.timer <= 0) {
          this.x = this.center.x; this.y = this.center.y;
          this.state = 'pit';
          this.timer = cfg.pit.time;
          this.biteT = cfg.pit.snap;
          this.sink = 1;
          FX.addShake(6);
          FX.burst(this.x, this.y, 40, ['#e6d191', '#c9b06e', '#ffffff'], { speed: 120, life: 0.7, gravity: 60 });
          Sound.play('quake');
        }
        break;
      }

      case 'pit':
        this.updatePit(dt, player);
        if (this.timer <= 0) {
          this.state = 'pitOut';
          this.timer = 0.5;
          Sound.play('caveOut');
        }
        break;

      case 'pitOut':
        this.sink = Math.max(0, this.sink - dt * 2.4);
        if (this.timer <= 0) this.toIdle();
        break;
    }

    // 밖에 나와 있을 때만 몸이 닿는다
    if (!this.underground) this.touchPlayer(player, cfg.contactCooldown);
  }

  dust() {
    if (this.sandTimer > 0) return;
    this.sandTimer = 0.08;
    FX.burst(this.x, this.y + 3, 2, ['#e6d191', '#c9b06e'], { speed: 18, life: 0.4, gravity: 50, size: 1 });
  }

  // 다음 수 — 회오리가 아직 떠돌면 더 일으키지 않는다. 개미지옥은 둘째 단계에서만
  choose() {
    const names = ['dive', 'spray'];
    if (!this.twisters.length) names.push('twister');
    if (this.phase2) names.push('pit');
    this.pickPattern(names);
  }

  // 둘째 단계로 넘어가는 순간 곧바로 첫 개미지옥을 판다
  onPhase2() {
    this.state = 'pitWind';
    this.timer = this.spec.pit.windup;
    this.warn = 0.6;
  }

  /* 개미지옥 — 반경 안의 나를 한가운데로 끌어당기고, 정해진 간격으로 둘레를 문다 */
  updatePit(dt, player) {
    const cfg = this.spec.pit;
    if (!player.dead) {
      const dx = this.x - player.x, dy = this.y - player.y, d = Math.hypot(dx, dy);
      if (d < cfg.radius && d > 4) player.moveWithCollision(dx / d * cfg.pull * dt, dy / d * cfg.pull * dt);
    }
    // 모래가 소용돌이치며 한가운데로 흘러든다
    if (Math.random() < 0.6) {
      const a = Math.random() * Math.PI * 2, r = Util.rand(cfg.radius * 0.4, cfg.radius);
      FX.burst(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r, 1, ['#e6d191', '#c9b06e'],
        { speed: 30, life: 0.6, gravity: 0, size: 1 });
    }
    this.biteT -= dt * this.speedUp();
    if (this.biteT > 0) return;
    this.biteT = cfg.snap;
    // 문다 — 둘레가 한꺼번에
    this.squash = 0.7;
    FX.addShake(6);
    FX.ring(this.x, this.y + 2, cfg.bite, '#ffe0a0');
    FX.burst(this.x, this.y - 8, 20, ['#e6d191', '#c9b06e', '#ffffff'], { speed: 100, life: 0.45, gravity: 60 });
    Sound.play('slam');
    if (!player.dead && Util.dist(player.x, player.y, this.x, this.y) < cfg.bite) {
      player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), this.x, this.y);
    }
  }

  // 솟구침 — 표시한 자리에서 터진다
  erupt(player) {
    const cfg = this.spec.dive;
    this.x = this.markX; this.y = this.markY;
    this.state = 'idle';
    this.timer = Util.rand(this.spec.idleTime[0], this.spec.idleTime[1]);
    this.squash = 0.6;
    FX.addShake(8);
    FX.ring(this.x, this.y + 2, cfg.radius, '#ffe0a0');
    FX.burst(this.x, this.y, 44, ['#e6d191', '#c9b06e', '#ffffff'], { speed: 140, life: 0.8, gravity: 60 });
    Sound.play('quake');
    if (!player.dead && Util.dist(player.x, player.y, this.x, this.y) < cfg.radius) {
      player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), this.x, this.y);
    }
  }

  // 모래비 — 고리 두세 겹. 고리라서 사이로 빠져나갈 수 있다
  spray(player) {
    const cfg = this.spec.spray;
    const rings = this.byPhase(cfg.rings), shots = this.byPhase(cfg.shots);
    const base = this.angleTo(player);
    for (let r = 0; r < rings; r++) {
      for (let i = 0; i < shots; i++) {
        const a = base + (i / shots) * Math.PI * 2 + r * (Math.PI / shots);
        Projectiles.spawn(this.x, this.y - 6, a, {
          speed: cfg.speed * (1 - r * 0.12),
          damage: Math.round(this.stats.atk * cfg.damageMult),
          life: cfg.life, type: 'sandworm', radius: 3,
        });
      }
    }
    Sound.play('spit');
  }

  // 모래 회오리 — 몸 둘레에서 일어나 바깥으로 흩어진다 (나를 곧장 겨누지는 않는다)
  raiseTwisters(player) {
    const n = this.byPhase(this.spec.twister.count);
    const base = player.dead ? 0 : this.angleTo(player);
    for (let i = 0; i < n; i++) {
      const a = base + Math.PI / 2 + (i / n) * Math.PI * 2;
      const x = this.x + Math.cos(a) * 26, y = this.y + Math.sin(a) * 18;
      const t = new SandTwister(this, World.isFreeSpot(x, y, 8) ? x : this.x, World.isFreeSpot(x, y, 8) ? y : this.y, a);
      this.twisters.push(t);
      Game.enemies.push(t);
    }
    FX.burst(this.x, this.y - 10, 26, ['#e6d191', '#c9b06e', '#ffffff'], { speed: 100, life: 0.6, gravity: -20 });
    Sound.play('spin');
  }

  /* ── 바닥 예고 ── */
  drawGround(ctx, cam) {
    if (this.state === 'diveMark') {
      this.drawLandingCircle(ctx, cam, this.markX, this.markY, this.spec.dive.radius, this.timer < 0.3);
      return;
    }
    if (this.state === 'pit' || this.state === 'pitOut') this.drawPit(ctx, cam);
  }

  // 구덩이 — 가운데로 갈수록 짙은 모래 고리들이 안쪽으로 돈다. 물기 직전엔 둘레에 붉은 원
  drawPit(ctx, cam) {
    const cfg = this.spec.pit, fade = this.state === 'pitOut' ? Math.max(0, this.timer / 0.5) : 1;
    this.drawDonut(ctx, cam, this.x, this.y, 0, cfg.radius, 0.2 * fade, '#d9bf7a');
    this.drawDonut(ctx, cam, this.x, this.y, 0, cfg.radius * 0.6, 0.16 * fade, '#a0844a');
    this.drawDonut(ctx, cam, this.x, this.y, 0, cfg.radius * 0.3, 0.2 * fade, '#6b5530');
    this.drawDonut(ctx, cam, this.x, this.y, 0, 18, 0.45 * fade, '#2a2218');
    const sx = this.x - cam.x, sy = this.y + 2 - cam.y;
    ctx.globalAlpha = 0.8 * fade;
    for (const [rk, col] of [[1, '#fff3cf'], [0.72, '#b89a5a'], [0.46, '#8f7854'], [0.24, '#6b5530']]) {
      const r = cfg.radius * rk, steps = Math.round(r * 0.5);
      ctx.fillStyle = col;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2 + World.time * (1.6 / rk);   // 안쪽 고리일수록 빨리 돈다
        ctx.fillRect(Math.round(sx + Math.cos(a) * r), Math.round(sy + Math.sin(a) * r), 2, 1);
      }
    }
    // 모래가 빨려 드는 소용돌이 — 네 갈래 팔이 가운데로 감겨 든다 (팔이 안쪽으로 흘러 보이게 돈다)
    ctx.fillStyle = '#5a4528';
    for (let k = 0; k < 4; k++) {
      for (let s = 0; s <= 40; s++) {
        const t = s / 40, r = cfg.radius * (1 - t) + 12 * t;
        const a = k * Math.PI / 2 + t * 2.6 - World.time * 1.4;
        ctx.globalAlpha = (0.4 + t * 0.5) * fade;
        ctx.fillRect(Math.round(sx + Math.cos(a) * r), Math.round(sy + Math.sin(a) * r), 2, 2);
      }
    }
    ctx.globalAlpha = 1;
    if (this.state === 'pit' && this.biteT < cfg.warn) this.drawLandingCircle(ctx, cam, this.x, this.y, cfg.bite, this.biteT < 0.2);
  }

  drawBody(ctx, sx, sy) {
    // 땅속 — 큰 모래 언덕만 지나간다 (들썩이며)
    if (this.underground) {
      const wob = Math.round(Math.sin(World.time * 14) * 2);
      Creatures.blit(ctx, Creatures.wormMound(Math.round(13 * this.scale)), sx + wob, sy);
      return;
    }
    const stretch = 1 + this.squash * 0.25;
    const W = Math.round(16 * this.scale * (1 - this.squash * 0.12)), H = Math.round(21 * this.scale * stretch);
    const cv = Creatures.worm(W, H, this.hurtFlash > 0, true);
    const drop = Math.round(this.sink * cv.height * 0.45);
    if (!drop) this.drawShadow(ctx, sx, sy, 10 * this.scale);
    // 구덩이 속 — 몸의 아래쪽은 모래에 잠겨 안 보인다
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx - cv.width, sy + 8 - cv.height - 40, cv.width * 2, cv.height + 40);
    ctx.clip();
    const topY = Creatures.blit(ctx, cv, sx, sy, -drop);
    ctx.restore();
    if (drop) {
      fillEllipse(ctx, sx, sy + 6, Math.round(cv.width * 0.5), 3, '#8f7854');
      fillEllipse(ctx, sx, sy + 5, Math.round(cv.width * 0.38), 2, '#c9b06e');
    }
    if (this.warn > 0) this.drawWarning(ctx, sx, topY + 2, 1 - this.warn / 0.6);
    this.squash *= 0.9;   // 늘어났던 몸이 서서히 돌아온다
  }
}

/* 모래 회오리 — 모래의 군주가 일으킨다. 방을 떠돌며 나를 느릿느릿 따라오고 벽에 튕긴다.
   칠 수 없다 (공격이 그냥 지나간다). 닿으면 아프고 튕겨 나간다. 얼마 뒤 스러진다 */
class SandTwister extends BossMinion {
  constructor(owner, x, y, angle) {
    super(owner, x, y, 1, { scale: 1 });
    this.a = angle;
    this.life = owner.spec.twister.time;
    this.t = Math.random() * 6;
    this.hitCd = 0.6;
  }

  get untargetable() { return true; }
  takeHit() { }

  think(dt, player) {
    const cfg = this.owner.spec.twister;
    this.life -= dt; this.t += dt;
    this.hitCd = Math.max(0, this.hitCd - dt);
    if (this.life <= 0) { this.vanish(); return; }
    if (!player.dead) {
      const turn = Util.angleDiff(Math.atan2(player.y - this.y, player.x - this.x), this.a);
      this.a += Util.clamp(turn, -cfg.turn * dt, cfg.turn * dt);
    }
    const bx = this.x, by = this.y, vx = Math.cos(this.a) * cfg.speed * dt, vy = Math.sin(this.a) * cfg.speed * dt;
    this.moveWithCollision(vx, vy);
    // 벽에 막히면 튕긴다 — 막힌 축의 방향만 뒤집는다
    if (Math.abs(vx) > 0.05 && Math.abs(this.x - bx) < Math.abs(vx) * 0.3) this.a = Math.PI - this.a;
    if (Math.abs(vy) > 0.05 && Math.abs(this.y - by) < Math.abs(vy) * 0.3) this.a = -this.a;
    if (Math.random() < 0.3) FX.burst(this.x + Util.rand(-6, 6), this.y + 4, 1, ['#e6d191', '#c9b06e'], { speed: 20, life: 0.35, gravity: -10, size: 1 });
    if (!player.dead && this.hitCd <= 0 && Util.dist(player.x, player.y, this.x, this.y) < cfg.radius + 5) {
      this.hitCd = 0.8;
      player.takeDamage(Math.round(this.owner.stats.atk * cfg.damageMult), this.x, this.y);
    }
  }

  // 위로 갈수록 넓어지는 모래 기둥 — 층마다 다른 박자로 흔들린다
  drawBody(ctx, sx, sy) {
    const fade = Math.min(1, this.life / 0.6);
    this.drawShadow(ctx, sx, sy, 7);
    ctx.globalAlpha = 0.85 * fade;
    for (let k = 0; k < 8; k++) {
      const y = sy + 5 - k * 4, rx = 3 + k * 1.3, off = Math.sin(this.t * 9 + k * 0.8) * (1 + k * 0.4);
      fillEllipse(ctx, Math.round(sx + off), y, rx, 1.6, k % 2 ? '#e6d191' : '#c9b06e');
      ctx.fillStyle = '#fff3cf';
      const hx = Math.round(sx + off + Math.cos(this.t * 12 + k) * rx * 0.8);
      ctx.fillRect(hx, Math.round(y), 1, 1);
    }
    ctx.globalAlpha = 1;
  }
}
