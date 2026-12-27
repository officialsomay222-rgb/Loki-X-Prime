import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";
import { performWebSearch, formatSearchContextForPrompt } from "./lib/webSearch.js";
import { generateFreeImage, type AspectRatio } from "./lib/imageGen.js";

const app = express();

const getCleanKey = (...candidates: (string | undefined)[]): string | undefined => {
  for (const k of candidates) {
    if (!k) continue;
    const trimmed = k.trim();
    if (!trimmed) continue;
    if (
      trimmed.includes("MY_GEMINI") ||
      trimmed.includes("MY_GOOGLE") ||
      trimmed.includes("MY_GROQ") ||
      trimmed.includes("MY_HF") ||
      trimmed.includes("YOUR_")
    ) {
      continue;
    }
    return trimmed;
  }
  return undefined;
};

const getTodayDateString = () => new Date().toISOString().split("T")[0];

const isAllowedOrigin = (origin: string): boolean => {
  if (process.env.CORS_ORIGIN) {
    const allowed = process.env.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean);
    if (allowed.includes("*") || allowed.includes(origin)) return true;
  }
  if (
    origin === "https://loki-x-prime.vercel.app" ||
    origin === "http://localhost:3000" ||
    origin === "http://localhost:5173" ||
    origin === "http://127.0.0.1:3000" ||
    origin === "http://127.0.0.1:5173"
  ) {
    return true;
  }
  try {
    const host = new URL(origin).hostname;
    if (host.endsWith(".vercel.app") && host.includes("loki")) return true;
  } catch {
    return false;
  }
  return false;
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      callback(null, isAllowedOrigin(origin));
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.set("trust proxy", 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests from this IP. Please try again in a few minutes." },
});
app.use("/api/", limiter);

const formatSafeError = (error: any): { status: number; message: string } => {
  const status = Number(error?.status || error?.statusCode || 500);
  const raw = String(error?.message || "").toLowerCase();

  if (status === 429 || raw.includes("429") || raw.includes("resource_exhausted") || raw.includes("rate limit") || raw.includes("quota")) {
    return { status: 429, message: "Free API rate limit reached. Please wait a moment and try again." };
  }
  if (status === 401 || status === 403 || raw.includes("api key") || raw.includes("unauthorized") || raw.includes("permission")) {
    return { status: 401, message: "API authentication failed. Please verify your API key in server environment variables." };
  }
  if (raw.includes("not found") || raw.includes("decommission") || raw.includes("deprecated")) {
    return { status: 502, message: "Selected AI model is temporarily unavailable or retired. Please retry." };
  }
  if (raw.includes("abort") || raw.includes("timeout")) {
    return { status: 504, message: "AI provider took too long to respond. Please try again." };
  }
  if (error?.code === "IMAGE_GEN_UNAVAILABLE") {
    return { status: 503, message: error.message };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: "Unable to complete request right now. Please try again.",
  };
};

// Health & Engine Status (booleans only — never leaks secret values)
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", version: "2.0.0" });
});

app.get("/api/status", (_req, res) => {
  const gemini = Boolean(getCleanKey(process.env.GOOGLE_AI_KEY, process.env.GEMINI_API_KEY));
  const groq = Boolean(getCleanKey(process.env.GROQ_API_KEY));
  const hf = Boolean(getCleanKey(process.env.HF_TOKEN));
  const cloudflareImage = Boolean(getCleanKey(process.env.CLOUDFLARE_ACCOUNT_ID) && getCleanKey(process.env.CLOUDFLARE_API_TOKEN));
  const pollinationsV2 = Boolean(getCleanKey(process.env.POLLINATIONS_API_KEY));
  const tavily = Boolean(getCleanKey(process.env.TAVILY_API_KEY));
  const serper = Boolean(getCleanKey(process.env.SERPER_API_KEY));

  res.json({
    ok: true,
    version: "2.0.0",
    engines: {
      gemini,
      groq,
      huggingface: hf,
      imagePrimary: cloudflareImage
        ? "cloudflare-flux"
        : pollinationsV2
          ? "pollinations-v2"
          : hf
            ? "huggingface-flux"
            : "pollinations-fallback",
      searchPrimary: tavily ? "tavily" : serper ? "serper" : "bing-rss-free",
      cloudflareImage,
      pollinationsV2,
      tavily,
      serper,
    },
  });
});

app.get("/api/quota", (_req, res) => {
  res.json({ date: getTodayDateString(), fast_count: 0, generate_count: 0, ultra_count: 0 });
});

