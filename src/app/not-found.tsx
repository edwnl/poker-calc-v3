import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <h1 className="mb-6 text-xl font-semibold">Nothing here</h1>
      <Link href="/" className="btn">
        Go home
      </Link>
    </div>
  );
}
