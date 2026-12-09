'use strict';

/* 거대 슬라임 — 숲 첫째 보스 (동굴 '슬라임 굴'). 이 게임의 첫 보스라 '보스란 이런 것'을 가르친다.

   이 보스만의 규칙 — **몸이 곧 체력이다.**
     - 맞을수록 몸이 줄어들고, 작아질수록 걸음도 패턴도 빨라진다. 격노 같은 단계 대신 몸집이 말해 준다
     - 분열하면 몸 조각이 흩어졌다가 **다시 기어 돌아와 합쳐진다.** 조각에 든 체력은 보스에게서 빠져나간 것이라
       돌아오기 전에 부수면 그만큼이 영영 사라지고, 놓치면 남은 만큼 되돌아간다 (체력바 끝에 옅게 보인다).
       조각은 품은 체력의 절반만으로 버티므로 — **분열한 순간이 가장 크게 깎을 기회다**

     SLAM   내려찍기 — 떠올랐다가 예고가 끝난 순간의 내 자리로 떨어진다. 충격파는 몸집만큼 넓다
     ROLL   구르기   — 방향을 정하고 직선으로 굴러온다. 벽에 부딪히면 멈춘다
     SPLIT  분열     — 몸 조각 넷을 흩뿌린다. 잠시 꿈틀대다가 보스에게 기어 돌아간다
     SPIT   뱉기     — 사방으로 점액을 뿌린다 */

class GiantSlime extends Boss {
  constructor(x, y) {
    super(x, y, CONFIG.bosses.slime, CONFIG.slime.levels);
    this.hopTimer = 0;       // 평소 통통 튀는 연출
    this.airHeight = 0;      // 내려찍기로 떠오른 높이
    this.target = { x: x, y: y };
    this.rollDir = 0;
    this.shock = 0;          // 충격파 연출이 남은 시간
    this.shockMax = 0.42;
    this.pieces = [];        // 흩어진 몸 조각
    this.size = 1;           // 몸집 (1 = 처음 크기)
    this.resize();
  }

  // 남은 체력이 몸집과 빠르기를 정한다 — 판정 상자도 몸집을 따른다
  resize() {
    const s = this.spec.shrink, f = Util.clamp(this.hp / this.maxHp, 0, 1);
    this.size = s.min + (1 - s.min) * f;
    this.speedMult = 1 + (s.quick - 1) * (1 - f);
    this.bodyW = Math.round(40 * this.size);
    this.bodyH = Math.round(34 * this.size);
    this.bodyBottom = Math.round(12 * this.size);
  }

  // 흩어진 조각에 든 체력 — 체력바 끝에 옅게 이어 붙는다 (돌아오면 되찾는 몫)
  ghostHp() {
    let s = 0;
    for (const p of this.pieces) if (!p.dead) s += p.carried();
    return s / this.maxHp;
  }

  slamRadius() { return Math.round(this.spec.slam.radius * this.size); }

  // 바닥 예고 — 구르기는 경로를, 내려찍기는 떨어질 자리를. 기어 돌아오는 조각은 보스 쪽으로 점선
  drawGround(ctx, cam) {
    const player = Game.player;
    if (this.state === 'rollWind') this.drawPathBand(ctx, cam, this.rollDir, this.bodyW);
    else if (this.state === 'slamWind' && !player.dead) this.drawLandingCircle(ctx, cam, player.x, player.y, this.slamRadius(), false);
    else if (this.state === 'slamAir') this.drawLandingCircle(ctx, cam, this.target.x, this.target.y, this.slamRadius(), true);
    ctx.fillStyle = 'rgba(159,240,200,0.45)';
    for (const p of this.pieces) {
      if (p.dead || p.phase !== 'crawl') continue;
      const dx = this.x - p.x, dy = this.y - p.y, d = Math.hypot(dx, dy);
      for (let k = 8; k < d - 10; k += 6) ctx.fillRect(Math.round(p.x + dx * k / d - cam.x), Math.round(p.y + dy * k / d - cam.y + 3), 1, 1);
    }
  }

