export function clsx(...values: Array<string | false | null | undefined | 0>): string {
  return values.filter(Boolean).join(' ')
}
