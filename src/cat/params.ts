// Every tweakable value of a cat design, declared once. The studio UI, save
// files and presets are all driven from this list.

export type ParamGroup =
  | 'body' | 'head' | 'legs' | 'tail'
  | 'eyes' | 'face' | 'fur' | 'coat' | 'motion';

export interface NumParam {
  key: string;
  label: string;
  group: ParamGroup;
  min: number;
  max: number;
  def: number;
  step?: number;
  /** words shown at the ends of the slider */
  ends?: [string, string];
}
export interface ColorParam {
  key: string;
  label: string;
  group: ParamGroup;
  def: string;
  color: true;
  swatches?: string[];
}

export const NUM_PARAMS: NumParam[] = [
  // body
  { key: 'age', label: 'Age', group: 'body', min: 0, max: 1, def: 0.7, ends: ['Kitten', 'Adult'] },
  { key: 'size', label: 'Overall size', group: 'body', min: 0.8, max: 1.2, def: 1, ends: ['Petite', 'Big'] },
  { key: 'belly', label: 'Belly', group: 'body', min: -0.6, max: 2, def: 0, ends: ['Lean', 'Chonky'] },
  { key: 'chest', label: 'Chest', group: 'body', min: -0.6, max: 1.5, def: 0, ends: ['Narrow', 'Broad'] },
  { key: 'haunches', label: 'Hips', group: 'body', min: -0.6, max: 1.5, def: 0, ends: ['Slim', 'Round'] },
  { key: 'bodyLength', label: 'Body length', group: 'body', min: -1, max: 1, def: 0, ends: ['Compact', 'Long'] },
  { key: 'neckLength', label: 'Neck length', group: 'body', min: -1, max: 1, def: 0, ends: ['Short', 'Long'] },
  { key: 'neckThick', label: 'Neck ruff', group: 'body', min: -0.5, max: 1.5, def: 0, ends: ['Thin', 'Fluffy'] },
  // head
  { key: 'headSize', label: 'Head size', group: 'head', min: 0.75, max: 1.45, def: 1, ends: ['Small', 'Big'] },
  { key: 'cheeks', label: 'Cheeks', group: 'head', min: -0.6, max: 1.6, def: 0, ends: ['Sleek', 'Chubby'] },
  { key: 'muzzle', label: 'Muzzle', group: 'head', min: -1, max: 1, def: 0, ends: ['Flat', 'Long'] },
  { key: 'earSize', label: 'Ear size', group: 'head', min: 0.6, max: 1.6, def: 1, ends: ['Tiny', 'Huge'] },
  { key: 'earPoint', label: 'Ear height', group: 'head', min: 0.65, max: 1.5, def: 1, ends: ['Round', 'Pointy'] },
  { key: 'earTilt', label: 'Ear angle', group: 'head', min: -1, max: 1, def: 0, ends: ['Upright', 'Wide'] },
  // legs
  { key: 'frontLegLength', label: 'Front legs', group: 'legs', min: -1, max: 1, def: 0, ends: ['Short', 'Long'] },
  { key: 'backLegLength', label: 'Back legs', group: 'legs', min: -1, max: 1, def: 0, ends: ['Short', 'Long'] },
  { key: 'legThick', label: 'Leg thickness', group: 'legs', min: 0.7, max: 1.5, def: 1, ends: ['Dainty', 'Sturdy'] },
  { key: 'pawSize', label: 'Paw size', group: 'legs', min: 0.7, max: 1.6, def: 1, ends: ['Small', 'Mittens'] },
  // tail
  { key: 'tailLength', label: 'Tail length', group: 'tail', min: 0.2, max: 1.35, def: 1, ends: ['Bobtail', 'Long'] },
  { key: 'tailThick', label: 'Tail thickness', group: 'tail', min: 0.6, max: 2.2, def: 1, ends: ['Thin', 'Bushy'] },
  // eyes
  { key: 'eyeSize', label: 'Eye size', group: 'eyes', min: 0.7, max: 1.45, def: 1, ends: ['Small', 'Big'] },
  { key: 'eyeSpacing', label: 'Spacing', group: 'eyes', min: -1, max: 1, def: 0, ends: ['Close', 'Wide'] },
  { key: 'eyeHeight', label: 'Height', group: 'eyes', min: -1, max: 1, def: 0, ends: ['Low', 'High'] },
  { key: 'eyeTilt', label: 'Shape', group: 'eyes', min: -0.5, max: 0.8, def: 0.15, ends: ['Round', 'Almond'] },
  { key: 'eyeOpen', label: 'Openness', group: 'eyes', min: 0.2, max: 1, def: 0.85, ends: ['Sleepy', 'Wide'] },
  { key: 'pupilSlit', label: 'Pupil shape', group: 'eyes', min: 0, max: 1, def: 0.55, ends: ['Round', 'Slit'] },
  { key: 'pupilSize', label: 'Pupil size', group: 'eyes', min: 0, max: 1, def: 0.45, ends: ['Tiny', 'Big'] },
  { key: 'eyeShine', label: 'Sparkle', group: 'eyes', min: 0, max: 1.5, def: 1, ends: ['Matte', 'Glossy'] },
  // face
  { key: 'noseSize', label: 'Nose size', group: 'face', min: 0.6, max: 1.6, def: 1, ends: ['Button', 'Big'] },
  { key: 'whiskerCount', label: 'Whiskers', group: 'face', min: 0, max: 6, def: 4, step: 1, ends: ['None', 'Lots'] },
  { key: 'whiskerLength', label: 'Whisker length', group: 'face', min: 0.4, max: 1.6, def: 1, ends: ['Short', 'Long'] },
  { key: 'whiskerDroop', label: 'Whisker curve', group: 'face', min: -1, max: 1, def: 0.2, ends: ['Perky', 'Droopy'] },
  // fur
  { key: 'furLength', label: 'Fur length', group: 'fur', min: 0, max: 1, def: 0.38, ends: ['Sleek', 'Long'] },
  { key: 'furDensity', label: 'Density', group: 'fur', min: 0, max: 1, def: 0.7, ends: ['Coarse', 'Fine'] },
  { key: 'furSoft', label: 'Softness', group: 'fur', min: 0, max: 1, def: 0.55, ends: ['Wiry', 'Silky'] },
  { key: 'furClump', label: 'Clumping', group: 'fur', min: 0, max: 1, def: 0.35, ends: ['Even', 'Tufty'] },
  { key: 'furTip', label: 'Tip highlight', group: 'fur', min: 0, max: 1, def: 0.35, ends: ['None', 'Frosted'] },
  { key: 'furGravity', label: 'Droop', group: 'fur', min: 0, max: 1, def: 0.25, ends: ['Fluffed', 'Heavy'] },
  { key: 'outline', label: 'Ink outline', group: 'fur', min: 0, max: 1, def: 0.3, ends: ['Off', 'Bold'] },
  // coat pattern
  { key: 'patternType', label: 'Tabby style', group: 'coat', min: 0, max: 3, def: 0, step: 1 },
  { key: 'patternScale', label: 'Stripe scale', group: 'coat', min: 0.5, max: 1.8, def: 1, ends: ['Fine', 'Bold'] },
  { key: 'patternContrast', label: 'Stripe strength', group: 'coat', min: 0, max: 1, def: 0.85, ends: ['Faint', 'Strong'] },
  // motion personality
  { key: 'energy', label: 'Energy', group: 'motion', min: 0, max: 1, def: 0.5, ends: ['Lazy', 'Zoomies'] },
  { key: 'tailMood', label: 'Tail mood', group: 'motion', min: 0, max: 1, def: 0.6, ends: ['Low', 'Happy'] },
  { key: 'curiosity', label: 'Curiosity', group: 'motion', min: 0, max: 1, def: 0.7, ends: ['Aloof', 'Nosy'] },
  { key: 'blinkRate', label: 'Blinking', group: 'motion', min: 0, max: 1, def: 0.5, ends: ['Stare', 'Blinky'] },
];

