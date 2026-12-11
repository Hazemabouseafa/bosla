export async function supportsMobilePasskey(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.isSecureContext) return false;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return isMobile && Boolean(await window.PublicKeyCredential
    ?.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false));
}