// Dedicated Free Image Generation Endpoint
app.post("/api/image", async (req, res) => {
  try {
    const { prompt, aspectRatio } = req.body || {};
    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({ error: "Please describe the image you want to create." });
    }
    const result = await generateFreeImage(prompt.trim(), (aspectRatio || "1:1") as AspectRatio);
    return res.json(result);
  } catch (error: any) {
    console.error("Image API Error:", error?.message || error);
    const safe = formatSafeError(error);
    return res.status(safe.status).json({ error: safe.message });
  }
});

// Voice Transcription (Groq Whisper Large v3 — Hinglish optimized)
app.post("/api/transcribe", async (req, res) => {
  try {
    const { audioBase64, mimeType } = req.body || {};
    if (!audioBase64 || typeof audioBase64 !== "string") {
      return res.status(400).json({ error: "audioBase64 is required and must be a string" });
    }

    const groqKey = getCleanKey(process.env.GROQ_API_KEY);
    if (!groqKey) {
      return res.status(400).json({
        error: "GROQ_API_KEY is missing in Vercel environment variables. Add it to enable voice transcription.",
      });
    }

    const groq = new Groq({ apiKey: groqKey });
    const buffer = Buffer.from(audioBase64, "base64");
    const ext = mimeType?.includes("mp4") ? "mp4" : mimeType?.includes("ogg") ? "ogg" : mimeType?.includes("wav") ? "wav" : "webm";

    const fs = await import("fs");
    const path = await import("path");
    const os = await import("os");
    const { randomUUID } = await import("crypto");
    const tempFilePath = path.join(os.tmpdir(), `audio_${randomUUID()}.${ext}`);

    fs.writeFileSync(tempFilePath, buffer);
    try {
      const transcription = await groq.audio.transcriptions.create({
        file: fs.createReadStream(tempFilePath),
        model: "whisper-large-v3",
        response_format: "json",
        prompt:
          'English and Hinglish (Hindi written in Latin script). Transcribe naturally, keeping Hinglish words in Latin script. Examples: "Haan bhai, kya scene hai?", "Aaj ka weather batao."',
      });
      res.json({ text: transcription.text });
    } finally {
      if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);
    }
  } catch (error: any) {
    console.error("Transcription Error:", error?.message || error);
    const safe = formatSafeError(error);
    res.status(safe.status).json({ error: safe.message });
  }
});

// Text-to-Speech (Gemini 3.8 Flash TTS with fallback to 2.5 preview)
app.post("/api/tts", async (req, res) => {
  try {
    const { text } = req.body || {};
    if (!text || typeof text !== "string") {
      return res.status(400).json({ error: "text is required and must be a string" });
    }

    const apiKey = getCleanKey(process.env.GOOGLE_AI_KEY, process.env.GEMINI_API_KEY);
    if (!apiKey) {
      return res.status(400).json({ error: "GEMINI_API_KEY is missing." });
    }

    const ai = new GoogleGenAI({ apiKey });
    const ttsModels = ["gemini-3.8-flash-tts", "gemini-2.5-flash-preview-tts"];
    let lastErr: any = null;

    for (const model of ttsModels) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [{ parts: [{ text: text.slice(0, 1500) }] }],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: "Kore" },
              },
            },
          },
        });
        const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
        if (inlineData?.data) {
          return res.json({
            audioBase64: inlineData.data,
            mimeType: inlineData.mimeType || "audio/wav",
            model,
          });
        }
      } catch (err: any) {
        lastErr = err;
      }
    }

    throw lastErr || new Error("TTS failed");
  } catch (error: any) {
    console.error("TTS Error:", error?.message || error);
    const safe = formatSafeError(error);
    res.status(safe.status).json({ error: safe.message });
  }
});

