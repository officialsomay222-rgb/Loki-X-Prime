import { GoogleGenAI } from "@google/genai";

export type AspectRatio = "1:1" | "16:9" | "9:16" | "4:3";

export interface ImageGenResult {
  imageUrl: string;
  provider: "cloudflare-flux" | "pollinations-v2" | "huggingface-flux" | "gemini-nano-banana" | "pollinations-legacy";
  aspectRatio: AspectRatio;
  width: number;
  height: number;
}

export function getDimensionsForAspectRatio(aspectRatio: AspectRatio = "1:1"): { width: number; height: number } {
  switch (aspectRatio) {
    case "16:9":
      return { width: 1024, height: 576 };
    case "9:16":
      return { width: 576, height: 1024 };
    case "4:3":
      return { width: 1024, height: 768 };
    case "1:1":
    default:
      return { width: 1024, height: 1024 };
  }
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

async function responseToDataUrl(res: Response, fallbackMime = "image/png"): Promise<string | null> {
  const contentType = res.headers.get("content-type") || fallbackMime;
  if (!contentType.startsWith("image/")) return null;
  const arrayBuffer = await res.arrayBuffer();
  if (arrayBuffer.byteLength < 1024) return null;
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  const mime = contentType.split(";")[0].trim() || fallbackMime;
  return `data:${mime};base64,${base64}`;
}

async function generateWithCloudflare(
  prompt: string,
  accountId: string,
  apiToken: string,
  aspectRatio: AspectRatio
): Promise<ImageGenResult | null> {
  const { width, height } = getDimensionsForAspectRatio(aspectRatio);
  const models = ["@cf/black-forest-labs/flux-1-schnell", "@cf/stabilityai/stable-diffusion-xl-base-1.0"];

  for (const model of models) {
    try {
      const res = await fetchWithTimeout(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt, steps: model.includes("flux") ? 4 : 20, width, height }),
        },
        20000
      );

      if (!res.ok) continue;

      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const data: any = await res.json();
        const b64 = data?.result?.image;
        if (b64 && typeof b64 === "string") {
          return {
            imageUrl: `data:image/jpeg;base64,${b64}`,
            provider: "cloudflare-flux",
            aspectRatio,
            width,
            height,
          };
        }
      } else {
        const dataUrl = await responseToDataUrl(res, "image/png");
        if (dataUrl) {
          return { imageUrl: dataUrl, provider: "cloudflare-flux", aspectRatio, width, height };
        }
      }
    } catch {
      // Try next Cloudflare model
    }
  }
  return null;
}

async function generateWithPollinationsV2(
  prompt: string,
  apiKey: string,
  aspectRatio: AspectRatio
): Promise<ImageGenResult | null> {
  const { width, height } = getDimensionsForAspectRatio(aspectRatio);
  const seed = Math.floor(Math.random() * 1000000);
  const encoded = encodeURIComponent(prompt);
  const url = `https://gen.pollinations.ai/image/${encoded}?model=flux&width=${width}&height=${height}&seed=${seed}&nologo=true`;
  try {
    const res = await fetchWithTimeout(
      url,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
      },
      20000
    );
    if (!res.ok) return null;
    const dataUrl = await responseToDataUrl(res, "image/jpeg");
    if (!dataUrl) return null;
    return { imageUrl: dataUrl, provider: "pollinations-v2", aspectRatio, width, height };
  } catch {
    return null;
  }
}

