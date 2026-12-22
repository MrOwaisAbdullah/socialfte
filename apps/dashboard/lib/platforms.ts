// The platforms as people know them, and what connecting one needs.
export const PLATFORMS: { id: string; name: string; posts: string; needsId: boolean; help: string }[] = [
  { id: 'instagram', name: 'Instagram', posts: 'Pictures, carousels, reels', needsId: true,
    help: 'Needs a professional Instagram account linked to a Facebook Page. Paste the Instagram user ID and a Page access token from Meta for Developers.' },
  { id: 'facebook', name: 'Facebook', posts: 'Pictures and videos', needsId: true,
    help: 'Paste the Page ID and a Page access token from Meta for Developers. A long-lived token saves you doing this again soon.' },
  { id: 'youtube_shorts', name: 'YouTube Shorts', posts: 'Short videos', needsId: false,
    help: 'Paste an access token for the channel, with permission to upload videos.' },
  { id: 'tiktok', name: 'TikTok', posts: 'Short videos', needsId: false,
    help: 'Paste an access token from TikTok for Developers. Until TikTok has reviewed the app, videos arrive as drafts in the TikTok app.' },
];

export const platformName = (id: string) => PLATFORMS.find((p) => p.id === id)?.name ?? id.replace(/_/g, ' ');

export const formatName = (format: string) =>
  ({ image: 'Picture', carousel: 'Carousel', reel: 'Reel', short: 'Short', video: 'Video', story: 'Story' })[format] ?? format;
