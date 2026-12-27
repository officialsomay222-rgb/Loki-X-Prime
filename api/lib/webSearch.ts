import * as cheerio from "cheerio";

export interface SearchSource {
  title: string;
  url: string;
  snippet: string;
  domain: string;
}

export interface WebSearchResult {
  query: string;
  provider: "tavily" | "serper" | "bing-web" | "bing-news" | "google-news" | "wikipedia" | "none";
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

export function cleanBingNewsUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const u = new URL(rawUrl);
    if (u.hostname.endsWith("bing.com") && u.pathname.includes("apiclick.aspx")) {
      const target = u.searchParams.get("url");
      if (target) return decodeURIComponent(target);
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

function stripHtml(input: string): string {
  return String(input || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isNewsLikeQuery(query: string): boolean {
  return /\b(news|today|latest|breaking|headline|headlines|update|updates|score|scores|match|live|weather|price|stock|release|current|2026|2027|aaj|khabar|taaza)\b/i.test(
    query
  );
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

async function searchWithBingRss(query: string, isNews: boolean): Promise<WebSearchResult | null> {
  try {
    const endpoint = isNews
      ? `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`
      : `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss`;
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: "GET",
        headers: {
          "User-Agent": "LokiXPrime/2.0 (https://loki-x-prime.vercel.app)",
          Accept: "application/rss+xml, application/xml, text/xml;q=0.9",
        },
      },
      7000
    );
    if (!res.ok) return null;
    const xml = await res.text();
    const $ = cheerio.load(xml, { xmlMode: true });
    const sources: SearchSource[] = [];
    const seen = new Set<string>();

    $("item").each((_i, el) => {
      if (sources.length >= 5) return;
      const title = $(el).find("title").first().text().trim();
      const rawLink = $(el).find("link").first().text().trim();
      const cleanUrl = isNews ? cleanBingNewsUrl(rawLink) : rawLink;
      const snippet = stripHtml($(el).find("description").first().text()).slice(0, 320);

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
    return { query, provider: isNews ? "bing-news" : "bing-web", sources };
  } catch {
    return null;
  }
}

async function searchWithGoogleNewsRss(query: string): Promise<WebSearchResult | null> {
  try {
    const endpoint = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: "GET",
        headers: {
          "User-Agent": "LokiXPrime/2.0 (https://loki-x-prime.vercel.app)",
          Accept: "application/rss+xml, application/xml, text/xml;q=0.9",
        },
      },
      7000
    );
    if (!res.ok) return null;
    const xml = await res.text();
    const $ = cheerio.load(xml, { xmlMode: true });
    const sources: SearchSource[] = [];
    const seen = new Set<string>();

    $("item").each((_i, el) => {
      if (sources.length >= 5) return;
      const title = $(el).find("title").first().text().trim();
      const link = $(el).find("link").first().text().trim();
      const sourceEl = $(el).find("source").first();
      const sourceUrl = sourceEl.attr("url") || "";
      const sourceName = sourceEl.text().trim();
      const pubDate = $(el).find("pubDate").first().text().trim();
      const rawDesc = stripHtml($(el).find("description").first().text());
      const snippet = (rawDesc || `${sourceName ? sourceName + " — " : ""}${pubDate}`).slice(0, 320);

      if (title && link.startsWith("http") && !seen.has(link)) {
        seen.add(link);
        sources.push({
          title,
          url: link,
          snippet,
          domain: sourceUrl ? extractDomain(sourceUrl) : extractDomain(link),
        });
      }
    });

    if (sources.length === 0) return null;
    return { query, provider: "google-news", sources };
  } catch {
    return null;
  }
}

async function searchWithWikipedia(query: string): Promise<WebSearchResult | null> {
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=4&format=json`;
    const res = await fetchWithTimeout(
      searchUrl,
      {
        headers: { "User-Agent": "LokiXPrime/2.0 (https://loki-x-prime.vercel.app)" },
      },
      6000
    );
    if (!res.ok) return null;
    const data: any = await res.json();
    const items: any[] = data?.query?.search || [];

    const sources: SearchSource[] = items
      .filter((item) => Boolean(item?.title))
      .slice(0, 4)
      .map((item) => ({
        title: String(item.title),
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(item.title).replace(/ /g, "_"))}`,
        snippet: stripHtml(item.snippet || "").slice(0, 320),
        domain: "wikipedia.org",
      }));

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

  const newsFirst = isNewsLikeQuery(cleanQuery);
  const attempts = newsFirst
    ? [
        () => searchWithBingRss(cleanQuery, true),
        () => searchWithGoogleNewsRss(cleanQuery),
        () => searchWithBingRss(cleanQuery, false),
        () => searchWithWikipedia(cleanQuery),
      ]
    : [
        () => searchWithBingRss(cleanQuery, false),
        () => searchWithBingRss(cleanQuery, true),
        () => searchWithGoogleNewsRss(cleanQuery),
        () => searchWithWikipedia(cleanQuery),
      ];

  for (const run of attempts) {
    const result = await run();
    if (result) return result;
  }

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
