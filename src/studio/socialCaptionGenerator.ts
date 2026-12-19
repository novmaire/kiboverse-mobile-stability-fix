import {
  createEmptySocialCaption,
  type KiboverseEpisodeRecord,
  type SocialCaptionsState,
  type SocialPlatformCaption,
  type SocialPlatformKey,
} from '../types/productionLayout';

const LEGACY_2D_PHRASE_RE = /(?:#?\banimasi\s*2\s*d\b|#?\b2d\s*animation\b|#?\b2danimation\b)/gi;

export function stripLegacy2dReferences(input: string): string {
  return input
    .replace(LEGACY_2D_PHRASE_RE, '')
    .replace(/\s+#(?=\s|$)/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatSocialCaptionForClipboard(caption: SocialPlatformCaption): string {
  if (typeof caption.fullTextOverride === 'string' && caption.fullTextOverride.trim()) {
    return caption.fullTextOverride.trim();
  }
  const parts: string[] = [];
  if (caption.hook.trim()) parts.push(caption.hook.trim());
  if (caption.body.trim()) parts.push(caption.body.trim());
  if (caption.question.trim()) parts.push(caption.question.trim());
  if (caption.includeHashtags && caption.hashtags.trim()) {
    parts.push(stripLegacy2dReferences(caption.hashtags.trim()));
  }
  return parts.join('\n\n').trim();
}

function buildDefaultHashtags(platform: SocialPlatformKey, genre: string): string {
  const cleanGenre = genre
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const genreTag = cleanGenre ? ` #${cleanGenre}` : '';

  if (platform === 'facebook') {
    return `#kiboverse #duniaaneh #cerita3d #reelsindonesia${genreTag}`.trim();
  }
  if (platform === 'instagram') {
    return `#kiboverse #duniaaneh #animasi3d #reelsindo #storytelling3d${genreTag}`.trim();
  }
  return `#kiboverse #duniaaneh #animasi3d #ceritapendek #fyp${genreTag}`.trim();
}

export function generateSocialCaptionsForEpisode(
  episode: Pick<
    KiboverseEpisodeRecord,
    'title' | 'hook' | 'premise' | 'genre' | 'scriptText' | 'cast'
  > | null
): SocialCaptionsState {
  if (!episode) {
    return {
      facebook: createEmptySocialCaption(),
      instagram: createEmptySocialCaption(),
      tiktok: createEmptySocialCaption(),
    };
  }

  const title = stripLegacy2dReferences(episode.title.trim());
  const hookRaw = stripLegacy2dReferences(episode.hook.trim());
  const premiseRaw = stripLegacy2dReferences(episode.premise.trim());
  const scriptRaw = stripLegacy2dReferences(episode.scriptText.trim());

  const effectiveTitle =
    title.toLowerCase() === 'template kosong' ? '' : title;
  const hasAnyStoryData = Boolean(
    effectiveTitle || hookRaw || premiseRaw || scriptRaw
  );
  if (!hasAnyStoryData) {
    return {
      facebook: createEmptySocialCaption(),
      instagram: createEmptySocialCaption(),
      tiktok: createEmptySocialCaption(),
    };
  }

  const firstSentence = scriptRaw
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .find(Boolean) || '';
  const leadHook = hookRaw || (firstSentence ? `${firstSentence}.` : title);
  const castNames = episode.cast
    .map((c) => c.name.trim())
    .filter(Boolean)
    .slice(0, 3);
  const castMention =
    castNames.length > 0 ? `${castNames.join(' & ')} harus menghadapi konsekuensinya.` : '';

  const coreBody =
    premiseRaw ||
    (scriptRaw ? scriptRaw.slice(0, 180) + (scriptRaw.length > 180 ? '…' : '') : title);
  const combinedBody = [title ? `${title}.` : '', coreBody, castMention]
    .filter(Boolean)
    .join(' ')
    .trim();

  return {
    facebook: {
      hook: leadHook,
      body: combinedBody,
      question: 'Kalau kamu berada di situasi yang sama, langkah apa yang bakal kamu ambil?',
      hashtags: buildDefaultHashtags('facebook', episode.genre),
      includeHashtags: true,
      fullTextOverride: null,
    },
    instagram: {
      hook: leadHook,
      body: combinedBody,
      question: 'Tulis pilihanmu di kolom komentar.',
      hashtags: buildDefaultHashtags('instagram', episode.genre),
      includeHashtags: true,
      fullTextOverride: null,
    },
    tiktok: {
      hook: leadHook,
      body: combinedBody,
      question: 'Menurutmu aturan ini masuk akal atau jebakan?',
      hashtags: buildDefaultHashtags('tiktok', episode.genre),
      includeHashtags: true,
      fullTextOverride: null,
    },
  };
}
