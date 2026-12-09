'use strict';

/* 서리 망령왕 — 설원의 첫째 보스 (동굴 '얼음 묘실').

   서리 망령은 "벽 뒤에 숨는 게 안 통하는" 몬스터였다. 그 왕은 **달아나는 게 안 통한다.**
   혼불은 쫓아오고, 숨결은 멀리 있을수록 빨리 훑고, 얼음 우리는 내가 선 자리를 조여 온다 —
   멀리서 버티는 것보다 **붙어서 도는 쪽**이 살길이다.

   이 보스만의 규칙 — **분신.**
     - 똑같이 생긴 분신을 만들고 진짜와 자리를 뒤섞는다. **진짜만 발밑 그림자가 또렷하다** (분신은 가끔 일렁인다)
     - 분신을 때리면 깨지면서 둘레에 서리가 터진다 (얼린다). 멀리서 던진 비수로 깨면 안전하다
     - 진짜를 때리면 분신이 모두 흩어진다
     - 체력이 절반 아래로 내려가면 **군세** — 분신이 셋이 되고, 분신도 혼불을 쏜다

     ORBS    혼불       나를 쫓아오는 불덩이 몇 개. 걷는 것보다 조금 느리다         → 따돌리거나, 대시로 뚫어 꺼뜨린다
     BEAM    서리 숨결   긴 빛줄기가 부채처럼 방을 훑는다 (시작 방향과 범위가 먼저 보인다) → 몸 가까이 붙어 같이 돌거나 대시로 가로지른다
     CAGE    얼음 우리   내 둘레에 얼음 조각이 고리로 맺혔다가 한가운데로 쏟아진다     → 맺혀 있는 동안 고리 밖으로
     MIRROR  분신       분신을 만들고 자리를 뒤섞는다                                → 그림자를 보고 진짜를 친다

   혼불과 숨결에 맞으면 얼어붙는다 (걸음이 느려진다). 몸에 닿아도 절반은 언다.
   혼불은 하나가 터지면 둘레의 것도 같이 꺼진다 — 떼로 몰려와 연달아 맞지는 않는다.

   상태 흐름
     intro → idle(거리를 두고 떠돈다) → (패턴)Wind → [beam → beamRecover] → idle */

class WraithKing extends Boss {
  constructor(x, y) {
    super(x, y, CONFIG.bosses.wraith, CONFIG.wisp.levels);
    this.bob = Math.random() * Math.PI * 2;   // 둥둥 뜨는 위상
    this.windTotal = 1;
    this.drift = Math.random() < 0.5 ? 1 : -1;   // 둘레를 도는 방향
    this.driftTimer = 0;
    this.orbs = [];            // 혼불 {x, y, a 나아가는 방향, life}
    this.shards = [];          // 맺혀 있는 얼음 조각 {x, y, a 날아갈 방향, t}
    this.cageAt = null;        // 우리의 한가운데 {x, y}
    this.beam = null;          // 숨결 {from, to, a 지금 각도, len}
    this.beamTotal = 1;
    this.decoys = [];          // 분신
    this.shuffleT = 0;         // 다음에 자리를 뒤섞기까지
    // 몸통 판정 — 망령 도트(14x16)를 덩치만큼 키운 것의 안쪽. 떠 있어서 아랫단이 발 자리보다 조금 위다
    this.bodyW = Math.round(16 * 0.86 * this.scale * 0.8);
    this.bodyH = Math.round(16 * this.scale * 0.85);
    this.bodyBottom = 2;
  }

  // 떠다닌다. 벽에 막혀 못 움직였으면 false
  glide(angle, speed, dt) {
    const bx = this.x, by = this.y;
    this.moveWithCollision(Math.cos(angle) * speed * dt, Math.sin(angle) * speed * dt);
    return Math.abs(this.x - bx) + Math.abs(this.y - by) > 0.02;
  }

