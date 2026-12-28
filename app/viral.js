(function () {
  'use strict';

  const viralLooks = Object.freeze({
    xray: {
      name: 'Skeleton Lab',
      colors: ['#09182B', '#17466B', '#32BBD8', '#DCFFF3'],
      direction: 'Stage a blueprint-style scientific reveal with inky blue backgrounds, cyan rim lights, and mint highlights. Frame the cat at readable scale for the opening and closing scan. Use glowing cross-sections, concentric rings and animated paths to make the mechanism visible. Use natural, non-graphic anatomy only where relevant.',
      motion: 'gentle', scanlines: true, grain: false,
    },
    sketch: {
      name: 'Whiteboard',
      colors: ['#191D2D', '#626574', '#AAAEB4', '#FFFBED'],
      direction: 'Use a clean cream drawing surface with dark outlines and generous negative space. Explain the topic through large simple shapes, traced outlines and arrows, and one visual comparison. Give the comic reaction room to breathe. Favor still or gently moving cameras.',
      motion: 'still', scanlines: false, grain: false,
    },
    blocks: {
      name: 'Block World',
      colors: ['#162737', '#376762', '#C38F61', '#F7E9B9'],
      direction: 'Stage the action on a small block-built set at a three-quarter angle. Build objects from rects and angular polygons with visible top and side faces. Use squared silhouettes, stepped terrain, and chunky moving pieces. Let the viewer see how pieces fit together.',
      motion: 'gentle', scanlines: false, grain: false,
    },
    comic: {
      name: 'Manga Rush',
      colors: ['#211027', '#90273D', '#F06C65', '#FFF0C5'],
      direction: 'Compose shots like manga action panels with a bold focal silhouette, sharp perspective and hard shadows. Use diagonal lines, an emphatic close-up, and short pulses timed to reveals. Reserve visual space for captions. Avoid adding lettering, sound-effect words or speech bubbles.',
      motion: 'dynamic', scanlines: false, grain: false,
    },
    noir: {
      name: 'Horror Tape',
      colors: ['#120E20', '#501522', '#C43E3D', '#FFE0A2'],
      direction: 'Use eerie found-footage staging with deep night shadows, a low red practical light and one readable highlight. Reveal the subject from darkness with a drifting camera. Build suspense through silhouettes and framing. Keep the science accurate and the imagery non-graphic.',
      motion: 'gentle', scanlines: true, grain: true,
    },
    clay: {
      name: 'Soft Clay',
      colors: ['#413754', '#8B7396', '#E3A695', '#FFF0D8'],
      direction: 'Stage a tabletop stop-motion miniature under warm soft light. Use rounded shapes, layered elliptical shadows and simple tactile props. Prefer a low three-quarter camera, a gentle push-in and clearly posed reactions. Keep backgrounds simple so shapes read at phone size.',
      motion: 'gentle', scanlines: false, grain: false,
    },
  });

  if (typeof module === 'object' && module.exports) module.exports = viralLooks;
  if (typeof window === 'object') window.viralLooks = viralLooks;
})();
