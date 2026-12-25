export const P2P_MAX_PARTICIPANTS = 4;
export const SFU_MAX_PARTICIPANTS = 40;

export const ROOM_CATEGORY_IDS = [
  "QUIET_LIBRARY",
  "NIGHT_OWLS",
  "JEE_NEET",
  "UPSC",
  "CODING",
  "UNIVERSITY_EXAMS",
] as const;

export type RoomCategoryId = (typeof ROOM_CATEGORY_IDS)[number];
export type RoomRoutingMode = "P2P" | "SFU";

export const ROOM_CATEGORIES: readonly {
  id: RoomCategoryId;
  label: string;
  blurb: string;
}[] = [
  {
    id: "QUIET_LIBRARY",
    label: "Quiet Library",
    blurb: "Lamps low, pages open, nothing else competing for the table.",
  },
  {
    id: "NIGHT_OWLS",
    label: "Night Owls",
    blurb: "For the hours after the building should have closed.",
  },
  {
    id: "JEE_NEET",
    label: "JEE / NEET",
    blurb: "Problem sets, with the room holding a steady pace.",
  },
  {
    id: "UPSC",
    label: "UPSC",
    blurb: "Long sittings and a calendar that does not rush you.",
  },
  {
    id: "CODING",
    label: "Coding",
    blurb: "Build quietly beside other people who are building.",
  },
  {
    id: "UNIVERSITY_EXAMS",
    label: "University Exams",
    blurb: "The week the syllabus becomes the whole room.",
  },
];

export function assignRouting(maxParticipants: number): RoomRoutingMode {
  if (
    !Number.isInteger(maxParticipants) ||
    maxParticipants < 2 ||
    maxParticipants > SFU_MAX_PARTICIPANTS
  ) {
    throw new Error(
      `Room size must be an integer from 2 to ${SFU_MAX_PARTICIPANTS}`,
    );
  }
  return maxParticipants <= P2P_MAX_PARTICIPANTS ? "P2P" : "SFU";
}
