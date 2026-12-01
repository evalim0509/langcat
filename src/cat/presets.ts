import type { CoatRecipe } from './coat';
import { CatParams, defaultParams } from './params';

export interface Preset {
  id: string;
  name: string;
  nameJa: string;
  meaning: string;
  params: CatParams;
  coat: CoatRecipe;
}

const P = (o: Record<string, number | string>): CatParams => ({ ...defaultParams(), ...o });

// Starter cats. Their names are tiny Japanese lessons of their own.
export const PRESETS: Preset[] = [
  {
    id: 'mochi',
    name: 'Mochi',
    nameJa: 'もち',
    meaning: 'rice cake',
    // white & grey-tabby bicolour with golden eyes and big ears
    params: P({
      age: 0.55, earSize: 1.1, earPoint: 1.05, headSize: 1.04, cheeks: 0.2, eyeSize: 1.08,
      irisL: '#c9b02a', irisR: '#c9b02a', patternColor: '#4a3c33', patternType: 0, patternScale: 1.05,
      furLength: 0.32, furTip: 0.3, noseColor: '#e6a3a3', belly: 0.1,
    }),
    coat: { kind: 'bicolor', base: '#9c8b7c', white: '#f6f2ea', tabby: 1, seed: 4 },
  },
  {
    id: 'kuro',
    name: 'Kuro',
    nameJa: 'くろ',
    meaning: 'black',
    params: P({
      age: 0.8, earSize: 1.12, earPoint: 1.12, frontLegLength: 0.3, backLegLength: 0.3, belly: -0.3,
      irisL: '#57c23a', irisR: '#57c23a', pupilSlit: 0.35, pupilSize: 0.6, eyeSize: 1.12, eyeShine: 1.2,
      furLength: 0.12, furTip: 0.15, noseColor: '#3a2e33', padColor: '#4a3a3e', outline: 0.65,
      whiskerColor: '#f2eee8', patternContrast: 0,
    }),
    coat: { kind: 'solid', base: '#1e1b1f', tabby: 0 },
  },
  {
    id: 'tora',
    name: 'Tora',
    nameJa: 'とら',
    meaning: 'tiger',
    params: P({
      age: 0.9, belly: 1.1, cheeks: 0.8, headSize: 1.02, haunches: 0.5, legThick: 1.12, tailThick: 1.2,
      irisL: '#d98a1f', irisR: '#d98a1f', patternColor: '#9a4b1c', patternType: 0, patternScale: 1.15, patternContrast: 0.9,
      furLength: 0.38, furTip: 0.45, noseColor: '#d97a72',
    }),
    coat: { kind: 'tuxedo', base: '#e0974a', white: '#fbf1e1', tabby: 1, seed: 8 },
  },
  {
    id: 'sakura',
    name: 'Sakura',
    nameJa: 'さくら',
    meaning: 'cherry blossom',
    params: P({
      age: 0.2, earSize: 1.0, eyeSize: 1.06, irisL: '#a59a3a', irisR: '#5fb847', pupilSize: 0.7,
      furLength: 0.36, furSoft: 0.75, noseColor: '#e79a9f', patternContrast: 0,
    }),
    coat: { kind: 'calico', base: '#272224', second: '#de8c3e', white: '#f8f3ea', seed: 11 },
  },
  {
    id: 'yuki',
    name: 'Yuki',
    nameJa: 'ゆき',
    meaning: 'snow',
    params: P({
      age: 0.85, bodyLength: 0.25, muzzle: 0.15, earSize: 1.05, irisL: '#4f9fe8', irisR: '#4f9fe8',
      furLength: 0.7, furSoft: 0.85, furTip: 0.5, furGravity: 0.45, neckThick: 1.1, tailThick: 1.9, cheeks: 0.9,
      noseColor: '#8a6f70', patternContrast: 0.3, patternType: 3, patternColor: '#5b4639',
    }),
    coat: { kind: 'colorpoint', base: '#f1e6d6', second: '#5a4234', tabby: 0.3, seed: 2 },
  },
];

export const JP_NAMES: { ja: string; romaji: string; meaning: string }[] = [
  { ja: 'もち', romaji: 'Mochi', meaning: 'rice cake' },
  { ja: 'きなこ', romaji: 'Kinako', meaning: 'roasted soy flour' },
  { ja: 'あずき', romaji: 'Azuki', meaning: 'red bean' },
  { ja: 'こむぎ', romaji: 'Komugi', meaning: 'wheat' },
  { ja: 'そら', romaji: 'Sora', meaning: 'sky' },
  { ja: 'はな', romaji: 'Hana', meaning: 'flower' },
  { ja: 'くろ', romaji: 'Kuro', meaning: 'black' },
  { ja: 'しろ', romaji: 'Shiro', meaning: 'white' },
  { ja: 'とら', romaji: 'Tora', meaning: 'tiger' },
  { ja: 'ゆき', romaji: 'Yuki', meaning: 'snow' },
  { ja: 'さくら', romaji: 'Sakura', meaning: 'cherry blossom' },
  { ja: 'たま', romaji: 'Tama', meaning: 'jewel / ball' },
  { ja: 'ちび', romaji: 'Chibi', meaning: 'tiny one' },
  { ja: 'みかん', romaji: 'Mikan', meaning: 'mandarin orange' },
  { ja: 'ごま', romaji: 'Goma', meaning: 'sesame' },
  { ja: 'のり', romaji: 'Nori', meaning: 'seaweed' },
];
