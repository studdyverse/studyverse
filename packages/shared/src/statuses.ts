export const STUDY_STATUS_IDS = [
  "DEEP_FOCUS",
  "SOLVING_MATH",
  "READING",
  "CODING",
  "ON_BREAK",
  "AWAY",
] as const;

export type StudyStatusId = (typeof STUDY_STATUS_IDS)[number];

export const STUDY_STATUSES: readonly { id: StudyStatusId; label: string }[] = [
  { id: "DEEP_FOCUS", label: "Deep Focus" },
  { id: "SOLVING_MATH", label: "Solving Math" },
  { id: "READING", label: "Reading" },
  { id: "CODING", label: "Coding" },
  { id: "ON_BREAK", label: "On Break" },
  { id: "AWAY", label: "Away" },
];