  think(dt, player) {
    const cfg = this.spec;
    this.resize();
    this.tick(dt);
    this.shock = Math.max(0, this.shock - dt);
    this.hopTimer += dt * this.speedMult;
    this.pieces = this.pieces.filter(p => !p.dead);
    const speedUp = this.speedUp();

    switch (this.state) {
      case 'intro':
        // 굴 안쪽에서 몸을 일으키는 참 — 잠깐 부풀었다 가라앉는다
        this.squash = Math.sin(this.timer * 6) * 0.4;
        if (this.timer <= 0) this.toIdle();
        break;

      case 'idle': {
        this.squash *= Math.pow(0.02, dt);
        // 느릿느릿 다가온다 — 작아질수록 빠르다. 조각이 흩어져 있으면 거의 멈춰 서서 기다린다
        const d = this.distanceTo(player);
        if (d > 34 && !player.dead) {
          const a = this.angleTo(player), sp = this.stats.speed * this.speedMult * (this.pieces.length ? 0.3 : 1);
          this.moveWithCollision(Math.cos(a) * sp * dt, Math.sin(a) * sp * dt);
        }
        if (this.timer <= 0) this.choose(player);
        break;
      }

      /* ── 내려찍기 ── */
      case 'slamWind':
        this.squash = -0.5 * this.windProgress('slam');
        if (this.timer <= 0) {
          // 예고가 끝나는 순간의 플레이어 위치를 노린다 — 그 뒤에 움직이면 피할 수 있다
          this.target = { x: player.x, y: player.y };
          this.state = 'slamAir';
          this.timer = cfg.slam.air;
        }
        break;

      case 'slamAir': {
        const p = 1 - Math.max(0, this.timer) / (cfg.slam.air / speedUp);
        this.airHeight = Math.sin(p * Math.PI) * 46 * this.size;
        this.squash = 0.35 * Math.sin(p * Math.PI);
        // 공중에서 목표 지점으로 미끄러져 간다 (벽은 무시하고 날아간다)
        this.x = Util.lerp(this.x, this.target.x, Math.min(1, dt * 6));
        this.y = Util.lerp(this.y, this.target.y, Math.min(1, dt * 6));
        if (this.timer <= 0) this.land(player);
        break;
      }

      case 'slamLand':
        this.squash = -0.45 * Math.max(0, this.timer) / (cfg.slam.recover / speedUp);
        if (this.timer <= 0) this.toIdle();
        break;

      /* ── 구르기 ── */
      case 'rollWind':
        this.squash = -0.35;
        // 예고 중에도 방향을 계속 맞춘다 — 끝나는 순간 고정된다
        if (!player.dead) this.rollDir = this.angleTo(player);
        if (this.timer <= 0) {
          this.state = 'roll';
          this.timer = cfg.roll.time;
        }
        break;

      case 'roll': {
        this.squash = 0.15;
        const before = this.x + this.y;
        this.moveWithCollision(
          Math.cos(this.rollDir) * cfg.roll.speed * dt * speedUp,
          Math.sin(this.rollDir) * cfg.roll.speed * dt * speedUp
        );
        // 벽에 막혀 못 움직이면 멈춘다
        if (Math.abs((this.x + this.y) - before) < 0.05) {
          FX.addShake(4);
          FX.burst(this.x, this.y, 12, ['#cbbfa2', '#8f7854'], { speed: 60, life: 0.4 });
          this.toIdle();
          break;
        }
        this.touchPlayer(player, cfg.contactCooldown, Math.round(this.stats.atk * cfg.roll.damageMult));
        if (this.timer <= 0) this.toIdle();
        break;
      }

      /* ── 분열 ── */
      case 'splitWind':
        this.squash = 0.4 * this.windProgress('split');
        if (this.timer <= 0) { this.split(); this.toIdle(); }
        break;

      /* ── 뱉기 ── */
      case 'spitWind':
        this.squash = 0.3 * this.windProgress('spit');
        if (this.timer <= 0) { this.spit(player); this.toIdle(); }
        break;
    }

    // 공중에 떠 있을 때만 빼고 몸이 닿으면 피해를 준다
    if (this.state !== 'slamAir') this.touchPlayer(player, cfg.contactCooldown);
  }

  // 다음 수 — 조각이 아직 흩어져 있거나 몸이 너무 줄었으면 분열하지 않는다
  choose(player) {
    const cfg = this.spec, names = ['slam', 'roll', 'spit'];
    if (!this.pieces.length && this.hp > this.maxHp * cfg.split.minHp) names.push('split');
    const pick = this.pickPattern(names);
    if (pick === 'roll' && !player.dead) this.rollDir = this.angleTo(player);
  }

