episode({
  title: 'Why Does an Orange Float With Its Peel On',
  number: 8,
  script: `This *orange* can *float,* but *peel* it and suddenly it *sinks.* Why?
    The *peel* contains tiny *air* *pockets* that make the whole *orange* less *dense* than *water.*
    Remove the *peel* and the *orange* loses that extra *buoyancy.*
    Turns out oranges come with their own *life* *jackets.*`,

  shots: [
    { name: 'drop', tank: true,
      props: { orange: { at: [118, 141], floats: true } },
      hands: { right: [['start', 'grab:orange'], ['orange+0.4', 'rim'], ['float+0.55', 'grab:orange']] },
      moves: [['start', 'orange', 'hold', 'right'], ['start+0.14', 'orange', 'drop'], ['float+0.55', 'orange', 'hold', 'right']],
      face: [['start', 'sly', 'orange'], ['orange+0.1', 'wonder', 'orange'], ['can+0.1', 'pleased', 'you'], ['float+0.25', 'focused', 'orange']] },

    { name: 'peel', from: 'but', close: true,
      props: { orange: { at: [68, 154] }, rind: { kind: 'peel', at: [42, 150], hidden: true } },
      hands: { right: [['start', [86, 151, 168], 'grip']], left: [['start', [45, 146, 12], 'grip'], ['peel+0.35', 'pull', 'grip']] },
      moves: [['peel', 'orange', 'set', { peeled: 1 }, 0.4], ['peel+0.05', 'rind', 'show'], ['peel+0.08', 'rind', 'to', [38, 172], 0.35]],
      face: [['start', 'effort', 'orange']] },

    { name: 'sink', from: 'and', tank: true,
      props: { orange: { at: [118, 141], peeled: 1 }, rind: { kind: 'peel', at: [47, 212], r: 11 } },
      hands: { right: [['start', 'grab:orange'], ['suddenly+0.1', 'overTank', 'grip'], ['it+0.6', 'rim']], left: [['Why+0.35', 'shrug'], ['Why+0.95', 'rest']] },
      moves: [['start', 'orange', 'hold', 'right'], ['suddenly+0.55', 'orange', 'drop']],
      face: [['start', 'sly', 'orange'], ['suddenly+0.6', 'curious', 'orange'], ['sinks', 'startled', 'orange'], ['sinks+0.5', 'worried', 'orange'], ['Why', 'doubtful', 'you']] },

    { name: 'air', from: 'The',
      props: { slice: { at: [134, 178] }, zoom: { kind: 'lens', at: [138, 108], from: [138, 150], dots: 8 } },
      hands: { right: [['contains', 'point:slice']] },
      moves: [['peel+0.1', 'slice', 'set', { air: 1 }, 0.8], ['tiny', 'zoom', 'show']],
      face: [['start', 'curious', 'slice'], ['tiny', 'wonder', 'zoom'], ['pockets', 'pleased', 'you']] },

    { name: 'weigh', from: 'that',
      props: { scale: { at: [134, 128], left: 'orange', right: '#3c8fad', labels: ['ORANGE', 'WATER'] } },
      hands: { right: [['whole', 'point:scale'], ['water+0.1', 'rest']] },
      moves: [['make', 'scale', 'set', { tip: 1 }, 1.1]],
      face: [['start', 'curious', [134, 128]], ['orange', 'doubtful', [161, 160]], ['water', 'sly', 'you']] },

    { name: 'shed', from: 'Remove', tank: true,
      props: { orange: { at: [118, 172], floats: true }, a: { kind: 'peel', at: [107, 171], hidden: true }, b: { kind: 'peel', at: [130, 170], hidden: true, tilt: 0.4 } },
      hands: { right: [['Remove+0.45', 'grab:orange', 'open'], ['peel+0.5', 'rim']] },
      moves: [['Remove+0.5', 'orange', 'set', { peeled: 1 }, 0.25], ['Remove+0.55', 'a', 'show'], ['Remove+0.6', 'b', 'show'], ['orange', 'orange', 'sink']],
      face: [['start', 'focused', 'orange'], ['Remove+0.5', 'startled', 'orange'], ['orange', 'worried', 'orange'], ['buoyancy', 'deadpan', 'you']] },

    { name: 'jacket', from: 'Turns', tank: true,
      props: { orange: { at: [118, 172], floats: true }, vest: { kind: 'lifejacket', on: 'orange', at: [0, 0], hidden: true } },
      hands: { left: [['Turns+0.45', 'shrug'], ['come', 'rest']] },
      moves: [['life', 'vest', 'show'], ['life', 'orange', 'shake', null, 0.5]],
      face: [['start', 'doubtful', 'you'], ['with', 'curious', 'orange'], ['life', 'delight', 'you'], ['jackets+0.4', 'sly', 'you']],
      wink: 'jackets+0.5' },
  ],

  details: {
    description: 'An orange floats with its peel on. Peel it and it can sink! Tiny pockets of air inside the rind lower its overall density.',
    source: 'Institute of Physics: https://spark.iop.org/fruity-floater',
    hashtags: '#Science #Buoyancy #Density #PixelArt #Shorts',
    tags: 'orange float or sink, buoyancy, density, science facts, pixel art animation, CorruptedBit',
    comment: 'Does your orange float with the peel on and sink when peeled? 🍊',
  },
});
