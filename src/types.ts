export const DIFFICULTIES = ["easy", "medium", "hard"] as const;

export type Difficulty = (typeof DIFFICULTIES)[number];

export type TrueFact = {
  text: string;
  source_url: string;
  source_title: string;
};

export type FakeFact = {
  text: string;
  why_fake: string;
};

/** One checked-in round. The answer stays in this object until a guess or an explicit reveal. */
export type Round = {
  id: string;
  topic: string;
  topic_slug: string;
  difficulty: Difficulty;
  true_fact: TrueFact;
  fake_fact: FakeFact;
};

export type Statement = {
  id: "a" | "b";
  text: string;
};

export type DealtRound = {
  round_id: string;
  seed: string;
  topic: string;
  topic_slug: string;
  difficulty: Difficulty;
  statements: [Statement, Statement];
};

export type Reveal = {
  correct: boolean;
  round_id: string;
  topic: string;
  topic_slug: string;
  difficulty: Difficulty;
  true_text: string;
  fake_text: string;
  source_url: string;
  source_title: string;
  why_fake: string;
  true_statement_id: "a" | "b";
};

export type TopicSummary = {
  slug: string;
  label: string;
  count: number;
};
