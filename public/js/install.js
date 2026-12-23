// The browser offers to install bleood as an app at a moment of its choosing; keep the offer for Settings.
export const install = { offer: null };
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); install.offer = e; });
addEventListener("appinstalled", () => (install.offer = null));
