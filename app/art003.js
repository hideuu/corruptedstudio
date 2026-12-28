(function () {
  const names = ["voicehook", "voiceplay", "voiceair", "voicebone", "voicebass", "voicemic"];
  const voice = { look: "classic", scenes: names.map(visual => ({ visual })) };
  let switchedOff;
  let loop;

  window.installVoicePictures(({
    context, cat, atmosphere, drifting, rect, oval, poly, path,
    line, gradient, lightWash, cap, smooth, gaze,
  }) => {
    const air = "#a6edff";
    const bone = "#ffd299";
    const ink = "#221c35";

    function frame(x, y, width, height, edge, inside) {
      rect(x + 3, y, width - 6, height, edge);
      rect(x, y + 3, width, height - 6, edge);
      rect(x + 2, y + 3, width - 4, height - 6, inside);
    }

    function glow(x, y, radius, rgb, strength) {
      const ctx = context();
      ctx.fillStyle = lightWash(x, y, radius, "rgba(" + rgb + "," + strength + ")", "rgba(" + rgb + ",0)");
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    function waveform(x, y, width, time, color, height) {
      for (let i = 0; i < width; i += 3) {
        const envelope = .36 + .64 * Math.sin(Math.PI * (i + 1) / width);
        const amplitude = 1 + height * envelope * Math.abs(Math.sin(i * .47 - time * 7) * Math.cos(i * .32 + time));
        rect(x + i, y - amplitude * .5, 2, amplitude, color);
      }
    }

    function phone(x, y, u, scale, playback) {
      const ctx = context();
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      ctx.scale(scale, scale);
      frame(2, 2, 37, 61, "#261a32", "#261a32");
      frame(0, 0, 37, 61, "#322438", "#b98281");
      frame(2, 2, 32, 56, "#5f455e", "#252941");
      rect(4, 11, 28, 33, gradient(4, 11, 32, 44, [[0, "#435f76"], [1, "#292641"]]));
      rect(13, 5, 10, 2, "#775567");
      rect(5, 11, 25, 1, "#7899a4");
      rect(4, 13, 1, 29, "#60778f");
      const color = playback === 1 ? air : "rgb(" + [
        Math.round(170 - 4 * playback), Math.round(148 + 89 * playback), Math.round(174 + 81 * playback),
      ].join(",") + ")";
      oval(18, 34, 6, 6, color);
      poly([[17, 31], [17, 37], [21, 34]], "#35425a");
      waveform(6, 20, 24, u, color, 3 + 5 * playback);
      rect(13, 52, 10, 2, "#a9848e");
      ctx.restore();
    }

    function rings(x, y, time, direction, color, amount = 4, strength = 1) {
      const ctx = context();
      for (let i = 0; i < amount; i++) {
        const p = (time * 1.15 + i / amount) % 1;
        const r = 4 + p * 19;
        const offset = direction * (p * 13 + 3);
        ctx.globalAlpha = (1 - p) * .85 * strength;
        path([[x + offset, y - r * .55], [x + offset + direction * 3, y - r * .29],
          [x + offset + direction * 4, y], [x + offset + direction * 3, y + r * .29],
          [x + offset, y + r * .55]], color, 2);
      }
      ctx.globalAlpha = 1;
    }

    function recordingStudio(u) {
      rect(0, 0, 180, 320, gradient(0, 35, 170, 279, [[0, "#313450"], [.55, "#242843"], [1, "#161829"]]));
      poly([[0, 0], [151, 0], [122, 193], [0, 224]], "#303650");
      poly([[151, 0], [180, 0], [180, 217], [122, 193]], "#222740");
      for (let j = 0; j < 3; j++) {
        const x = 5 + j * 48, y = 23 - j * 3;
        poly([[x, y], [x + 42, y - 3], [x + 40, y + 105], [x, y + 112]], "#191e35");
        poly([[x + 2, y + 2], [x + 39, y - 1], [x + 37, y + 103], [x + 2, y + 109]],
          gradient(x, y, x + 41, y + 103, [[0, "#464864"], [.4, "#363852"], [1, "#2b304a"]]));
        for (let k = 0; k < 6; k++) {
          const left = x + 5 + 5 * k;
          line(left, y + 5, left - k * .32, y + 106 - k, "#272c47", 2);
          line(left + 2, y + 4, left + 2 - k * .32, y + 105 - k, "#484b66");
          for (let m = 0; m < 17; m++) {
            const py = y + 8 + m * 5;
            rect(left + ((m + k) % 3) - m * .12, py, 1, 1, (m + k) % 4 ? "#40435b" : "#545674");
          }
        }
      }
      poly([[0, 196], [123, 171], [180, 190], [180, 320], [0, 320]],
        gradient(30, 183, 137, 299, [[0, "#504052"], [.44, "#392c45"], [1, "#211c32"]]));
      path([[0, 196], [123, 171], [180, 190]], "#625061", 2);
      for (let i = -4; i < 8; i++) line(i * 37, 320, 120 + i * 7, 183, "#31273f");
      for (const [left, right] of [[201, 197], [222, 214], [253, 241], [300, 280]]) {
        line(0, left, 180, right, "#574058");
        line(0, left + 1, 180, right + 1, "#30243c");
      }
      poly([[103, 154], [171, 162], [173, 200], [167, 199], [164, 169], [104, 161]], "#201d31");
      poly([[135, 150], [141, 151], [139, 202], [135, 205]], "#5a3743");
      poly([[103, 150], [129, 139], [180, 147], [180, 163], [108, 157]], "#2b2138");
      poly([[106, 148], [130, 137], [180, 145], [180, 153], [109, 155]], "#8c5150");
      poly([[109, 148], [131, 139], [180, 146], [180, 150], [126, 152]], "#a5685a");
      path([[108, 151], [134, 146], [156, 148], [180, 148]], "#c38366");
      path([[110, 156], [148, 154], [180, 155]], "#5d3748", 2);
      for (const [x, y, width, height] of [[127, 119, 18, 25], [158, 111, 19, 33]]) {
        poly([[x, y], [x + 4, y - 3], [x + width, y - 3], [x + width, y + height], [x, y + height]], "#222035");
        rect(x + 2, y + 1, width - 4, height - 3, "#39304b");
        rect(x + 2, y + 1, 1, height - 3, "#655069");
        oval(x + width / 2, y + 6, 2, 2, "#211e35");
        oval(x + width / 2, y + height - 10, 6, 7, "#1d1d33");
        oval(x + width / 2, y + height - 10, 4, 5, "#524260");
        oval(x + width / 2, y + height - 10, 2, 2, "#2d273f");
      }
      frame(145, 133, 14, 11, "#46324b", "#22243a");
      for (let i = 0; i < 4; i++) {
        const level = 1 + (Math.sin(u * 3 + i * 1.71) > -.15 ? 2 : 0);
        rect(148 + i * 2, 141 - level, 1, level, i === 3 ? "#b78b65" : "#6b938c");
      }
      glow(151, 81, 65, "251,159,97", .18);
      rect(141, 74, 24, 13, "#242139");
      frame(141, 72, 23, 11, "#654453", "#a7544b");
      rect(145, 74, 15, 6, "#dd815b");
      rect(147, 75, 11, 2, "#ffbd81");
      rect(143, 81, 19, 1, "#e8a073");
      for (let i = 0; i < 3; i++) rect(161 + i, 76 + i, 1, 1, "#f9ac72");
      glow(25, 86, 115, "167,192,230", .15);
    }

    function host(u, beat) {
      const close = beat === 1;
      const end = beat === 5;
      const off = end && switchedOff;
      const reset = end ? smooth(0, 1, loop) : 0;
      const playback = off ? smooth(.18, .86, loop) : 1;
      const ambientTime = u * (1 - reset);
      const ctx = context();
      const snap = Math.sin(smooth(.08, .58, u) * Math.PI);
      const surprise = end ? (off ? 0 : .2) : .95 * snap;
      recordingStudio(ambientTime);
      const floor = close ? 219 : 224;
      oval(82, floor, 40, 7, "#352639");
      oval(82, floor, 26, 4, "#291f34");
      glow(48, 78, 100, "255,219,142", .14);
      ctx.save();
      ctx.translate(close ? -7 : 10, close ? 16 : 13);
      const scale = close ? .965 : .9;
      ctx.scale(scale, scale);
      const recoil = .55 * snap * (1 - reset);
      const reach = .56 + .16 * Math.sin(u * 1.3) * (1 - reset);
      const y = (close ? 16 : 19) + Math.round((Math.sin(u * 3.6) * 1.6 - snap * 4) * (1 - reset));
      gaze(off ? -2 + 5 * reset : 3, off ? 3 * reset : 3);
      const [wristX, wristY] = cat(41 - recoil * 6, y, reach, recoil, surprise, u + beat * 4);
      const x = wristX - 5;
      const phoneY = wristY - (close ? 60 : 37);
      if (playback) glow(x + 9, phoneY + 12, 38, "151,226,255", .26 * playback);
      phone(x, phoneY, ambientTime, close ? 1.24 : .87, playback);
      if (playback) {
        rings(x - 3, phoneY + 21, ambientTime, -1, air, 4, playback);
        ctx.globalAlpha = playback;
        line(x - 2, wristY + 1, x + 2, wristY - 1, "#fff3df", 2);
      }
      ctx.restore();

      if (!end && snap > .24) {
        path([[26, 60], [19, 50], [27, 52], [22, 42]], "#ffdf91", 2);
        path([[111, 44], [105, 52], [111, 51], [106, 61]], "#fff0ac", 2);
      }
      if (end && loop < .75) {
        const dismiss = smooth(.04, .75, loop);
        const sliderX = 118 + Math.round(9 * dismiss), sliderY = 65;
        ctx.save();
        ctx.globalAlpha = 1 - dismiss;
        frame(sliderX, sliderY, 48, 21, "#704255", "#54344d");
        frame(sliderX + 3, sliderY + 3, 42, 15, "#a77279", "#322c48");
        const knob = off ? sliderX + 10 : sliderX + 37;
        if (!off) glow(knob, sliderY + 10, 17, "255,220,148", .39);
        oval(knob, sliderY + 10, 6, 6, off ? "#9f91ae" : "#ffc982");
        oval(knob - 1, sliderY + 9, 3, 2, off ? "#c8b5c3" : "#fff5c9");
        if (off) path([[sliderX + 23, sliderY + 13], [sliderX + 33, sliderY + 6]], "#db94a8", 2);
        ctx.restore();
      }
    }

    function anatomy(u, throughBone) {
      const activeColor = throughBone ? bone : air;
      atmosphere(throughBone ? "#582c58" : "#455480", "#251d42", 92, 134);
      drifting(u, throughBone ? "#ed9bab" : "#b7b8ed", 27, 239);
      for (let y = 58; y < 227; y += 12) {
        for (let x = 12; x < 174; x += 12) rect(x, y, 1, 1, "#63577e");
      }
      const outline = [[106, 221], [106, 191], [97, 175], [75, 169], [63, 155], [59, 145],
        [56, 140], [59, 135], [55, 131], [55, 125], [45, 126], [43, 120],
        [56, 104], [60, 82], [73, 63], [95, 55], [122, 55], [140, 63],
        [155, 79], [162, 100], [160, 127], [147, 146], [139, 174], [145, 221]];
      poly(outline, "#291f3b");
      poly(outline.map(([x,y]) => [101 + (x - 101) * .966, 133 + (y - 133) * .965]),
        gradient(54, 66, 157, 206, [[0, "#f0acb0"], [.42, "#b96890"], [1, "#613b70"]]));
      path([[59, 99], [63, 80], [75, 66], [93, 60], [109, 59]], "#ffd1bd", 2);
      path([[49, 120], [57, 121], [62, 126], [70, 125]], "#7b4368", 2);
      path([[64, 105], [70, 101], [79, 102]], "#713d67", 3);
      oval(73, 108, 3, 2, "#4d3054");

      const skull = [[73, 92], [81, 75], [97, 67], [122, 67], [141, 78], [151, 95],
        [152, 111], [144, 128], [133, 136], [115, 136], [104, 146], [93, 155], [76, 153],
        [66, 142], [76, 143], [85, 145], [96, 138], [105, 125], [90, 118], [84, 102]];
      poly(skull, throughBone ? "#743f64" : "#854e76");
      poly(skull.map(([x,y]) => [107 + (x - 107) * .93, 110 + (y - 110) * .94]),
        gradient(77, 69, 149, 152, throughBone
          ? [[0, "#ffe4ba"], [.46, "#e5a5a3"], [1, "#a85f88"]]
          : [[0, "#dba0b7"], [.46, "#b777a0"], [1, "#8d5b8a"]]));
      path([[91, 78], [106, 85], [113, 97], [122, 93], [135, 97], [145, 94]],
        throughBone ? "#b67486" : "#9b618c", 2);
      path([[84, 149], [92, 147], [98, 142]], throughBone ? "#ffe4ba" : "#c68da6");
      path([[58, 135], [74, 134], [90, 131], [101, 135], [111, 157], [110, 189], [116, 218]],
        "#633759", 5);
      path([[59, 136], [75, 136], [89, 134], [99, 138], [108, 157], [107, 186], [113, 215]],
        "#dd8c99", 2);
      oval(109, 178, 5, 6, "#f7a89d");
      path([[107, 176], [111, 180], [108, 183]], "#733b61", 2);

      // Outer ear, canal, eardrum, then middle ear and cochlea.
      oval(128, 122, 11, 15, "#713c66");
      oval(128, 121, 9, 12, "#efaaac");
      path([[124, 116], [127, 112], [132, 113], [134, 119], [130, 123], [130, 128]], "#a1587a", 2);
      path([[128, 123], [120, 124], [113, 125]], "#553555", 4);
      line(116, 121, 114, 128, "#ffd1bb", 2);
      path([[113, 125], [110, 122], [107, 125]], "#e2b3ab", 2);
      oval(103, 125, 7, 7, "#6c3d69");
      path([[99, 128], [98, 123], [102, 120], [106, 122], [105, 126], [102, 126]], "#ffd2b2", 2);

      if (throughBone) {
        signal([[109, 178], [99, 160], [89, 148], [95, 140], [103, 125]], u, activeColor, [255, 188, 124]);
        glow(104, 124, 18, "255,190,135", .25 + .15 * Math.sin(u * 8));
      } else {
        signal([[109, 178], [108, 157], [98, 136], [76, 135], [58, 136]], u, "#f8b7c0", [254, 160, 182]);
        // The wave arcs around the head to reach the outer ear through the air.
        signal([[56, 138], [35, 139], [22, 124], [21, 96], [31, 70], [55, 49],
          [88, 39], [126, 39], [155, 52], [169, 74], [173, 101], [158, 117],
          [134, 123], [120, 124], [103, 125]], u, activeColor, [149, 219, 255]);
        rings(52, 137, u, -1, air, 3);
      }
    }

    function signal(points, u, color, rgb) {
      const segments = [];
      let distance = 0;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        segments.push({ a, b, start: distance, length });
        distance += length;
      }
      const ctx = context();
      ctx.globalAlpha = .43;
      path(points, color, 2);
      ctx.globalAlpha = 1;
      for (let d = (u * 71) % 20; d < distance; d += 20) {
        const segment = segments.find(part => d < part.start + part.length);
        const f = (d - segment.start) / segment.length;
        const x = segment.a[0] + f * (segment.b[0] - segment.a[0]);
        const y = segment.a[1] + f * (segment.b[1] - segment.a[1]);
        glow(x, y, 10, rgb.join(","), .48);
        oval(x, y, 2, 2, color);
        rect(x, y, 1, 1, "#fff1d7");
      }
    }

    function bass(u) {
      atmosphere("#553659", "#241b3b", 89, 134);
      drifting(u, "#eab1b0");
      frame(11, 56, 158, 150, "#7b547b", "#342641");
      frame(14, 59, 152, 144, "#a27b8f", "#3f304f");
      cap("AIR", 75, 1, air, 46);
      cap("AIR + BONE", 75, 1, bone, 109);
      for (let x = 25; x <= 157; x += 10) line(x, 89, x, 164, "#4b3a58");
      for (let y = 89; y <= 164; y += 15) line(25, y, 156, y, "#574260");
      line(89, 87, 89, 171, "#967488");
      line(25, 164, 156, 164, "#a98092");

      const addition = smooth(.2, 1.7, u);
      for (let i = 0; i < 8; i++) {
        const h = 12 + 14 * Math.abs(Math.sin(u * 5 + i * .78)) + (1 - i / 8) * 10;
        const boost = addition * Math.max(0, 4 - i) * 10 * (.82 + .18 * Math.sin(u * 5 + i));
        for (const [x, extra, color] of [[29 + i * 7, 0, air], [99 + i * 7, boost, bone]]) {
          rect(x + 1, 163 - h - extra, 5, h + extra + 1, "#2a253b");
          rect(x, 163 - h, 4, h, "#7eabc7");
          rect(x, 163 - h - extra, 4, Math.max(0, extra), "#d58c91");
          rect(x, 162 - h - extra, 4, 2, color);
        }
      }
      glow(117, 133, 41, "255,185,127", .1 * addition);
      cap("LOW", 176, 1, "#c6a5bf", 35);
      cap("HIGH", 176, 1, "#c6a5bf", 65);
      cap("LOW", 176, 1, "#c6a5bf", 105);
      cap("HIGH", 176, 1, "#c6a5bf", 140);
      waveform(27, 191, 54, u, air, 8);
      waveform(99, 191, 54, u, bone, 8 + addition * 10);
    }

    const beats = [
      u => host(u, 0),
      u => host(u, 1),
      u => anatomy(u, false),
      u => anatomy(u, true),
      bass,
      u => host(u, 5),
    ];
    return Object.fromEntries(names.map((name, index) => [name, u => beats[index](u / 1.25)]));
  });

  window.paint003 = function (context, ep, t, state) {
    const time = Math.max(0, Math.min(23.999, t));
    switchedOff = state?.switchedOff ?? time >= 22.27;
    loop = state?.loop ?? 0;
    window.paint(context, voice, time * 1.25);
  };
})();
