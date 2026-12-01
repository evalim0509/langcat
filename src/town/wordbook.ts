import type { LanguagePack, Word } from '../lang/types';

/** Words the player has heard, saved per browser. */
export class WordBook {
  heard = new Map<string, number>();
  goals = new Set<string>();
  onNew?: (w: Word) => void;
  onGoal?: (id: string) => void;
  private key: string;

  constructor(public pack: LanguagePack) {
    this.key = 'langcat:words:' + pack.id;
    try {
      const d = JSON.parse(localStorage.getItem(this.key) ?? '{}');
      for (const [k, v] of Object.entries(d.heard ?? {})) this.heard.set(k, v as number);
      for (const g of d.goals ?? []) this.goals.add(g);
    } catch { /* fresh start */ }
  }

  word(id: string) {
    return this.pack.words.find((w) => w.id === id);
  }

  hear(ids: string[]) {
    for (const id of ids) {
      const w = this.word(id);
      if (!w) continue;
      const n = this.heard.get(id) ?? 0;
      this.heard.set(id, n + 1);
      if (n === 0) this.onNew?.(w);
    }
    if (this.heard.size >= 20) this.goal('words');
    this.save();
  }

  goal(id: string) {
    if (this.goals.has(id)) return;
    this.goals.add(id);
    this.save();
    this.onGoal?.(id);
  }

  private save() {
    try {
      localStorage.setItem(this.key, JSON.stringify({ heard: Object.fromEntries(this.heard), goals: [...this.goals] }));
    } catch { /* storage unavailable */ }
  }
}
