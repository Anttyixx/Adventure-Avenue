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
const FILES = new Set(["atkinson-hyperlegible-700-latin-GZI4o3u0.woff2","atkinson-hyperlegible-400-latin-BrHNak5F.woff2","lilita-one-400-latin-87r-Z-Re.woff2","atkinson-hyperlegible-700-latin-ext-BoVPHkS0.woff2","atkinson-hyperlegible-400-latin-ext-DRk46D-x.woff2","index-CO8HAlyh.css","index-B_FoE5uh.js","hostroom-BQkqgnbc.js","guestroom-CyPueE2Q.js","peer-BWDN66BD.js","stockslab-C8Jdj_BK.js","lab-LhBB3FSy.js","editor-B-L46Ihg.js","headless-CtTT8nYp.js","whatsnew-awkNZwTg.js","changelog-BVFSwqV4.js","fisherman_walk-ce7NTFhG.webp","farmer_walk-B3_d11z1.webp","gold-coin-BqIA_Wv_.webp","arcade-chest-closed-tint-DMR5Jih7.webp","arcade-chest-open-tint-nl1BGNEh.webp","die-face-D4PNoglp.webp","arcade-card-front-base-BjxI5tKk.webp","arcade-chip-base-eX9Orovn.webp","arcade-chest-closed-base-CT508XdJ.webp","arcade-card-back-base-DdFKl7Og.webp","arcade-clover-base-BCnVJWJh.webp","arcade-pointer-base-D2nrzsZe.webp","arcade-coin-pile-base-6y03SBOm.webp","arcade-chest-open-base-DZVzH0mj.webp","arcade-diamond-base-6XgLnk6j.webp","arcade-finish-base-CWpXcfTN.webp","arcade-coin-base-lQzpbcq5.webp","location-pin-base-Cm-aQpiw.webp","arcade-seven-base-DH1qhTuh.webp","location-pin-tint-6bwMTEew.webp","arcade-star-base-BjhXq5QW.webp","warp-base-EsTCdQsU.webp","arcade-wild-base-4SpMyL-j.webp","arcade-wheel-frame-base-BNC28nSl.webp","balloon-ride-tint-COyl1XmD.webp","portal-vortex-base-CeJ0YMgY.webp","portal-side-tint-Ci-10E5w.webp","warp-tint-D-9-h1H3.webp","portal-vortex-inner-base-Co0mSn6x.webp","boon-base-B51gXfOh.webp","boom-base-5vdaSJU-.webp","portal-vortex-tint-CCFw3ika.webp","warp-base-CHTU88gp.webp","portal-side-base-B-5C3UKH.webp","warp-tint-DVCTMIql.webp","portal-vortex-inner-tint-RtWhvIRw.webp","balloon-ride-base-CyMacbOr.webp","module-corner-base-mP447b7Q.webp","module-bridge-base-DdQK6FZ5.webp","module-fountain-base-DQ-DuHYU.webp","module-hedge-base-LNOPh2Pz.webp","module-gazebo-base-DtjPEH23.webp","module-garden-base-brekx8a1.webp","module-grove-base-BBYkpRfC.webp","module-orchard-base-DjiRwsFk.webp","garden-bed-base-BIecp5Vt.webp","module-picnic-base-kTJefor4.webp","garden-planter-base-Dodi2TZk.webp","pond-bridge-base-DYP-kzS1.webp","orchard-apple-base-DJ8G1axC.webp","orchard-orange-base-CwIo_jSQ.webp","pond-lilies-base-DJd3aNo7.webp","pond-reeds-base-AaYxm4zQ.webp","park-bench-base-DTnamCi2.webp","park-flowers-base-BXZJZhq3.webp","park-gazebo-base-D8c8PFdX.webp","park-fountain-base-R93DqFPH.webp","park-tree-base-hizQE0B7.webp","park-picnic-base-Csr3bFXe.webp","terrain-court-base-DSWceDam.webp","terrain-park-base-D3vly2Rg.webp","terrain-water-base-ByXJh8qG.webp","terrain-hedge-base-H9lylkGf.webp","scenery-bench-base-2HlgAwoX.webp","scenery-fence-base-DN0LqbqE.webp","scenery-lilies-base-DTiyrIfz.webp","scenery-mushrooms-base-DCK2RkT4.webp","scenery-picnic-base-wia4a68j.webp","scenery-rocks-base-C101R0B3.webp","pond-rocks-base-x5NUEgWY.webp","scenery-planter-base-q7gIau8A.webp","scenery-sapling-base-DYKvM7WJ.webp","fountain-base-D5rAylqw.webp","scenery-shrubs-base-CkrbRQ10.webp","scenery-fence-base--qY6lmx-.webp","pond-base-B_E_JnKi.webp","scenery-bench-base-B2OmuVSB.webp","scenery-mushrooms-base-ByJBky_h.webp","scenery-lilies-base-Bdqsmwuo.webp","scenery-picnic-base-BT2SWq1h.webp","scenery-sapling-base-DbhfjJ0h.webp","agency-tint-BaowZp0N.webp","scenery-planter-base-BWZkhaCN.webp","scenery-shrubs-base-PAZeJmwX.webp","scenery-rocks-base-0lpVSZSc.webp","agency-base-DM26RniW.webp","balloon-tint-Cln_zxwv.webp","checkpoint-tint-CrrRQuKe.webp","scenery-tree-base--dhToSzH.webp","checkpoint-base-pPlb1b_7.webp","circus0-tint-BGNuQmTS.webp","balloon-base-KmppwAAK.webp","circus1-tint-Cilm9fQ5.webp","bank-base-C6Iw-v07.webp","circus0-base-Bu5zLwbV.webp","circus2-base-BjsVTngU.webp","circus2-tint-Ccg-y1yx.webp","circus3-tint-C6A-JPIn.webp","home-tint-BsiYcnz-.webp","park-water-base-COqXCHa6.webp","shop0-tint-BKm94nbe.webp","circus1-base-BAp46YMM.webp","home-base-_Bf3yHHz.webp","circus3-base-cQXyIDxp.webp","motel-tint-BrgypquN.webp","shop1-tint-Pw-U46eo.webp","motel-base-Dat7ACIp.webp","shop2-base-MAb_TKRl.webp","shop2-tint-Cw5QHBNZ.webp","shop0-base-BAyVDQ7z.webp","shop4-tint-DlbtlMJD.webp","shop3-tint-BX0F4P4F.webp","shop1-base-6_UqenqD.webp","shop3-base-I2gWIlxJ.webp","shop4-base-BE8LzItr.webp","star1-tint-DSYuXozj.webp","star0-tint-Cm3jr69i.webp","star2-tint-CjQhlSYy.webp","tax-tint-CcWUo8D6.webp","star1-base-DFj_RJF1.webp","star0-base-zC70dWdH.webp","tax-base-Cm6pbfVD.webp","agency-tint-D7fb-Zp8.webp","star2-base-CPgN8snr.webp","agency-base-CSJ7gFsd.webp","balloon-tint-BX6RgHWO.webp","balloon-base-BWLtL-Ao.webp","arcade-base-D4DZeBEI.webp","bank-base-DWQy8Z09.webp","boom-base-CKJ-D_cn.webp","break-base-DHiurVJ7.webp","boon-base-DRCyX6U5.webp","gain-base-Ob_u53dH.webp","cannon-base-Ds9jMGbJ.webp","loss-base-Dx1gfoZ7.webp","random-suit-base-BReu_gAi.webp","change-ring-base-DZHJNVcS.webp","club-base-0CIGCCm9.webp","broker-base-B9oQaUg3.webp","hex-tile-base-B_yYpf14.webp","hex-border-tint-rAAeAYw3.webp","closed-base-DbwTQRbQ.webp","hex-selection-tint-CJtmR1ZD.webp","hex-shadow-tint-B0VqDNCi.webp","diamond-base-Cydanjd8.webp","home-base-BI9uUKTk.webp","home-tint-c48KJj13.webp","hex-tile-tint-BDmfIefJ.webp","heart-base-CgI685d4.webp","flowers-base-CcQnTxMs.webp","portal-side-base-D3u2EMKD.webp","portal-swirl-base-C2bMf-y_.webp","portal-side-tint-t-DeidU0.webp","portal-swirl-inner-base-Dx5NyaBr.webp","portal-base-CWOi4vOR.webp","portal-tint-CmmG6X9y.webp","shop0-base-BEj_ekFj.webp","shop1-tint-CdyU88oo.webp","hike-base-QoNR6Arr.webp","shop2-tint-H8ZR9oOf.webp","shop2-base-s3t-YXew.webp","shop3-tint-y9w85DGN.webp","jackpot-base-Cmx2mN6W.webp","shop4-tint-DgXzekqb.webp","shop3-base-BKrdHaJC.webp","square-border-tint-0ThRgkpT.webp","square-selection-tint-q479PwjK.webp","square-shadow-tint-D-5m2ufD.webp","shop1-base-BlhGtI2C.webp","shop4-base-BL84LnHp.webp","square-tile-tint-D0UfsrMB.webp","star0-tint-DOiWAAb5.webp","star1-tint-DiIY7sy2.webp","pond-base-Ibnw3brb.webp","star2-tint-BGZkzYlC.webp","star0-base-Cle2DEX5.webp","star2-base-DM0-_PAh.webp","tax-base-D5DKENyD.webp","tax-tint-DwzRsUPY.webp","swap-base-zCJKczqY.webp","tree-base-DUXnaWqA.webp","fountain-base-AwlPCf9w.webp","warp-base-BZd2a9sj.webp","taxi-base-P8L4V1Kk.webp","vacant-base-CyhbYpx2.webp","warp-tint-DKizcfuH.webp","agency-BQX2Fox5.webp","venture-base-BcUtDtSW.webp","checkpoint-tint-B3SDdrSR.webp","balloon-DjHtTkBb.webp","checkpoint-C5-qHzfQ.webp","circus0-CBot-QkW.webp","circus2-tint-LgNPBsCr.webp","bank-CwMSEUg2.webp","motel-tint-Bq6rjtwu.webp","star1-base-BlDrPwgG.webp","circus1-D4E_5oQw.webp","motel-BR31O6Yf.webp","home-DRYi78gZ.webp","roll-base-BPSQZmlj.webp","shop1-B03igdP_.webp","shop2-0C5ypGX_.webp","circus2-DWHQJeU-.webp","circus3-BRo9IKLk.webp","shop4-Bw1VFjAI.webp","shop3-DYasNsmd.webp","shop0-DiJmlP2z.webp","spade-base-C8GibVrq.webp","tax-B5RqJhIW.webp","star1-CmntBayD.webp","star2-ZiuyOi2m.webp","star0-Dd94sa8t.webp","club-base-Bsu3XwRo.webp","arcade-wild-base-Bd-ecBaR.webp","boom-base-Dd6QfpQJ.webp","random-suit-base-CIjTc5Kt.webp","circus3-tint-US_w4fID.webp","spade-base-1piIfY6o.webp","warp-tint-Br4nO3Zj.webp","heart-base-C1pgle2T.webp","warp-base-WfFT_RUf.webp","diamond-base-DsWMFNA-.webp","terrain-park-base-DgQXXady.webp","terrain-water-base-BGWA2wHk.webp","arcade-D8P6i71u.webp","crown-BaLwvgTi.webp","effect-B779_yy-.webp","money-BAYP3ZGL.webp","move-DsVrZErn.webp","property-Dd0iZQlf.webp","terrain-court-base-C6yZq7z6.webp","meadow-base-D5lq0NTm.webp","meadow-base-CB3dCvlG.webp"]);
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
