'use strict';

/* HUD와 픽셀 폰트.

   ── 왜 캔버스가 둘인가 ──────────────────────────────────
   세상은 384x216 에 그려 3배로 늘린다. 도트가 크고 또렷해야 하는 그림에는 맞지만,
   글자에는 너무 거칠다 — 3x5 글자는 한 획이 화면에서 3픽셀이라 'M' 과 'W' 가 뭉개졌다.

   그래서 **글자와 창은 세 배 고운 레이어(1152x648)에 따로 그린다.**
   좌표는 그대로 게임 단위(384x216)를 쓰고(변환 행렬이 3배로 맞춰준다),
   글자만 그 안에서 실제 픽셀 단위로 찍는다. 한 글자가 5x7 픽셀이고 기본 배율이 2라
   **차지하는 자리는 예전 3x5 폰트와 같고(글자당 4단위), 획은 절반으로 얇아진다.**

   고운 레이어는 게임 캔버스 위에 겹쳐 있으므로, 창·어둡게 덮기·장면 전환도 전부 여기 그린다
   (그래야 글자가 창 밑으로 비치지 않는다). 세상 그림만 아래 캔버스에 남는다. */

/* 5x7 픽셀 폰트 — 한 획이 1픽셀이라 글자 속이 트여 있고, M/W/N 처럼 획이 많은 글자도 읽힌다 */
const FONT_W = 5, FONT_H = 7, FONT_GAP = 1;
const FONT = {
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  'A': ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  'B': ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  'C': ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  'D': ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  'E': ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  'F': ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  'G': ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  'H': ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  'I': ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  'J': ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  'K': ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  'L': ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  'M': ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  'N': ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  'O': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  'P': ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  'Q': ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  'R': ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  'S': ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  'T': ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  'U': ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  'V': ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  'W': ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  'X': ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  'Y': ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  'Z': ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '>': ['.....', '#....', '.#...', '..#..', '.#...', '#....', '.....'],   // 상점 커서
  '*': ['.....', '..#..', '#.#.#', '.###.', '#.#.#', '..#..', '.....'],   // 전설 고유 효과 표
  '^': ['.....', '..#..', '.###.', '#####', '.###.', '##.##', '.....'],   // 엘리트 별
  '@': ['..##.', '.#...', '#....', '#....', '#....', '.#...', '..##.'],   // 밤에 태어난 몬스터 (초승달)
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '.#.##', '#..##'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '~': ['.....', '.....', '.##.#', '#..#.', '.....', '.....', '.....'],   // 24~40레벨
  '·': ['.....', '.....', '.....', '..#..', '.....', '.....', '.....'],   // 나열
  ',': ['.....', '.....', '.....', '.....', '.....', '..#..', '.#...'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

/* 한글 — 5x7 격자에는 한글을 담을 수 없어서, 시스템 한글 글꼴로 한 글자씩 그린 뒤
   **반투명한 칸을 없애 도트처럼 또렷하게 깎는다** (이미지 파일을 쓰지 않으니 HTML 한 장 그대로 돈다).
   글자마다 (글자·배율·색) 별로 한 번만 깎아 두고 그 뒤로는 찍기만 한다 — 이름표와 데미지 숫자가
   매 프레임 지나가는 길이라 fillRect 로 칸마다 칠하면 무겁다.
   영문 키 이름과 숫자는 원래의 5x7 글꼴 그대로다. 그 글꼴에 없는 글자는 전부 이쪽으로 온다. */
const Hangul = {
  FAMILY: '"Malgun Gothic", "맑은 고딕", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", "NanumGothic", sans-serif',
  SIZE: 8,          // 글자 크기 (5x7 글꼴의 한 칸 단위) — 글꼴의 여백을 빼면 영문·숫자의 키(7칸)와 비슷해진다
  ADVANCE: 8,       // 다음 글자까지 (같은 단위)
  CUT: 150,         // 이 불투명도 아래의 칸은 버리고, 위의 칸은 꽉 채운다 (0~255)
  masks: new Map(),
  tints: new Map(),

  // 흰색으로 깎은 글자 한 장
  mask(ch, scale) {
    const key = ch + '|' + scale;
    let cv = this.masks.get(key);
    if (cv) return cv;
    const px = this.SIZE * scale;
    cv = makeCanvas(Math.ceil(px * 1.25), Math.ceil(px * 1.3) + scale);
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.font = '700 ' + px + 'px ' + this.FAMILY;
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    // 세로 가운데를 영문·숫자(7칸)의 가운데에 맞춘다. 위로 한 칸 삐져나오므로 그만큼 비워 두고 찍는다 (blitFine)
    c.fillText(ch, 0, scale + Math.round(3.5 * scale));
    const img = c.getImageData(0, 0, cv.width, cv.height), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const on = d[i + 3] >= this.CUT;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = on ? 255 : 0;
    }
    c.putImageData(img, 0, 0);
    this.masks.set(key, cv);
    return cv;
  },

  // 그 색으로 물들인 글자 한 장
  glyph(ch, scale, color) {
    const key = ch + '|' + scale + '|' + color;
    let cv = this.tints.get(key);
    if (cv) return cv;
    const m = this.mask(ch, scale);
    cv = makeCanvas(m.width, m.height);
    const c = cv.getContext('2d');
    c.drawImage(m, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, cv.width, cv.height);
    this.tints.set(key, cv);
    return cv;
  },
};

const UI = {
  /* 고운 레이어 — 게임 1단위가 여기서는 FINE 픽셀이다.
     글자 기본 배율 2 = 한 글자가 가로 12 / 세로 14 픽셀 = 게임 단위로 4 x 4.7 (예전 폰트와 같은 자리) */
  FINE: 3,
  TEXT_SCALE: 2,
  fx: null,          // 고운 레이어의 ctx — 글자와 창은 전부 여기 그린다
  layer: null,

  initLayer(canvas) {
    this.layer = canvas;
    this.fx = canvas.getContext('2d');
    this.fx.imageSmoothingEnabled = false;
    // 좌표는 게임 단위 그대로 쓰고, 변환 행렬이 고운 픽셀로 늘려준다
    this.fx.setTransform(this.FINE, 0, 0, this.FINE, 0, 0);
  },

  /* 화면 배율(한 도트 = 기기 픽셀 k 개)이 정해지면 고운 레이어의 해상도를 고른다.
     글자는 **늘 같은 크기**(한 칸 = 게임 4단위, 글자 배율 = FINE x 2/3)여야 창 안에 꼭 맞으므로
     FINE 은 3의 배수로 — k 보다 작지 않은 가장 작은 것. 3배·6배 화면이면 기기 픽셀과 1:1 로 딱 맞고,
     그 사이(125% 화면의 3.75배 등)는 한 단계 크게 그린 것을 브라우저가 부드럽게 줄인다
     (세상 그림과 같은 방법 — Game.fitScreen 참고). 잠깐 글자 배율을 줄여 맞춘 적이 있는데,
     그러면 작은 창에서 글자가 4분의 3 크기로 작아졌다. */
  resizeLayer(k) {
    const s = 3 * Math.max(1, Math.ceil(k / 3 - 1e-6));
    this.FINE = s;
    this.TEXT_SCALE = s * 2 / 3;
    this.layer.width = CONFIG.VIEW_W * s;
    this.layer.height = CONFIG.VIEW_H * s;
    this.layer.style.imageRendering = s === k ? '' : 'auto';
    this.fx = this.layer.getContext('2d');
    this.fx.imageSmoothingEnabled = false;
    this.fx.setTransform(s, 0, 0, s, 0, 0);
  },

  clearLayer() {
    if (!this.fx) return;
    this.fx.save();
    this.fx.setTransform(1, 0, 0, 1, 0, 0);
    this.fx.clearRect(0, 0, this.layer.width, this.layer.height);
    this.fx.restore();
  },

  // 글자가 차지하는 너비 (게임 단위). scale 은 글자 배율 — 기본값이 예전 폰트와 같은 크기다
  textWidth(text, scale) {
    scale = scale || this.TEXT_SCALE;
    text = String(text);
    let cells = 0;
    for (let i = 0; i < text.length; i++) cells += this.charCells(text[i]);
    return Math.max(0, cells - FONT_GAP) * scale / this.FINE;
  },

  // 글자 하나가 차지하는 폭 (5x7 글꼴의 한 칸 단위). 띄어쓰기는 한글에 맞춰 좁게, 한글은 영문보다 넓다
  charCells(ch) {
    if (ch === ' ') return 4;
    return FONT[ch] ? FONT_W + FONT_GAP : Hangul.ADVANCE;
  },

  textHeight(scale) {
    return FONT_H * (scale || this.TEXT_SCALE) / this.FINE;
  },

  /* ctx 를 받긴 하지만 글자는 늘 고운 레이어에 그린다 (부르는 쪽을 고치지 않으려고 인자는 남겨뒀다). */
  drawText(ctx, text, x, y, color, centered, shadow, scale) {
    scale = scale || this.TEXT_SCALE;
    text = String(text).toUpperCase();
    if (centered) x -= this.textWidth(text, scale) / 2;
    const fx = Math.round(x * this.FINE), fy = Math.round(y * this.FINE);
    // 어떤 배경 위에서도 읽히도록 검은 그림자를 한 겹 깐다
    if (shadow !== false) this.blitFine(text, fx + scale, fy + scale, '#000000', scale);
    this.blitFine(text, fx, fy, color, scale);
  },

  /* 무지개 글자 — 성장하는 무기 이름표 전용.
     글자마다 색이 다르고 시간이 흐르면 색이 한 칸씩 흘러가서 반짝이는 것처럼 보인다.
     글자 둘레에는 같은 색을 옅게 한 번 더 깔아 오라처럼 번지게 한다. */
  drawRainbowText(ctx, text, x, y, centered, scale) {
    scale = scale || this.TEXT_SCALE;
    text = String(text).toUpperCase();
    if (centered) x -= this.textWidth(text, scale) / 2;
    const fx = Math.round(x * this.FINE), fy = Math.round(y * this.FINE);
    const pal = CONFIG.weapons.rainbow;
    const shift = Math.floor(World.time * 9);
    const g = this.fx;

    this.blitFine(text, fx + scale, fy + scale, '#000000', scale);
    g.globalAlpha = 0.28;
    for (let i = 0, gx = fx; i < text.length; gx += this.charCells(text[i]) * scale, i++) {
      const c = pal[(i + shift) % pal.length];
      this.blitFine(text[i], gx - scale, fy, c, scale);
      this.blitFine(text[i], gx + scale, fy, c, scale);
      this.blitFine(text[i], gx, fy - scale, c, scale);
      this.blitFine(text[i], gx, fy + scale, c, scale);
    }
    g.globalAlpha = 1;
    for (let i = 0, gx = fx; i < text.length; gx += this.charCells(text[i]) * scale, i++) {
      this.blitFine(text[i], gx, fy, pal[(i + shift) % pal.length], scale);
    }
  },

  // 지금 이 순간의 무지개색 하나 (오라 원판처럼 한 색만 필요할 때)
  rainbowNow(offset) {
    const pal = CONFIG.weapons.rainbow;
    return pal[(Math.floor(World.time * 9) + (offset || 0)) % pal.length];
  },

  // 고운 레이어에 실제 픽셀 단위로 글자를 찍는다 (변환 행렬을 잠깐 끈다)
  blitFine(text, fx, fy, color, scale) {
    const g = this.fx;
    if (!g) return;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = color;
    let gx = fx;
    for (let i = 0; i < text.length; gx += this.charCells(text[i]) * scale, i++) {
      const glyph = FONT[text[i]];
      if (!glyph) {
        // 5x7 글꼴에 없는 글자 — 한글이다 (깎아 둔 한 장을 찍는다)
        g.drawImage(Hangul.glyph(text[i], scale, color), gx, fy - scale);
        continue;
      }
      for (let r = 0; r < FONT_H; r++) {
        const row = glyph[r];
        let c = 0;
        while (c < FONT_W) {
          if (row[c] !== '#') { c++; continue; }
          // 가로로 이어진 칸은 한 번에 칠한다 (fillRect 호출을 줄인다)
          let run = 1;
          while (c + run < FONT_W && row[c + run] === '#') run++;
          g.fillRect(gx + c * scale, fy + r * scale, run * scale, scale);
          c += run;
        }
      }
    }
    g.restore();
  },

  /* 창 뼈대 — 그림자 한 겹, 바탕, 바깥 테두리, 안쪽 밝은 선.
     네 겹이라고 해봐야 fillRect 네 번이지만, 이것만으로 창이 바닥에서 떠 보인다.
     accent 를 주면 위쪽 머리띠가 그 색으로 켜진다 (창마다 성격을 준다). */
  panel(ctx, x, y, w, h, accent) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';           // 그림자
    ctx.fillRect(x + 2, y + 3, w, h);
    ctx.fillStyle = 'rgba(12,15,11,0.94)';        // 바탕
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#0a0c09';                    // 바깥 테두리
    ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
    ctx.fillStyle = '#3a442f';                    // 안쪽 선
    ctx.fillRect(x + 1, y + 1, w - 2, 1); ctx.fillRect(x + 1, y + h - 2, w - 2, 1);
    ctx.fillRect(x + 1, y + 1, 1, h - 2); ctx.fillRect(x + w - 2, y + 1, 1, h - 2);
    if (accent) {                                  // 머리띠
      ctx.fillStyle = accent;
      ctx.fillRect(x + 1, y + 1, w - 2, 1);
    }
  },

  // 창 안을 가르는 가는 선
  divider(ctx, x, y, w) {
    ctx.fillStyle = '#2a3222';
    ctx.fillRect(x, y, w, 1);
  },

  /* 게이지 — 고운 레이어에 그리므로 1/3 단위까지 쓸 수 있다.
     차오르는 길이를 1/3 칸씩 끊어 부드럽게 움직이고, 위쪽에 얇은 밝은 선을 얹어 유리처럼 보이게 한다. */
  bar(ctx, x, y, w, h, ratio, fill, back) {
    const unit = 1 / UI.FINE;
    ctx.fillStyle = '#17110d';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = back;
    ctx.fillRect(x, y, w, h);
    const fw = Math.round(w * Util.clamp(ratio, 0, 1) * UI.FINE) * unit;
    if (fw <= 0) return;
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, fw, h);
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, fw, unit);
    ctx.globalAlpha = 1;
  },

  draw(ctx, player, showInventory) {
    // ── 체력
    this.bar(ctx, 8, 8, 72, 6, player.hp / player.maxHp, '#e5484d', '#4a1f1f');
    if (player.regenerating && player.regenerating() && Math.floor(World.time * 3) % 2 === 0) {
      this.drawText(ctx, '+', 83, 9, '#7dff8a');   // 자연 회복 중
    }
    this.drawText(ctx, '체력', 8, 16, '#f0d9b5');
    this.drawText(ctx, Math.max(0, Math.ceil(player.hp)) + '/' + player.maxHp, 22, 16, '#f0d9b5');


    // ── 레벨 / 경험치
    this.bar(ctx, 8, 25, 72, 4, player.xp / player.xpNeed, '#9be564', '#25401c');
    this.drawText(ctx, player.level + '레벨', 8, 31, '#9be564');
    this.drawText(ctx, player.xp + '/' + player.xpNeed, 32, 31, '#7fa86a');

    // ── 처치 수
    // 오른쪽 위: 골드 (KILLS 가 있던 자리 — 처치 수는 인벤토리에서 본다). 그 아래는 HTML 패치 노트가 겹친다
    if (player.gold !== undefined) {
      const g = String(player.gold);
      const gx = CONFIG.VIEW_W - 8 - this.textWidth(g);
      ctx.drawImage(SPRITES.coin, gx - 9, 7);
      this.drawText(ctx, g, gx, 8, CONFIG.gold.color);
    }

    // ── 대시 충전 — 남은 칸은 밝게, 채워지는 중인 칸은 게이지로 보여준다
    if (player.dashCharges !== undefined) {
      const d = CONFIG.dash, charges = player.dashMax ? player.dashMax() : d.charges;
      for (let i = 0; i < charges; i++) {
        const x = 8 + i * 12, y = 76;
        ctx.fillStyle = '#17110d';
        ctx.fillRect(x - 1, y - 1, 11, 5);
        if (i < player.dashCharges) {
          ctx.fillStyle = '#7ec8ff';
          ctx.fillRect(x, y, 9, 3);
        } else {
          ctx.fillStyle = '#20303a';
          ctx.fillRect(x, y, 9, 3);
          // 지금 차오르는 칸 하나만 진행도를 보여준다
          if (i === player.dashCharges) {
            const ratio = 1 - player.dashRecharge / d.recharge;
            ctx.fillStyle = '#3f6f8f';
            ctx.fillRect(x, y, Math.round(9 * Util.clamp(ratio, 0, 1)), 3);
          }
        }
      }
      this.drawText(ctx, '대시', 8 + charges * 12 + 2, 76, '#7ec8ff');
    }

    // ── 걸려 있는 상태이상 — 색 칩에 남은 시간이 아래부터 어두워진다
    Status.drawHud(ctx, player, 8, 95);

    // ── 가방 — 몇 칸이 찼는지. 꽉 차면 붉게 (전리품이 더 안 끌려온다는 뜻)
    if (player.bag) {
      const used = Inventory.count(player), total = player.bag.length - 1;
      this.drawText(ctx, '가방 ' + used + '/' + total + ' I', 8, 86, used >= total ? '#ff6b6b' : '#7fa86a');
    }

    // ── 공격 쿨다운 (짧아서 눈에 잘 안 띄지만 리듬 파악에 도움이 된다)
    if (player.cooldown > 0) {
      const wcd = (player.weaponSpec ? player.weaponSpec().cooldown : CONFIG.player.attackCooldown);
      const ratio = 1 - player.cooldown / wcd;
      this.bar(ctx, 8, 38, 40, 2, ratio, '#7ec8ff', '#20303a');
    }

    // ── 2주차: 포션 HUD
    if (typeof SPRITES !== 'undefined' && SPRITES.potion) {
      ctx.drawImage(SPRITES.potion, 8, 44);
    }
    this.drawText(ctx, player.potions + '/' + player.maxPotions + '개  E', 21, 48, '#ffd93d');

    // ── 장착 무기 HUD (종류 + 레벨)
    if (player.weaponSpec) {
      const set = typeof SPRITES !== 'undefined' && SPRITES.weapons && SPRITES.weapons[player.weapon];
      const icon = set && set[levelTier(player.weaponLevel)];
      if (icon) ctx.drawImage(icon, 8, 58);
      if (player.weaponLegend) this.drawRainbowText(ctx, player.weaponLabel(), 23, 62);
      else this.drawText(ctx, player.weaponLabel(), 23, 62, player.weaponColor());
      // 박아 넣은 속성은 이름 뒤에 색 점 하나로 (자리가 좁다)
      const el = player.weaponElement && CONFIG.forge.elements[player.weaponElement];
      if (el) {
        ctx.fillStyle = el.color;
        ctx.fillRect(23 + this.textWidth(player.weaponLabel()) + 3, 62, 3, 3);
      }
    }

    // 체력이 낮고 포션이 있으면 깜빡이며 마시라고 알린다
    if (!player.dead && player.potions > 0 && player.hp / player.maxHp < 0.3 &&
        Math.floor(performance.now() / 350) % 2 === 0) {
      const hint = 'E 키로 포션!';
      this.drawText(ctx, hint, CONFIG.VIEW_W / 2, 8, '#ff6b6b', true);
    }

    if (showInventory) Inventory.draw(ctx, player);   // 여러 칸짜리 가방 창

    // ── 스킬 바 (화면 아래 가운데) — 가방 창이 그 자리까지 내려오므로 열려 있는 동안은 비켜준다
    if (player.skillCooldowns && !showInventory) this.drawSkillBar(ctx, player);

    /* ── 쓰러졌을 때 — 어디서 다시 시작하는지까지 알려 준다.
       들판에서는 마을(시작점·비석 앞)에서, 보스 방에서는 동굴 입구 앞에서 다시 시작한다.
       데스 페널티로 들고 있던 골드의 절반을 잃는다 — 얼마를 잃었는지 함께 띄운다.
       (예전의 "곧 다시 일어선다"는 번역투인 데다 어디서 일어나는지도 말해 주지 않았다) */
    if (player.dead) {
      ctx.fillStyle = 'rgba(20,8,8,0.55)';
      ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);
      this.drawText(ctx, '쓰러졌습니다', CONFIG.VIEW_W / 2, CONFIG.VIEW_H / 2 - 16, '#ff6b6b', true, true, UI.TEXT_SCALE * 2);
      const where = Game.inArena ? '잠시 후 동굴 밖에서 다시 시작합니다' : '잠시 후 마을에서 다시 시작합니다';
      this.drawText(ctx, where, CONFIG.VIEW_W / 2, CONFIG.VIEW_H / 2 + 4, '#e0b8b8', true, true);
      if (player.goldLost > 0) {
        this.drawText(ctx, '골드를 절반 잃었습니다  -' + player.goldLost, CONFIG.VIEW_W / 2, CONFIG.VIEW_H / 2 + 14, '#ffd93d', true, true);
      }
    }
  },

  /* 스킬 칸 — 키, 이름, 쿨다운, 잠김 여부를 한 자리에서 보여준다.
     쿨다운은 칸이 아래에서 위로 밝아지며 차오른다. */
  drawSkillBar(ctx, player) {
    const list = player.currentSkills();   // 무기마다 다르다
    const slotW = 30, slotH = 16, gap = 5;   // 스킬 이름이 한글 다섯 자까지 간다
    const total = list.length * slotW + (list.length - 1) * gap;
    let x = Math.round((CONFIG.VIEW_W - total) / 2);
    const y = CONFIG.VIEW_H - 21;

    for (const spec of list) {
      const locked = player.level < spec.unlockLevel;
      const cd = player.skillCooldowns[spec.id] || 0;
      const ready = !locked && cd <= 0;

      ctx.fillStyle = '#17110d';
      ctx.fillRect(x - 1, y - 1, slotW + 2, slotH + 2);
      ctx.fillStyle = locked ? '#1d211b' : '#252c22';
      ctx.fillRect(x, y, slotW, slotH);

      // 쿨다운이 도는 동안에는 아래쪽부터 차오른다 (쿨다운 감소가 붙으면 기준도 줄어든다)
      if (cd > 0) {
        const full = (player.skillCooldownMax && player.skillCooldownMax[spec.id]) || spec.cooldown;
        const filled = Math.round(slotH * (1 - cd / full));
        ctx.fillStyle = '#38452f';
        ctx.fillRect(x, y + slotH - filled, slotW, filled);
      }
      // 강화가 도는 동안엔 남은 시간이 붉게 줄어든다
      if (player.buff && player.buff.id === spec.id) {
        const left = Math.round(slotW * player.buff.timeLeft / player.buff.time);
        ctx.fillStyle = '#5a1f1f';
        ctx.fillRect(x, y, left, slotH);
      }

      if (locked) {
        this.drawText(ctx, spec.key, x + 2, y + 2, '#5f6b59');
        this.drawText(ctx, spec.unlockLevel + '레벨', x + 2, y + 9, '#5f6b59');
      } else {
        const color = ready ? spec.color : '#96a08d';
        this.drawText(ctx, spec.key, x + 2, y + 2, color);
        this.drawText(ctx, spec.name, x + 2, y + 9, color);
        // 쓸 수 있게 되면 테두리가 켜진다
        if (ready) {
          ctx.strokeStyle = spec.color;
          ctx.strokeRect(x + 0.5, y + 0.5, slotW - 1, slotH - 1);
        }
      }
      x += slotW + gap;
    }
  },

  /* 보스 체력바 — 화면 위쪽 전체. 일반 몬스터의 머리 위 체력바와 달리
     항상 떠 있고, 2페이즈에 들어가면 색이 붉어진다. */
  drawBossBar(ctx, boss) {
    // 왼쪽 HUD(~x85)와 오른쪽 KILLS(~x349) 사이에 들어가도록 좁게 잡는다
    const w = 210, x = Math.round((CONFIG.VIEW_W - w) / 2), y = 16;
    const ratio = Util.clamp(boss.hp / boss.maxHp, 0, 1);

    const sub = boss.subBar ? boss.subBar() : null;
    ctx.fillStyle = '#17110d';
    ctx.fillRect(x - 2, y - 2, w + 4, sub ? 13 : 10);
    ctx.fillStyle = '#3a1414';
    ctx.fillRect(x, y, w, 6);
    // 돌아올 수 있는 체력 (흩어진 슬라임 조각) — 체력 끝에 옅게 이어 붙인다
    const ghost = boss.ghostHp ? Util.clamp(boss.ghostHp(), 0, 1 - ratio) : 0;
    if (ghost > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(x + Math.round(w * ratio), y, Math.max(1, Math.round(w * ghost)), 6);
    }
    ctx.fillStyle = boss.phase2 ? '#ff6b6b' : boss.palette.M;
    ctx.fillRect(x, y, Math.round(w * ratio), 6);
    // 단계 눈금 — 여기를 넘기면 보스가 달라진다 (단계가 없는 보스는 눈금도 없다)
    ctx.fillStyle = '#17110d';
    for (const m of (boss.phaseMarks ? boss.phaseMarks() : [])) ctx.fillRect(x + Math.round(w * m), y, 1, 6);
    // 체력바 아래 가는 막대 (만년빙 거상의 갑옷)
    if (sub) {
      ctx.fillStyle = '#1c2630';
      ctx.fillRect(x, y + 7, w, 2);
      ctx.fillStyle = sub.color;
      ctx.fillRect(x, y + 7, Math.round(w * Util.clamp(sub.ratio, 0, 1)), 2);
    }

    const tag = boss.phaseName || '';
    const label = boss.name + (tag ? '  ' + tag : '');
    this.drawText(ctx, label, CONFIG.VIEW_W / 2, y - 9, tag ? (boss.phaseColor || '#ff6b6b') : '#f0d9b5', true);
  },

  /* 보스 방에서 나가는 굴 앞에 섰을 때 뜨는 안내 (들어가는 쪽은 drawCaveSign 이 이름판과 함께 그린다).
     readyIn 이 있으면 남은 시간을 분·초로 보여준다. */
  drawCavePrompt(ctx, cave, cam, readyIn, verb) {
    if (!cave) return;
    const sx = Math.round(cave.x - cam.x), sy = Math.round(cave.y - cam.y);
    if (readyIn > 0) {
      const m = Math.floor(readyIn / 60), s = Math.ceil(readyIn % 60);
      const label = m > 0 ? (m + '분 ' + s + '초') : (s + '초');
      this.drawText(ctx, label, sx, sy - 40, '#8f9aa8', true);
      return;
    }
    // 깜빡여서 눈에 띄게
    if (Math.floor(World.time * 3) % 2 === 0) return;
    this.drawText(ctx, 'F  ' + verb, sx, sy - 40, '#ff6b6b', true);
  },

  /* 보스 동굴 입구의 이름판 — 안에 누가 사는지, 몇 레벨인지, 이미 잡았는지.
     입구에 다가가면(peekRange) 뜨고, 문 앞까지 오면(enterRange) 그 아래에 F 안내가 깜빡인다.
     얼굴은 보스 그림 생성기(Creatures)로 작게 새로 그린 것이다 — 늘려 그리지 않는다.

        ┌─────────────────────────┐
        │ ┌──────┐ GIANT SLIME     │
        │ │ 얼굴 │ LV 12  CLEARED  │
        │ └──────┘                 │
        └─────────────────────────┘
                 F  ENTER                          */
  drawCaveSign(ctx, cave, cam, spec, info) {
    if (!cave || !spec) return;
    const sx = Math.round(cave.x - cam.x), sy = Math.round(cave.y - cam.y);
    const face = this.bossFace(spec);
    const lv = spec.level + '레벨', tag = info.slain ? '처치함' : '';
    const textW = Math.max(this.textWidth(spec.name), this.textWidth(lv) + (tag ? 5 + this.textWidth(tag) : 0));
    const BOX_W = 26, BOX_H = 20;
    const w = Math.ceil(4 + BOX_W + 5 + textW + 5), h = BOX_H + 6;
    /* 입구 바로 위 — 화면 위쪽에 바짝 붙으면 날짜 시계 아래로 내려 붙인다 (마을 간판과 같은 규칙).
       위쪽 가운데에 이름표(맵 이름·밤이 온다 등)가 떠 있으면 그 아래로 — 보스 방에서 나오면
       늘 동굴 앞에 서서 맵 이름표를 보게 되는데, 둘이 겹쳐 둘 다 못 읽었다 */
    const x = Util.clamp(sx - Math.round(w / 2), 2, CONFIG.VIEW_W - w - 2);
    const y = Math.max(info.bannerUp ? 42 : CONFIG.village.signMinY, sy - 44 - h);

    this.panel(ctx, x, y, w, h, '#ff6b6b');
    // 얼굴 칸 — 굴 안처럼 어둡게, 보스는 바닥에 발을 딛고 선다
    const bx = x + 3, by = y + 3;
    ctx.fillStyle = '#070605';
    ctx.fillRect(bx, by, BOX_W, BOX_H);
    ctx.fillStyle = '#241c17';
    ctx.fillRect(bx, by + BOX_H - 3, BOX_W, 3);   // 바닥
    if (face) {
      // 다시 도전할 수 없는 동안(굴이 비어 있는 동안)은 얼굴을 흐리게
      if (info.readyIn > 0) ctx.globalAlpha = 0.35;
      ctx.drawImage(face, bx + Math.round((BOX_W - face.width) / 2), by + BOX_H - 1 - face.height);
      ctx.globalAlpha = 1;
    }
    const tx = bx + BOX_W + 5;
    this.drawText(ctx, spec.name, tx, y + 6, '#f0d9b5');
    this.drawText(ctx, lv, tx, y + 15, difficultyColor(spec.level, info.playerLevel || 1));
    if (tag) this.drawText(ctx, tag, tx + this.textWidth(lv) + 5, y + 15, '#8fe0a8');

    // 아래 안내 — 문 앞일 때만. 잡은 지 얼마 안 됐으면 돌아오기까지 남은 시간
    if (!info.atDoor) return;
    const ly = Math.max(y + h + 3, sy - 40);
    if (info.readyIn > 0) {
      const m = Math.floor(info.readyIn / 60), s = Math.ceil(info.readyIn % 60);
      this.drawText(ctx, (m > 0 ? (m + '분 ' + s + '초') : (s + '초')) + ' 뒤에 돌아온다', sx, ly, '#c8d0d8', true);
      return;
    }
    if (Math.floor(World.time * 3) % 2 === 0) return;   // 깜빡여서 눈에 띄게
    this.drawText(ctx, 'F  들어가기', sx, ly, '#ff6b6b', true);
  },

  /* 이름판에 넣을 보스 얼굴 — 실제 보스와 같은 생성기로 칸(26x20)에 맞는 크기로 그린다.
     생성기가 크기별로 기억해 두므로 매 프레임 불러도 새로 그리지 않는다. */
  bossFace(spec) {
    switch (spec.type) {
      case 'slime':    return Creatures.slime(15, 12, false, true);              // 왕관 쓴 거대 슬라임
      case 'wolf':     return Creatures.wolf(22, 16, 0, 'walk', false, true);    // 우두머리 늑대
      case 'mushroom': return Creatures.mushroom(15, 1, false, true);            // 늙은 버섯
      case 'sandworm': return Creatures.worm(10, 16, false, true);               // 모래의 군주
      case 'scorpion': return Creatures.scorpion(22, 13, 0, 'walk', false, true);  // 여왕 전갈
      case 'cactus':   return Creatures.cactusMob(11, 1, false, true);           // 가시 폭군
      case 'wisp':     return Creatures.wisp(13, 0, false, true);                // 서리 망령왕
      case 'yeti':     return Creatures.yeti(12, 14, 0, 'walk', false, true);    // 설인 족장
      case 'golem':    return Creatures.golem(14, 14, 0, 'walk', false, true);   // 만년빙 거상
      default: return null;
    }
  },

  /* 텔레포트 비석 안내 — 어디로 가는지와 그곳 몬스터 레벨대.
     아직 잠겨 있으면 무엇을 해야 열리는지 붉게 알려준다 (그게 관문의 전부다). */
  drawPortalPrompt(ctx, portal, cam, dest, locked) {
    if (!portal || !dest) return;
    const sx = Math.round(portal.x - cam.x), sy = Math.round(portal.y - cam.y);
    if (locked) {
      const boss = CONFIG.bosses[CONFIG.gate.requiredBoss];
      this.drawText(ctx, (boss ? boss.name : '보스') + ' 처치 필요', sx, sy - 44, '#ff6b6b', true);
      this.drawText(ctx, '봉인됨', sx, sy - 52, '#8f9aa8', true);
      return;
    }
    this.drawText(ctx, dest.levelRange[0] + '~' + dest.levelRange[1] + '레벨', sx, sy - 44, '#8f9aa8', true);
    if (Math.floor(World.time * 3) % 2 === 0) return;
    this.drawText(ctx, 'F  ' + dest.name + '(으)로', sx, sy - 52, '#5ff0ff', true);
  },

  // 화면을 까맣게 덮는다 (동굴을 드나들 때의 장면 전환)
  drawFade(ctx, alpha) {
    if (alpha <= 0) return;
    ctx.fillStyle = 'rgba(0,0,0,' + Util.clamp(alpha, 0, 1).toFixed(3) + ')';
    ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);
  },

  /* 화면 위쪽에 잠깐 떴다 사라지는 이름표 (숲 이름, 보스 방 이름).
     끝날 때 깜빡이며 사라져서 화면에 계속 남아 있지 않다. */
  drawBanner(ctx, text, color, timeLeft) {
    if (timeLeft < 0.6 && Math.floor(timeLeft * 12) % 2 === 0) return;

    const w = this.textWidth(text) + 14;
    const x = Math.round((CONFIG.VIEW_W - w) / 2), y = 26;
    ctx.fillStyle = 'rgba(10,12,10,0.72)';
    ctx.fillRect(x, y, w, 13);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + 12, w, 1);
    this.drawText(ctx, text, CONFIG.VIEW_W / 2, y + 4, color, true);
  },

  // 체력이 낮으면 가장자리가 붉게 뛴다 (비네트 모양을 붉게 물들인 것)
  drawLowHp(ctx, player) {
    if (player.dead || player.hp > player.maxHp * CONFIG.fx.lowHpRatio) return;
    if (!SPRITES.vignetteRed) SPRITES.vignetteRed = makeSilhouette(SPRITES.vignette, '#c01818');
    ctx.globalAlpha = 0.45 + Math.sin(World.time * 6) * 0.25;
    ctx.drawImage(SPRITES.vignetteRed, 0, 0);
    ctx.globalAlpha = 1;
  },

  drawSoundState(ctx, on) {
    this.drawText(ctx, on ? '소리 켬' : '소리 끔', CONFIG.VIEW_W / 2, CONFIG.VIEW_H - 26, on ? '#9be564' : '#8f9aa8', true);
  },

  /* 창이 떠 있을 때의 포인터 — 끝(왼쪽 위 꼭짓점)이 마우스 자리다.
     십자는 가운데를 덮어서 칸 속 아이템을 가렸다. 화살표는 아래·오른쪽으로만 뻗어 칸 가운데가 보인다.
     고운 픽셀 단위로 찍는다 (X 테두리, o 흰 속) — 100% 화면에서 가로 4 · 세로 5 게임 단위쯤 */
  POINTER: [
    'X.........',
    'XX........',
    'XoX.......',
    'XooX......',
    'XoooX.....',
    'XooooX....',
    'XoooooX...',
    'XooooooX..',
    'XoooooooX.',
    'XooooXXXXX',
    'XooXoX....',
    'XoX.XoX...',
    'XX..XoX...',
    'X....XoX..',
    '.....XX...',
  ],

  /* 조준점 — 마우스 자리에 검은 테두리를 두른 흰 십자. 적 위에 있으면 붉어진다.
     (OS 십자 커서는 가늘고 색이 없어서 도트 배경에 묻히기 때문에 직접 그린다)
     창(인벤토리·창고·상점 …)이 떠 있으면 십자 대신 작은 화살표 — menu 가 참이면.
     예전 십자는 반지름이 7단위(고운 픽셀 21개)라 아이템 칸(18단위)을 거의 다 덮었다.
     이제 고운 픽셀로 직접 찍어 절반 크기로, 선도 얇게 그린다 */
  drawCrosshair(ctx, player, cam, enemies, menu) {
    if (!Input.mouse.used) return;
    const g = this.fx, F = this.FINE, b = F / 3;   // b = 100% 화면에서 고운 픽셀 하나 (화면이 크면 같이 커진다)
    const fx = Math.round(Input.mouse.x * F), fy = Math.round(Input.mouse.y * F);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);

    if (menu) {
      const P = this.POINTER;
      for (let y = 0; y < P.length; y++) {
        for (let x = 0; x < P[y].length; x++) {
          const c = P[y][x];
          if (c === '.') continue;
          g.fillStyle = c === 'X' ? '#000000' : '#ffffff';
          g.fillRect(fx + x * b, fy + y * b, b, b);
        }
      }
      g.restore();
      return;
    }

    // 적 위에 있으면 붉게
    let hot = false;
    if (enemies) {
      const wx = cam.x + Input.mouse.x, wy = cam.y + Input.mouse.y;
      for (const e of enemies) {
        if (e.dead) continue;
        if (Math.abs(e.x - wx) < e.radius + 3 && Math.abs(e.y - 4 - wy) < e.radius + 5) { hot = true; break; }
      }
    }
    const color = hot ? '#ff6b6b' : '#ffffff';

    // 십자 — 가운데 비우고 네 방향 막대 + 중심점. 검은 테두리를 먼저 깔아 어떤 배경에서도 읽힌다
    const gap = 4 * b, len = 6 * b, t = 2 * b, o = b;
    const cross = (c, k) => {
      g.fillStyle = c;
      const h = t / 2;
      g.fillRect(fx - gap - len - k, fy - h - k, len + 2 * k, t + 2 * k);
      g.fillRect(fx + gap - k, fy - h - k, len + 2 * k, t + 2 * k);
      g.fillRect(fx - h - k, fy - gap - len - k, t + 2 * k, len + 2 * k);
      g.fillRect(fx - h - k, fy + gap - k, t + 2 * k, len + 2 * k);
      g.fillRect(fx - h - k, fy - h - k, t + 2 * k, t + 2 * k);
    };
    cross('#000000', o);
    cross(color, 0);
    g.restore();
  },

  // 시작 화면 — 게임 위에 어둡게 덮고 제목과 안내만 띄운다
  drawTitle(ctx, hasSave) {
    const W = CONFIG.VIEW_W, H = CONFIG.VIEW_H, cx = W / 2, cy = H / 2;
    /* 세상은 옅게만 덮어 뒤의 숲(흔들리는 풀·날리는 꽃가루)이 비쳐 보이게 하고,
       글자가 놓이는 가운데 띠만 한 겹 더 어둡게 깐다 — 예전엔 화면 전체를 짙게 덮어 숲이 거의 안 보였다 */
    ctx.fillStyle = 'rgba(8,12,8,0.42)';
    ctx.fillRect(0, 0, W, H);
    const bandY = cy - 54, bandH = 102;
    ctx.fillStyle = 'rgba(6,9,6,0.7)';
    ctx.fillRect(0, bandY, W, bandH);
    ctx.fillStyle = 'rgba(155,229,100,0.4)';
    ctx.fillRect(0, bandY, W, 1);
    ctx.fillRect(0, bandY + bandH - 1, W, 1);
    // 제목 — 세 배 크기
    this.drawText(ctx, '숲의 모험', cx, cy - 44, '#9be564', true, true, UI.TEXT_SCALE * 3);
    this.drawText(ctx, '작은 도트 액션 롤플레잉', cx, cy - 16, '#7fa86a', true);
    // 세상이 멈춰 있으므로 깜빡임은 실제 시계로 돌린다
    if ((Date.now() % 1000) < 650) {
      this.drawText(ctx, hasSave ? '아무 키나 누르면 이어서 합니다' : '아무 키나 누르면 시작합니다', cx, cy + 3, '#ffe066', true);
    }
    this.drawText(ctx, 'WASD 이동   스페이스 공격   시프트 대시', cx, cy + 24, '#8fa383', true);
    this.drawText(ctx, 'F 상호작용   E 포션   I 가방   M 지도', cx, cy + 33, '#8fa383', true);
    // 맨 아래 — 이 게임이 무엇으로 만들어졌는가 (그림·소리 파일이 하나도 없다)
    this.drawText(ctx, '그림 · 효과음 · 음악 모두 코드로 만들었습니다', cx, H - 14, '#c8d6b8', true, true);
    /* 터치만 되는 기기(휴대폰·태블릿)로 열었으면 알려 준다 — 이 판은 키보드와 마우스로 한다.
       아무 안내가 없으면 화면은 뜨는데 움직이지 않아 고장 난 것처럼 보인다 */
    if (this.touchOnly === undefined) {
      this.touchOnly = !!(window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
    }
    if (this.touchOnly) this.drawText(ctx, '키보드와 마우스로 하는 게임이에요 — PC에서 열어 주세요', cx, cy + 62, '#ff9a6b', true, true);
  },

  // 새 게임 확인 — 저장을 지우는 되돌릴 수 없는 동작이라 한 번 묻는다
  drawConfirm(ctx) {
    const w = 148, h = 52;
    const x = Math.round((CONFIG.VIEW_W - w) / 2), y = Math.round((CONFIG.VIEW_H - h) / 2);
    this.panel(ctx, x, y, w, h, '#ffd93d');
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);
    ctx.fillStyle = 'rgba(16,20,16,0.96)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#6b4a26';
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    this.drawText(ctx, '새 게임을 시작할까요?', x + w / 2, y + 10, '#ffd93d', true);
    this.drawText(ctx, '저장된 진행이 사라집니다', x + w / 2, y + 22, '#c9a0a0', true);
    this.drawText(ctx, 'Y  예        N  아니요', x + w / 2, y + 36, '#f0d9b5', true);
  },

  // 쿨다운(초)을 단어로 — 0.28 단검 FAST, 0.40 검 NORMAL, 0.62 도끼 SLOW
  speedWord(cooldown) {
    if (cooldown < 0.34) return '빠름';
    if (cooldown < 0.51) return '보통';
    return '느림';
  },

};
