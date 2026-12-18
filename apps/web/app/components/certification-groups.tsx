import type { ReactNode } from "react";
// Presentation only. Existing staging fixtures use these reserved-looking prefixes.
// Never use the label to decide permissions, publishing or learner access.
export function isFixture(name: string) {
  return /^(?:synthetic|fixture)(?:[\s_-]|$)/i.test(name.trim());
}
export function certificationGroups<T>(
  items: T[],
  name: (item: T) => string,
  render: (item: T) => ReactNode,
  checks = false,
  grouped = true,
) {
  if (!grouped) return items.map(render);
  const regular: T[] = [],
    test: T[] = [];
  for (const item of items) (isFixture(name(item)) ? test : regular).push(item);
  if (!test.length) return items.map(render);
  const groups: [string, T[]][] = [
    ["Certifications", regular],
    ["Test certifications", test],
  ];
  return groups.map(([label, rows]) => {
    if (!rows.length) return null;
    return checks ? (
      <div
        className="cert-group"
        role="group"
        aria-label={label}
        key={label}
      >
        <strong>{label}</strong>
        {rows.map(render)}
      </div>
    ) : (
      <optgroup label={label} key={label}>
        {rows.map(render)}
      </optgroup>
    );
  });
}
