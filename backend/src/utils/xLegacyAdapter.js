/**
 * X (Twitter) response adapter: new layout → old (legacy) layout.
 *
 * From 3 Dec 2026 the X search endpoint served through BluGate returns posts in
 * a new layout. Every parser in this app reads the old one, so a search
 * silently came back empty (no mentions were saved). This rewrites a response
 * in place, as soon as it arrives, into the old layout:
 *
 *   entry.entry_id                     → entry.entryId
 *   entry.content.content              → entry.content.itemContent
 *   tweet.details.full_text / created_at_ms, tweet.counts.*,
 *   tweet.media_entities / mention_entities / url_entities,
 *   tweet.reply_to_results / reply_to_user_results,
 *   tweet.quoted_tweet_results, tweet.retweeted_status_results
 *                                      → tweet.legacy.{full_text, created_at, id_str,
 *                                        *_count, entities, extended_entities,
 *                                        in_reply_to_*, quoted_status_*, retweeted_status_result}
 *   user.core.{name, screen_name}, user.avatar, user.relationship_counts,
 *   user.verification, user.profile_bio
 *                                      → user.legacy.{name, screen_name,
 *                                        profile_image_url_https, followers_count, verified, description}
 *
 * Responses already in the old layout (e.g. user timelines) pass through unchanged:
 * a field is only filled when the old one is missing.
 */

const fill = (obj, key, value) => {
    if (value === undefined || value === null) return;
    if (obj[key] === undefined || obj[key] === null || obj[key] === '') obj[key] = value;
};

/** New-layout media entity → old legacy media item (what normalizeMediaItem / extractMediaFromLegacy read). */
const toLegacyMedia = (m) => {
    if (!m || typeof m !== 'object') return null;
    if (m.media_url_https || m.type) return m; // already old layout
    const info = m.media_results?.result?.media_info || {};
    const kind = info.__typename;
    const type = kind === 'ApiVideo' ? 'video' : kind === 'ApiGif' ? 'animated_gif' : 'photo';
    const image = info.original_img_url || info.preview_image?.original_img_url;
    const out = {
        id_str: m.id_str || m.media_results?.result?.media_id,
        media_key: m.media_results?.result?.media_key || m.id_str,
        type,
        url: m.url,
        display_url: m.display_url,
        expanded_url: m.expanded_url,
        indices: m.indices,
        media_url_https: image,
    };
    if (type !== 'photo') {
        out.video_info = {
            duration_millis: info.duration_millis,
            aspect_ratio: info.aspect_ratio ? [info.aspect_ratio.numerator, info.aspect_ratio.denominator] : undefined,
            variants: (info.variants || []).map((v) => ({ bitrate: v.bit_rate, content_type: v.content_type, url: v.url })),
        };
    }
    return out;
};

const adaptUser = (u) => {
    if (!u || typeof u !== 'object' || !u.core || typeof u.core !== 'object') return;
    const legacy = (u.legacy && typeof u.legacy === 'object') ? u.legacy : (u.legacy = {});
    fill(legacy, 'screen_name', u.core.screen_name);
    fill(legacy, 'name', u.core.name);
    fill(legacy, 'profile_image_url_https', u.avatar?.image_url);
    fill(legacy, 'followers_count', u.relationship_counts?.followers);
    fill(legacy, 'friends_count', u.relationship_counts?.following);
    fill(legacy, 'description', u.profile_bio?.description);
    fill(legacy, 'location', u.location?.location);
    if (u.verification) {
        fill(legacy, 'verified', u.verification.verified);
        fill(u, 'is_blue_verified', u.verification.is_blue_verified);
    }
    if (u.core.created_at_ms) fill(legacy, 'created_at', new Date(u.core.created_at_ms).toUTCString());
};

const unwrapTweet = (r) => {
    let t = r;
    for (let i = 0; i < 4 && t && typeof t === 'object'; i++) {
        if (t.__typename === 'TweetWithVisibilityResults' && t.tweet) t = t.tweet;
        else if (t.result && !t.details && !t.legacy) t = t.result;
        else break;
    }
    return t;
};

