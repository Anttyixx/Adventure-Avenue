/* global self, caches, fetch, URL, __FILES__ */
/**
 * Service worker: keeps the game's files on the device. GitHub Pages lets browsers trust a file for
 * only ten minutes, so every later visit asked about each one again. Everything in `assets/` has a
 * hash of its contents in its name, so a kept copy can never be out of date: it is used without
 * asking. The page itself and `version.json` are never kept, so new builds show up as before.
 *
 * The build fills in FILES (`vite.config.ts`), so each build has its own service worker and files
 * from older builds are thrown away when it takes over. Each preview folder keeps its own cache.
 */
const FILES = new Set(["atkinson-hyperlegible-400-latin-BrHNak5F.woff2","lilita-one-400-latin-87r-Z-Re.woff2","atkinson-hyperlegible-700-latin-GZI4o3u0.woff2","atkinson-hyperlegible-400-latin-ext-DRk46D-x.woff2","atkinson-hyperlegible-700-latin-ext-BoVPHkS0.woff2","index-BdH5hCK9.css","index-DA1SoPCM.js","hostroom-CS7Yf1QU.js","guestroom-CJpXOImt.js","peer-J35cHKJ1.js","stockslab-Ccz1tjLG.js","lab-l-jOsnrV.js","editor-CCQTvFJI.js","headless-BbJGShVM.js","whatsnew-CffYq2V1.js","changelog-Cn_GECgb.js","farmer_walk-B3_d11z1.webp","fisherman_walk-ce7NTFhG.webp","gold-coin-BqIA_Wv_.webp","arcade-chest-closed-tint-DMR5Jih7.webp","die-face-D4PNoglp.webp","arcade-card-front-base-BjxI5tKk.webp","arcade-chest-open-tint-nl1BGNEh.webp","arcade-chest-closed-base-CT508XdJ.webp","arcade-card-back-base-DdFKl7Og.webp","arcade-chest-open-base-DZVzH0mj.webp","arcade-chip-base-eX9Orovn.webp","arcade-clover-base-BCnVJWJh.webp","arcade-coin-pile-base-6y03SBOm.webp","arcade-coin-base-lQzpbcq5.webp","arcade-diamond-base-6XgLnk6j.webp","arcade-pointer-base-D2nrzsZe.webp","arcade-finish-base-CWpXcfTN.webp","arcade-star-base-BjhXq5QW.webp","location-pin-base-Cm-aQpiw.webp","location-pin-tint-6bwMTEew.webp","arcade-seven-base-DH1qhTuh.webp","warp-base-EsTCdQsU.webp","warp-tint-D-9-h1H3.webp","arcade-wild-base-4SpMyL-j.webp","arcade-wheel-frame-base-BNC28nSl.webp","portal-side-tint-Ci-10E5w.webp","portal-vortex-base-CeJ0YMgY.webp","portal-vortex-inner-base-Co0mSn6x.webp","balloon-ride-tint-COyl1XmD.webp","portal-vortex-inner-tint-RtWhvIRw.webp","boon-base-B51gXfOh.webp","portal-vortex-tint-CCFw3ika.webp","warp-base-CHTU88gp.webp","warp-tint-DVCTMIql.webp","portal-side-base-B-5C3UKH.webp","boom-base-5vdaSJU-.webp","balloon-ride-base-CyMacbOr.webp","module-bridge-base-DdQK6FZ5.webp","module-fountain-base-DQ-DuHYU.webp","module-corner-base-mP447b7Q.webp","module-hedge-base-LNOPh2Pz.webp","module-garden-base-brekx8a1.webp","module-gazebo-base-DtjPEH23.webp","module-grove-base-BBYkpRfC.webp","garden-planter-base-Dodi2TZk.webp","module-picnic-base-kTJefor4.webp","garden-bed-base-BIecp5Vt.webp","module-orchard-base-DjiRwsFk.webp","orchard-orange-base-CwIo_jSQ.webp","orchard-apple-base-DJ8G1axC.webp","pond-lilies-base-DJd3aNo7.webp","pond-reeds-base-AaYxm4zQ.webp","pond-rocks-base-x5NUEgWY.webp","park-flowers-base-BXZJZhq3.webp","pond-bridge-base-DYP-kzS1.webp","park-bench-base-DTnamCi2.webp","park-picnic-base-Csr3bFXe.webp","park-gazebo-base-D8c8PFdX.webp","park-fountain-base-R93DqFPH.webp","park-tree-base-hizQE0B7.webp","scenery-bench-base-2HlgAwoX.webp","scenery-fence-base-DN0LqbqE.webp","terrain-park-base-D3vly2Rg.webp","terrain-hedge-base-H9lylkGf.webp","terrain-water-base-ByXJh8qG.webp","scenery-lilies-base-DTiyrIfz.webp","scenery-mushrooms-base-DCK2RkT4.webp","scenery-picnic-base-wia4a68j.webp","terrain-court-base-DSWceDam.webp","scenery-planter-base-q7gIau8A.webp","scenery-rocks-base-C101R0B3.webp","scenery-sapling-base-DYKvM7WJ.webp","scenery-shrubs-base-CkrbRQ10.webp","fountain-base-D5rAylqw.webp","pond-base-B_E_JnKi.webp","scenery-bench-base-B2OmuVSB.webp","scenery-fence-base--qY6lmx-.webp","scenery-lilies-base-Bdqsmwuo.webp","scenery-picnic-base-BT2SWq1h.webp","scenery-planter-base-BWZkhaCN.webp","scenery-rocks-base-0lpVSZSc.webp","scenery-mushrooms-base-ByJBky_h.webp","scenery-sapling-base-DbhfjJ0h.webp","scenery-shrubs-base-PAZeJmwX.webp","agency-tint-BaowZp0N.webp","balloon-tint-Cln_zxwv.webp","agency-base-DM26RniW.webp","checkpoint-tint-CrrRQuKe.webp","balloon-base-KmppwAAK.webp","park-water-base-COqXCHa6.webp","circus0-tint-BGNuQmTS.webp","scenery-tree-base--dhToSzH.webp","checkpoint-base-pPlb1b_7.webp","circus1-tint-Cilm9fQ5.webp","circus2-tint-Ccg-y1yx.webp","circus3-tint-C6A-JPIn.webp","circus0-base-Bu5zLwbV.webp","circus1-base-BAp46YMM.webp","home-tint-BsiYcnz-.webp","circus2-base-BjsVTngU.webp","motel-tint-BrgypquN.webp","circus3-base-cQXyIDxp.webp","bank-base-C6Iw-v07.webp","shop0-tint-BKm94nbe.webp","shop1-tint-Pw-U46eo.webp","shop2-tint-Cw5QHBNZ.webp","motel-base-Dat7ACIp.webp","shop0-base-BAyVDQ7z.webp","shop3-tint-BX0F4P4F.webp","home-base-_Bf3yHHz.webp","shop4-tint-DlbtlMJD.webp","shop2-base-MAb_TKRl.webp","shop3-base-I2gWIlxJ.webp","star0-tint-Cm3jr69i.webp","shop1-base-6_UqenqD.webp","star1-tint-DSYuXozj.webp","tax-tint-CcWUo8D6.webp","star0-base-zC70dWdH.webp","star1-base-DFj_RJF1.webp","shop4-base-BE8LzItr.webp","star2-tint-CjQhlSYy.webp","star2-base-CPgN8snr.webp","agency-tint-D7fb-Zp8.webp","tax-base-Cm6pbfVD.webp","agency-base-CSJ7gFsd.webp","balloon-base-BWLtL-Ao.webp","balloon-tint-BX6RgHWO.webp","arcade-base-D4DZeBEI.webp","bank-base-DWQy8Z09.webp","loss-base-Dx1gfoZ7.webp","boom-base-CKJ-D_cn.webp","break-base-DHiurVJ7.webp","gain-base-Ob_u53dH.webp","broker-base-B9oQaUg3.webp","cannon-base-Ds9jMGbJ.webp","jackpot-base-Cmx2mN6W.webp","closed-base-DbwTQRbQ.webp","change-ring-base-DZHJNVcS.webp","club-base-0CIGCCm9.webp","hex-tile-base-B_yYpf14.webp","hex-border-tint-rAAeAYw3.webp","diamond-base-Cydanjd8.webp","hex-shadow-tint-B0VqDNCi.webp","hex-selection-tint-CJtmR1ZD.webp","hex-tile-tint-BDmfIefJ.webp","boon-base-DRCyX6U5.webp","heart-base-CgI685d4.webp","home-tint-c48KJj13.webp","random-suit-base-BReu_gAi.webp","home-base-BI9uUKTk.webp","portal-side-tint-t-DeidU0.webp","portal-side-base-D3u2EMKD.webp","portal-swirl-inner-base-Dx5NyaBr.webp","portal-swirl-base-C2bMf-y_.webp","portal-tint-CmmG6X9y.webp","shop0-base-BEj_ekFj.webp","hike-base-QoNR6Arr.webp","pond-base-Ibnw3brb.webp","shop1-tint-CdyU88oo.webp","shop2-tint-H8ZR9oOf.webp","shop1-base-BlhGtI2C.webp","shop2-base-s3t-YXew.webp","shop3-tint-y9w85DGN.webp","shop4-tint-DgXzekqb.webp","shop3-base-BKrdHaJC.webp","shop4-base-BL84LnHp.webp","square-border-tint-0ThRgkpT.webp","square-selection-tint-q479PwjK.webp","square-shadow-tint-D-5m2ufD.webp","square-tile-tint-D0UfsrMB.webp","star0-tint-DOiWAAb5.webp","roll-base-BPSQZmlj.webp","portal-base-CWOi4vOR.webp","star1-tint-DiIY7sy2.webp","fountain-base-AwlPCf9w.webp","star2-tint-BGZkzYlC.webp","star0-base-Cle2DEX5.webp","star1-base-BlDrPwgG.webp","spade-base-C8GibVrq.webp","tax-tint-DwzRsUPY.webp","star2-base-DM0-_PAh.webp","flowers-base-CcQnTxMs.webp","warp-base-BZd2a9sj.webp","swap-base-zCJKczqY.webp","tree-base-DUXnaWqA.webp","vacant-base-CyhbYpx2.webp","warp-tint-DKizcfuH.webp","venture-base-BcUtDtSW.webp","checkpoint-tint-B3SDdrSR.webp","agency-BQX2Fox5.webp","checkpoint-C5-qHzfQ.webp","taxi-base-P8L4V1Kk.webp","circus2-tint-LgNPBsCr.webp","circus3-tint-US_w4fID.webp","bank-CwMSEUg2.webp","circus1-D4E_5oQw.webp","motel-tint-Bq6rjtwu.webp","circus0-CBot-QkW.webp","circus3-BRo9IKLk.webp","circus2-DWHQJeU-.webp","home-DRYi78gZ.webp","shop0-DiJmlP2z.webp","balloon-DjHtTkBb.webp","shop2-0C5ypGX_.webp","shop1-B03igdP_.webp","shop3-DYasNsmd.webp","star0-Dd94sa8t.webp","motel-BR31O6Yf.webp","star1-CmntBayD.webp","star2-ZiuyOi2m.webp","tax-B5RqJhIW.webp","shop4-Bw1VFjAI.webp","heart-base-C1pgle2T.webp","diamond-base-DsWMFNA-.webp","arcade-wild-base-Bd-ecBaR.webp","boom-base-Dd6QfpQJ.webp","warp-tint-Br4nO3Zj.webp","spade-base-1piIfY6o.webp","tax-base-D5DKENyD.webp","random-suit-base-CIjTc5Kt.webp","warp-base-WfFT_RUf.webp","club-base-Bsu3XwRo.webp","terrain-water-base-BGWA2wHk.webp","terrain-park-base-DgQXXady.webp","arcade-D8P6i71u.webp","effect-B779_yy-.webp","money-BAYP3ZGL.webp","move-DsVrZErn.webp","property-Dd0iZQlf.webp","crown-BaLwvgTi.webp","terrain-court-base-C6yZq7z6.webp","meadow-base-D5lq0NTm.webp","meadow-base-CB3dCvlG.webp"]);
const HOME = new URL('assets/', self.registration.scope).href;
const CACHE = `adventure-avenue ${self.registration.scope}`;

const isOurs = (url) => url.startsWith(HOME) && FILES.has(url.slice(HOME.length));

async function fromCache(request) {
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(request, { ignoreVary: true });
    if (hit) return hit;
  } catch {
    /* storage is blocked or full: just download */
  }
  const res = await fetch(request);
  if (cache && res.status === 200) cache.put(request, res.clone()).catch(() => undefined);
  return res;
}

/** Files the page downloaded before this service worker was there (from the browser's own cache). */
async function keep(urls) {
  const cache = await caches.open(CACHE);
  for (const url of urls)
    if (isOurs(url) && !(await cache.match(url, { ignoreVary: true })))
      await cache.add(url).catch(() => undefined);
}

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  const tidy = async () => {
    const cache = await caches.open(CACHE);
    for (const old of await cache.keys()) if (!isOurs(old.url)) await cache.delete(old);
  };
  e.waitUntil(
    tidy()
      .catch(() => undefined)
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method === 'GET' && isOurs(e.request.url)) e.respondWith(fromCache(e.request));
});

self.addEventListener('message', (e) => {
  if (Array.isArray(e.data?.keep)) e.waitUntil(keep(e.data.keep).catch(() => undefined));
});
