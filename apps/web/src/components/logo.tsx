import Link from "next/link";

export function Logo({ href = "/", light = false }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className={`text-xl font-extrabold tracking-tight ${light ? "text-white" : "text-emerald-800"}`}>
      Grocer<span className="text-amber-400">yy</span>
    </Link>
  );
}
