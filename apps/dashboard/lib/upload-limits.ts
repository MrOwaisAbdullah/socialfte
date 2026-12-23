// Cloudflare refuses requests over 100 MB on its free plan, and it stands in front
// of the dashboard. A little is left for what is sent along with the file.
export const MAX_CLIP_MB = 95;
