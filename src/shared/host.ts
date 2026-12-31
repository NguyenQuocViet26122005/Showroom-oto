/**
 * Some hosts show the site inside a sandboxed frame. There the page's own address is not
 * the one visitors see, and it may not start a download.
 */
export const canDownload = window.self === window.top;

/** The address to hand out. Set VITE_SHARE_URL when the host frames the site. */
export const shareAddress = (hash: string) => `${import.meta.env.VITE_SHARE_URL || location.origin + location.pathname}#${hash}`;
