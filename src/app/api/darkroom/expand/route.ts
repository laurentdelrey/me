import { timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";
export const maxDuration = 300;
const model = "gpt-image-2.6-sunburst";
const headers = { "Cache-Control": "no-store" };
function fail(message: string, status: number) {
  return Response.json({ error: message }, { status, headers });
}
export async function POST(request: Request) {
  const key = process.env.OPENAI_API_KEY;
  const access = process.env.DARKROOM_ACCESS_CODE;
  if (!key || !access || access.length < 16) {
    return fail("Generative fill is not configured. Set OPENAI_API_KEY and DARKROOM_ACCESS_CODE (at least 16 characters) on the server.", 503);
  }
  const given = Buffer.from(request.headers.get("X-Darkroom-Access") || "");
  const expected = Buffer.from(access);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return fail("Incorrect Darkroom access code.", 401);
  }
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 4_000_000) return fail("Image request is too large.", 413);
  try {
    const data = await request.formData();
    const image = data.get("image"), mask = data.get("mask");
    const size = String(data.get("size") || "");
    if (!(image instanceof Blob) || !(mask instanceof Blob) ||
        image.type !== "image/jpeg" || mask.type !== "image/png" ||
        image.size < 1 || mask.size < 1 || image.size + mask.size > 3_800_000 ||
        !["1024x1024", "1024x1536", "1536x1024"].includes(size)) {
      return fail("Invalid extension image or mask.", 400);
    }
    const form = new FormData();
    form.append("model", model);
    form.append("image", image, "source.jpg");
    form.append("mask", mask, "mask.png");
    form.append("size", size);
    form.append("quality", "high");
    form.append("output_format", "jpeg");
    form.append("output_compression", "85");
    form.append("n", "1");
    const guidance = String(data.get("prompt") || "").trim().slice(0, 1200);
    form.append("prompt", "Extend this photograph into the missing canvas, including a narrow overlap in the mask so the boundary joins seamlessly. Continue any objects or architectural lines that cross the boundary. Match the camera perspective, lighting direction, shadows, backdrop color, texture, film grain and photographic style. Preserve existing subjects, geometry and scale; do not recompose, zoom or rotate the supplied image. " + (guidance ? "Additional direction for the generated areas: " + guidance : "Do not introduce unrelated objects or subjects.") + " Fill the entire missing canvas with coherent photographic detail, not a flat placeholder or border.");
    const upstream = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST", headers: { Authorization: "Bearer " + key }, body: form,
      signal: AbortSignal.timeout(270_000),
    });
    const result = await upstream.json();
    if (!upstream.ok) {
      const message = typeof result?.error?.message === "string" ? result.error.message.slice(0, 500) : "Image generation failed.";
      return fail(message, upstream.status === 429 ? 429 : 502);
    }
    const b64 = result?.data?.[0]?.b64_json;
    if (typeof b64 !== "string") return fail("No generated image returned.", 502);
    const output = Buffer.from(b64, "base64");
    if (output.length > 4_000_000) return fail("Generated image is too large.", 502);
    return new Response(new Uint8Array(output), { headers: { ...headers, "Content-Type": "image/jpeg" } });
  } catch {
    return fail("Generative fill failed. Please try again.", 502);
  }
}