  // 거리를 재며 떠돈다 — 진짜도 분신도 같은 걸음이다 (걸음으로는 가릴 수 없다)
  hover(self, dt, player, speed) {
    const cfg = this.spec;
    const d = self.distanceTo(player), a = Math.atan2(player.y - self.y, player.x - self.x);
    if (d > cfg.keepDistance + 16) self.glide(a, speed, dt);
    else if (d < cfg.keepDistance - 26) self.glide(a + Math.PI, speed * 0.7, dt);
    else {
      self.driftTimer -= dt;
      if (self.driftTimer <= 0) { self.drift = Math.random() < 0.5 ? 1 : -1; self.driftTimer = Util.rand(1.5, 3); }
      if (!self.glide(a + self.drift * Math.PI / 2, speed * 0.6, dt)) self.drift *= -1;
    }
    // 서로 겹치지 않게 — 포개져 있으면 진짜를 가리기 전에 그냥 어수선해 보인다
    for (const o of [this].concat(this.decoys)) {
      if (o === self || o.dead) continue;
      const dx = self.x - o.x, dy = self.y - o.y, gap = Math.hypot(dx, dy);
      if (gap < 46) self.glide(gap > 0.01 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2, speed * 0.9, dt);
    }
  }

  think(dt, player) {
    const cfg = this.spec;
    this.checkPhase2();
    this.tick(dt);
    const speedUp = this.speedUp();
    this.bob += dt * 2.4;
    this.decoys = this.decoys.filter(d => !d.dead);
    // 혼불과 맺힌 얼음은 상태와 무관하게 흘러간다
    this.updateOrbs(dt, player);
    this.updateShards(dt);
    // 분신이 있는 동안은 가끔 자리를 뒤섞는다 (수를 쓰는 중에는 미룬다 — 숨결이 어디서 나오는지는 보여야 한다)
    if (this.decoys.length) {
      this.shuffleT -= dt;
      if (this.shuffleT <= 0 && this.state === 'idle') this.shuffle();
    }

    switch (this.state) {
      case 'intro':
        this.squash = Math.max(0, Math.sin(this.timer * 6)) * 0.6;
        if (this.timer <= 0) this.toIdle();
        break;

      case 'idle':
        this.squash *= Math.pow(0.02, dt);
        if (!player.dead) this.hover(this, dt, player, this.stats.speed * speedUp);
        if (this.timer <= 0) this.choose(player);
        break;

      /* ── 혼불 ── */
      case 'orbsWind':
        this.squash = 0.5 * this.progress(this.windTotal);
        if (this.timer <= 0) { this.releaseOrbs(player); this.toIdle(); }
        break;

      /* ── 서리 숨결 ── */
      case 'beamWind':
        this.squash = 0.6 * this.progress(this.windTotal);       // 숨을 들이쉰다
        if (this.timer <= 0) {
          this.state = 'beam';
          this.timer = this.beamTotal = this.byPhase(cfg.beam.time);
          this.squash = -0.3;
          FX.addShake(4);
          Sound.play('wave');
        }
        break;

      case 'beam': {
        const b = this.beam;
        b.a = b.from + (b.to - b.from) * this.progress(this.beamTotal);
        b.len = Math.min(cfg.beam.length, this.castWall(b.a, 3));
        // 빛줄기를 따라 서리가 날린다
        for (let i = 0; i < 2; i++) {
          const d = Util.rand(14, b.len);
          FX.burst(this.x + Math.cos(b.a) * d, this.y + Math.sin(b.a) * d - 2, 1, ['#9fe8ff', '#ffffff', '#4fb8e0'],
            { speed: 22, life: 0.35, gravity: -10, size: 1 });
        }
        if (!player.dead && this.inBand(player, this.x, this.y, b.a, b.len, cfg.beam.width / 2)) {
          const before = player.hp;
          player.takeDamage(Math.round(this.stats.atk * cfg.beam.damageMult), this.x, this.y);
          if (player.hp < before) Status.apply(player, 'freeze', this.stats.atk, this);
        }
        if (this.timer <= 0) { this.beam = null; this.state = 'beamRecover'; this.timer = 0.45; }
        break;
      }

      case 'beamRecover':       // 숨을 다 내쉰 뒤의 빈틈
        this.squash *= Math.pow(0.02, dt);
        if (this.timer <= 0) this.toIdle();
        break;

      /* ── 얼음 우리 ── */
      case 'cageWind':
        this.squash = 0.4 * this.progress(this.windTotal);
        if (this.timer <= 0) { this.castCage(player); this.toIdle(); }
        break;

      /* ── 분신 ── */
      case 'mirrorWind':
        this.squash = 0.55 * this.progress(this.windTotal);
        if (this.timer <= 0) { this.castMirror(player, this.byPhase(cfg.mirror.count)); this.toIdle(); }
        break;
    }

    // 닿으면 절반은 언다
    if (this.touchPlayer(player, cfg.contactCooldown) && Math.random() < cfg.freezeChance) {
      Status.apply(player, 'freeze', this.stats.atk, this);
    }
    // 지나온 자리에 푸른 불티가 남는다
    if (Math.random() < 0.25) {
      FX.burst(this.x + Util.rand(-10, 10), this.y - Util.rand(4, 30), 1, ['#4fb8e0', '#d8f6ff'],
        { speed: 10, life: 0.5, gravity: -20, size: 1 });
    }
  }

