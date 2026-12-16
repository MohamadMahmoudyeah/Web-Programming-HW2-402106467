export type Box = 1 | 2 | 3 | 4 | 5;

export type Deck = {
  id: string;
  name: string;
};

export type Card = {
  id: string;
  deckId: string;
  question: string;
  answer: string;
  box: Box;
  dueAt: number;
};

export type Settings = {
  intervalUnit: "days" | "minutes";
};

export type StudySession = {
  deckId: string;
  cardIds: string[];
  currentIndex: number;
  correctCount: number;
  wrongCount: number;
  changedBoxCount: number;
  startedAt: number;
  phase: "question" | "answer";
};
