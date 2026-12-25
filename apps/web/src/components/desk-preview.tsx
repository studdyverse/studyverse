import { STUDY_STATUSES } from "@studyverse/shared";
import { ModuleBoundary } from "./error-boundary";
import { ProgressRing } from "./progress-ring";

const SAMPLE_GOALS = [
  { title: "Finish thermodynamics problem set", done: true },
  { title: "Revise organic chemistry reactions", done: true },
  { title: "Read two pages of the polity notes", done: false },
];

const deepFocus = STUDY_STATUSES.find((s) => s.id === "DEEP_FOCUS");

/** A static sample of the study desk, built from the same modules the real desk uses. */
export function DeskPreview() {
  return (
    <div className="grid gap-5 rounded-[28px] bg-espresso-soft p-6 ring-1 ring-amber/25 sm:grid-cols-[auto_1fr] sm:p-8">
      <ModuleBoundary name="pomodoro-preview" label="timer">
        <div className="mx-auto text-parchment">
          <ProgressRing progress={0.64} label="Sample focus session, 64% complete" size={200}>
            <span className="font-sans text-4xl font-semibold tabular-nums">32:00</span>
            <span className="text-sm text-parchment/70">of 50 minute focus</span>
          </ProgressRing>
        </div>
      </ModuleBoundary>

      <ModuleBoundary name="goals-preview" label="goals panel">
        <div className="flex flex-col justify-center gap-4 text-parchment">
          {deepFocus ? (
            <span className="w-fit rounded-full bg-amber px-3 py-1 text-sm font-semibold text-espresso">
              {deepFocus.label}
            </span>
          ) : null}
          <ul className="space-y-2.5">
            {SAMPLE_GOALS.map((goal) => (
              <li key={goal.title} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={`mt-1 grid size-5 shrink-0 place-items-center rounded-full border ${
                    goal.done ? "border-sage bg-sage text-espresso" : "border-parchment/40"
                  }`}
                >
                  {goal.done ? (
                    <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M2.5 6.5l2.2 2.2L9.5 3.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : null}
                </span>
                <span className={goal.done ? "text-parchment/60 line-through" : ""}>
                  {goal.title}
                  <span className="sr-only">{goal.done ? " (done)" : " (not done)"}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-parchment/60">A sample desk. Yours fills with your own goals and timers.</p>
        </div>
      </ModuleBoundary>
    </div>
  );
}