  // 다음 수를 고른다 — 혼불이 아직 떠 있으면 또 내지 않고, 분신이 남아 있으면 또 만들지 않는다
  choose(player) {
    const cfg = this.spec;
    const names = ['beam', 'cage'];
    if (this.orbs.length === 0) names.push('orbs');
    if (!this.decoys.length) names.push('mirror');
    const pick = this.pickPattern(names);
    this.windTotal = cfg[pick].windup;
    if (pick === 'beam') {
      // 나를 한가운데 두고 훑는다 — 어느 쪽에서 시작할지는 그때그때 다르다
      const dir = Math.random() < 0.5 ? 1 : -1, sweep = this.byPhase(cfg.beam.sweep), mid = this.angleTo(player);
      this.beam = { from: mid - dir * sweep / 2, to: mid + dir * sweep / 2, a: mid - dir * sweep / 2, len: cfg.beam.length };
    }
  }

  // 군세 — 넘어가는 순간 분신 셋을 거느린다 (남아 있던 분신은 흩어지고 새로)
  onPhase2() {
    for (const d of this.decoys) d.vanish();
    this.decoys = [];
    this.beam = null;
    this.toIdle();
    this.castMirror(Game.player, this.spec.mirror.count[1]);
  }

  /* 분신 — 나를 둘러싼 자리 n+1 곳에 진짜와 분신을 나눠 세운다. 진짜도 그중 한 곳으로 옮겨 간다.
     자리는 나를 둘러싼 고리 셋 위에서 고른다 — 방 밖이나 막힌 곳은 버리고, 이미 고른 자리들과 가장 먼 곳을 하나씩.
     구석에 몰려 있으면 둘레가 4분의 1밖에 안 남으니, 띄워 세울 자리가 모자라면 분신을 덜 만든다 (포개 세우지 않는다) */
  castMirror(player, n) {
    const cfg = this.spec.mirror, F = this.floorRect(), r = this.spec.keepDistance;
    const off = Math.random() * Math.PI * 2, cand = [];
    [1, 0.75, 1.3, 1.6].forEach(k => {
      for (let i = 0; i < 24; i++) {
        const a = off + (i / 24) * Math.PI * 2;
        const x = player.x + Math.cos(a) * r * k, y = player.y + Math.sin(a) * r * k * 0.8;
        if (x < F.x0 + 14 || x > F.x1 - 14 || y < F.y0 + 24 || y > F.y1 - 12 || !World.isFreeSpot(x, y, 10)) continue;
        cand.push({ x: x, y: y, main: k === 1 });
      }
    });
    // 첫 자리를 바꿔 가며 몇 번 골라 보고, 가장 많이 세울 수 있었던 판을 쓴다 (구석에서 하나가 모자라지 않게)
    let spots = [];
    for (let attempt = 0; attempt < 6 && spots.length <= n; attempt++) {
      const pool = cand.slice(), got = [];
      while (got.length <= n) {
        let best = -1, bestScore = -1;
        pool.forEach((c, i) => {
          // 첫 자리는 제 고리 위 아무 데나, 그다음부터는 고른 자리들에서 가장 먼 곳 (비슷하면 제 고리 쪽)
          const gap = got.length ? Math.min.apply(null, got.map(s => Util.dist(s.x, s.y, c.x, c.y))) : 999;
          if (gap < 46) return;
          const score = got.length ? gap + (c.main ? 24 : 0) : Math.random() + (c.main ? 1 : 0);
          if (score > bestScore) { bestScore = score; best = i; }
        });
        if (best < 0) break;
        got.push(pool.splice(best, 1)[0]);
      }
      if (got.length > spots.length) spots = got;
    }
    if (spots.length < 2) return;           // 분신 하나 세울 틈도 없다 — 이번엔 넘어간다
    n = spots.length - 1;
    const mine = Util.randInt(0, n);
    this.puff(this.x, this.y);
    this.x = spots[mine].x; this.y = spots[mine].y;
    this.puff(this.x, this.y);
    spots.forEach((s, i) => {
      if (i === mine) return;
      const d = new WraithDecoy(this, s.x, s.y);
      this.decoys.push(d);
      Game.enemies.push(d);
      this.puff(s.x, s.y);
    });
    this.shuffleT = cfg.shuffle;
    this.squash = -0.4;
    FX.flash('#d8f6ff', 0.25, 0.3);
    Sound.play('shadow');
  }

