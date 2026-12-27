/**
 * Android delivers the sign-in return address to the app as an ordinary link.
 * lib/oauth is already waiting for it; the router must not open it as a screen.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return /^[a-z][a-z0-9.+-]*:\/{1,3}oauth(\/|\?|$)/i.test(path) ? null : path;
}
