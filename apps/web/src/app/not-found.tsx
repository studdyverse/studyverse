import Link from "next/link";

export default function NotFound() {
  return (
    <main className="safe-x grid min-h-dvh place-content-center gap-4 text-center">
      <h1 className="text-4xl font-semibold">This shelf is empty</h1>
      <p className="text-espresso/75">The page you opened does not exist or has moved.</p>
      <Link href="/" className="mx-auto rounded-full bg-espresso px-6 py-3 font-semibold text-parchment">
        Back to the lobby
      </Link>
    </main>
  );
}