  // 진짜와 분신이 한꺼번에 흩어졌다가 서로 자리를 바꿔 나타난다 — 진짜는 반드시 다른 자리로
  shuffle() {
    this.shuffleT = this.spec.mirror.shuffle;
    const all = [this].concat(this.decoys);
    const spots = all.map(e => ({ x: e.x, y: e.y }));
    const order = spots.map((s, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Util.randInt(0, i); const t = order[i]; order[i] = order[j]; order[j] = t; }
    if (order[0] === 0) { const j = Util.randInt(1, order.length - 1); order[0] = order[j]; order[j] = 0; }
    all.forEach((e, i) => { this.puff(e.x, e.y); e.x = spots[order[i]].x; e.y = spots[order[i]].y; this.puff(e.x, e.y); });
    Sound.play('blip');
  }

  puff(x, y) {
    FX.burst(x, y - 14, 10, ['#4fb8e0', '#d8f6ff', '#ffffff'], { speed: 50, life: 0.4, gravity: -20, size: 1 });
  }

  // 진짜를 맞히면 분신이 모두 흩어진다
  onHit(damage, player) {
    if (!this.decoys.length) return;
    for (const d of this.decoys) d.vanish();
    this.decoys = [];
    FX.ring(this.x, this.y - 10, 22, '#ffffff');
  }

  // 혼불 하나를 띄운다 — 분신도 이걸로 쏜다 (한꺼번에 떠 있는 수에는 끝이 있다)
  addOrb(x, y, a) {
    if (this.orbs.length >= this.spec.orbs.max) return false;
    this.orbs.push({ x: x + Math.cos(a) * 16, y: y + Math.sin(a) * 12, a: a, life: this.spec.orbs.life });
    return true;
  }

  // 혼불 — 몸 둘레로 부채처럼 흩어져 나갔다가 방향을 틀어 쫓아온다
  releaseOrbs(player) {
    const cfg = this.spec.orbs, n = this.byPhase(cfg.count);
    const base = this.angleTo(player);
    for (let i = 0; i < n; i++) this.addOrb(this.x, this.y, base + (i - (n - 1) / 2) * 0.9);
    this.squash = -0.3;
    FX.ring(this.x, this.y - 10, 16, '#d8f6ff');
    Sound.play('knives');
  }

  updateOrbs(dt, player) {
    if (!this.orbs.length) return;
    const cfg = this.spec.orbs;
    let hitAt = null;
    for (const o of this.orbs) {
      o.life -= dt;
      if (o.life <= 0) { o.gone = true; this.puffOrb(o); continue; }
      // 방향을 조금씩만 튼다 — 급히 꺾으면 따돌릴 수 있다
      if (!player.dead) {
        const want = Math.atan2(player.y - o.y, player.x - o.x);
        o.a += Util.clamp(Util.angleDiff(want, o.a), -cfg.turn * dt, cfg.turn * dt);
      }
      const sp = cfg.speed * (o.life > cfg.life - 0.5 ? 0.45 : 1);    // 막 태어났을 땐 느리게 떠오른다
      o.x += Math.cos(o.a) * sp * dt;
      o.y += Math.sin(o.a) * sp * dt;
      if (Math.random() < 0.3) FX.burst(o.x, o.y - 8, 1, ['#4fb8e0', '#d8f6ff'], { speed: 8, life: 0.35, gravity: -16, size: 1 });

      if (player.dead || Util.dist(o.x, o.y, player.x, player.y) > cfg.radius + 5) continue;
      if (player.dashIFrames > 0) { o.gone = true; this.puffOrb(o); continue; }   // 대시로 뚫으면 꺼진다
      if (player.invuln > 0) continue;                                            // 방금 맞아 무적인 동안은 그냥 지나간다
      const before = player.hp;
      player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), o.x, o.y);
      o.gone = true;
      this.puffOrb(o);
      if (player.hp < before) { Status.apply(player, 'freeze', this.stats.atk, this); hitAt = o; }
    }
    // 하나가 터지면 둘레의 혼불도 같이 꺼진다 — 떼로 몰려와 연달아 맞는 일은 없다
    if (hitAt) for (const o of this.orbs) {
      if (!o.gone && Util.dist(o.x, o.y, hitAt.x, hitAt.y) < 56) { o.gone = true; this.puffOrb(o); }
    }
    this.orbs = this.orbs.filter(o => !o.gone);
  }

  puffOrb(o) {
    FX.burst(o.x, o.y - 8, 8, ['#4fb8e0', '#d8f6ff', '#ffffff'], { speed: 40, life: 0.35, gravity: -10, size: 1 });
  }

  /* 얼음 우리 — 지금 내가 선 자리 둘레에 조각이 맺힌다. 한동안 떠 있다가 한가운데로 쏟아지고,
     가운데를 지나 반대편까지 날아간다. 벽 속에 맺힌 조각은 날아가자마자 부서진다 */
  castCage(player) {
    const cfg = this.spec.cage, n = this.byPhase(cfg.shards);
    const cx = player.x, cy = player.y, off = Math.random() * Math.PI * 2;
    this.cageAt = { x: cx, y: cy };
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2;
      this.shards.push({ x: cx + Math.cos(a) * cfg.radius, y: cy + Math.sin(a) * cfg.radius, a: a + Math.PI, t: cfg.hold });
    }
    this.squash = -0.3;
    Sound.play('reaper');
  }

  updateShards(dt) {
    if (!this.shards.length) return;
    const cfg = this.spec.cage, dmg = Math.round(this.stats.atk * cfg.damageMult);
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.t -= dt;
      if (s.t > 0) continue;
      this.shards.splice(i, 1);
      Projectiles.spawn(s.x, s.y - 5, s.a, { speed: cfg.speed, damage: dmg, life: cfg.life, type: 'wisp', kind: 'needle' });
    }
    if (!this.shards.length) this.cageAt = null;
  }

  /* ── 바닥 예고 — 우리의 고리와 맺힌 조각, 숨결이 훑을 범위와 빛줄기 ── */
  drawGround(ctx, cam) {
    const cfg = this.spec;
    if (this.cageAt && this.shards.length) {
      const t = this.shards[0].t, urgent = t < 0.25;
      // 쏟아질 자리 — 고리 안쪽 전체가 위험하다
      this.drawDonut(ctx, cam, this.cageAt.x, this.cageAt.y, 0, cfg.cage.radius,
        0.1 + (1 - t / cfg.cage.hold) * 0.12, '#ff3b3b', urgent ? '#ffffff' : '#ff8a8a');
      for (const s of this.shards) {
        if (urgent && Math.floor(s.t * 24) % 2 === 0) continue;
        const sx = Math.round(s.x - cam.x), sy = Math.round(s.y - cam.y);
        ctx.fillStyle = 'rgba(10,12,20,0.3)';
        ctx.fillRect(sx - 1, sy + 2, 3, 1);
        ctx.fillStyle = '#4fb8e0'; ctx.fillRect(sx - 1, sy - 8, 3, 5);
        ctx.fillStyle = '#d8f6ff'; ctx.fillRect(sx, sy - 10, 1, 8);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(sx - 1, sy - 7, 1, 2);
      }
    }
    const b = this.beam;
    if (!b) return;
    if (this.state === 'beamWind') {
      // 시작 방향에 가는 띠, 그리고 훑고 지나갈 범위를 점선 호로
      const urgent = this.timer < 0.3;
      this.drawBand(ctx, cam, this.x, this.y, b.from, cfg.beam.length, 4, urgent);
      const sx = Math.round(this.x - cam.x), sy = Math.round(this.y + 2 - cam.y);
      ctx.fillStyle = urgent ? '#ffffff' : '#ff8a8a';
      for (const r of [60, 120, 180]) {
        const steps = Math.max(8, Math.round(Math.abs(b.to - b.from) * r / 7));
        for (let i = 0; i <= steps; i++) {
          const a = b.from + (b.to - b.from) * i / steps;
          ctx.fillRect(Math.round(sx + Math.cos(a) * r), Math.round(sy + Math.sin(a) * r), 1, 1);
        }
      }
      // 끝나는 쪽은 옅은 띠로 — 어디까지 오는지 보인다
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(b.to);
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#ff3b3b';
      ctx.fillRect(0, -1, cfg.beam.length, 2);
      ctx.restore();
      ctx.globalAlpha = 1;
      return;
    }
    if (this.state !== 'beam') return;
    // 빛줄기 — 바깥은 푸르고 속은 희다. 두께가 가늘게 떨린다
    const w = cfg.beam.width, flick = (Math.floor(World.time * 30) % 2) ? 1 : 0;
    ctx.save();
    ctx.translate(Math.round(this.x - cam.x), Math.round(this.y + 2 - cam.y));
    ctx.rotate(b.a);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#4fb8e0';
    ctx.fillRect(4, -w / 2 - flick, b.len, w + flick * 2);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#d8f6ff';
    ctx.fillRect(4, -w / 4, b.len, w / 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(4, -1, b.len, 2);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  drawBody(ctx, sx, sy) {
    // 진짜는 발밑 그림자가 또렷하다 — 분신은 그림자가 없다 (이게 진짜를 가리는 단서다)
    fillEllipse(ctx, sx + 1, sy + 6, 5 * this.scale, 3, 'rgba(10,12,20,0.5)');
    WraithKing.drawFigure(ctx, this, sx, sy);
  }

  // 망령왕의 몸 — 진짜와 분신이 똑같이 그린다. 얼음 왕관을 쓴 큰 두건, 부푼 크기 그대로 새로 그린다
  static drawFigure(ctx, e, sx, sy) {
    const lift = Math.round(Math.sin(e.bob) * 3) + 6;
    const frame = Math.floor(e.bob * 2) % 4;
    const S = Math.round(16 * e.scale * (1 + e.squash * 0.1));
    const cv = Creatures.wisp(S, frame, e.hurtFlash > 0, true);
    const topY = Creatures.blit(ctx, cv, sx, sy, lift);
    if (e.warn > 0) e.drawWarning(ctx, sx, topY + 2, 1 - e.warn / 0.6);
    return topY;
  }

  // 혼불은 몸보다 위에 — 방 어디에 있든 보여야 한다
  draw(ctx, cam) {
    super.draw(ctx, cam);
    if (this.dead) return;
    for (const o of this.orbs) {
      if (o.life < 0.6 && Math.floor(o.life * 20) % 2 === 0) continue;   // 꺼지기 직전엔 깜빡인다
      const ox = Math.round(o.x - cam.x), oy = Math.round(o.y - cam.y);
      const bob = Math.round(Math.sin(World.time * 7 + o.a * 3) * 1.5);
      fillEllipse(ctx, ox + 1, oy + 5, 4, 1.6, 'rgba(10,12,20,0.25)');
      fillCircle(ctx, ox, oy - 8 + bob, 5, '#2f86ad');
      fillCircle(ctx, ox, oy - 8 + bob, 3.5, '#4fb8e0');
      fillCircle(ctx, ox, oy - 9 + bob, 2, '#d8f6ff');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox - 1, oy - 10 + bob, 1, 1);
    }
  }
}