// Helper: stream via Gemini with automatic model fallback
async function streamGemini(params: {
  apiKey: string;
  mode: string;
  message: string;
  history: any[];
  systemInstruction: string;
  temperature?: number;
  topP?: number;
  topK?: number;
  attachments?: any[];
  thinkingMode?: boolean;
  onText: (text: string) => void;
  onMeta: (provider: string, model: string) => void;
}): Promise<boolean> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const modelCandidates = ["gemini-helium", "gemini-3.8-flash", "gemini-2.5-flash"];

  const contents: any[] = [];
  if (Array.isArray(params.history)) {
    // Keep last 20 turns to protect free-tier TPM budget
    params.history.slice(-20).forEach((msg: any) => {
      const txt = msg?.parts?.[0]?.text;
      if (txt && String(txt).trim() !== "") {
        contents.push({
          role: msg.role === "model" || msg.role === "assistant" ? "model" : "user",
          parts: [{ text: String(txt) }],
        });
      }
    });
  }

  const userParts: any[] = [];
  if (Array.isArray(params.attachments) && params.attachments.length > 0) {
    params.attachments.forEach((att: any) => {
      if (att?.data && att?.mimeType) {
        userParts.push({ inlineData: { data: att.data, mimeType: att.mimeType } });
      }
    });
  }
  const finalMsg =
    params.message && params.message.trim().length > 0
      ? params.message
      : userParts.length > 0
        ? "Please analyze this image in detail."
        : "Hello!";
  userParts.push({ text: finalMsg });
  contents.push({ role: "user", parts: userParts });

  let lastError: any = null;
  for (const modelName of modelCandidates) {
    try {
      const config: any = {
        systemInstruction: params.systemInstruction || undefined,
        temperature: typeof params.temperature === "number" ? params.temperature : 0.7,
        topP: typeof params.topP === "number" ? params.topP : 0.95,
        topK: typeof params.topK === "number" ? params.topK : 64,
      };

      const stream = await ai.models.generateContentStream({
        model: modelName,
        contents,
        config,
      });

      let emitted = false;
      for await (const chunk of stream) {
        if (chunk.text) {
          if (!emitted) {
            emitted = true;
            params.onMeta("gemini", modelName);
          }
          params.onText(chunk.text);
        }
      }
      if (emitted) return true;
    } catch (err: any) {
      lastError = err;
      const errMsg = String(err?.message || "");
      const status = Number(err?.status || err?.statusCode || 0);
      console.warn(`Gemini model ${modelName} failed:`, errMsg);
      if (
        status === 401 ||
        status === 403 ||
        errMsg.includes("API_KEY_INVALID") ||
        errMsg.toLowerCase().includes("api key not valid")
      ) {
        break;
      }
    }
  }

  if (lastError) throw lastError;
  return false;
}

// Helper: stream via Groq with active Dec 2026 free-tier models
async function streamGroq(params: {
  apiKey: string;
  mode: string;
  message: string;
  history: any[];
  systemInstruction: string;
  temperature?: number;
  topP?: number;
  onText: (text: string) => void;
  onMeta: (provider: string, model: string) => void;
}): Promise<boolean> {
  const groq = new Groq({ apiKey: params.apiKey });

  // Active Groq free-tier models as of Dec 2026 (removed retired compound-mini & llama-3.1-8b-instant)
  const modelCandidates =
    params.mode === "pro"
      ? ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"]
      : params.mode === "happy"
        ? ["qwen/qwen3.8-27b", "openai/gpt-oss-20b", "openai/gpt-oss-120b"]
        : ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"];

  const messages: any[] = [];
  if (params.systemInstruction && params.systemInstruction.trim()) {
    messages.push({ role: "system", content: params.systemInstruction });
  }
  if (Array.isArray(params.history)) {
    params.history.slice(-16).forEach((msg: any) => {
      const txt = msg?.parts?.[0]?.text;
      if (txt && String(txt).trim() !== "") {
        messages.push({
          role: msg.role === "model" || msg.role === "assistant" ? "assistant" : "user",
          content: String(txt),
        });
      }
    });
  }
  messages.push({ role: "user", content: params.message && params.message.trim() ? params.message : "Hello!" });

  let lastError: any = null;
  for (const modelName of modelCandidates) {
    try {
      const stream = await groq.chat.completions.create({
        messages,
        model: modelName,
        temperature: typeof params.temperature === "number" ? params.temperature : 0.7,
        top_p: typeof params.topP === "number" ? params.topP : 0.95,
        max_tokens: 3000,
        stream: true,
      });

      let emitted = false;
      for await (const chunk of stream) {
        const content = chunk.choices?.[0]?.delta?.content || "";
        if (content) {
          if (!emitted) {
            emitted = true;
            params.onMeta("groq", modelName);
          }
          params.onText(content);
        }
      }
      if (emitted) return true;
    } catch (err: any) {
      lastError = err;
      console.warn(`Groq model ${modelName} failed:`, err?.message || err);
    }
  }

  if (lastError) throw lastError;
  return false;
}