export const COLOR_PARAMS: ColorParam[] = [
  { key: 'irisL', label: 'Left eye', group: 'eyes', def: '#d8b62a', color: true },
  { key: 'irisR', label: 'Right eye', group: 'eyes', def: '#d8b62a', color: true },
  { key: 'noseColor', label: 'Nose', group: 'face', def: '#e79a9f', color: true },
  { key: 'earInnerColor', label: 'Inner ear', group: 'face', def: '#f0b3b4', color: true },
  { key: 'padColor', label: 'Toe beans', group: 'face', def: '#e9989c', color: true },
  { key: 'whiskerColor', label: 'Whiskers', group: 'face', def: '#fbf7ef', color: true },
  { key: 'patternColor', label: 'Stripe colour', group: 'coat', def: '#3b2c24', color: true },
];

export type CatParams = Record<string, number | string>;

export function defaultParams(): CatParams {
  const p: CatParams = {};
  for (const n of NUM_PARAMS) p[n.key] = n.def;
  for (const c of COLOR_PARAMS) p[c.key] = c.def;
  return p;
}

export const num = (p: CatParams, k: string): number => {
  const v = p[k];
  if (typeof v === 'number') return v;
  const d = NUM_PARAMS.find((n) => n.key === k);
  return d ? d.def : 0;
};
export const col = (p: CatParams, k: string): string => {
  const v = p[k];
  if (typeof v === 'string') return v;
  const d = COLOR_PARAMS.find((n) => n.key === k);
  return d ? d.def : '#ffffff';
};

