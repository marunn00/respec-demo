const PHOTO_PREFIX = "[[photo:";
const PHOTO_SUFFIX = "]]";

export function encodeChatPhotoContent(
  imagePath: string,
  text: string
): string {
  const cleanText = text.trim();
  return cleanText
    ? `${PHOTO_PREFIX}${imagePath}${PHOTO_SUFFIX}\n${cleanText}`
    : `${PHOTO_PREFIX}${imagePath}${PHOTO_SUFFIX}`;
}

export function extractChatPhotoContent(content: string): {
  imagePath: string | null;
  text: string;
} {
  if (!content.startsWith(PHOTO_PREFIX)) {
    return { imagePath: null, text: content };
  }
  const endIdx = content.indexOf(PHOTO_SUFFIX);
  if (endIdx < 0) {
    return { imagePath: null, text: content };
  }
  const rawPath = content.slice(PHOTO_PREFIX.length, endIdx).trim();
  const imagePath = rawPath.startsWith("/uploads/chat/") ? rawPath : null;
  const text = content.slice(endIdx + PHOTO_SUFFIX.length).trim();
  return { imagePath, text };
}
