// Ad and tracker blocking for Floe. A short list of the companies behind most of the web's ads,
// matched by domain. Consent managers and login helpers are left out on purpose: blocking those breaks sites.
import { settings, store, emit } from "./util.js";

const BLOCKED = new Set(`
2mdn.net 33across.com 3lift.com a-ads.com ad-delivery.net ad.gt adcolony.com addthis.com adform.net adgrx.com adhigh.net
admixer.net adnxs.com adnxs-simple.com adroll.com ads-twitter.com adsafeprotected.com adskeeper.com adsrvr.org adsterra.com
adtechus.com advertising.com adzerk.net agkn.com amazon-adsystem.com amplitude.com aniview.com app-measurement.com
appsflyer.com atdmt.com bat.bing.com bidswitch.net bluekai.com bounceexchange.com branch.io btloader.com casalemedia.com
chartbeat.com chartbeat.net clarity.ms clickadu.com connatix.com contextweb.com criteo.com criteo.net crwdcntrl.net
demdex.net doubleclick.net doubleverify.com dotomi.com everesttech.net exelator.com exoclick.com eyeota.net
flashtalking.com fullstory.com google-analytics.com googleadservices.com googlesyndication.com googletagmanager.com
googletagservices.com gumgum.com heapanalytics.com hotjar.com hotjar.io id5-sync.com imrworldwide.com indexww.com
innovid.com inmobi.com intentiq.com juicyads.com kargo.com krxd.net lijit.com liadm.com media.net mgid.com
mathtag.com mixpanel.com ml314.com moatads.com mookie1.com mouseflow.com nr-data.net omtrdc.net onetag-sys.com openx.net
outbrain.com outbrainimg.com parsely.com permutive.com popads.net popcash.net propellerads.com pubmatic.com
quantserve.com quantcount.com revcontent.com rfihub.com rlcdn.com rubiconproject.com scorecardresearch.com
segment.io serving-sys.com sharethis.com sharethrough.com simpli.fi sitescout.com smaato.net smartadserver.com
sonobi.com spotxchange.com stackadapt.com statcounter.com taboola.com tapad.com teads.tv tiqcdn.com trafficjunky.net
tremorhub.com tribalfusion.com turn.com undertone.com unrulymedia.com vdo.ai w55c.net yieldmo.com yieldlab.net
zedo.com zemanta.com adsystem.com adservice.google.com connect.facebook.net pixel.facebook.com analytics.tiktok.com
analytics.twitter.com px.ads.linkedin.com snap.licdn.com sc-static.net tr.snapchat.com ct.pinterest.com alb.reddit.com
`.trim().split(/\s+/));

function listed(host) {
  for (let h = host; h.includes("."); h = h.slice(h.indexOf(".") + 1)) if (BLOCKED.has(h)) return h;
  return null;
}

export const shield = {
  /** Is blocking on for the site being visited? */
  on: (site) => settings.get("shield") && !store.get("unshielded", []).includes(site),
  flip(site) {
    const off = store.get("unshielded", []);
    store.set("unshielded", off.includes(site) ? off.filter((s) => s !== site) : [...off, site]);
    emit("library");
  },
  blocks(host, site) {
    const hit = listed(host);
    // visiting an ad company's own site is fine
    return !!hit && !(site === hit || site.endsWith("." + hit)) && shield.on(site);
  },
};

/** An empty answer, in the shape Scramjet passes to its service worker. */
export const nothing = (type) => ({
  body: "", status: 200, statusText: "OK",
  headers: { toRawHeaders: () => [["content-type", type], ["access-control-allow-origin", "*"]] },
});

/** The gaps ads leave behind. */
export const TIDY = `ins.adsbygoogle, [id^="google_ads_"], [id^="div-gpt-ad"], [id^="taboola-"], .OUTBRAIN, .trc_related_container, amp-ad, .ad-slot:empty { display: none !important; }`;
