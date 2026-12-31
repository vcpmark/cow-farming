/** public/arcade.js: links to the other games, math bonuses and screen breaks. */
interface ArcadeOptions {
  id: string;
  bonus?: string;
  /** Hand over the bonus. Return false when there is no run to give it to yet. */
  reward?: () => boolean | void;
  /** Stop the game. Return true if it was running and should be resumed. */
  pause?: () => boolean;
  resume?: () => void;
  /** True when a break may start without spoiling anything. */
  safe?: () => boolean;
  muted?: () => boolean;
  upgrades?: { id: string; name: string; line: string }[];
  /** Called after an upgrade is earned. */
  upgraded?: () => void;
}

interface Window {
  Arcade?: {
    init: (o: ArcadeOptions) => void;
    games: () => void;
    math: () => void;
    learn: () => void;
    /** Ask at a natural stop: 2 right first try, 1 worked out, 0 not asked. */
    moment: (title: string, done: (won: number, used?: { a: number; b: number } | null) => void, asks?: { a: number; b: number; ask: string }[]) => void;
    level: (id: string) => number;
    break: () => void;
    claim: () => boolean;
    check: () => void;
    readonly open: boolean;
  };
}
