export interface GameCard {
  id: string;
  themeId: string;
  type: 'theme' | 'word';
  label: string;
  color: string;
  targetCount?: number;
  faceUp: boolean;
}

export interface GameState {
  columns: GameCard[][];
  foundations: GameCard[][];
  stock: GameCard[];
  waste: GameCard[];
  cleared: number;
}
