export function isMenuPhoto(value) {
  return typeof value === 'string' && value.length <= 22000 && /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export function isLocalMenuPath(value) {
  return typeof value === 'string' && /^\/images\/[a-z0-9_-]+\.(?:jpg|webp|png)$/i.test(value);
}