  toIdle() {
    super.toIdle();
    this.airHeight = 0;
  }

  // 착지 — 충격파가 원 안의 플레이어를 때린다 (몸집만큼 넓다)
  land(player) {
    const cfg = this.spec;
    this.airHeight = 0;
    this.state = 'slamLand';
    this.timer = cfg.slam.recover;
    this.shock = this.shockMax;
    FX.addShake(9 * this.size);
    FX.flash('#ffffff', 0.25, 0.12);
    FX.freeze(0.05);
    Sound.play('slam');
    const pal = this.palette;
    FX.burst(this.x, this.y + 6, 26, [pal.M, pal.n, '#cbbfa2'], { speed: 95, life: 0.6 });
    FX.ring(this.x, this.y + 4, this.slamRadius() * 0.8, '#cbbfa2');
    if (!player.dead && Util.dist(this.x, this.y, player.x, player.y) < this.slamRadius()) {
      player.takeDamage(Math.round(this.stats.atk * cfg.slam.damageMult), this.x, this.y);
    }
  }

  // 분열 — 몸 조각을 흩뿌린다. 조각에 든 만큼 보스 체력이 빠져나가고 몸이 줄어든다
  split() {
    const cfg = this.spec.split, each = Math.round(this.maxHp * cfg.piece);   // 조각 하나가 품은 체력
    const off = Math.random() * Math.PI * 2;
    for (let i = 0; i < cfg.count; i++) {
      const a = off + (i / cfg.count) * Math.PI * 2;
      const p = new SlimePiece(this, this.x + Math.cos(a) * 8, this.y + Math.sin(a) * 5, each, a);
      this.pieces.push(p);
      Game.enemies.push(p);
    }
    this.hp -= each * cfg.count;
    this.resize();
    FX.addShake(4);
    const pal = this.palette;
    FX.burst(this.x, this.y, 20, [pal.M, pal.m], { speed: 80, life: 0.5 });
    Sound.play('split');
  }

  // 조각이 돌아와 합쳐진다 — 남은 체력만큼 되찾고 몸이 다시 커진다
  absorb(p) {
    if (p.dead) return;
    const back = p.carried();   // dead 로 바꾸기 전에 잰다 (죽은 조각은 0을 돌려준다)
    p.dead = true;
    p.noDrop = true;
    this.hp = Math.min(this.maxHp, this.hp + back);
    this.resize();
    this.squash = 0.5;
    const pal = this.palette;
    FX.burst(this.x, this.y - 6, 14, [pal.M, pal.n, '#ffffff'], { speed: 50, life: 0.4 });
    FX.number(this.x, this.y - 36 * this.size, '+' + back, '#9be564');
    Sound.play('potion');
  }

  // 뱉기 — 사방으로 점액을 뿌린다
  spit(player) {
    const cfg = this.spec;
    const shots = cfg.spit.shots;
    // 조준은 몸 중심이 아니라 "뱉는 위치" 기준으로 잰다 (가로로 뱉을 때 머리 위로 지나가 버리지 않게)
    const ox = this.x, oy = this.y - 6;
    const aim = player.dead ? 0 : Math.atan2(player.y - oy, player.x - ox);
    for (let i = 0; i < shots; i++) {
      Projectiles.spawn(ox, oy, aim + (i / shots) * Math.PI * 2, {
        speed: cfg.spit.speed,
        damage: Math.round(this.stats.atk * cfg.spit.damageMult),
        type: 'slime',
        life: cfg.spit.life,
      });
    }
    FX.addShake(3);
    Sound.play('spit');
  }

  // 공중에 있는 동안은 때릴 수 없다
  takeHit(damage, angle, crit, player, knockScale) {
    if (this.state === 'slamAir') return;
    super.takeHit(damage, angle, crit, player, knockScale);
  }