// Unified Streaming Chat Route with Automatic Search + Provider Failover
app.post("/api/chat", async (req, res) => {
  const {
    message = "",
    history = [],
    mode = "pro",
    systemInstruction = "",
    temperature,
    topP,
    topK,
    thinkingMode,
    searchGrounding,
    attachments = [],
    aspectRatio = "1:1",
  } = req.body || {};

  if (!message && (!attachments || attachments.length === 0) && mode !== "image") {
    return res.status(400).json({ error: "Message or attachments are required" });
  }

  const setupSSE = () => {
    if (!res.headersSent) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders();
    }
  };

  try {
    if (mode === "image") {
      setupSSE();
      const result = await generateFreeImage(message, aspectRatio as AspectRatio);
      res.write(`data: ${JSON.stringify({ meta: { provider: result.provider, model: result.provider } })}\n\n`);
      res.write(`data: ${JSON.stringify({ text: `![Generated Image](${result.imageUrl})` })}\n\n`);
      res.write(`data: [DONE]\n\n`);
      return res.end();
    }

    if (mode !== "fast" && mode !== "pro" && mode !== "happy") {
      return res.status(400).json({ error: "Invalid mode selected" });
    }

    const geminiKey = getCleanKey(process.env.GOOGLE_AI_KEY, process.env.GEMINI_API_KEY);
    const groqKey = getCleanKey(process.env.GROQ_API_KEY);

    if (!geminiKey && !groqKey) {
      return res.status(400).json({
        error: "No AI API key configured. Add GEMINI_API_KEY or GROQ_API_KEY in Vercel Environment Variables.",
      });
    }

    const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
    let enrichedSystem = systemInstruction || "";
    let searchSources: any[] = [];

    // Free-tier live web search (works even with ZERO search API keys via Bing RSS + Google News RSS + Wikipedia)
    if (searchGrounding && String(message).trim().length > 0) {
      const searchResult = await performWebSearch(String(message));
      if (searchResult.sources.length > 0 || searchResult.answer) {
        searchSources = searchResult.sources;
        const contextBlock = formatSearchContextForPrompt(searchResult);
        enrichedSystem = enrichedSystem
          ? `${enrichedSystem}\n\n${contextBlock}`
          : contextBlock;
      }
    }

    if (thinkingMode) {
      enrichedSystem = `${enrichedSystem}\n\nREASONING MODE: Think step-by-step inside <think>...</think> tags briefly, then give a crisp, accurate final answer.`.trim();
    }

    setupSSE();

    if (searchSources.length > 0) {
      res.write(`data: ${JSON.stringify({ sources: searchSources })}\n\n`);
    }

    const onText = (text: string) => {
      res.write(`data: ${JSON.stringify({ text })}\n\n`);
    };
    const onMeta = (provider: string, model: string) => {
      res.write(`data: ${JSON.stringify({ meta: { provider, model } })}\n\n`);
    };

    // Route priority:
    // - Vision/attachments, Pro, or Search -> Gemini first, failover to Groq
    // - Fast / Happy without attachments -> Groq first for ultra-low latency, failover to Gemini
    const preferGemini = hasAttachments || mode === "pro" || searchGrounding || !groqKey;

    let succeeded = false;
    let lastError: any = null;

    if (preferGemini && geminiKey) {
      try {
        succeeded = await streamGemini({
          apiKey: geminiKey,
          mode,
          message,
          history,
          systemInstruction: enrichedSystem,
          temperature,
          topP,
          topK,
          attachments,
          thinkingMode,
          onText,
          onMeta,
        });
      } catch (err) {
        lastError = err;
        console.warn("Primary Gemini failed, trying Groq failover:", (err as any)?.message);
      }

      if (!succeeded && !hasAttachments && groqKey) {
        try {
          succeeded = await streamGroq({
            apiKey: groqKey,
            mode,
            message,
            history,
            systemInstruction: enrichedSystem,
            temperature,
            topP,
            onText,
            onMeta,
          });
        } catch (err) {
          lastError = err;
        }
      }
    } else if (groqKey) {
      try {
        succeeded = await streamGroq({
          apiKey: groqKey,
          mode,
          message,
          history,
          systemInstruction: enrichedSystem,
          temperature,
          topP,
          onText,
          onMeta,
        });
      } catch (err) {
        lastError = err;
        console.warn("Primary Groq failed, trying Gemini failover:", (err as any)?.message);
      }

      if (!succeeded && geminiKey) {
        try {
          succeeded = await streamGemini({
            apiKey: geminiKey,
            mode,
            message,
            history,
            systemInstruction: enrichedSystem,
            temperature,
            topP,
            topK,
            attachments,
            thinkingMode,
            onText,
            onMeta,
          });
        } catch (err) {
          lastError = err;
        }
      }
    }

    if (!succeeded) {
      throw lastError || new Error("No AI provider returned a response.");
    }

    res.write(`data: [DONE]\n\n`);
    res.end();
  } catch (error: any) {
    console.error("Chat API Error:", error?.message || error);
    const safe = formatSafeError(error);
    if (!res.headersSent) {
      res.status(safe.status).json({ error: safe.message });
    } else {
      res.write(`data: ${JSON.stringify({ error: safe.message })}\n\n`);
      res.write(`data: [DONE]\n\n`);
      res.end();
    }
  }
});

export default app;
