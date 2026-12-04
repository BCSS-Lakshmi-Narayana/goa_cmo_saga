// Checks the X new-layout → legacy-layout adapter on a synthetic post (no scraped data).
const assert = require('assert');
const { adaptXPayload } = require('../src/utils/xLegacyAdapter');

const newLayout = { result: { timeline: { instructions: [{ __typename: 'TimelineAddEntries', entries: [
  { entry_id: 'tweet-1', sort_index: '1', content: { __typename: 'TimelineTimelineItem', content: { __typename: 'TimelineTweet', tweet_results: { rest_id: '1', result: {
    __typename: 'Tweet', rest_id: '1',
    core: { user_results: { result: { __typename: 'User', rest_id: '9', core: { name: 'Test User', screen_name: 'tester' }, avatar: { image_url: 'https://pbs.twimg.com/a.jpg' }, relationship_counts: { followers: 42 }, verification: { verified: false, is_blue_verified: true }, legacy: {} } } },
    counts: { favorite_count: 3, retweet_count: 1, reply_count: 0, quote_count: 0, bookmark_count: 0 },
    details: { full_text: '@DKShivakumar hello', created_at_ms: 1796388488000, hashtag_entities: [], cashtag_entities: [] },
    legacy: { lang: 'en' },
    mention_entities: [{ id_str: '5', screen_name: 'DKShivakumar', indices: [0, 13] }],
    url_entities: [],
    media_entities: [
      { id_str: 'm1', url: 'https://t.co/x', media_results: { result: { media_id: 'm1', media_info: { __typename: 'ApiImage', original_img_url: 'https://pbs.twimg.com/media/p.jpg' } } } },
      { id_str: 'm2', url: 'https://t.co/y', media_results: { result: { media_id: 'm2', media_info: { __typename: 'ApiVideo', duration_millis: 1000, preview_image: { original_img_url: 'https://pbs.twimg.com/t.jpg' }, variants: [{ bit_rate: 832000, content_type: 'video/mp4', url: 'https://video.twimg.com/v.mp4' }] } } } },
    ],
    reply_to_results: { rest_id: '0' },
    reply_to_user_results: { result: { __typename: 'User', rest_id: '5', core: { screen_name: 'DKShivakumar' } } },
    views: { count: '7' },
  } } } } },
  { entry_id: 'cursor-bottom-1', content: { __typename: 'TimelineTimelineCursor', cursor_type: 'Bottom', value: 'abc' } },
] }] } } };

adaptXPayload(newLayout);
const entry = newLayout.result.timeline.instructions[0].entries[0];
assert.strictEqual(entry.entryId, 'tweet-1');
const t = entry.content.itemContent.tweet_results.result;
assert.strictEqual(t.legacy.full_text, '@DKShivakumar hello');
assert.strictEqual(t.legacy.id_str, '1');
assert.strictEqual(new Date(t.legacy.created_at).getTime(), 1796388488000);
assert.strictEqual(t.legacy.favorite_count, 3);
assert.strictEqual(t.legacy.entities.user_mentions[0].screen_name, 'DKShivakumar');
assert.strictEqual(t.legacy.in_reply_to_status_id_str, '0');
assert.strictEqual(t.legacy.in_reply_to_screen_name, 'DKShivakumar');
assert.deepStrictEqual(t.legacy.extended_entities.media.map((m) => m.type), ['photo', 'video']);
assert.strictEqual(t.legacy.extended_entities.media[1].video_info.variants[0].bitrate, 832000);
const u = t.core.user_results.result;
assert.strictEqual(u.legacy.screen_name, 'tester');
assert.strictEqual(u.legacy.followers_count, 42);
assert.strictEqual(newLayout.result.timeline.instructions[0].entries[1].content.cursorType, 'Bottom');

// The shared normaliser reads the adapted post.
const n = require('../src/services/rapidApiXService').normalizeTweet(t);
assert.strictEqual(n.text || n.full_text, '@DKShivakumar hello');
assert.strictEqual(n.media.length, 2);

// Old layout passes through unchanged.
const old = { __typename: 'Tweet', rest_id: '2', legacy: { id_str: '2', full_text: 'old text', created_at: 'Wed Dec 03 10:00:00 +0000 2026' } };
const before = JSON.stringify(old);
adaptXPayload({ result: old });
assert.strictEqual(JSON.stringify(old), before);

console.log('x legacy adapter: all checks passed');
