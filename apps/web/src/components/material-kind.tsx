import type { MaterialKindId } from "@studyverse/shared";

export const KIND_LABEL: Record<MaterialKindId, string> = {
  VIDEO: "Video",
  PDF: "PDF",
  DOCUMENT: "Document",
  IMAGE: "Image",
};

export function KindBadge({ kind }: { kind: MaterialKindId }) {
  const video = kind === "VIDEO";
  return (
    <span
      className={`inline-flex w-fit items-center rounded-full px-3 py-1 text-sm font-semibold ${
        video ? "bg-espresso text-parchment" : "bg-parchment-deep text-espresso ring-1 ring-oak/30"
      }`}
    >
      {KIND_LABEL[kind]}
    </span>
  );
}