async function generateWithHuggingFace(
  prompt: string,
  hfToken: string,
  aspectRatio: AspectRatio
): Promise<ImageGenResult | null> {
  const { width, height } = getDimensionsForAspectRatio(aspectRatio);
  const endpoints = [
    "https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell",
    "https://router.huggingface.co/hf-inference/models/stabilityai/stable-diffusion-xl-base-1.0",
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${hfToken}`,
            "Content-Type": "application/json",
            Accept: "image/png",
          },
          body: JSON.stringify({
            inputs: prompt,
            parameters: { width, height },
          }),
        },
        25000
      );
      if (!res.ok) {
        console.warn(`HuggingFace image endpoint failed with HTTP ${res.status}`);
        continue;
      }
      const dataUrl = await responseToDataUrl(res, "image/png");
      if (dataUrl) {
        return { imageUrl: dataUrl, provider: "huggingface-flux", aspectRatio, width, height };
      }
    } catch (err: any) {
      console.warn(`HuggingFace image error: ${err?.name || "error"}`);
    }
  }
  return null;
}

async function generateWithGeminiNanoBanana(
  prompt: string,
  apiKey: string,
  aspectRatio: AspectRatio
): Promise<ImageGenResult | null> {
  const { width, height } = getDimensionsForAspectRatio(aspectRatio);
  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: [{ parts: [{ text: prompt }] }],
      config: {
        responseModalities: ["IMAGE", "TEXT"],
      },
    });
    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts as any[]) {
      if (part?.inlineData?.data) {
        const mime = part.inlineData.mimeType || "image/png";
        return {
          imageUrl: `data:${mime};base64,${part.inlineData.data}`,
          provider: "gemini-nano-banana",
          aspectRatio,
          width,
          height,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function generateWithLegacyPollinations(
  prompt: string,
  aspectRatio: AspectRatio
): Promise<ImageGenResult | null> {
  const { width, height } = getDimensionsForAspectRatio(aspectRatio);
  const seed = Math.floor(Math.random() * 1000000);
  const encoded = encodeURIComponent(prompt).replace(/\(/g, "%28").replace(/\)/g, "%29");
  const url = `https://image.pollinations.ai/prompt/${encoded}?seed=${seed}&width=${width}&height=${height}&nologo=true`;
  try {
    const res = await fetchWithTimeout(url, {}, 18000);
    if (!res.ok) return null;
    const dataUrl = await responseToDataUrl(res, "image/jpeg");
    if (!dataUrl) return null;
    return { imageUrl: dataUrl, provider: "pollinations-legacy", aspectRatio, width, height };
  } catch {
    return null;
  }
}

export async function generateFreeImage(
  prompt: string,
  aspectRatio: AspectRatio = "1:1"
): Promise<ImageGenResult> {
  const cleanPrompt = (prompt || "").trim() || "Futuristic glowing neon landscape, ultra detailed";
  const safeRatio: AspectRatio = ["1:1", "16:9", "9:16", "4:3"].includes(aspectRatio) ? aspectRatio : "1:1";

  const cfAccount = process.env.CLOUDFLARE_ACCOUNT_ID;
  const cfToken = process.env.CLOUDFLARE_API_TOKEN;
  if (cfAccount && cfToken) {
    const res = await generateWithCloudflare(cleanPrompt, cfAccount, cfToken, safeRatio);
    if (res) return res;
  }

  const pollKey = process.env.POLLINATIONS_API_KEY;
  if (pollKey) {
    const res = await generateWithPollinationsV2(cleanPrompt, pollKey, safeRatio);
    if (res) return res;
  }

  const hfKey = process.env.HF_TOKEN;
  if (hfKey && !hfKey.includes("MY_HF") && !hfKey.includes("YOUR_")) {
    const res = await generateWithHuggingFace(cleanPrompt, hfKey, safeRatio);
    if (res) return res;
  }

  const geminiKey = process.env.GOOGLE_AI_KEY || process.env.GEMINI_API_KEY;
  if (geminiKey && process.env.ENABLE_GEMINI_IMAGE === "true") {
    const res = await generateWithGeminiNanoBanana(cleanPrompt, geminiKey, safeRatio);
    if (res) return res;
  }

  const legacyRes = await generateWithLegacyPollinations(cleanPrompt, safeRatio);
  if (legacyRes) return legacyRes;

  const err: any = new Error(
    "Free image generators are currently rate-limited or unavailable. Add CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN (free ~150 FLUX images/day) or POLLINATIONS_API_KEY in Vercel Env Vars for guaranteed fast generation."
  );
  err.status = 503;
  err.code = "IMAGE_GEN_UNAVAILABLE";
  throw err;
}
