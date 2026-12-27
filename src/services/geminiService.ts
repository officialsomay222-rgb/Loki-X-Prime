import { GoogleGenAI, Modality } from "@google/genai";

export interface SearchSource {
  title: string;
  url: string;
  snippet?: string;
  domain: string;
}

export interface StreamEvent {
  text?: string;
  sources?: SearchSource[];
  meta?: { provider: string; model: string };
}

export interface ProviderStatus {
  ok: boolean;
  version: string;
  engines: {
    gemini: boolean;
    groq: boolean;
    huggingface: boolean;
    imagePrimary: string;
    searchPrimary: string;
    cloudflareImage: boolean;
    pollinationsV2: boolean;
    tavily: boolean;
    serper: boolean;
  };
}

const getApiKey = () => {
  const key =
    (import.meta as any).env?.VITE_GEMINI_API_KEY ||
    (import.meta as any).env?.VITE_GOOGLE_AI_KEY;
  if (key && (key.includes("MY_GEMINI") || key.includes("YOUR_"))) return undefined;
  return key;
};

export const generateChatResponse = async (params: {
  message: string;
  history: { role: string; content: string }[];
  mode: "fast" | "pro" | "happy";
  thinkingMode: boolean;
  searchGrounding: boolean;
  systemInstruction: string;
  temperature?: number;
  topP?: number;
  topK?: number;
  attachments?: { data: string; mimeType: string }[];
  signal?: AbortSignal;
}): Promise<AsyncGenerator<StreamEvent>> => {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: params.signal,
    body: JSON.stringify({
      message: params.message,
      history: params.history?.map((msg) => ({
        role: msg.role,
        parts: [{ text: msg.content }],
      })),
      mode: params.mode,
      systemInstruction: params.systemInstruction,
      temperature: params.temperature,
      topP: params.topP,
      topK: params.topK,
      thinkingMode: params.thinkingMode,
      searchGrounding: params.searchGrounding,
      attachments: params.attachments,
    }),
  });

  if (!response.ok) {
    let errorMsg = `Server returned ${response.status}`;
    try {
      const errData = await response.json();
      if (errData.error) {
        errorMsg = typeof errData.error === "string" ? errData.error : JSON.stringify(errData.error);
      } else if (errData.message) {
        errorMsg = errData.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(errorMsg);
  }

  if (!response.body) {
    throw new Error("No response body returned from server.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  async function* streamResponse(): AsyncGenerator<StreamEvent> {
    let buffer = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const dataStr = line.slice(6).trim();
          if (dataStr === "[DONE]") return;

          let data: any;
          try {
            data = JSON.parse(dataStr);
          } catch {
            continue;
          }

          if (data.error) {
            throw new Error(typeof data.error === "string" ? data.error : JSON.stringify(data.error));
          }

          if (Array.isArray(data.sources) && data.sources.length > 0) {
            yield { sources: data.sources };
          }
          if (data.meta) {
            yield { meta: data.meta };
          }
          if (data.text) {
            yield { text: data.text };
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  return streamResponse();
};

export const generateImage = async (
  prompt: string,
  _size: "1K" | "2K" | "4K" = "1K",
  aspectRatio: "1:1" | "16:9" | "9:16" | "4:3" = "1:1",
  signal?: AbortSignal
): Promise<{ imageUrl: string; provider: string }> => {
  const response = await fetch("/api/image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({ prompt, aspectRatio }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `Image generation failed (${response.status})`);
  }
  if (!data?.imageUrl) {
    throw new Error("No image returned by server.");
  }

  return {
    imageUrl: data.imageUrl,
    provider: data.provider || "flux",
  };
};

export const fetchProviderStatus = async (): Promise<ProviderStatus | null> => {
  try {
    const res = await fetch("/api/status");
    if (!res.ok) return null;
    return (await res.json()) as ProviderStatus;
  } catch {
    return null;
  }
};

export const transcribeAudio = async (audioBase64: string, mimeType: string): Promise<string> => {
  const response = await fetch("/api/transcribe", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ audioBase64, mimeType }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Server responded with ${response.status}`);
  }

  return data.text || "";
};

export const speakText = async (text: string): Promise<void> => {
  const cleanText = text
    .replace(/```[\s\S]*?```/g, "code block")
    .replace(/!\[.*?\]\(.*?\)/g, "")
    .replace(/[#*_`~]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .trim();
  if (!cleanText) return;

  // Try Gemini 3.8 Flash TTS backend first
  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: cleanText.slice(0, 1200) }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.audioBase64) {
        const mime = data.mimeType || "audio/wav";
        const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
        await audio.play();
        return;
      }
    }
  } catch {
    // Fall back to device speech synthesis
  }

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleanText.slice(0, 1500));
    utterance.rate = 1.02;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  }
};

export const connectLiveSession = (
  callbacks: {
    onopen: () => void;
    onmessage: (message: any) => void;
    onerror: (error: any) => void;
    onclose: () => void;
  },
  systemInstruction?: string
) => {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error(
      "Live Voice needs a Gemini Live key or use the Mic dictation button (Groq Whisper, 100% free)."
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  return ai.live.connect({
    model: "gemini-live-1",
    callbacks,
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } },
      },
      systemInstruction:
        systemInstruction ||
        "You are LOKI X PRIME. You are having a real-time voice conversation with your Commander. Be sharp, chill, helpful, and reply naturally in Hinglish or English.",
    },
  });
};
