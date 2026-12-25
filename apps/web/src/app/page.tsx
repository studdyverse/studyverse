import { PLANS, ROOM_CATEGORIES } from "@studyverse/shared";
import { DeskPreview } from "@/components/desk-preview";

const linkButton =
  "inline-flex min-h-12 items-center justify-center rounded-full px-6 font-semibold transition-colors";

export default function HomePage() {
  return (
    <main>
      <section className="safe-top bg-espresso text-parchment">
        <div className="safe-x mx-auto max-w-6xl pb-16 pt-6 sm:pb-24">
          <header className="flex items-center justify-between">
            <span className="font-serif text-2xl font-semibold">Studyverse</span>
            <nav aria-label="Main" className="flex gap-6 text-sm font-semibold text-parchment/80">
              <a href="#rooms" className="hover:text-amber">Rooms</a>
              <a href="#pricing" className="hover:text-amber">Pricing</a>
              <a href="/library" className="hover:text-amber">Library</a>
              <a href="/login" className="hover:text-amber">Sign in</a>
            </nav>
          </header>

          <div className="mt-14 grid items-center gap-12 lg:mt-20 lg:grid-cols-[1.05fr_1fr]">
            <div>
              <h1 className="text-5xl font-semibold sm:text-6xl">Study Together. Grow Together.</h1>
              <p className="mt-6 max-w-[46ch] text-lg text-parchment/80">
                A quiet virtual library for school, college and university students. Sit at a shared table, keep one
                timer, and let the room hold you to your plan. Cameras are optional and microphones start muted.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href="/signup" className={`${linkButton} bg-amber text-espresso hover:bg-amber/90`}>
                  Start for ₹5 a month
                </a>
                <a href="#rooms" className={`${linkButton} border border-parchment/35 hover:border-amber hover:text-amber`}>
                  Browse the rooms
                </a>
              </div>
            </div>
            <DeskPreview />
          </div>
        </div>
      </section>

      <section id="rooms" className="safe-x mx-auto max-w-6xl py-16 sm:py-24">
        <h2 className="text-3xl font-semibold sm:text-4xl">Choose where you sit</h2>
        <p className="mt-3 max-w-[56ch] text-espresso/75">
          Every room has its own pace and its own people. Pick the one that matches what you are preparing for.
        </p>
        <ul className="mt-10 divide-y divide-oak/25 border-y border-oak/25">
          {ROOM_CATEGORIES.map((room) => (
            <li key={room.id} className="grid gap-1 py-5 sm:grid-cols-[14rem_1fr] sm:items-baseline sm:gap-8">
              <h3 className="font-serif text-xl font-semibold">{room.label}</h3>
              <p className="text-espresso/75">{room.blurb}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="pricing" className="bg-parchment-deep">
        <div className="safe-x mx-auto max-w-6xl py-16 sm:py-24">
          <h2 className="text-3xl font-semibold sm:text-4xl">One price, the whole library</h2>
          <p className="mt-3 max-w-[56ch] text-espresso/75">
            Every subscriber gets every room, the timer, goals, streaks and statistics. There are no tiers to unlock.
          </p>
          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {Object.values(PLANS).map((plan) => (
              <div
                key={plan.id}
                className={`rounded-3xl p-8 ${
                  plan.highlighted ? "bg-espresso text-parchment ring-2 ring-amber" : "bg-parchment ring-1 ring-oak/30"
                }`}
              >
                <h3 className="font-serif text-2xl font-semibold">{plan.title}</h3>
                <p className="mt-4 flex items-baseline gap-2">
                  <span className="text-5xl font-semibold tabular-nums">{plan.priceLabel}</span>
                  <span className={plan.highlighted ? "text-parchment/70" : "text-espresso/70"}>{plan.periodLabel}</span>
                </p>
                {plan.highlighted ? (
                  <p className="mt-3 text-sm font-semibold text-amber">Best value: ₹5 a month, paid once a year.</p>
                ) : (
                  <p className="mt-3 text-sm text-espresso/70">Cancel before the next month and you pay nothing more.</p>
                )}
              </div>
            ))}
          </div>
          <a href="/signup" className={`${linkButton} mt-8 bg-espresso text-parchment hover:bg-espresso-soft`}>
            Create your account
          </a>
        </div>
      </section>

      <footer className="safe-bottom bg-espresso text-parchment/70">
        <div className="safe-x mx-auto max-w-6xl py-8 text-sm">Studyverse. Study Together. Grow Together.</div>
      </footer>
    </main>
  );
}
