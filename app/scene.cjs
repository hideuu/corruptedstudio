"use strict";

const layouts = ["stage", "space", "lab", "outdoor", "cutaway"];
const cameras = ["still", "push", "pan", "drift"];
const cats = ["none", "left", "center", "right"];
const actions = ["idle", "look", "point", "react"];
const types = ["rect", "ellipse", "poly", "line", "arrow", "sprite", "star", "pulse"];
const motions = ["still", "float", "pulse", "slide", "orbit", "flicker", "trace"];

function fail(path, message) {
  throw new Error(`Invalid generated art at ${path}. ${message}`);
}
function object(value, path) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(path, "Expected an object.");
  return value;
}
function choice(value, options, fallback, path) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (!options.includes(value)) fail(path, `Expected one of ${options.join(", ")}.`);
  return value;
}
function number(value, min, max, fallback, path) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    fail(path, `Expected a number from ${min} to ${max}.`);
  }
  return Math.round(value * 100) / 100;
}
function color(value, fallback, path) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== "string" || !/^#[a-f0-9]{6}$/i.test(value)) fail(path, "Expected a six-digit hex color.");
  return value.toUpperCase();
}
function validateArt(raw) {
  const art = object(raw, "art");
  const palette = object(art.palette === undefined ? {} : art.palette, "palette");
  if (!Array.isArray(art.objects) || art.objects.length < 1 || art.objects.length > 24) {
    fail("objects", "Expected 1–24 objects.");
  }
  const objects = art.objects.map((value, index) => {
    const p = `objects[${index}]`;
    const item = object(value, p);
    const type = choice(item.type, types, undefined, p + ".type");
    const shade = color(item.color, "#AFCDEA", p + ".color");
    const output = {
      type,
      x: number(item.x, -40, 220, undefined, p + ".x"),
      y: number(item.y, -40, 360, undefined, p + ".y"),
      w: number(item.w, 1, 180, 16, p + ".w"),
      h: number(item.h, 1, 200, 16, p + ".h"),
      color: shade,
      accent: color(item.accent, shade, p + ".accent"),
      depth: number(item.depth, -1, 1, 0, p + ".depth"),
      motion: choice(item.motion, motions, "still", p + ".motion"),
      dx: number(item.dx, -100, 100, 0, p + ".dx"),
      dy: number(item.dy, -120, 120, 0, p + ".dy"),
      rate: number(item.rate, .1, 8, 1, p + ".rate"),
      phase: number(item.phase, 0, 6.28, 0, p + ".phase")
    };
    if (["poly", "line", "arrow"].includes(type)) {
      const min = type === "poly" ? 3 : 2;
      if (!Array.isArray(item.points) || item.points.length < min || item.points.length > 16) {
        fail(p + ".points", `Expected ${min}–16 relative points.`);
      }
      output.points = item.points.map((point, j) => {
        const at = `${p}.points[${j}]`;
        if (!Array.isArray(point) || point.length !== 2) fail(at, "Expected a two-number array.");
        return [number(point[0], -180, 180, undefined, at + "[0]"), number(point[1], -200, 200, undefined, at + "[1]")];
      });
    }
    if (type === "sprite") {
      if (!Array.isArray(item.pixels) || item.pixels.length < 2 || item.pixels.length > 20) {
        fail(p + ".pixels", "Expected 2–20 rows.");
      }
      const width = typeof item.pixels[0] === "string" ? item.pixels[0].length : 0;
      if (width < 2 || width > 20 || item.pixels.some(row => typeof row !== "string" || row.length !== width || !/^[.a-h]+$/.test(row))) {
        fail(p + ".pixels", "Expected equally sized rows of 2–20 characters from . and a–h.");
      }
      const colors = object(item.colors, p + ".colors");
      output.pixels = item.pixels.slice();
      output.colors = {};
      for (const key of new Set(output.pixels.join("").replaceAll(".", ""))) {
        output.colors[key] = color(colors[key], undefined, p + ".colors." + key);
      }
      if (!Object.keys(output.colors).length) fail(p + ".pixels", "The sprite has no visible pixels.");
    }
    return output;
  });
  return {
    palette: {
      sky: color(palette.sky, "#473E65", "palette.sky"),
      horizon: color(palette.horizon, "#987C9B", "palette.horizon"),
      floor: color(palette.floor, "#48354D", "palette.floor"),
      light: color(palette.light, "#FFE7C2", "palette.light")
    },
    layout: choice(art.layout, layouts, "stage", "layout"),
    camera: choice(art.camera, cameras, "push", "camera"),
    cat: choice(art.cat, cats, "none", "cat"),
    action: choice(art.action, actions, "idle", "action"),
    objects
  };
}

