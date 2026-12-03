importScripts("/glass/glass.bundle.js");
importScripts("/glass/glass.config.js");
importScripts("/glass/glass.sw.js");
importScripts("/poly/polygon.all.js");
importScripts("/hive/prism.sw.js");

/*
 * Create cinnabar's (polygon's) database before cinnabar's worker touches it.
 *
 * The page creates "$cinnabar" with its object stores in polygon.init(), but
 * the worker side opens it -- in its constructor and in loadConfig() --
 * WITHOUT creating stores. If the worker gets there first it leaves an empty
 * version-1 database, the page's later open (same version, so no upgrade)
 * never adds the stores, and polygon fails for good with "object store not
 * found". Pages normally win because they register this worker after init(),
 * but nothing guarantees it. IndexedDB serves open requests in order, so
 * issuing this one first guarantees the stores exist. Keep the list in step
 * with openIDB() in poly/polygon.all.js.
 */
(function createCinnabarDb() {
  const req = indexedDB.open("$cinnabar", 1);
  req.onupgradeneeded = () => {
    const db = req.result;
    for (const store of ["config", "cookies", "redirectTrackers", "referrerPolicies", "publicSuffixList"]) {
      if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
    }
  };
  req.onsuccess = () => req.result.close();
})();

const glass = new badgeServiceWorker();
const { CinnabarServiceWorker } = $purLoadWorker();
const cinnabar = new CinnabarServiceWorker();

/* Cinnabar can only route once a page has stored its config. */
async function cinnabarReady() {
  if (!cinnabar.config) await cinnabar.loadConfig();
  return !!cinnabar.config;
}

async function handleRequest(event) {
  /*
   * This worker answers every request on the site, so an error here must not
   * fail the request: until a page has run polygon.init() cinnabar has no
   * config, and cinnabar.route() would throw on every request -- Galaxy's own
   * pages included. Anything that goes wrong degrades to a plain network
   * request. Glass does not need cinnabar's config, so it is tried first.
   */
  try {
    if (glass.route(event)) {
      return await glass.fetch(event);
    }
    if ((await cinnabarReady()) && cinnabar.route(event)) {
      return await cinnabar.fetch(event);
    }
  } catch (err) {
    console.error("servy: falling back to the network for", event.request.url, err);
    return fetch(event.request);
  }

  return fetch(event.request);
}

self.addEventListener("fetch", (event) => {
  if (typeof $cinnabarController !== "undefined" && $cinnabarController.shouldRoute(event)) {
    event.respondWith($cinnabarController.route(event));
    return;
  }
  // Last line of defence: never let a worker error blank the page.
  event.respondWith(handleRequest(event).catch(() => fetch(event.request)));
});
