/** Temporary user input, not a public wire DTO or a persisted artifact. */
export interface ProductDraft {
  name: string;
  brand: string;
  category: string;
  family?: 'Skincare' | 'Cosmetics';
  description: string;
  targetAudience: string;
  benefits: string[];
  ingredients: string[];
  claims: string[];
}

export function secureSourceUrl(value: string): boolean {
  if (!value.startsWith('https://') || value.length > 2048 || /%(?![0-9a-f]{2})/i.test(value)) return false;
  // URI components, not WHATWG's permissive repair of malformed source strings.
  const parts = /^https:\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?(?:#([^#]*))?$/.exec(value);
  if (!parts || !/^[A-Za-z0-9\-._~:[\]@!$&'()*+,;=%]+$/.test(parts[1])
    || !/^[A-Za-z0-9\-._~:@!$&'()*+,;=%/]*$/.test(parts[2])
    || !/^[A-Za-z0-9\-._~:@!$&'()*+,;=%/?]*$/.test(parts[3] ?? '')
    || !/^[A-Za-z0-9\-._~:@!$&'()*+,;=%/?]*$/.test(parts[4] ?? '')) return false;
  try { const url = new URL(value); return url.protocol === 'https:' && Boolean(url.hostname); }
  catch { return false; }
}

export function validateProductDraft(draft: ProductDraft, sourceUrl?: string) {
  const errors: Record<string, string> = {};
  const field = (key: keyof ProductDraft, label: string, max: number, required = false) => {
    const value = String(draft[key]).trim();
    if (required && !value || [...value].length > max) errors[key] = `${label}: ${required ? 'cần nhập, ' : ''}tối đa ${max} ký tự.`;
  };
  field('name', 'Tên sản phẩm', 200, true); field('brand', 'Thương hiệu', 120, true);
  field('description', 'Mô tả', 10000, true); field('category', 'Loại sản phẩm', 120);
  field('targetAudience', 'Khách hàng mục tiêu', 1000);
  for (const [key, count, size] of [['benefits', 24, 500], ['ingredients', 48, 300], ['claims', 24, 500]] as const) {
    if (draft[key].length > count || draft[key].some(value => !value.trim() || [...value.trim()].length > size)) {
      errors[key] = `Tối đa ${count} mục, mỗi mục 1–${size} ký tự.`;
    }
  }
  if (sourceUrl && !secureSourceUrl(sourceUrl)) errors.sourceUrl = 'Liên kết sản phẩm không hợp lệ. Vui lòng dùng https:// (tối đa 2048 ký tự).';
  return errors;
}
