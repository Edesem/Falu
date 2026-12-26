/** The ways a bridge is made bigger or smaller, and how its size is said: the same while it is set out and on its card. */
export const BRIDGE_STEPS: [label: string, steps: { longer?: number; wider?: number }][] = [
  ['Shorter', { longer: -1 }],
  ['Longer', { longer: 1 }],
  ['Narrower', { wider: -1 }],
  ['Wider', { wider: 1 }],
];

/** Metres to a world unit. */
const METRES = 5;

export const bridgeSizeText = ({ w, h }: { w: number; h: number }) => `${Math.round(w * METRES)} m long, ${Math.round(h * METRES)} m wide`;
