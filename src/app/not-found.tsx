import Link from "next/link";
import { Logo } from "@/components/Logo";
import { copy } from "@/content/copy";

export default function NotFound() {
  const t = copy.id.notFound;
  return (
    <main className="not-found">
      <Logo />
      <p className="kicker">404</p>
      <h1>{t.title}</h1>
      <p>{t.text}</p>
      <Link className="btn btn-primary" href="/">
        {t.home}
      </Link>
    </main>
  );
}