/* 망령왕의 분신 — 생김새도 걸음도 예고 동작도 진짜와 똑같다. 다른 점은 셋:
     그림자가 없다 / 가끔 일렁인다 / 수를 쓰지 않는다 (군세가 되면 혼불만 하나씩 쏜다)
   한 대만 맞아도 깨지며 둘레에 서리가 터진다. 몸통 판정은 진짜와 같다 */
class WraithDecoy extends BossMinion {
  constructor(owner, x, y) {
    super(owner, x, y, 1, { scale: owner.scale });
    this.bodyW = owner.bodyW; this.bodyH = owner.bodyH; this.bodyBottom = owner.bodyBottom;
    this.bob = owner.bob + Util.rand(0.6, 5);
    this.squash = 0;
    this.warn = 0;
    this.drift = Math.random() < 0.5 ? 1 : -1;
    this.driftTimer = 0;
    this.life = owner.spec.mirror.life;
    this.flick = 0;
    this.flickT = Util.rand(0.8, 2.0);
    this.orbT = Util.rand(1.5, owner.spec.mirror.orbEvery);
  }

  bodyBox() { return Boss.prototype.bodyBox.call(this); }
  get hurtBox() { return this.bodyBox(); }
  hitDistance(px, py) { return Boss.prototype.hitDistance.call(this, px, py); }
  hitCenter() { return Boss.prototype.hitCenter.call(this); }
  glide(angle, speed, dt) { return WraithKing.prototype.glide.call(this, angle, speed, dt); }

