import * as cheerio from "cheerio";

export interface SearchSource {
  title: string;
  url: string;
  snippet: string;
  domain: string;
}

export interface WebSearchResult {
  query: string;
  provider: "tavily" | "serper" | "duckduckgo" | "wikipedia" | "none";
  answer?: string;
  sources: SearchSource[];
}

export function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

export function cleanDuckDuckGoRedirect(href: string): string {
  if (!href) return "";
  try {
    if (href.startsWith("//")) href = `https:${href}`;
    const u = new URL(href);
    const uddg = u.searchParams.get("uddg");
    if (uddg) return decodeURIComponent(uddg);
    return href;
  } catch {
    return href;
  }
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

async function searchWithTavily(query: string, apiKey: string): Promise<WebSearchResult | null> {
  try {
    const res = await fetchWithTimeout("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: "basic",
        include_answer: true,
        max_results: 5,
      }),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const sources: SearchSource[] = (data.results || [])
      .filter((r: any) => r?.url && r?.title)
      .slice(0, 5)
      .map((r: any) => ({
        title: String(r.title).trim(),
        url: String(r.url).trim(),
        snippet: String(r.content || "").trim().slice(0, 320),
        domain: extractDomain(String(r.url)),
      }));
    if (sources.length === 0 && !data.answer) return null;
    return { query, provider: "tavily", answer: data.answer || undefined, sources };
  } catch {
    return null;
  }
}

async function searchWithSerper(query: string, apiKey: string): Promise<WebSearchResult | null> {
  try {
    const res = await fetchWithTimeout("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-KEY": apiKey,
      },
      body: JSON.stringify({ q: query, num: 5 }),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const sources: SearchSource[] = (data.organic || [])
      .filter((r: any) => r?.link && r?.title)
      .slice(0, 5)
      .map((r: any) => ({
        title: String(r.title).trim(),
        url: String(r.link).trim(),
        snippet: String(r.snippet || "").trim().slice(0, 320),
        domain: extractDomain(String(r.link)),
      }));
    if (sources.length === 0) return null;
    const answer = data.answerBox?.answer || data.answerBox?.snippet || undefined;
    return { query, provider: "serper", answer, sources };
  } catch {
    return null;
  }
}

async function searchWithDuckDuckGo(query: string): Promise<WebSearchResult | null> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetchWithTimeout(url, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    }, 8000);
    if (!res.ok) return null;
    const html = await res.text();
    const $ = cheerio.load(html);
    const sources: SearchSource[] = [];
    const seen = new Set<string>();

    $(".result").each((_i, el) => {
      if (sources.length >= 5) return;
      const anchor = $(el).find(".result__a").first();
      const title = anchor.text().trim();
      const rawHref = anchor.attr("href") || "";
      const cleanUrl = cleanDuckDuckGoRedirect(rawHref);
      const snippet = $(el).find(".result__snippet").first().text().trim().slice(0, 320);

      if (title && cleanUrl.startsWith("http") && !seen.has(cleanUrl)) {
        seen.add(cleanUrl);
        sources.push({
          title,
          url: cleanUrl,
          snippet,
          domain: extractDomain(cleanUrl),
        });
      }
    });

    if (sources.length === 0) return null;
    return { query, provider: "duckduckgo", sources };
  } catch {
    return null;
  }
}

async function searchWithWikipedia(query: string): Promise<WebSearchResult | null> {
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=3&namespace=0&format=json`;
    const res = await fetchWithTimeout(searchUrl, {
      headers: { "User-Agent": "LokiXPrime/2.0 (https://loki-x-prime.vercel.app)" },
    }, 6000);
    if (!res.ok) return null;
    const data: any = await res.json();
    const titles: string[] = data?.[1] || [];
    const descs: string[] = data?.[2] || [];
    const urls: string[] = data?.[3] || [];

    const sources: SearchSource[] = titles
      .map((t, i) => ({
        title: t,
        url: urls[i] || `https://en.wikipedia.org/wiki/${encodeURIComponent(t)}`,
        snippet: descs[i] || "",
        domain: "wikipedia.org",
      }))
      .filter((s) => Boolean(s.title && s.url));

    if (sources.length === 0) return null;
    return { query, provider: "wikipedia", sources };
  } catch {
    return null;
  }
}

export async function performWebSearch(query: string): Promise<WebSearchResult> {
  const cleanQuery = (query || "").trim();
  if (!cleanQuery) {
    return { query: "", provider: "none", sources: [] };
  }

  const tavilyKey = process.env.TAVILY_API_KEY;
  if (tavilyKey && !tavilyKey.includes("YOUR_")) {
    const tavilyRes = await searchWithTavily(cleanQuery, tavilyKey);
    if (tavilyRes) return tavilyRes;
  }

  const serperKey = process.env.SERPER_API_KEY;
  if (serperKey && !serperKey.includes("YOUR_")) {
    const serperRes = await searchWithSerper(cleanQuery, serperKey);
    if (serperRes) return serperRes;
  }

  const ddgRes = await searchWithDuckDuckGo(cleanQuery);
  if (ddgRes) return ddgRes;

  const wikiRes = await searchWithWikipedia(cleanQuery);
  if (wikiRes) return wikiRes;

  return { query: cleanQuery, provider: "none", sources: [] };
}

export function formatSearchContextForPrompt(result: WebSearchResult): string {
  if (!result.sources.length && !result.answer) return "";
  const lines: string[] = [
    `LIVE WEB SEARCH RESULTS (provider: ${result.provider}, query: "${result.query}", date: ${new Date().toISOString().split("T")[0]}):`,
  ];
  if (result.answer) {
    lines.push(`Direct Summary: ${result.answer}`);
  }
  result.sources.forEach((s, i) => {
    lines.push(`[${i + 1}] ${s.title} (${s.domain})\nURL: ${s.url}\nSnippet: ${s.snippet}`);
  });
  lines.push(
    "\nINSTRUCTIONS: Use the search results above to give an accurate, up-to-date, concise answer. Cite sources naturally with [1], [2], etc. Do NOT invent fake URLs."
  );
  return lines.join("\n\n");
}
