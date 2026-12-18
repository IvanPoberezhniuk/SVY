/** Native tooltip text from an aria-label: "refresh" -> "Refresh". */
export function tipFrom(label: string | undefined): string | undefined {
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : undefined;
}
