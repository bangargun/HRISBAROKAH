export interface Shop { mris: string; outletId: string | null; name: string }

/** Pasangkan nama outlet MRIS dengan cabang HRIS: nama sama, atau nama HRIS diawali nama MRIS (mis. ditambah kota). */
export function matchShops(names: string[], outlets: { id: string; name: string }[]): Shop[] {
  const norm = (s: string) => s.toUpperCase().replace(/\s+/g, ' ').trim();
  return names.map((mris) => {
    const n = norm(mris);
    const same = outlets.filter((o) => norm(o.name) === n);
    const hits = same.length ? same : outlets.filter((o) => norm(o.name).startsWith(`${n} `));
    // Dua cabang yang sama-sama cocok tidak ditebak: angkanya tetap tampil dengan nama MRIS
    return hits.length === 1 ? { mris, outletId: hits[0].id, name: hits[0].name } : { mris, outletId: null, name: mris };
  });
}
