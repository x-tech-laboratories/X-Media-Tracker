// Wattpad, open and keyless: searching stories, a story's title, writer, description, cover and tags, and the story a
// chapter's link belongs to.

// ── Imports ──────────────────────────────────────────────────────────────────

import { empty_book, empty_ref, fetch_json, list_of, text_of, user_agent, type CatalogBook, type Fetch, type Json } from "./catalog.ts";

// ── Requests ─────────────────────────────────────────────────────────────────

const api_base = "https://www.wattpad.com";
const story_fields = "id,title,user(name,username),description,cover,tags,createDate";
const results_shown = 20;
const tags_kept = 5;

export interface Wattpad {
  search: (query: string) => Promise<CatalogBook[]>;
  story: (story_id: string) => Promise<CatalogBook>;
  // The story's id from a story or chapter link, or a bare story id.
  story_id: (input: string) => Promise<string>;
}

function book_of_story(story: Json): CatalogBook {
  const user = (story.user ?? {}) as Json;
  const writer = text_of(user.name) || text_of(user.username);
  const created = text_of(story.createDate);
  const tags = (Array.isArray(story.tags) ? story.tags : []).map(text_of).filter(Boolean);
  return {
    ...empty_book("wattpad"),
    other_ids: { wattpad: text_of(story.id) },
    title: text_of(story.title),
    authors: writer ? [empty_ref(writer)] : [],
    year: created.slice(0, 4),
    release_date: created.slice(0, 10),
    overview: text_of(story.description),
    cover_url: text_of(story.cover),
    genres: tags.slice(0, tags_kept).join(", "),
  };
}

export function create_wattpad(fetcher: Fetch = fetch): Wattpad {
  const get = (path: string, query: Record<string, string>) =>
    fetch_json(fetcher, "Wattpad", `${api_base}${path}?${new URLSearchParams(query).toString()}`, { headers: { "User-Agent": user_agent } });

  async function story(story_id: string): Promise<CatalogBook> {
    const book = book_of_story(await get(`/api/v3/stories/${encodeURIComponent(story_id)}`, { fields: story_fields }));
    if (!book.title) throw new Error("Wattpad has no such book.");
    return book;
  }

  async function search(query: string): Promise<CatalogBook[]> {
    const json = await get("/v4/search/stories", { query, limit: String(results_shown), fields: `stories(${story_fields})` });
    return list_of(json.stories).map(book_of_story).filter((book) => book.title && book.other_ids.wattpad);
  }

  async function story_id(input: string): Promise<string> {
    const text = input.trim();
    const story_link = /wattpad\.com\/story\/(\d+)/i.exec(text);
    if (story_link) return story_link[1]!;
    const part_link = /wattpad\.com\/(\d+)/i.exec(text);
    if (part_link) {
      const part = await get(`/api/v3/story_parts/${part_link[1]!}`, { fields: "groupId" });
      const id = text_of(part.groupId);
      if (!id) throw new Error("Wattpad has no story for that chapter.");
      return id;
    }
    if (/^\d+$/.test(text)) return text;
    throw new Error(`${input} is not a Wattpad story or chapter, such as https://www.wattpad.com/story/144036640-bolt.`);
  }

  return { search, story, story_id };
}