  think(dt, player) {
    const o = this.owner;
    this.life -= dt;
    if (this.life <= 0) { this.vanish(); return; }
    this.bob += dt * 2.4;
    this.squash = o.squash;          // 진짜가 숨을 들이쉬면 분신도 똑같이
    this.warn = o.warn;
    this.flick = Math.max(0, this.flick - dt);
    this.flickT -= dt;
    if (this.flickT <= 0) { this.flick = 0.14; this.flickT = Util.rand(1.2, 2.4); }
    if (!player.dead) o.hover(this, dt, player, o.stats.speed * o.speedUp());
    // 군세 — 분신도 혼불을 하나씩 쏜다
    if (o.phase2 && !player.dead) {
      this.orbT -= dt;
      if (this.orbT <= 0) {
        this.orbT = o.spec.mirror.orbEvery;
        if (o.addOrb(this.x, this.y, Math.atan2(player.y - this.y, player.x - this.x))) {
          FX.ring(this.x, this.y - 10, 12, '#d8f6ff');
          Sound.play('blip');
        }
      }
    }
  }

  // 깨진다 — 둘레에 서리가 터진다. 붙어서 깼다면 얼어붙는다
  onBreak(player) {
    const o = this.owner, cfg = o.spec.mirror;
    FX.ring(this.x, this.y - 4, cfg.burst, '#d8f6ff');
    FX.burst(this.x, this.y - 12, 26, ['#4fb8e0', '#d8f6ff', '#ffffff'], { speed: 110, life: 0.5, gravity: 10 });
    FX.number(this.x, this.y - 44, '가짜!', '#9fe8ff');
    FX.addShake(4);
    Sound.play('shadow');
    if (!player || player.dead || Util.dist(player.x, player.y, this.x, this.y) > cfg.burst) return;
    const before = player.hp;
    player.takeDamage(Math.round(o.stats.atk * cfg.burstMult), this.x, this.y);
    if (player.hp < before) Status.apply(player, 'freeze', o.stats.atk, o);
  }

  drawBody(ctx, sx, sy) {
    const fade = Math.min(1, this.life / 0.6);
    ctx.globalAlpha = (this.flick > 0 ? 0.4 : 1) * fade;
    WraithKing.drawFigure(ctx, this, sx, sy);
    ctx.globalAlpha = 1;
  }

  drawLabel() { }
}
