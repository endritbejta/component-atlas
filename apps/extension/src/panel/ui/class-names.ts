/** Joins the class names that apply, skipping the falsy ones: `classNames('row', cursor && 'cursor')`. */
export function classNames(...names: readonly (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