const adaptTweet = (t) => {
    if (!t || typeof t !== 'object' || !t.details || typeof t.details !== 'object') return;
    const d = t.details;
    const legacy = (t.legacy && typeof t.legacy === 'object') ? t.legacy : (t.legacy = {});
    const id = t.rest_id || legacy.id_str;

    fill(legacy, 'id_str', id);
    fill(legacy, 'full_text', d.full_text);
    if (d.created_at_ms) fill(legacy, 'created_at', new Date(Number(d.created_at_ms)).toUTCString());
    fill(legacy, 'display_text_range', d.display_text_range);
    fill(legacy, 'conversation_id_str', t.conversation_id_str || d.conversation_id_str);

    const c = t.counts || {};
    for (const k of ['favorite_count', 'retweet_count', 'reply_count', 'quote_count', 'bookmark_count']) fill(legacy, k, c[k]);

    const userId = t.core?.user_results?.result?.rest_id;
    fill(legacy, 'user_id_str', userId);

    // Entities
    const media = (t.media_entities || []).map(toLegacyMedia).filter(Boolean);
    const entities = (legacy.entities && typeof legacy.entities === 'object') ? legacy.entities : (legacy.entities = {});
    fill(entities, 'user_mentions', (t.mention_entities || []).map((m) => ({ ...m, id_str: m.id_str })));
    fill(entities, 'urls', t.url_entities || []);
    fill(entities, 'hashtags', d.hashtag_entities || []);
    fill(entities, 'symbols', d.cashtag_entities || []);
    if (media.length) {
        fill(entities, 'media', media);
        if (!legacy.extended_entities) legacy.extended_entities = { media };
    }

    // Reply
    const replyId = t.reply_to_results?.rest_id || t.reply_to_results?.result?.rest_id;
    const replyUser = t.reply_to_user_results?.result;
    fill(legacy, 'in_reply_to_status_id_str', replyId);
    fill(legacy, 'in_reply_to_user_id_str', replyUser?.rest_id);
    fill(legacy, 'in_reply_to_screen_name', replyUser?.core?.screen_name || replyUser?.legacy?.screen_name);

    // Quote
    const quote = t.quoted_tweet_results || t.quotedPostResults;
    if (quote && (quote.result || quote.rest_id)) {
        fill(legacy, 'is_quote_status', true);
        fill(legacy, 'quoted_status_id_str', quote.rest_id || quote.result?.rest_id);
        if (quote.result && !t.quoted_status_result) t.quoted_status_result = { result: quote.result };
    }

    // Retweet
    const rt = t.retweeted_status_results || t.retweeted_status_result;
    if (rt && rt.result && !legacy.retweeted_status_result) legacy.retweeted_status_result = { result: rt.result };

    if (t.views && typeof t.views.count === 'number') t.views.count = String(t.views.count);
};

/**
 * Rewrite a whole X response (any endpoint) in place. Returns the same object.
 * Safe to call on old-layout data and on non-X data (it only touches the shapes above).
 */
const adaptXPayload = (data) => {
    if (!data || typeof data !== 'object') return data;
    const seen = new WeakSet();
    const stack = [data];
    while (stack.length) {
        const node = stack.pop();
        if (!node || typeof node !== 'object' || seen.has(node)) continue;
        seen.add(node);

        if (Array.isArray(node)) {
            for (const x of node) if (x && typeof x === 'object') stack.push(x);
            continue;
        }

        // Timeline entry: entry_id → entryId; content.content → content.itemContent
        if (node.entry_id !== undefined && node.entryId === undefined) node.entryId = node.entry_id;
        if (node.sort_index !== undefined && node.sortIndex === undefined) node.sortIndex = node.sort_index;
        if (node.__typename === 'TimelineTimelineItem' && node.content && !node.itemContent) node.itemContent = node.content;
        if (node.__typename === 'TimelineTimelineCursor') {
            fill(node, 'cursorType', node.cursor_type);
        }

        if (node.__typename === 'Tweet' || (node.details && node.rest_id && node.counts)) adaptTweet(node);
        if (node.__typename === 'User') adaptUser(node);

        for (const v of Object.values(node)) if (v && typeof v === 'object') stack.push(v);
    }
    return data;
};

module.exports = { adaptXPayload, toLegacyMedia, unwrapTweet };
