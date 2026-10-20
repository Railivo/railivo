/** "1 bilty", "3 bilties". */
export function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}
