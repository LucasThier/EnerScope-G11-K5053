/** Whether a one-line element (`truncate`) is cutting its text: what it holds is wider than what it shows. */
export function isTruncated(element: { scrollWidth: number; clientWidth: number }): boolean {
  return element.scrollWidth > element.clientWidth;
}
