// A language pack holds everything a town says. Adding a new town/language
// (e.g. a Spanish plaza) means adding another pack with the same shape.

export interface Word {
  id: string;
  text: string; // in the target language (kana for Japanese beginners)
  romaji: string; // pronunciation guide
  en: string;
  place: 'cafe' | 'konbini' | 'park' | 'town' | 'cat' | 'phrase';
}

export interface Line {
  who: string; // role id within a conversation (e.g. "customer", "staff")
  text: string;
  romaji: string;
  en: string;
  words?: string[];
  gesture?: 'point' | 'wave' | 'bow' | 'nod' | 'give' | 'pay';
}

export interface Conversation {
  id: string;
  place: string;
  lines: Line[];
}

export interface OneLiner { text: string; romaji: string; en: string; words?: string[] }

export interface LanguagePack {
  id: string;
  name: string; // in the language itself
  nameEn: string;
  townName: string;
  townNameEn: string;
  voiceLang: string; // BCP-47 tag for speech synthesis
  words: Word[];
  conversations: Record<string, Conversation>;
  reactions: Record<string, OneLiner[]>;
  /** templates with {obj} (target language) and {en} */
  knocked: OneLiner[];
  places: Record<string, { text: string; romaji: string; en: string }>;
  goals: { id: string; text: string; romaji: string; en: string }[];
  ui: Record<string, string>;
}