export const paramDef = (k: string) => NUM_PARAMS.find((n) => n.key === k);

export const PATTERN_NAMES = ['Mackerel', 'Classic', 'Spotted', 'Ticked'];

// Real cat palettes, named the way breeders do.
export const COAT_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Snow white', hex: '#f7f3ec' },
  { name: 'Cream', hex: '#ecd2a6' },
  { name: 'Ginger', hex: '#d9893f' },
  { name: 'Red', hex: '#b9622a' },
  { name: 'Fawn', hex: '#c9ad95' },
  { name: 'Cinnamon', hex: '#9a5f3b' },
  { name: 'Chocolate', hex: '#5a3a28' },
  { name: 'Brown tabby', hex: '#8a6e52' },
  { name: 'Lilac', hex: '#b8a9ad' },
  { name: 'Blue grey', hex: '#7d8590' },
  { name: 'Smoke', hex: '#4b4a50' },
  { name: 'Black', hex: '#1d1a1d' },
];
export const IRIS_SWATCHES = [
  { name: 'Gold', hex: '#d8b62a' },
  { name: 'Amber', hex: '#d98a1f' },
  { name: 'Copper', hex: '#b8561c' },
  { name: 'Hazel', hex: '#a59a3a' },
  { name: 'Green', hex: '#5fb847' },
  { name: 'Emerald', hex: '#21a35a' },
  { name: 'Aqua', hex: '#47b3a5' },
  { name: 'Sky blue', hex: '#5aa5e6' },
  { name: 'Sapphire', hex: '#2f63c9' },
];
export const NOSE_SWATCHES = ['#e79a9f', '#d97a86', '#c45e62', '#9e5b54', '#6b4a45', '#2a2224', '#8a8188'];
export const PINK_SWATCHES = ['#f0b3b4', '#f2c4c0', '#e99aa0', '#d9a3a0', '#b48a8a', '#6b5556', '#2a2224'];
export const WHISKER_SWATCHES = ['#fbf7ef', '#e8e0d0', '#b9b2a6', '#5c5552', '#1e1a1c'];