const prompt = `For EVERY scene, return visual "generated" plus an art object. Before writing JSON, identify the visible subject of each narration beat and the change that explains or illustrates it. Design a distinct shot around that subject. Build the topic-specific subject from a recognizable sprite or layered shapes with clear proportions, colors and silhouette. Give it enough screen space to read on a phone. Animate the subject, or a relevant part of it, in every scene. Show an initial state and use an event like travel, expansion, or a path reveal to show a new state within the five-second beat. Background ambience, moving camera and mascot gestures can support the event. Keep the scene understandable with muted audio.

Show the existing angry white mascot in the first and last shots alongside a visible subject from the topic. Set cat to left, center or right to use it. For close-ups and diagrams, set cat to none so the subject can fill the frame. Vary shot scale and layout across the episode. Leave room near the top for the title and keep primary objects above y=252 so captions can sit below them. No drawn text, letters, logos, markup, executable code, URLs, image requests or external assets. Use the example only for its data structure.

Art object: {"palette":{"sky":"#RRGGBB","horizon":"#RRGGBB","floor":"#RRGGBB","light":"#RRGGBB"},"layout":"stage|space|lab|outdoor|cutaway","camera":"still|push|pan|drift","cat":"none|left|center|right","action":"idle|look|point|react","objects":[...]}.
Positions in 180×320 logical coordinates, y grows downward. Specify 3–16 substantive objects when practical; hard maximum 24. Type is rect, ellipse, poly, line, arrow, sprite, star or pulse. Every object needs x (-40..220) and y (-40..360). Centered box/ellipse/star/pulse/sprite width w (1..180) and height h (1..200), color and accent as #RRGGBB. Depth -1..1 controls parallax and draw order. Negative depth draws behind the cat, positive depth draws over the cat, lower depth goes first. Use foreground objects sparingly. For poly, line or arrow, supply points as 2–16 [dx,dy] offsets relative to x,y (at least 3 for poly). Line/arrow width w specifies thickness, 1–6 px. For a sprite, pixels is 2–20 strings of equal length 2–20, each character . (transparent) or a–h (mapped to hex through colors), w/h set display dimensions. Design your OWN topic-specific sprite. Motion is still, float, pulse, slide, orbit, flicker or trace. For float/orbit/slide use dx and dy for amplitude or travel; range -100..100 and -120..120. rate .1..8 controls speed; phase 0..6.28 offsets cycles. Use slide for reveal/travel, trace for paths growing in, flicker for irregular light, and pulse for expansion. Use line/arrow motion trace to explain direction. Combine subtle background motion with a strong causal event rather than animating everything.

Illustrative example of a microscope lens cutaway scene (simplified objects for readability): {"palette":{"sky":"#1B2547","horizon":"#394B71","floor":"#17233E","light":"#B8F4FF"},"layout":"cutaway","camera":"push","cat":"none","action":"idle","objects":[{"type":"ellipse","x":90,"y":140,"w":73,"h":116,"color":"#4071AC","accent":"#B8F4FF","depth":-0.3},{"type":"arrow","x":24,"y":113,"w":2,"points":[[0,0],[54,20],[116,30]],"color":"#FFC46C","motion":"trace","rate":0.7},{"type":"arrow","x":24,"y":170,"w":2,"points":[[0,0],[54,-18],[116,-24]],"color":"#FFC46C","motion":"trace","rate":0.8},{"type":"sprite","x":145,"y":146,"w":18,"h":18,"pixels":[".aa.","abba","abba",".aa."],"colors":{"a":"#FB9659","b":"#FFF4C7"},"motion":"flicker","rate":3,"depth":0.4}]}.`;

module.exports = {validateArt, prompt};
