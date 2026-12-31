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
}

interface Window {
  Arcade?: {
    init: (o: ArcadeOptions) => void;
    games: () => void;
    math: () => void;
    break: () => void;
    claim: () => boolean;
    check: () => void;
    readonly open: boolean;
  };
}
