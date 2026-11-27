/**
 * Visible availability reasons for example controls.
 *
 * A control is disabled exactly when a reason is given. The reason is shown
 * in a visible help element and linked through `aria-describedby`, so pointer,
 * keyboard and screen reader users read the same explanation. The help element
 * is hidden while the control is available.
 */
export function explainAvailability(
  control:
    | HTMLButtonElement
    | HTMLSelectElement
    | HTMLInputElement
    | HTMLTextAreaElement,
  help: HTMLElement,
  reason: string | null
): void {
  control.disabled = reason !== null
  help.hidden = reason === null
  if (reason !== null && help.textContent !== reason) help.textContent = reason
  const others = (control.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .filter((id) => id && id !== help.id)
  const ids = reason === null ? others : [...others, help.id]
  if (ids.length) control.setAttribute('aria-describedby', ids.join(' '))
  else control.removeAttribute('aria-describedby')
}
