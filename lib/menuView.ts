import { isMenuPhoto, isLocalMenuPath, resolveLegacyMenuPhoto } from './menu-image.mjs';

export function menuImage(value: unknown) {
    const source = resolveLegacyMenuPhoto(value);
    if (typeof source !== 'string' || !source) return '';
    if (isMenuPhoto(source)) return source;
    if (isLocalMenuPath(source)) return 'https://api.sbaspava.com' + source;
    try {
        const url = new URL(source);
        return url.protocol === 'https:' ? url.href : '';
    } catch {
        return '';
    }
}

export function menuWithResolvedPhotos(raw: Record<string, any> | null): Record<string, any> {
    return Object.fromEntries(Object.entries(raw || {}).flatMap(([key, category]) => {
        if (!Array.isArray(category?.items)) return [];
        const items = category.items.filter(Boolean).map((item: any) => ({ ...item, image: menuImage(item.image) }));
        return [[key, { ...category, items }]];
    }));
}

export function publicMenu(raw: Record<string, any> | null): Record<string, any> {
    return Object.fromEntries(Object.entries(menuWithResolvedPhotos(raw)).flatMap(([key, category]) => {
        const items = category.items.filter((item: any) => !item.isHidden);
        return items.length ? [[key, { title: category.title, items }]] : [];
    }));
}
