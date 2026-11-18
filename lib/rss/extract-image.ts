import type Parser from 'rss-parser';

type RssItemWithMedia = Parser.Item & {
  enclosure?: { url?: string };
  'media:content'?: { '$'?: { url?: string } };
  'media:thumbnail'?: { '$'?: { url?: string } };
};

export function extractImage(item: Parser.Item): string | null {
  const mediaItem = item as RssItemWithMedia;
  if (mediaItem.enclosure?.url) return mediaItem.enclosure.url;
  if (mediaItem['media:content']?.['$']?.url) return mediaItem['media:content']['$'].url;
  if (mediaItem['media:thumbnail']?.['$']?.url)
    return mediaItem['media:thumbnail']['$'].url;
  const content = item.content || item.contentSnippet || '';
  const imgMatch = content.match(/<img[^>]+src="([^"]+)"/);
  if (imgMatch) return imgMatch[1];
  return null;
}