  drawBody(ctx, sx, sy) {
    const y = sy - Math.round(this.airHeight);
    // 그림자 — 떠 있을수록 작고 옅어진다 (어디에 떨어질지 알려주는 표시이기도 하다)
    const lift = this.airHeight / (46 * this.size);
    fillCircle(ctx, sx, sy + Math.round(10 * this.size), 13 * this.size * (1 - lift * 0.45), 'rgba(0,0,0,' + (0.3 - lift * 0.12) + ')');

    // 착지 충격파 (처음 몸집 그대로일 때만 큰 고리 — 줄어든 뒤엔 바닥 고리가 대신한다)
    if (this.shock > 0 && this.size > 0.85) {
      const t = 1 - this.shock / this.shockMax;
      const ring = SPRITES.shockRing[Util.clamp(Math.floor(t * 4), 0, 3)];
      ctx.drawImage(ring, sx - Math.floor(ring.width / 2), sy + 8 - Math.floor(ring.height / 2));
    }

    // 몸 — 몸집에 squash 를 곱한 크기로 새로 그린다 (예고 동작이 전부 여기서 보인다)
    const bounce = this.state === 'idle' ? Math.sin(this.hopTimer * 4) * 0.05 : 0;
    const sq = this.squash + bounce;
    const cv = Creatures.slime(Math.round(42 * this.size * (1 - sq * 0.5)), Math.round(34 * this.size * (1 + sq * 0.5)), this.hurtFlash > 0, true);
    const topY = Math.round(y + 13 * this.size - cv.height);
    ctx.drawImage(cv, sx - (cv.width >> 1), topY);
    if (this.warn > 0) this.drawWarning(ctx, sx, topY, 1 - this.warn / 0.6);
  }
}

/* 거대 슬라임의 몸 조각 — 흩어졌다가(fly) 꿈틀대다가(rest) 보스에게 기어 돌아간다(crawl).
   보스 체력 carry 만큼을 품고 있지만 제 체력은 그 절반(split.own)뿐이다.
   닿으면 합쳐져 남은 비율만큼 보스가 되찾는다. 부수면 품은 체력이 영영 사라진다. 때리면 밀려난다 */
class SlimePiece extends BossMinion {
  constructor(owner, x, y, carry, angle) {
    super(owner, x, y, carry * owner.spec.split.own, { scale: 0.85, atk: Math.max(1, Math.round(owner.stats.atk * 0.3)), knockback: 80 });
    this.carry = carry;
    this.phase = 'fly';
    this.timer = 0.4;
    const sp = Util.rand(150, 210);
    this.vx = Math.cos(angle) * sp;
    this.vy = Math.sin(angle) * sp;
    this.wob = Math.random() * 6;
  }

  // 돌아가면 보스가 되찾을 체력 — 맞은 만큼 줄어든다
  carried() { return this.dead ? 0 : Math.round(this.carry * Math.max(0, this.hp) / this.maxHp); }

  think(dt, player) {
    const cfg = this.owner.spec.split;
    this.timer -= dt;
    this.wob += dt * 9;
    if (this.phase === 'fly') {
      this.moveWithCollision(this.vx * dt, this.vy * dt);
      this.vx *= Math.pow(0.02, dt);
      this.vy *= Math.pow(0.02, dt);
      if (this.timer <= 0) { this.phase = 'rest'; this.timer = cfg.rest; }
    } else if (this.phase === 'rest') {
      if (this.timer <= 0) this.phase = 'crawl';
    } else {
      const o = this.owner, a = Math.atan2(o.y - this.y, o.x - this.x);
      this.moveWithCollision(Math.cos(a) * cfg.crawl * dt, Math.sin(a) * cfg.crawl * dt);
      // 공중에 뜬 보스(내려찍기)에게는 못 붙는다 — 내려올 때까지 그 밑으로 기어간다
      if (o.state !== 'slamAir' && Util.dist(this.x, this.y, o.x, o.y) < o.bodyW * 0.45 + 4) o.absorb(this);
    }
    this.touchPlayer(player, 1.0);
  }

  drawBody(ctx, sx, sy) {
    const q = Math.sin(this.wob) * 0.12;
    const cv = Creatures.slime(Math.round(15 * (1 + q) * this.hitSX), Math.round(12 * (1 - q) * this.hitSY), this.hurtFlash > 0, false);
    this.drawShadow(ctx, sx, sy, 5);
    const top = Creatures.blit(ctx, cv, sx, sy);
    this.drawLabel(ctx, sx, top);
  }
}
