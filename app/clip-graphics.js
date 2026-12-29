'use strict';

// Motion graphics. Each one is drawn on a canvas for one moment in time, so the preview and the export match.
// The export draws every moving frame once, on one large picture, and FFmpeg shows them in order.
const clipGraphics = (() => {
  const font = (size, weight = '') => weight + size + 'px "Montserrat ExtraBold", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  const limit = (value) => Math.min(1, Math.max(0, value));
  const soft = (value) => 1 - (1 - limit(value)) ** 3;
  // Goes a little too far and comes back.
  const spring = (value) => {
    const x = limit(value) - 1;
    return 1 + 2.4 * x ** 3 + 1.4 * x ** 2;
  };
  const lines = (layer, most) => layer.text.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, most);

  function fit(ctx, text, size, room) {
    ctx.font = font(size);
    const wide = ctx.measureText(text).width;
    const used = wide > room ? size * room / wide : size;
    ctx.font = font(used);
    return used;
  }
  function dark(color) {
    const [red, green, blue] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
    return red * .299 + green * .587 + blue * .114 < 140;
  }
  const on = (color) => dark(color) ? '#ffffff' : '#111111';
  function outlined(ctx, text, x, y, size, color) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = size / 6;
    ctx.strokeStyle = '#000000';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  // The last number in the text counts up. "$480K a month" counts from $0K to $480K.
  function counted(text, share) {
    const found = /\d[\d,]*(?:\.\d+)?/u.exec(text);
    if (!found) return text;
    const places = found[0].split('.')[1]?.length || 0;
    const value = Number(found[0].replaceAll(',', '')) * share;
    const number = value.toLocaleString('en-US', {minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: found[0].includes(',')});
    return text.slice(0, found.index) + number + text.slice(found.index + found[0].length);
  }

  // moving: seconds of movement at the start. box: x, y, width and height as shares of the frame.
  const kinds = {
    name: {
      label: 'Name tag', help: 'Name on line 1, who they are on line 2', text: 'Travis Hunter\nTwo-way star', moving: .5, box: [.05, .6, .72, .105],
      draw(ctx, layer, width, height, time) {
        const [name = '', role] = lines(layer, 2);
        const shown = soft(time / .35);
        const bar = height * .08;
        const top = role ? height * .6 : height;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width * shown, height);
        ctx.clip();
        const size = fit(ctx, name, top * .56, width - bar * 5);
        const wide = Math.min(width, ctx.measureText(name).width + bar * 5);
        ctx.fillStyle = '#111111';
        ctx.fillRect(0, 0, wide, top);
        ctx.fillStyle = layer.color;
        ctx.fillRect(0, 0, bar, top);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(name, bar * 2.6, top / 2 + size * .04);
        ctx.restore();
        if (!role) return;
        const second = soft((time - .15) / .35);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width * second, height);
        ctx.clip();
        fit(ctx, role, height * .25, width - bar * 5);
        ctx.fillStyle = layer.color;
        ctx.fillRect(0, top, Math.min(width, ctx.measureText(role).width + bar * 5), height - top);
        ctx.fillStyle = on(layer.color);
        ctx.fillText(role, bar * 2.6, top + (height - top) / 2 + 1);
        ctx.restore();
      },
    },
    number: {
      label: 'Number that counts up', help: 'Write the final number, with a label on line 2 if you like', text: '$480K\na month', moving: .95, box: [.06, .16, .88, .16],
      draw(ctx, layer, width, height, time) {
        const [value = '', label] = lines(layer, 2);
        const grow = .6 + .4 * spring(time / .3);
        const room = label ? height * .68 : height;
        ctx.textAlign = 'center';
        ctx.globalAlpha = limit(time / .1);
        ctx.save();
        ctx.translate(width / 2, room / 2);
        ctx.scale(grow, grow);
        // Fitted to the final number, so the size stays still while it counts.
        const size = fit(ctx, value, room * .84, width * .88);
        outlined(ctx, counted(value, soft((time - .05) / .85)), 0, size * .04, size, layer.color);
        ctx.restore();
        if (label) {
          const small = fit(ctx, label, height * .22, width * .88);
          outlined(ctx, label, width / 2, room + (height - room) * .45, small, '#ffffff');
        }
      },
    },
    list: {
      label: 'List that builds up', help: 'One item on each line, up to 4', text: 'First reason\nSecond reason\nThird reason', moving: 1.6, box: [.06, .16, .88, .24],
      draw(ctx, layer, width, height, time) {
        const items = lines(layer, 4);
        const row = height / Math.max(1, items.length);
        const tall = Math.min(row * .84, width * .15);
        items.forEach((item, index) => {
          const shown = limit((time - index * .4) / .3);
          if (!shown) return;
          const y = row * index + row / 2;
          ctx.save();
          ctx.globalAlpha = limit(shown * 2);
          ctx.translate(-(1 - soft(shown)) * width * .3, 0);
          const size = fit(ctx, item, tall * .46, width - tall * 1.6);
          ctx.fillStyle = 'rgba(17,17,17,.92)';
          ctx.beginPath();
          ctx.roundRect(0, y - tall / 2, Math.min(width, ctx.measureText(item).width + tall * 1.55), tall, tall * .2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(item, tall * 1.15, y + size * .04);
          ctx.fillStyle = layer.color;
          ctx.beginPath();
          ctx.roundRect(tall * .14, y - tall * .36, tall * .72, tall * .72, tall * .16);
          ctx.fill();
          ctx.font = font(tall * .44);
          ctx.textAlign = 'center';
          ctx.fillStyle = on(layer.color);
          ctx.fillText(String(index + 1), tall * .5, y + tall * .02);
          ctx.restore();
        });
      },
    },
    versus: {
      label: 'This or that', help: 'One side on each line', text: 'Henry\nSanders', moving: .6, box: [.04, .17, .92, .12],
      draw(ctx, layer, width, height, time) {
        const [left = '', right = ''] = lines(layer, 2);
        const come = (1 - soft(time / .35)) * width * .55;
        const half = width / 2;
        for (const [text, side, fill] of [[left, -1, '#111111'], [right, 1, layer.color]]) {
          ctx.save();
          ctx.translate(side * come, 0);
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.roundRect(side < 0 ? 0 : half, height * .12, half, height * .76, side < 0 ? [height * .14, 0, 0, height * .14] : [0, height * .14, height * .14, 0]);
          ctx.fill();
          fit(ctx, text, height * .34, half - height * .62);
          ctx.textAlign = 'center';
          ctx.fillStyle = on(fill);
          ctx.fillText(text, half + side * (half + height * .3) / 2, height / 2 + 2);
          ctx.restore();
        }
        const pop = time < .25 ? 0 : spring((time - .25) / .3);
        if (pop <= 0) return;
        ctx.translate(half, height / 2);
        ctx.scale(pop, pop);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, height * .29, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = font(height * .24);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#111111';
        ctx.fillText('VS', 0, 2);
      },
    },
    circle: {
      label: 'Hand-drawn circle', help: 'Drag it over the thing to look at', text: '', moving: .45, box: [.25, .35, .5, .2],
      draw(ctx, layer, width, height, time) {
        const line = Math.min(width, height) * .06;
        const turn = Math.PI * 2.15 * soft(time / .42);
        if (turn <= 0) return;
        ctx.lineCap = ctx.lineJoin = 'round';
        const path = () => {
          ctx.beginPath();
          for (let step = 0; step <= 80; step++) {
            const angle = -2.2 + turn * step / 80;
            const wobble = .93 - .05 * (turn * step / 80) / Math.PI + .02 * Math.sin(angle * 3);
            ctx.lineTo(width / 2 + Math.cos(angle) * (width / 2 - line) * wobble, height / 2 + Math.sin(angle) * (height / 2 - line) * wobble);
          }
        };
        for (const [color, wide] of [['rgba(0,0,0,.55)', line * 1.5], [layer.color, line]]) {
          path();
          ctx.lineWidth = wide;
          ctx.strokeStyle = color;
          ctx.stroke();
        }
      },
    },
    arrow: {
      label: 'Arrow', help: 'Drag the tip to the thing to look at', text: '', moving: .45, box: [.35, .3, .3, .16],
      draw(ctx, layer, width, height, time) {
        const shown = soft(time / .28);
        if (shown <= 0) return;
        const line = Math.min(width, height) * .1;
        const from = [width * .14, height * .14];
        const to = [width * .82, height * .82];
        const bend = [width * .8, height * .16];
        const at = (share) => [0, 1].map((axis) => (1 - share) ** 2 * from[axis] + 2 * (1 - share) * share * bend[axis] + share ** 2 * to[axis]);
        ctx.lineCap = ctx.lineJoin = 'round';
        const head = spring((time - .22) / .22);
        const draw = (color, wide) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = wide;
          ctx.beginPath();
          for (let step = 0; step <= 40; step++) ctx.lineTo(...at(shown * step / 40));
          ctx.stroke();
          if (time < .22) return;
          const size = line * 2.6 * Math.max(0, head);
          const angle = Math.atan2(to[1] - bend[1], to[0] - bend[0]);
          ctx.beginPath();
          for (const side of [-2.5, 0, 2.5]) {
            ctx.lineTo(to[0] + (side ? Math.cos(angle + side) * size : 0), to[1] + (side ? Math.sin(angle + side) * size : 0));
          }
          ctx.stroke();
        };
        draw('rgba(0,0,0,.6)', line * 1.6);
        draw(layer.color, line);
      },
    },
    progress: {
      label: 'Progress bar', help: 'Fills up until its block ends', text: '', moving: 0, slide: true, box: [0, 0, 1, .009],
      draw(ctx, layer, width, height, time, share) {
        ctx.fillStyle = 'rgba(0,0,0,.45)';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = layer.color;
        ctx.fillRect(0, 0, width * share, height);
      },
    },
  };
  const leaving = .2;

  function size(layer, ratio) {
    const high = 1080 / Math.min(1, ratio);
    return [Math.max(2, Math.round(high * ratio * layer.width / 2) * 2), Math.max(2, Math.round(high * layer.height / 2) * 2)];
  }

  // time counts from the start of the block and left counts down to its end.
  function paint(ctx, layer, width, height, time, left) {
    const kind = kinds[layer.graphic];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = 1;
    const out = document.createElement('canvas');
    if (!kind.slide && left < leaving) {
      // Everything leaves the same way: it fades as one picture.
      out.width = width;
      out.height = height;
      const inner = out.getContext('2d');
      inner.textBaseline = 'middle';
      kind.draw(inner, layer, width, height, time, 1);
      ctx.globalAlpha = limit(left / leaving);
      ctx.drawImage(out, 0, 0);
    } else kind.draw(ctx, layer, width, height, time, limit(time / Math.max(.01, time + left)));
    ctx.restore();
  }

  function draw(layer, canvas, ratio, time = Infinity, left = Infinity) {
    [canvas.width, canvas.height] = size(layer, ratio);
    const still = time === Infinity;
    paint(canvas.getContext('2d'), layer, canvas.width, canvas.height, still ? 100 : time, still ? 100 : left);
    return canvas;
  }

  // One picture with all the different frames in a grid, and how to play them.
  function sheet(layer, ratio, length) {
    const kind = kinds[layer.graphic];
    const [width, height] = size(layer, ratio);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (kind.slide) {
      canvas.width = width * 2;
      canvas.height = height;
      paint(ctx, layer, width, height, 1, 0);
      ctx.translate(width, 0);
      paint(ctx, layer, width, height, 0, 1);
      return {canvas, motion: {slide: true}};
    }
    const fps = 30;
    const exit = Math.min(leaving, length / 3);
    const enter = Math.ceil(Math.min(kind.moving, length - exit) * fps);
    const leave = Math.round(exit * fps);
    const count = enter + 1 + leave;
    const columns = Math.max(1, Math.min(count, Math.floor(8000 / width)));
    canvas.width = width * columns;
    canvas.height = height * Math.ceil(count / columns);
    for (let frame = 0; frame < count; frame++) {
      ctx.setTransform(1, 0, 0, 1, frame % columns * width, Math.floor(frame / columns) * height);
      const out = frame - enter;
      paint(ctx, layer, width, height, frame <= enter ? frame / fps : Math.max(kind.moving, length - exit), out > 0 ? leaving * (1 - out / (leave + 1)) : leaving);
    }
    return {canvas, motion: {fps, enter, leave, columns, rows: Math.ceil(count / columns)}};
  }

  return {kinds, draw, sheet, counted};
})();
if (typeof module !== 'undefined') module.exports = clipGraphics;
