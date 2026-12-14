import { LinkButton } from "../components/ui";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-screen max-w-md content-center gap-4 p-6 text-center">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p className="text-muted">The page you are looking for does not exist.</p>
      <LinkButton to="/">Go to the home page</LinkButton>
    </main>
  );
}
