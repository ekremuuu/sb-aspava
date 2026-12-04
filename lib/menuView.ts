import { isMenuPhoto, isLocalMenuPath } from './menu-image.mjs';

export function menuImage(value: unknown) {
    if (typeof value !== 'string') return '';
    if (isMenuPhoto(value)) return value;
    if (isLocalMenuPath(value)) return 'https://api.sbaspava.com' + value;
    try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; }
}

export function publicMenu(raw: Record<string, any> | null): Record<string, any> {
    return Object.fromEntries(Object.entries(raw || {}).flatMap(([key, category]) => {
        if (!Array.isArray(category?.items)) return [];
        const items = category.items.filter((item: any) => item && !item.isHidden).map((item: any) => ({ ...item, image: menuImage(item.image) }));
        return items.length ? [[key, { title: category.title, items }]] : [];
    }));
}
