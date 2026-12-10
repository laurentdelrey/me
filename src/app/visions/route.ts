// Preserve old darkroom links.
export function GET() {
  return new Response(null, { status: 308, headers: { Location: "/darkroom" } });
}
