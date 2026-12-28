function subjectSlug(name) {
  const slug = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .slice(0, 120)
    .replace(/^-|[^\p{L}\p{N}]+$/gu, "");
  return !slug || /^course-[\da-f-]{36}$/.test(slug) ? `class-${slug || "subject"}` : slug;
}

export function subjectLinks(subjects) {
  const bases = subjects.map((subject) => subjectSlug(subject.name));
  const reserved = new Set(bases);
  const assigned = new Set();
  return subjects.map((subject, index) => {
    const base = bases[index];
    let slug = base;
    if (assigned.has(slug)) {
      let suffix = 2;
      do {
        slug = `${base}-${suffix++}`;
      } while (reserved.has(slug) || assigned.has(slug));
    }
    assigned.add(slug);
    return { ...subject, slug };
  });
}

export const subjectHref = (subject) => `#coursework/${encodeURIComponent(subject.slug)}`;

export function subjectSegment(raw) {
  try {
    const value = decodeURIComponent(raw);
    return value.length <= 160 && /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(value) ? value : null;
  } catch {
    return null;
  }
}
