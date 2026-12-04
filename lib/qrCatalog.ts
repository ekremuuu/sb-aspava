export function orderOptions(item: any) {
    let currentOptions: {label: string; suffix: string}[] = Array.isArray(item.options) ? item.options.filter((o: any) => typeof o?.label === 'string' && typeof o.suffix === 'string') : [];

    currentOptions = currentOptions.filter(o => !['Acılı', 'Acısız', 'Tabak', 'Dürüm'].includes(o.label));

    let generatedOptions = [{ label: '', suffix: '' }];

    if (item.askDurum) {
        generatedOptions = [
            { label: 'Tabak', suffix: '' },
            { label: 'Dürüm', suffix: ' Dürüm' }
        ];
    }

    if (item.askSpicy) {
        const spicyVariants = [
            { label: 'Acılı', suffix: ' (Acılı)' },
            { label: 'Acısız', suffix: ' (Acısız)' }
        ];

        if (generatedOptions.length === 1 && generatedOptions[0].label === '') {
            generatedOptions = spicyVariants;
        } else {
            let combined: { label: string, suffix: string }[] = [];
            for (let base of generatedOptions) {
                for (let spicy of spicyVariants) {
                    combined.push({
                        label: base.label + ' - ' + spicy.label,
                        suffix: base.suffix + spicy.suffix
                    });
                }
            }
            generatedOptions = combined;
        }
    }

    if (generatedOptions.length > 1 || (generatedOptions.length === 1 && generatedOptions[0].label !== '')) {
        currentOptions = [...generatedOptions, ...currentOptions];
    }

    return currentOptions;
}

export function resolveCart(menu: Record<string, any>, cart: any[]) {
    const prices = new Map<string, Set<number>>();
    for (const category of Object.values(menu || {})) {
        for (const product of category?.items || []) {
            if (product.isHidden || !Number.isFinite(Number(product.price)) || Number(product.price) <= 0) continue;
            const options = orderOptions(product);
            for (const portion of product.allowOneHalf === true ? [1, 1.5] : [1]) {
                const price = Math.round(Number(product.price) * portion * 100) / 100;
                for (const suffix of options.length ? options.map(o => o.suffix) : ['']) {
                    const name = product.name + (portion === 1 ? '' : ' (1.5 Porsiyon)') + suffix;
                    const allowed = prices.get(name) || new Set<number>();
                    allowed.add(price);
                    prices.set(name, allowed);
                }
            }
        }
    }
    const items = [];
    for (const line of cart) {
        const allowed = prices.get(line?.name);
        if (!allowed || allowed.size !== 1 || !allowed.has(line.price) || !Number.isInteger(line.qty) || line.qty < 1 || line.qty > 99) return null;
        if (line.note != null && (typeof line.note !== 'string' || line.note.length > 300)) return null;
        items.push({ name: line.name, price: allowed.values().next().value!, qty: line.qty, note: line.note?.trim() || '' });
    }
    return items;
}
